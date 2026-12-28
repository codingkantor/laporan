// Tata letak: menu mengambang di HP, menu samping + isi lebar di PC, kotak isian tidak memicu zoom.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, newPage, signIn, ownerSet } from './helpers.mjs';

let env;
before(async () => { env = await setup(); });
after(() => env.close());

async function approved(viewport, name) {
  const { page } = await newPage(env.browser, { viewport });
  const uid = await signIn(page, `${name}@example.com`, name);
  await ownerSet(`users/${uid}`, { fullName: `Petugas ${name}`, signature: 'data:image/png;base64,AA', status: 'disetujui' });
  await page.getByText(`Halo, Petugas ${name}`).waitFor();
  return page;
}

test('HP: menu bawah mengambang (berjarak dari tepi, membulat)', async () => {
  const page = await approved({ width: 400, height: 860 }, 'hp');
  const nav = page.locator('nav[aria-label="Navigasi utama"]:visible');
  // Beranda digambar ulang beberapa kali setelah masuk (antrean, kiriman): ukur ulang sampai elemennya tampil.
  let b, radius;
  for (let i = 0; i < 20; i++) {
    ({ b, radius } = await nav.evaluate((n) => {
      const r = n.getBoundingClientRect();
      return { b: { x: r.x, y: r.y, width: r.width, height: r.height }, radius: parseFloat(getComputedStyle(n).borderTopLeftRadius) };
    }));
    if (b.width) break;
    await page.waitForTimeout(100);
  }
  assert.ok(b.x >= 8 && b.x + b.width <= 392, `jarak kiri/kanan: ${JSON.stringify(b)}`);
  assert.ok(b.y + b.height <= 852, `jarak bawah: ${JSON.stringify(b)}`);
  assert.ok(radius >= b.height / 2 - 1, `membulat: ${radius}`);
});

test('PC: menu di samping kiri, kartu laporan beberapa kolom', async () => {
  const page = await approved({ width: 1280, height: 800 }, 'pc');
  for (let i = 0; i < 2; i++) {
    await page.goto('http://127.0.0.1:5050/?emulator#/laporan/baru');
    await page.waitForURL(/\/edit$/);
  }
  await page.goto('http://127.0.0.1:5050/?emulator#/laporan');
  const list = page.locator('[data-list]');
  await list.waitFor();
  assert.equal(await page.locator('nav[aria-label="Navigasi utama"]:visible').count(), 1);
  // Daftar bisa digambar ulang (antrean, kiriman): tunggu menunya tampil lagi sebelum diukur.
  const aside = page.locator('aside:has(nav[aria-label="Navigasi utama"])');
  let b = null;
  for (let i = 0; i < 20 && !b; i++) { await aside.waitFor(); b = await aside.boundingBox(); }
  assert.ok(b.x === 0 && b.height >= 790 && b.width < 320, `menu samping: ${JSON.stringify(b)}`);
  const cols = await list.evaluate((n) => getComputedStyle(n).gridTemplateColumns.split(' ').length);
  assert.ok(cols >= 2, `kolom kartu: ${cols}`);
});

test('PC: editor dua kolom, pratinjau PDF di kanan sejak langkah Identitas', async () => {
  const page = await approved({ width: 1280, height: 800 }, 'editor');
  await page.goto('http://127.0.0.1:5050/?emulator#/laporan/baru');
  await page.waitForURL(/\/edit$/);
  const preview = page.getByText('LAPORAN PERJALANAN DINAS').first();
  await preview.waitFor();
  const field = await page.locator('[data-field=nomorSurat]').boundingBox();
  const pv = await preview.boundingBox();
  assert.ok(pv.x > field.x + field.width, `pratinjau di kanan isian: ${JSON.stringify({ field, pv })}`);
  // Lebar kolom tabel kegiatan di pratinjau mengikuti PDF: 8 : 26 : 23 : 53 : 60 mm.
  const w = await page.locator('[data-live-a4] thead tr').first().evaluate((tr) => [...tr.children].map((th) => th.getBoundingClientRect().width / tr.getBoundingClientRect().width));
  [8, 26, 23, 53, 60].forEach((mm, i) => assert.ok(Math.abs(w[i] - mm / 170) < 0.01, `kolom ${i + 1}: ${w.map((x) => x.toFixed(3))}`));
});

test('versi aplikasi: PC di kiri bawah menu samping, HP di bawah isi dan tidak tertutup menu', async () => {
  const { version } = await (await fetch('http://127.0.0.1:5050/version.json')).json();
  for (const [name, viewport] of [['versipc', { width: 1280, height: 800 }], ['versihp', { width: 400, height: 500 }]]) {
    const page = await approved(viewport, name);
    await page.waitForTimeout(1000); // gambar ulang setelah masuk
    const { teks, v, nav } = await page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight);
      const box = (sel) => [...document.querySelectorAll(sel)].map((n) => [n, n.getBoundingClientRect()]).filter(([, r]) => r.width);
      const [[n, r]] = box('[data-versi]'), [[, m]] = box('nav[aria-label="Navigasi utama"]');
      return { teks: box('[data-versi]').length === 1 && n.textContent, v: r.toJSON(), nav: m.toJSON() };
    });
    assert.equal(teks, `Versi ${version}`);
    if (name === 'versipc') assert.ok(v.right <= 256 && v.bottom > 760 && v.bottom <= 800, JSON.stringify(v));
    else assert.ok(v.bottom <= nav.top && nav.top - v.bottom < 60, JSON.stringify({ v, nav }));
    await page.screenshot({ path: `tests/out/${name}.png` });
  }
});

test('HP: kotak isian minimal 16px agar tidak zoom saat mengetik', async () => {
  const page = await approved({ width: 400, height: 860 }, 'zoom');
  const sizes = await page.evaluate(() => ['input', 'textarea', 'select'].map((tag) => {
    const el = document.createElement(tag);
    el.className = 'field text-body-sm';
    document.body.append(el);
    return parseFloat(getComputedStyle(el).fontSize);
  }));
  assert.deepEqual(sizes.filter((s) => s < 16), [], `ukuran huruf: ${sizes}`);
});

test('Panel Admin: menu tetap terlihat saat daftar panjang digulir (PC dan HP)', async () => {
  const page = await approved({ width: 1280, height: 800 }, 'adminscroll');
  await ownerSet('config/admins', { uids: [await page.evaluate(async () => (await import('./js/firebase.js')).auth.currentUser.uid)] });
  await page.getByRole('link', { name: 'Admin' }).filter({ visible: true }).waitFor();
  await page.goto('http://127.0.0.1:5050/?emulator#/admin/desa');
  await page.getByRole('button', { name: 'Isi data awal' }).click();
  await page.getByText('Desa Waeken').waitFor();
  const visibleAfterScroll = async (name) => {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(200);
    const link = page.getByRole('link', { name }).filter({ visible: true }).first();
    const b = await link.boundingBox();
    return b && b.y >= 0 && b.y + b.height <= page.viewportSize().height;
  };
  assert.ok(await visibleAfterScroll('Pantau Laporan'), 'PC: menu samping ikut tergulir');
  await page.setViewportSize({ width: 400, height: 860 });
  await page.waitForTimeout(200);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const s = await page.locator('summary:visible').boundingBox();
  assert.ok(s && s.y >= 0 && s.y < 100, `HP: bilah menu admin ikut tergulir ${JSON.stringify(s)}`);
});

test('semua halaman: menu/tombol pindah halaman tetap terjangkau setelah digulir ke bawah', async () => {
  const { page } = await newPage(env.browser, { viewport: { width: 1280, height: 800 } });
  const uid = await signIn(page, 'semua@example.com', 'semua');
  await ownerSet('config/admins', { uids: [uid] });
  await ownerSet(`users/${uid}`, { fullName: 'Petugas Semua', signature: 'data:image/png;base64,AA', status: 'disetujui' });
  await page.getByText('Halo, Petugas Semua').waitFor();
  await page.getByRole('link', { name: 'Admin' }).filter({ visible: true }).waitFor();
  await page.goto('http://127.0.0.1:5050/?emulator#/admin/desa');
  const seed = page.getByRole('button', { name: 'Isi data awal' });
  await Promise.race([seed.waitFor(), page.getByText('Desa Waeken').waitFor()]);
  if (await seed.count()) await seed.click(); // tes sebelumnya di file ini mungkin sudah mengisi daftar desa
  await page.getByText('Desa Waeken').waitFor();
  for (let i = 0; i < 8; i++) {
    await page.goto('http://127.0.0.1:5050/?emulator#/laporan/baru');
    await page.waitForURL(/\/edit$/);
  }
  const editUrl = page.url();

  const base = 'http://127.0.0.1:5050/?emulator';
  const inView = async (loc) => {
    // null = halaman sedang digambar ulang: ukur lagi. Posisi yang salah tetap gagal.
    let b = null;
    for (let i = 0; i < 20 && !b; i++) {
      b = await loc.filter({ visible: true }).first().boundingBox();
      if (!b) await page.waitForTimeout(100);
    }
    return !!b && b.y >= 0 && b.y + b.height <= page.viewportSize().height;
  };
  const scrolled = async (hash) => {
    await page.goto(`${base}${hash}`);
    await page.waitForTimeout(700);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(250);
  };
  const petugas = ['#/', '#/laporan', '#/profil'];
  const admin = ['#/admin', '#/admin/persetujuan', '#/admin/desa', '#/admin/template', '#/admin/kategori', '#/admin/admin'];
  const bad = [];
  for (const [name, vp] of [['PC', { width: 1280, height: 800 }], ['HP', { width: 400, height: 700 }]]) {
    await page.setViewportSize(vp);
    for (const h of petugas) {
      await scrolled(h);
      if (!await inView(page.locator('nav[aria-label="Navigasi utama"]'))) bad.push(`${name} ${h}: menu utama`);
    }
    for (const h of admin) {
      await scrolled(h);
      const menu = name === 'PC' ? page.getByRole('link', { name: 'Pantau Laporan' }) : page.locator('summary');
      if (!await inView(menu)) bad.push(`${name} ${h}: menu admin`);
    }
    await page.goto(editUrl);
    await page.waitForTimeout(700);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(250);
    if (!await inView(page.getByRole('link', { name: 'Kembali' }))) bad.push(`${name} editor: tombol kembali`);
    if (!await inView(page.locator('nav[aria-label="Langkah"]'))) bad.push(`${name} editor: tab langkah`);
    if (!await inView(page.getByRole('button', { name: /Lanjut/ }))) bad.push(`${name} editor: tombol lanjut`);
  }
  assert.deepEqual(bad, []);
});
