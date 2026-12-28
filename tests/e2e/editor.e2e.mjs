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
  assert.equal(await day1.locator('[data-kode-warn]:visible').count(), 0);
  // Kode salah ketik: peringatan merah dengan saran, hilang setelah dibetulkan.
  const keg = day1.locator('[data-k=kegiatan]');
  await keg.fill('Perjalanan dari Desa {desaSebelumya} ke Desa {desa}');
  await day1.getByText('Kode {desaSebelumya} tidak dikenal. Maksud Anda {desaSebelumnya}?').waitFor();
  await keg.fill('Koordinasi dengan Kepala Desa {desa}');
  await day1.locator('[data-kode-warn]:visible').waitFor({ state: 'detached' });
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
  await p2.getByRole('button', { name: 'Foto Surat Tugas' }).click();
  await p2.locator('dialog [data-pick-gallery]').setInputFiles({ name: 'surat.png', mimeType: 'image/png', buffer: png });
  const dlg = p2.locator('dialog');
  await dlg.getByText('Hasil Baca Surat Tugas').waitFor();
  assert.equal(action, 'ocr');
  assert.equal(await dlg.locator('input[name=desa]').isChecked(), true);
  assert.equal(await dlg.getByText('tidak terbaca').count(), 1); // hanya Pembebanan
  await dlg.locator('input[name=nomor]').fill('T-159C/81093/VS.330/2026');
  assert.equal(await dlg.locator('input[name=atasNama]').inputValue(), 'Marvel Jisen Solissa'); // nama di surat
  await dlg.getByRole('button', { name: 'Pakai' }).click();
  // Nama orang lain: konfirmasi dulu. Batal: isi surat tetap dipakai, nama laporan tidak berubah.
  await dlg.getByText('Laporan ini akan dibuat atas nama Marvel Jisen Solissa.', { exact: false }).waitFor();
  await dlg.getByRole('button', { name: 'Batal' }).click();
  await p2.getByText('Surat Tugas terbaca — silakan periksa kembali sebelum lanjut.').waitFor();
  assert.equal(await p2.locator('[data-atas-nama]').inputValue(), 'Melsi Solin Syauta');
  assert.equal(await p2.locator('[data-field=nomorSurat]').inputValue(), 'T-159C/81093/VS.330/2026');
  assert.equal(await p2.locator('[data-field=namaSurvei]').inputValue(), 'KSA Bulan Oktober Tahun 2026');
  await p2.getByText('Desa Mngeswaen (Fena Fafan)').waitFor();
  assert.equal(await p2.locator('[data-date=mulai]').inputValue(), '2026-10-26');
});

test('tanggal diketik angka demi angka; klik Lanjut, Tab, dan tanggal keliru', async () => {
  const { page: p, ctx } = await newPage(env.browser);
  await p.getByText('Masuk Petugas Lapangan').waitFor();
  await signIn(p, 'melsi@example.com', 'melsi');
  await p.getByText('Halo, Melsi Solin Syauta').waitFor();
  await p.goto('http://127.0.0.1:5050/?emulator#/laporan/baru');
  const mulai = p.locator('[data-date=mulai]'), selesai = p.locator('[data-date=selesai]');
  await p.waitForURL(/edit/);
  await mulai.waitFor();
  await p.waitForTimeout(1000); // gambar ulang setelah laporan baru sampai di server
  const ketik = async (loc, angka) => { await loc.focus(); await p.keyboard.type(angka, { delay: 30 }); };

  // Hari = bulan, agar tidak bergantung urutan hari/bulan di komputer penguji.
  await ketik(mulai, '08082026');
  assert.equal(await mulai.inputValue(), '2026-08-08');
  await p.getByRole('button', { name: /Lanjut/ }).click(); // satu klik cukup walau tanggal belum diterapkan
  await p.getByText('1 hari otomatis terbentuk').waitFor();
  await p.locator('[data-day]').getByRole('button', { name: 'Tambah Baris' }).click();
  await p.locator('[data-row="0"] [data-k=kegiatan]').first().fill('Pendataan');
  await p.locator('[data-goto="0"]').click();

  // Tahun keliru ditolak, tanpa menawarkan hapus kegiatan.
  await ketik(mulai, '08080026');
  await p.keyboard.press('Enter');
  await p.getByText('Tahun harus antara 2000 dan 2100').waitFor();
  assert.equal(await mulai.inputValue(), '2026-08-08');
  assert.equal(await p.locator('dialog[open]').count(), 0);

  // Konfirmasi hapus muncul sekali, untuk tanggal akhir yang diketik.
  await ketik(mulai, '09');
  await p.waitForTimeout(200);
  assert.equal(await p.locator('dialog[open]').count(), 0);
  await p.keyboard.press('Enter');
  await p.locator('dialog[open]').getByRole('button', { name: 'Batal' }).click();
  assert.equal(await mulai.inputValue(), '2026-08-08');

  // Perjalanan dinas: klik ke kolom lain menerapkan tanggal dan fokus tetap di kolom tujuan.
  await p.locator('[data-jenis=perjadin]').click();
  await ketik(selesai, '09092026');
  await p.locator('[data-field=nomorSurat]').click();
  await p.getByText(/8 Agustus.*9 September 2026/).first().waitFor();
  await p.waitForFunction(() => document.activeElement?.dataset.field === 'nomorSurat');
  await ketik(selesai, '09092029');
  await p.keyboard.press('Enter');
  await p.getByText('Rentang tugas lebih dari 1 tahun').waitFor();
  assert.equal(await selesai.inputValue(), '2026-09-09');

  // Meninggalkan editor tepat sesudah mengetik: halaman tujuan tidak tertimpa editor.
  await ketik(selesai, '10102026');
  await p.locator('a[href="#/"]').first().click();
  await p.getByText('Halo, Melsi Solin Syauta').waitFor();
  await p.waitForTimeout(500);
  assert.equal(await p.locator('[data-editor]').count(), 0);
  await ctx.close();
});

const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
// Tempel gambar seperti Ctrl+V: event paste berisi file, dikirim ke elemen yang sedang fokus.
const pasteImage = (pg) => pg.evaluate((b64) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const dt = new DataTransfer();
  dt.items.add(new File([bytes], 'tempel.png', { type: 'image/png' }));
  (document.activeElement || document.body).dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, PNG_B64);

test('sumber foto: Ctrl+V di Foto Surat Tugas, link Google Drive dan tombol Tempel di Foto Kegiatan', async () => {
  await ownerSet('photoCategories/c1', { judul: 'Sampai di Desa {desa}', urutan: 1, aktif: true });
  const { page: p3, ctx } = await newPage(env.browser);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:5050' });
  const calls = [];
  let putus = 0;
  await fakeGateway(p3, (b) => {
    calls.push(b.action === 'fetchImage' ? `fetchImage ${b.url}` : b.action);
    if (b.action === 'ocr') return { text: SURAT };
    if (b.action === 'fetchImage' && b.url.endsWith('/foto4') && !putus++) return { ok: false, code: 'INTERNAL', message: 'putus' };
    if (b.action === 'fetchImage') return { base64: PNG_B64, mimeType: 'image/png' };
    if (b.action === 'listFolder') return { photos: Array.from({ length: 12 }, (_, i) => ({ name: `Foto ${i + 1}.jpg`, thumb: `data:image/png;base64,${PNG_B64}`, url: `https://drive.google.com/file/d/foto${i + 1}` })) };
    return { driveFileId: `d${calls.length}` };
  });
  await p3.getByText('Masuk Petugas Lapangan').waitFor();
  await signIn(p3, 'melsi@example.com', 'melsi');
  await p3.getByText('Halo, Melsi Solin Syauta').waitFor();
  await p3.goto('http://127.0.0.1:5050/?emulator#/laporan/baru');
  await p3.getByText('Isi Otomatis dari Surat Tugas').waitFor();

  // Ctrl+V di luar tempat foto surat tugas tidak melakukan apa-apa.
  await pasteImage(p3);
  await p3.waitForTimeout(300);
  assert.equal(calls.includes('ocr'), false);

  await p3.getByRole('button', { name: 'Foto Surat Tugas' }).click();
  const picker = p3.locator('dialog[data-picker]');
  for (const name of ['Ambil Foto', 'Galeri', 'Tempel']) await picker.getByText(name, { exact: true }).waitFor();
  await pasteImage(p3);
  await p3.locator('dialog').getByText('Hasil Baca Surat Tugas').waitFor();
  assert.ok(calls.includes('ocr'));
  await p3.locator('dialog').getByRole('button', { name: 'Pakai' }).click();
  await p3.locator('dialog').getByRole('button', { name: 'Batal' }).click(); // nama di surat orang lain: tetap atas nama sendiri
  await p3.getByText('Desa Mngeswaen (Fena Fafan)').waitFor();

  await p3.locator('[data-goto="2"]').click();
  await p3.getByText('Sampai di Desa Mngeswaen').waitFor();
  await p3.locator('[data-add-photo]').first().click();
  await picker.locator('[data-pick-url]').fill('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view?usp=sharing');
  await picker.getByRole('button', { name: 'Ambil', exact: true }).click();
  await p3.locator('[data-photo]').first().waitFor();
  assert.ok(calls.includes('fetchImage https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view?usp=sharing'));

  await p3.evaluate(async (b64) => {
    const blob = new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' });
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  }, PNG_B64);
  await p3.locator('[data-add-photo]').first().click();
  await picker.getByRole('button', { name: 'Tempel', exact: true }).click();
  await p3.locator('[data-photo]').nth(1).waitFor();

  // Tanpa menu terbuka, Ctrl+V tidak menambah foto.
  await pasteImage(p3);
  await p3.waitForTimeout(300);
  assert.equal(await p3.locator('[data-photo]').count(), 2);

  // Link folder: pilih dulu, dibatasi sisa tempat di grup (10 - 2), dan yang sudah terunduh tidak diulang saat gagal.
  await p3.locator('[data-add-photo]').first().click();
  await picker.locator('[data-pick-url]').fill('https://drive.google.com/drive/folders/1WxYzAbCdEfGhIjKlMnOpQrStUvWx_-01');
  await picker.getByRole('button', { name: 'Ambil', exact: true }).click();
  const take = picker.getByRole('button', { name: 'Ambil foto terpilih' });
  await take.waitFor();
  assert.equal(await take.isDisabled(), true);
  for (let i = 1; i <= 8; i++) await picker.getByAltText(`Foto ${i}.jpg`).click();
  await picker.getByAltText('Foto 9.jpg').click();
  await picker.getByText('Maksimal 8 foto lagi di grup ini.').waitFor();
  assert.equal(await picker.locator('[data-pick-folder] input:checked').count(), 8);
  for (let i = 5; i <= 8; i++) await picker.getByAltText(`Foto ${i}.jpg`).click();
  await p3.screenshot({ path: 'tests/out/p43.png' });
  await take.click();
  await picker.locator('[data-pick-note].text-light-error').waitFor();
  await take.click();
  await p3.locator('[data-photo]').nth(5).waitFor();
  assert.equal(await p3.locator('[data-photo]').count(), 6);
  assert.deepEqual(calls.filter((c) => /foto\d+$/.test(c)).map((c) => c.match(/foto\d+$/)[0]), ['foto1', 'foto2', 'foto3', 'foto4', 'foto4']);
  await ctx.close();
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
