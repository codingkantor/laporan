import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, newPage, signIn, ownerSet, waitDoc, fakeGateway } from './helpers.mjs';

const SURAT = `SURAT TUGAS
NOMOR : T-159B/81093/VS.330/2026
Nama : Marvel Jisen Solissa
Tujuan/Tugas : Melakukan Pendataan KSA Bulan Oktober Tahun
2026 di Desa Mngeswaen Kecamatan Fena Fafan
Waktu Pelaksanaan 26 Oktober 2026 s.d. 26 Oktober 2026
Pembebanan GG 8130 BMA 007 005 A 524113`;

let env, page, reportId;
before(async () => {
  env = await setup();
  await ownerSet('desa/8109030007', { nama: 'Oki Lama', kecamatan: 'Namrole', kodeKecamatan: '030', aktif: true });
  await ownerSet('desa/8109041001', { nama: 'Hote', kecamatan: 'Waesama', kodeKecamatan: '041', aktif: true });
  await ownerSet('desa/8109021003', { nama: 'Mngeswaen', kecamatan: 'Fena Fafan', kodeKecamatan: '021', aktif: true });
  await ownerSet('activityTemplates/t1', { kegiatan: 'Koordinasi dengan Kepala Desa {desa}', hasil: 'Melapor kegiatan {survei}.', urutan: 1, aktif: true });
  ({ page } = await newPage(env.browser));
  await page.getByText('Masuk Petugas Lapangan').waitFor();
  const uid = await signIn(page, 'melsi@example.com', 'melsi');
  await ownerSet(`users/${uid}`, { fullName: 'Melsi Solin Syauta', signature: 'data:image/png;base64,AA', status: 'disetujui' });
  await page.getByText('Halo, Melsi Solin Syauta').waitFor();
});
after(() => env.close());

const idFromUrl = () => page.url().match(/laporan\/([^/]+)\/edit/)[1];

test('identitas: fields, desa picker, date range → 10 day cards, autosaved', async () => {
  await page.goto('http://127.0.0.1:5050/?emulator#/laporan/baru');
  await page.getByText('Isi Otomatis dari Surat Tugas').waitFor();
  reportId = idFromUrl();
  await page.locator('[data-field=nomorSurat]').fill('T-112/8109/VS.330/2026');
  await page.locator('[data-field=kegiatan]').fill('Melakukan Pendataan Survei Kesejahteraan Tahun 2026');
  assert.equal(await page.locator('[data-field=namaSurvei]').inputValue(), 'Survei Kesejahteraan Tahun 2026');
  for (const q of ['hot', 'oki']) {
    await page.locator('[data-desa-search]').fill(q);
    await page.locator('[data-add-desa]').first().click();
  }
  await page.getByText('Desa Hote Kecamatan Waesama dan Desa Oki Lama Kecamatan Namrole').waitFor();
  await page.locator('[data-date=mulai]').fill('2026-09-07');
  await page.locator('[data-date=selesai]').fill('2026-09-16');
  await page.getByText('7 s.d 16 September 2026').waitFor();
  await page.getByRole('button', { name: /Lanjut: Kegiatan/ }).click();
  await page.getByText('Senin, 07 September 2026').waitFor();
  assert.equal(await page.locator('[data-day]').count(), 10);

  const doc = await waitDoc(`reports/${reportId}`, (d) => d.fields.days?.arrayValue?.values?.length === 10);
  assert.equal(doc.fields.jenis.stringValue, 'perjadin');
  assert.equal(doc.fields.bulan.stringValue, '2026-09');
  assert.ok(doc.fields.createdAt.timestampValue, 'createdAt kept after editor saves');

  await page.reload();
  await page.getByText('Isi Otomatis dari Surat Tugas').waitFor();
  assert.equal(await page.locator('[data-field=nomorSurat]').inputValue(), 'T-112/8109/VS.330/2026');
});

test('template keeps {desa} and shows it filled; shortening range asks before dropping a filled day', async () => {
  await page.getByRole('button', { name: /Lanjut: Kegiatan/ }).click();
  const day1 = page.locator('[data-day="0"]');
  await day1.getByRole('button', { name: 'Dari Template' }).click();
  await page.getByText('Koordinasi dengan Kepala Desa Hote').click();
  await page.getByRole('button', { name: 'Tambahkan' }).click();
  // Kode tetap di isian (ikut tempat hari itu bila diganti); hasil isinya tampil di bawahnya.
  assert.equal(await day1.locator('[data-k=kegiatan]').inputValue(), 'Koordinasi dengan Kepala Desa {desa}');
  await day1.getByText('Di PDF: Koordinasi dengan Kepala Desa Hote').waitFor();
  await day1.getByText('Di PDF: Melapor kegiatan Survei Kesejahteraan Tahun 2026.').waitFor();
  assert.equal(await day1.locator('[data-k=jamMulai]').inputValue(), '08:00');

  const day10 = page.locator('[data-day="9"]');
  await day10.getByRole('button', { name: 'Tambah Baris' }).click();
  await day10.locator('[data-k=kegiatan]').fill('Kembali ke Namrole');

  await page.locator('[data-goto="0"]').click();
  await page.locator('[data-date=selesai]').fill('2026-09-09');
  await page.getByText('Rabu, 16 September 2026').waitFor();
  await page.getByRole('button', { name: 'Batal' }).click();
  await page.waitForFunction(() => document.querySelector('[data-date=selesai]').value === '2026-09-16');

  await page.locator('[data-date=selesai]').fill('2026-09-09');
  await page.getByRole('button', { name: 'Ya, hapus' }).click();
  await page.getByText('7 s.d 9 September 2026').waitFor();
  await page.locator('[data-goto="1"]').click();
  assert.equal(await page.locator('[data-day]').count(), 3);
  assert.equal(await page.locator('[data-day="0"] [data-k=kegiatan]').inputValue(), 'Koordinasi dengan Kepala Desa {desa}');
});

test('surat tugas read later (offline queue) fills only empty fields', async () => {
  await page.goto('http://127.0.0.1:5050/?emulator#/laporan/baru');
  await page.getByText('Isi Otomatis dari Surat Tugas').waitFor();
  const id = idFromUrl();
  await page.locator('[data-field=pembebanan]').fill('DIISI MANUAL');
  await page.evaluate(async ([rid, text]) => {
    const idb = await import('/js/services/idb.js');
    await idb.putResult({ id: rid, text });
    window.dispatchEvent(new CustomEvent('lj-ocr', { detail: { reportId: rid } }));
  }, [id, SURAT]);
  await page.getByText('Desa Mngeswaen (Fena Fafan)').waitFor();
  assert.equal(await page.locator('[data-field=nomorSurat]').inputValue(), 'T-159B/81093/VS.330/2026');
  assert.equal(await page.locator('[data-field=kegiatan]').inputValue(), 'Melakukan Pendataan KSA Bulan Oktober Tahun 2026');
  assert.equal(await page.locator('[data-field=pembebanan]').inputValue(), 'DIISI MANUAL');
  assert.equal(await page.locator('[data-jenis=translok]').getAttribute('aria-checked'), 'true');
  assert.equal(await page.locator('[data-date=mulai]').inputValue(), '2026-10-26');
});

test('online OCR: review dialog marks unread fields, "Pakai" fills the form', async () => {
  const { page: p2 } = await newPage(env.browser);
  let action;
  await fakeGateway(p2, (b) => { action = b.action; return { text: SURAT.replace(/Pembebanan.*/, '') }; });
  await p2.getByText('Masuk Petugas Lapangan').waitFor();
  await signIn(p2, 'melsi@example.com', 'melsi');
  await p2.getByText('Halo, Melsi Solin Syauta').waitFor();
  await p2.goto('http://127.0.0.1:5050/?emulator#/laporan/baru');
  await p2.getByText('Isi Otomatis dari Surat Tugas').waitFor();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await p2.locator('[data-ocr-file]').setInputFiles({ name: 'surat.png', mimeType: 'image/png', buffer: png });
  const dlg = p2.locator('dialog');
  await dlg.getByText('Hasil Baca Surat Tugas').waitFor();
  assert.equal(action, 'ocr');
  assert.equal(await dlg.locator('input[name=desa]').isChecked(), true);
  assert.equal(await dlg.getByText('tidak terbaca').count(), 1); // hanya Pembebanan
  await dlg.locator('input[name=nomor]').fill('T-159C/81093/VS.330/2026');
  await dlg.getByRole('button', { name: 'Pakai' }).click();
  await p2.getByText('Surat Tugas terbaca — silakan periksa kembali sebelum lanjut.').waitFor();
  assert.equal(await p2.locator('[data-field=nomorSurat]').inputValue(), 'T-159C/81093/VS.330/2026');
  assert.equal(await p2.locator('[data-field=namaSurvei]').inputValue(), 'KSA Bulan Oktober Tahun 2026');
  await p2.getByText('Desa Mngeswaen (Fena Fafan)').waitFor();
  assert.equal(await p2.locator('[data-date=mulai]').inputValue(), '2026-10-26');
});

test('jam mulai follows previous jam selesai; changing it later offers to shift', async () => {
  await page.goto(`http://127.0.0.1:5050/?emulator#/laporan/${reportId}/edit`);
  await page.getByText('Isi Otomatis dari Surat Tugas').waitFor();
  await page.locator('[data-goto="1"]').click();
  const day = page.locator('[data-day="1"]');
  await day.getByRole('button', { name: 'Tambah Baris' }).click();
  await day.getByRole('button', { name: 'Tambah Baris' }).click();
  const row = (j, k) => day.locator(`[data-row="${j}"] [data-k=${k}]`);
  await row(1, 'jamMulai').fill('');
  await row(0, 'jamSelesai').fill('09:28');
  await row(0, 'jamSelesai').blur();
  assert.equal(await row(1, 'jamMulai').inputValue(), '09:28');

  await row(1, 'jamSelesai').fill('10:00');
  await row(1, 'jamSelesai').blur();
  await row(0, 'jamSelesai').fill('09:45');
  await row(0, 'jamSelesai').blur();
  const dlg = page.locator('dialog');
  await dlg.getByText('Jam selesai kegiatan 1 berubah 09:28 → 09:45').waitFor();
  await dlg.getByRole('button', { name: 'Geser (+17 menit)' }).click();
  await page.waitForFunction(() => document.querySelector('[data-day="1"] [data-row="1"] [data-k=jamSelesai]')?.value === '10:17');
  assert.equal(await row(1, 'jamMulai').inputValue(), '09:45');

  await row(0, 'jamSelesai').fill('09:50');
  await row(0, 'jamSelesai').blur();
  await dlg.getByRole('button', { name: 'Tidak' }).click();
  assert.equal(await row(1, 'jamMulai').inputValue(), '09:45');
});
