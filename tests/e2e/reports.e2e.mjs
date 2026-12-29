import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setup, newPage, signIn, ownerSet, ownerGet, waitDoc, fakeGateway } from './helpers.mjs';

let env, page;
const calls = [];

const base = (uid, over) => ({
  userId: uid, userName: 'Melsi Solin Syauta', jenis: 'translok', nomorSurat: 'T-1/8109/2026', kegiatan: 'Melakukan Pendataan KSA Tahun 2026',
  namaSurvei: 'KSA', namaSurveiManual: false, pembebanan: 'GG', tempatTugas: [], tanggalMulai: '2026-10-26', tanggalSelesai: '2026-10-26',
  bulan: '2026-10', days: [], fotoSections: [], kotaTtd: 'Namrole', tanggalTtd: '2026-10-26', status: 'draft', ...over,
});

before(async () => {
  env = await setup();
  ({ page } = await newPage(env.browser));
  await fakeGateway(page, (b) => {
    calls.push(b);
    if (b.action === 'getFile') return { base64: Buffer.from('%PDF-1.4 tes').toString('base64'), mimeType: 'application/pdf' };
    if (b.action === 'deleteFiles') return { trashed: b.driveFileIds.length };
    if (b.action === 'uploadPdf' && b.reportId === 'r5') return { driveFileId: b.driveFileId };
    return {};
  });
  await page.getByText('Masuk Petugas Lapangan').waitFor();
  const uid = await signIn(page, 'melsi@example.com', 'melsi');
  await ownerSet(`users/${uid}`, { fullName: 'Melsi Solin Syauta', signature: 'data:image/png;base64,AA', status: 'disetujui' });
  await ownerSet('reports/r1', base(uid, { namaSurvei: 'Laporan Satu', updatedAt: new Date('2026-10-27T01:00:00Z') }));
  await ownerSet('reports/r2', base(uid, { namaSurvei: 'Laporan Dua', status: 'selesai', pdfFileId: 'drive-pdf-2',
    driveFiles: { p1: 'drive-p1' }, updatedAt: new Date('2026-10-27T02:00:00Z') }));
  await ownerSet('reports/r3', base(uid, { namaSurvei: 'Laporan Tiga', updatedAt: new Date('2026-10-27T03:00:00Z') }));
  await ownerSet('reports/other', base('someone-else', { namaSurvei: 'Bukan Milik Saya', updatedAt: new Date() }));
});
after(() => env.close());

const stat = (name) => page.locator(`[data-stat="${name}"]`).textContent();
const gone = async (id) => { for (let i = 0; i < 50 && (await ownerGet(`reports/${id}`)); i++) await new Promise((r) => setTimeout(r, 200)); return !(await ownerGet(`reports/${id}`)); };

test('beranda: statistik dan laporan terbaru milik sendiri', async () => {
  await page.getByText('Halo, Melsi Solin Syauta').waitFor();
  await page.getByText('Laporan Tiga').waitFor();
  assert.deepEqual([await stat('Total'), await stat('Draft'), await stat('Selesai')], ['3', '2', '1']);
  assert.equal(await page.getByText('Bukan Milik Saya').count(), 0);
  assert.equal(await page.locator('[data-report]').first().getAttribute('data-report'), 'r3'); // terbaru di atas
});

test('lihat laporan: pratinjau A4 baca saja', async () => {
  await page.goto('http://127.0.0.1:5050/?emulator#/laporan/r1');
  await page.getByText('LAPORAN KUNJUNGAN').waitFor(); // r1 Translok
  await page.getByRole('heading', { name: 'Laporan Satu' }).waitFor();
});

test('laporan saya: tombol PDF di kartu membuat PDF baru dari data terkini dan mengirimnya ke Drive', async () => {
  await page.goto('http://127.0.0.1:5050/?emulator#/laporan');
  const card = page.locator('[data-report="r2"]');
  await card.waitFor();
  await card.getByRole('button', { name: 'PDF' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tetap buat PDF' }).click()]);
  assert.match(dl.suggestedFilename(), /^Melsi Solin Syauta - Translok - Laporan Dua - .*\.pdf$/);
  const pdf = await readFile(await dl.path());
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
  assert.notEqual(pdf.toString(), '%PDF-1.4 tes', 'bukan PDF lama dari Drive');
  assert.ok(!calls.some((c) => c.action === 'getFile' && c.driveFileId === 'drive-pdf-2'));
  const queued = await page.evaluate(async () => (await (await import('/js/services/idb.js')).allItems()).map((i) => i.id));
  assert.ok(queued.includes('pdf:r2'), 'PDF baru dikirim ke Drive');
});

test('hapus: tanpa file Drive langsung terhapus; dengan file Drive → Trash dulu', async () => {
  const before = calls.length;
  await page.locator('[data-report="r3"]').getByRole('button', { name: 'Hapus' }).click();
  await page.locator('dialog').getByRole('button', { name: 'Hapus' }).click();
  await page.locator('[data-report="r3"]').waitFor({ state: 'detached' });
  assert.ok(await gone('r3'));
  assert.equal(calls.length, before, 'tidak memanggil Apps Script');

  await page.locator('[data-report="r2"]').getByRole('button', { name: 'Hapus' }).click();
  await page.locator('dialog').getByRole('button', { name: 'Hapus' }).click();
  await page.locator('[data-report="r2"]').waitFor({ state: 'detached' });
  assert.ok(await gone('r2'));
  const del = calls.find((c) => c.action === 'deleteFiles');
  assert.deepEqual([del.reportId, [...del.driveFileIds].sort()], ['r2', ['drive-p1', 'drive-pdf-2']]);
});

test('kartu: judul bertahun, unduh PDF di pojok kanan atas, Salin dan Kirim di baris bawah', async () => {
  await page.goto('http://127.0.0.1:5050/?emulator#/laporan');
  const card = page.locator('[data-report="r1"]');
  await card.getByRole('heading', { name: 'Laporan Satu Tahun 2026' }).waitFor();
  await ownerSet('reports/r4', base(await page.evaluate(() => import('/js/firebase.js').then((m) => m.auth.currentUser.uid)),
    { namaSurvei: 'Laporan Empat', status: 'selesai', pdfFileId: 'drive-pdf-4', updatedAt: new Date() }));
  const done = page.locator('[data-report="r4"]');
  await done.waitFor();
  const top = await done.locator('.chip-done').first().boundingBox();
  const pdf = await done.getByRole('button', { name: 'Unduh PDF' }).boundingBox();
  assert.ok(Math.abs(pdf.y - top.y) < 20, 'PDF sejajar chip status');
  assert.ok(pdf.x > top.x + 200, 'PDF di kanan');

  await card.getByRole('button', { name: 'Kirim' }).click();
  await page.getByText('Belum ada petugas lain yang terdaftar.').waitFor();

  await card.getByRole('button', { name: 'Salin' }).click();
  await page.getByText('Isi Otomatis dari Surat Tugas').waitFor();
  assert.equal(await page.locator('[data-field=kegiatan]').inputValue(), 'Melakukan Pendataan KSA Tahun 2026');
  assert.equal(await page.locator('[data-field=nomorSurat]').inputValue(), '');
});

test('laporan selesai yang diedit: Perbarui PDF di kartu dan editor menimpa file di Drive tanpa mengunduh', async () => {
  const uid = await page.evaluate(() => import('/js/firebase.js').then((m) => m.auth.currentUser.uid));
  await ownerSet('reports/r5', base(uid, { namaSurvei: 'Laporan Lima', pdfFileId: 'drive-pdf-5', updatedAt: new Date() }));
  let unduhan = 0;
  page.on('download', () => { unduhan++; });
  const kirim = () => calls.filter((c) => c.action === 'uploadPdf' && c.reportId === 'r5');
  const status = (s) => waitDoc('reports/r5', (d) => d.fields.status.stringValue === s);
  const terkirim = async (n) => { for (let i = 0; i < 50 && kirim().length < n; i++) await page.waitForTimeout(200); assert.equal(kirim().length, n); };

  await page.goto('http://127.0.0.1:5050/?emulator#/laporan');
  const card = page.locator('[data-report="r5"]');
  await card.getByText('PDF perlu diperbarui').waitFor();
  await page.setViewportSize({ width: 360, height: 800 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'kartu muat di layar HP');
  await card.screenshot({ path: 'tests/out/p49kartu.png' });
  await card.getByRole('button', { name: 'Perbarui PDF' }).click();
  await page.getByRole('button', { name: 'Tetap buat PDF' }).click();
  await status('selesai');
  await card.getByText('PDF perlu diperbarui').waitFor({ state: 'detached' });
  await terkirim(1);
  assert.equal(kirim()[0].driveFileId, 'drive-pdf-5', 'menimpa file yang sama');

  // Editor: dari kolom yang baru diubah langsung menekan tombol; ketukannya tidak boleh hilang.
  await page.goto('http://127.0.0.1:5050/?emulator#/laporan/r5/edit');
  await page.locator('[data-goto="3"]').click();
  await page.locator('[data-ttd=kotaTtd]').fill('Leksula');
  await page.locator('[data-ttd=kotaTtd]').blur();
  await page.locator('[data-pdf-state]').getByText('PDF perlu diperbarui').waitFor();
  await status('draft');
  await page.screenshot({ path: 'tests/out/p49editor.png' });
  await page.locator('[data-ttd=kotaTtd]').fill('Namrole');
  await page.getByRole('button', { name: 'Perbarui PDF' }).click();
  await page.getByRole('button', { name: 'Tetap buat PDF' }).click();
  await page.locator('[data-pdf-state]').getByText('PDF tersimpan di Drive').waitFor();
  await status('selesai');
  await terkirim(2);
  assert.equal(unduhan, 0, 'tidak mengunduh ke perangkat');
});
