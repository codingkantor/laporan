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
  // Satu evaluate: halaman bisa digambar ulang di antara dua panggilan terpisah.
  const { b, radius } = await nav.evaluate((n) => {
    const r = n.getBoundingClientRect();
    return { b: { x: r.x, y: r.y, width: r.width, height: r.height }, radius: parseFloat(getComputedStyle(n).borderTopLeftRadius) };
  });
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
  assert.equal(await page.locator('nav[aria-label="Navigasi utama"]:visible').count(), 1);
  const b = await page.locator('aside:has(nav[aria-label="Navigasi utama"])').boundingBox();
  assert.ok(b.x === 0 && b.height >= 790 && b.width < 320, `menu samping: ${JSON.stringify(b)}`);
  const list = page.locator('[data-list]');
  await list.waitFor();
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
