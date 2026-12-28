// Tempat tugas selain desa (instansi dari daftar admin + ketik bebas), kode BPS otomatis, judul tabel admin dibekukan.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, newPage, signIn, ownerSet, waitDoc } from './helpers.mjs';

let env, page, uid;
const base = 'http://127.0.0.1:5050/?emulator';

before(async () => {
  env = await setup();
  ({ page } = await newPage(env.browser, { viewport: { width: 1280, height: 800 } }));
  uid = await signIn(page, 'tempat@example.com', 'tempat');
  await ownerSet('config/admins', { uids: [uid] });
  await ownerSet(`users/${uid}`, { fullName: 'Petugas Tempat', signature: 'data:image/png;base64,AA', status: 'disetujui' });
  await ownerSet('desa/8109010001', { nama: 'Waelo', kecamatan: 'Namrole', kodeKecamatan: '010', aktif: true });
  await ownerSet('desa/8109010099', { nama: 'Dinas Pertanian Kabupaten Buru Selatan', kecamatan: 'Namrole', kodeKecamatan: '010', aktif: true });
  await page.getByText('Halo, Petugas Tempat').waitFor();
  await page.getByRole('link', { name: 'Admin' }).filter({ visible: true }).waitFor();
});
after(() => env.close());

test('editor: instansi dari daftar tanpa kata "Desa", tempat lain bisa diketik sendiri', async () => {
  await page.goto(`${base}#/laporan/baru`);
  await page.waitForURL(/\/edit$/);
  const search = page.locator('[data-desa-search]');
  await search.fill('pertanian');
  await page.getByRole('button', { name: 'Dinas Pertanian Kabupaten Buru Selatan' }).click();
  await search.fill('waelo');
  await page.getByRole('button', { name: /^Desa Waelo/ }).click();
  await search.fill('PT Sinar Laut Namrole');
  await page.getByRole('button', { name: /Tambah "PT Sinar Laut Namrole"/ }).click();
  await page.getByText('Format di PDF: Dinas Pertanian Kabupaten Buru Selatan, Desa Waelo Kecamatan Namrole, dan PT Sinar Laut Namrole').waitFor();
  assert.equal(await page.getByText('Desa Dinas Pertanian').count(), 0);
});

test('kegiatan: kode {tempat} mengikuti tempat tugas hari itu, di isian, pratinjau, dan saat tempat diganti', async () => {
  const waelo = { desaId: '8109010001', desa: 'Waelo', kecamatan: 'Namrole', jenis: 'desa' };
  const dinas = { desaId: '8109010099', desa: 'Dinas Pertanian Kabupaten Buru Selatan', kecamatan: '', jenis: 'instansi' };
  await ownerSet('reports/tp1', {
    userId: uid, userName: 'Petugas Tempat', jenis: 'translok', nomorSurat: 'T-9', kegiatan: 'Kunjungan', namaSurvei: 'PDRB', namaSurveiManual: false,
    pembebanan: 'GG', tempatTugas: [waelo, dinas], tanggalMulai: '2026-12-16', tanggalSelesai: '2026-12-16', bulan: '2026-12',
    days: [{ date: '2026-12-16', desaId: waelo.desaId, rows: [{ jamMulai: '09:00', jamSelesai: '09:15', kegiatan: 'Ketik di sini', hasil: '' }] }],
    fotoSections: [], kotaTtd: 'Namrole', tanggalTtd: '2026-12-16', status: 'draft', updatedAt: new Date(),
  });
  await page.goto(`${base}#/laporan/tp1/edit`);
  await page.locator('[data-goto="1"]').click();
  const keg = page.locator('[data-day="0"] [data-k=kegiatan]');
  await keg.fill('Berangkat dari Kantor BPS menuju {tempat}');
  await page.getByText('Di PDF: Berangkat dari Kantor BPS menuju Desa Waelo').waitFor();
  await page.locator('[data-day-desa]').selectOption(dinas.desaId);
  await page.getByText('Di PDF: Berangkat dari Kantor BPS menuju Dinas Pertanian Kabupaten Buru Selatan').waitFor();
  assert.equal(await keg.inputValue(), 'Berangkat dari Kantor BPS menuju {tempat}');
  await page.locator('[data-live-a4]').getByText('Berangkat dari Kantor BPS menuju Dinas Pertanian Kabupaten Buru Selatan').waitFor();
});

test('admin: Buat kode memberi kode unik; instansi tanpa kecamatan boleh', async () => {
  await page.goto(`${base}#/admin/desa`);
  await page.getByText('Dinas Pertanian Kabupaten Buru Selatan').waitFor();
  await page.getByRole('button', { name: 'Tambah Tempat' }).click();
  const dlg = page.locator('dialog');
  await dlg.locator('select[name=jenis]').selectOption('instansi');
  await dlg.locator('input[name=nama]').fill('Badan Pusat Statistik Kabupaten Buru Selatan');
  await dlg.getByRole('button', { name: 'Buat kode' }).click();
  assert.equal(await dlg.locator('input[name=id]').inputValue(), '8109999001');
  await dlg.locator('select[name=jenis]').selectOption('desa');
  await dlg.locator('input[name=kecamatan]').fill('Namrole');
  await dlg.getByRole('button', { name: 'Buat kode' }).click();
  assert.equal(await dlg.locator('input[name=id]').inputValue(), '8109010002');
  await dlg.locator('select[name=jenis]').selectOption('instansi');
  await dlg.locator('input[name=kecamatan]').fill('');
  await dlg.getByRole('button', { name: 'Buat kode' }).click();
  await dlg.getByRole('button', { name: 'Simpan' }).click();
  await page.getByRole('cell', { name: 'Badan Pusat Statistik Kabupaten Buru Selatan' }).waitFor();
});

test('admin: judul kolom tabel tetap terlihat saat tabel digulir (PC dan HP)', async () => {
  const seed = [];
  for (let i = 2; i <= 60; i++) seed.push(ownerSet(`desa/8109020${String(i).padStart(3, '0')}`, { nama: `Desa Uji ${i}`, kecamatan: 'Leksula', kodeKecamatan: '020', aktif: true }));
  await Promise.all(seed);
  for (const vp of [{ width: 1280, height: 800 }, { width: 400, height: 760 }]) {
    await page.setViewportSize(vp);
    await page.goto(`${base}#/admin/desa`);
    await page.getByText('Desa Uji 60').waitFor();
    // Gulir dan ukur dalam satu langkah: tabel bisa digambar ulang saat data desa masih berdatangan.
    const head = await page.evaluate(() => {
      const box = document.querySelector('thead').closest('div');
      box.scrollTop = 1e6;
      window.scrollTo(0, document.body.scrollHeight);
      const th = [...document.querySelectorAll('thead th')].find((x) => x.textContent.includes('Nama Tempat'));
      const { y, height } = th.getBoundingClientRect();
      return { y, height, digulir: box.scrollTop + window.scrollY };
    });
    assert.ok(head.digulir > 0, 'tabel memang digulir');
    assert.ok(head.y >= 0 && head.y + head.height <= vp.height, `${vp.width}px: judul kolom hilang ${JSON.stringify(head)}`);
  }
});

test('panduan kode: daftar kode di langkah Kegiatan, halaman Panduan Kode, lalu kembali ke editor', async () => {
  await page.goto(`${base}#/laporan/baru`);
  await page.waitForURL(/\/edit$/);
  const editor = page.url();
  await page.locator('[data-date=mulai]').fill('2026-10-26');
  await page.locator('[data-date=selesai]').fill('2026-10-27');
  await page.getByRole('button', { name: /Lanjut: Kegiatan/ }).click();
  const hint = page.locator('[data-kode-hint]');
  await hint.waitFor();
  for (const k of ['{tempat}', '{desaSebelumnya}', '{kecamatanSebelumnya}', '{tempatSebelumnya}', '{survei}']) assert.ok((await hint.textContent()).includes(k), k);
  await hint.getByRole('link', { name: 'Panduan kode' }).click();
  await page.getByText('Tempat berikutnya dan sebelumnya').waitFor();
  assert.equal(await page.locator('[data-kode]').count(), 10);
  // Menu Panduan tepat di bawah Laporan Saya.
  const menu = await page.locator('nav[aria-label="Navigasi utama"]:visible').evaluate((n) => [...n.querySelectorAll('a')].map((a) => a.getAttribute('href')));
  assert.deepEqual(menu.slice(0, 3), ['#/', '#/laporan', '#/kode']);
  await page.getByRole('link', { name: 'Kembali' }).click();
  await page.waitForURL(editor);
});

test('kegiatan P41: beberapa tempat tugas dalam satu hari, kode bernomor, template per tempat, hapus tempat', async () => {
  const T = [['a1', 'Wamsisi'], ['a2', 'Hote'], ['a3', 'Waelikut']].map(([desaId, desa]) => ({ desaId, desa, kecamatan: 'Waesama', jenis: 'desa' }));
  await ownerSet('activityTemplates/p41', { kegiatan: 'Koordinasi dengan Kepala Desa {desa}', hasil: 'Izin di {tempat}', aktif: true, urutan: 1 });
  await ownerSet('reports/tp41', {
    userId: uid, userName: 'Petugas Tempat', jenis: 'perjadin', nomorSurat: 'T-41', kegiatan: 'Kunjungan', namaSurvei: 'PDRB', namaSurveiManual: false,
    pembebanan: 'GG', tempatTugas: T, tanggalMulai: '2026-12-16', tanggalSelesai: '2026-12-17', bulan: '2026-12',
    days: [{ date: '2026-12-16', desaId: 'a1', rows: [{ jamMulai: '09:00', jamSelesai: '09:15', kegiatan: 'x', hasil: '' }] }, { date: '2026-12-17', desaId: 'a3', rows: [] }],
    fotoSections: [], kotaTtd: 'Namrole', tanggalTtd: '2026-12-17', status: 'draft', updatedAt: new Date(),
  });
  await page.goto(`${base}#/laporan/tp41/edit`);
  await page.locator('[data-goto="1"]').click();
  const day = page.locator('[data-day="0"]'), keg = day.locator('[data-row="0"] [data-k=kegiatan]');
  await keg.fill('Dari Desa {desa1} ke Desa {desa2}, lalu {tempatBerikut}');
  await day.getByText('Kode {desa2} tidak terisi: hari ini hanya ada 1 tempat tugas.').waitFor();
  await day.getByRole('button', { name: 'Tambah tempat tugas hari ini' }).click();
  await day.getByText('Di PDF: Dari Desa Wamsisi ke Desa Hote, lalu Desa Waelikut').waitFor();
  assert.equal(await day.locator('[data-kode-warn]:visible').count(), 0);
  assert.deepEqual(await day.locator('[data-day-desa][data-pos="1"] option').allTextContents(), ['Desa Hote — Kec. Waesama', 'Desa Waelikut — Kec. Waesama']);

  await day.getByRole('button', { name: 'Dari Template' }).click();
  await page.locator('dialog').getByText('2. Desa Hote').click();
  await page.getByRole('button', { name: 'Lanjut', exact: true }).click();
  await page.locator('dialog').getByText('Koordinasi dengan Kepala Desa Hote').click();
  await page.getByRole('button', { name: 'Tambahkan' }).click();
  assert.equal(await day.locator('[data-row="1"] [data-k=kegiatan]').inputValue(), 'Koordinasi dengan Kepala Desa {desa2}');
  assert.equal(await day.locator('[data-row="1"] [data-k=hasil]').inputValue(), 'Izin di {tempat2}');
  await waitDoc('reports/tp41', (d) => JSON.stringify(d.fields.days).includes('desaLain'));
  await page.reload();
  await page.locator('[data-goto="1"]').click();
  await day.getByText('Di PDF: Koordinasi dengan Kepala Desa Hote').waitFor();
  await page.screenshot({ path: 'tests/out/p41.png' });

  await day.getByRole('button', { name: 'Hapus tempat tugas ke-1' }).click();
  assert.equal(await day.locator('[data-row="1"] [data-k=kegiatan]').inputValue(), 'Koordinasi dengan Kepala Desa {desa1}');
  await day.getByText('Kode {desa2} tidak terisi: hari ini hanya ada 1 tempat tugas.').waitFor();
  assert.equal(await day.locator('[data-day-desa]').inputValue(), 'a2');
});
