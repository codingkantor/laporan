import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setup, newPage, signIn, ownerSet, waitDoc } from './helpers.mjs';

const HOTE = { desaId: '8109041001', desa: 'Hote', kecamatan: 'Waesama' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const status = (d) => d.fields.status.stringValue;

let env, page;
const queue = () => page.evaluate(async () => (await (await import('/js/services/idb.js')).allItems()).map((i) => i.id));

before(async () => {
  env = await setup();
  await ownerSet('photoCategories/c1', { judul: 'Sampai di Desa {desa}', urutan: 1, aktif: true });
  await ownerSet('photoCategories/c2', { judul: 'Kegiatan Pendataan di Desa {desa}', urutan: 2, aktif: true });
  ({ page } = await newPage(env.browser));
  await page.getByText('Masuk Petugas Lapangan').waitFor();
  const uid = await signIn(page, 'melsi@example.com', 'melsi');
  await ownerSet(`users/${uid}`, { fullName: 'Melsi Solin Syauta', signature: 'data:image/png;base64,AA', status: 'disetujui' });
  await ownerSet('reports/r1', {
    userId: uid, userName: 'Melsi Solin Syauta', jenis: 'perjadin', nomorSurat: 'T-112/8109/VS.330/2026',
    kegiatan: 'Melakukan Pendataan Survei Kesejahteraan Tahun 2026', namaSurvei: 'Survei Kesejahteraan', namaSurveiManual: false,
    pembebanan: 'GG 8130 BMA 005 052 A 524113', tempatTugas: [HOTE],
    tanggalMulai: '2026-09-07', tanggalSelesai: '2026-09-08', bulan: '2026-09',
    days: [{ date: '2026-09-07', desaId: HOTE.desaId, rows: [{ jamMulai: '08:00', jamSelesai: '09:00', kegiatan: 'Koordinasi dengan Kepala Desa Hote', hasil: 'Izin diberikan' }] },
      { date: '2026-09-08', desaId: HOTE.desaId, rows: [] }],
    fotoSections: [], kotaTtd: 'Namrole', tanggalTtd: '2026-09-08', status: 'draft',
  });
  await page.getByText('Halo, Melsi Solin Syauta').waitFor();
});
after(() => env.close());

test('foto: sections from categories, photos queued for upload and saved in report', async () => {
  await page.goto('http://127.0.0.1:5050/?emulator#/laporan/r1/edit');
  await page.locator('[data-goto="2"]').click();
  await page.getByRole('heading', { name: 'Dokumentasi Kegiatan Pendataan di Desa Hote' }).waitFor();
  await page.getByText('Sampai di Desa Hote').waitFor();
  await page.locator('[data-add-photo]').first().click();
  await page.locator('dialog [data-pick-gallery]').setInputFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: PNG }, { name: 'b.png', mimeType: 'image/png', buffer: PNG }]);
  await page.locator('[data-photo]').nth(1).waitFor();
  assert.equal(await page.locator('[data-badge]', { hasText: 'Antre' }).count(), 2);
  assert.equal((await queue()).filter((id) => id.startsWith('photo:')).length, 2);
  await waitDoc('reports/r1', (d) => d.fields.fotoSections?.arrayValue?.values?.[0]
    ?.mapValue.fields.groups.arrayValue.values[0].mapValue.fields.photos.arrayValue.values?.length === 2);

  await page.getByRole('button', { name: /Bagian Tambahan/ }).click();
  await page.locator('dialog input[name=judul]').fill('Dokumentasi Transport perjalanan dari Desa Hote ke Namrole');
  await page.locator('dialog').getByRole('button', { name: 'Tambah', exact: true }).click();
  await page.getByRole('heading', { name: 'Dokumentasi Transport perjalanan dari Desa Hote ke Namrole' }).waitFor();
});

test('Unduh & Simpan PDF: warns, downloads with Drive file name, marks selesai, queues upload; edit → draft', async () => {
  await page.getByText('Hari Selasa, 08 September 2026 belum berisi kegiatan').waitFor();
  await page.getByRole('button', { name: /Unduh & Simpan PDF/ }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Tetap buat PDF' }).click(),
  ]);
  assert.equal(download.suggestedFilename(), 'Melsi Solin Syauta - Perjalanan Dinas - Survei Kesejahteraan - 07-08 Sep 2026.pdf');
  assert.equal((await readFile(await download.path())).subarray(0, 4).toString(), '%PDF');
  await page.getByText('PDF menunggu diunggah').waitFor();
  await waitDoc('reports/r1', (d) => status(d) === 'selesai');
  assert.ok((await queue()).includes('pdf:r1'));

  // Membuka ulang layar foto/PDF tanpa mengubah apa pun tidak mengembalikan laporan ke draft.
  await page.reload();
  await page.locator('[data-goto="2"]').click();
  await page.locator('[data-photo]').nth(1).waitFor();
  await page.waitForTimeout(2500);
  assert.equal(status(await waitDoc('reports/r1')), 'selesai');

  await page.locator('[data-ttd=kotaTtd]').fill('Leksula');
  await page.locator('[data-ttd=kotaTtd]').blur();
  await waitDoc('reports/r1', (d) => status(d) === 'draft' && d.fields.kotaTtd.stringValue === 'Leksula');
});

test('hapus foto removes it from the report and the upload queue', async () => {
  await page.locator('[data-pdel]').first().click();
  await page.locator('dialog').getByRole('button', { name: 'Hapus', exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('[data-photo]').length === 1);
  assert.equal((await queue()).filter((id) => id.startsWith('photo:')).length, 1);
});
