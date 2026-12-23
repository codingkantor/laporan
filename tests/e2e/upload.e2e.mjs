import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, newPage, signIn, ownerSet, waitDoc, fakeGateway } from './helpers.mjs';

let env, page;
const calls = [];
const base = (uid, over) => ({ userId: uid, userName: 'Melsi', jenis: 'translok', namaSurvei: 'SKP', namaSurveiManual: false,
  tanggalMulai: '2026-10-26', tanggalSelesai: '2026-10-26', days: [], tempatTugas: [], status: 'selesai', bulan: '2026-10', updatedAt: new Date(), ...over });

before(async () => {
  env = await setup();
  ({ page } = await newPage(env.browser));
  await fakeGateway(page, async (b) => {
    calls.push(b);
    if (b.action === 'uploadPdf') return { driveFileId: 'drive-pdf' };
    if (b.reportId === 'r2') return { ok: false, code: 'FORBIDDEN', message: 'Bukan pemilik laporan' };
    await new Promise((r) => setTimeout(r, 500)); // foto lebih lambat dari PDF: PDF tetap harus menunggu
    return { driveFileId: `drive-${b.photoId}`, folderId: `folder-${b.reportId}` };
  });
  await page.getByText('Masuk Petugas Lapangan').waitFor();
  const uid = await signIn(page, 'melsi@example.com', 'melsi');
  await ownerSet(`users/${uid}`, { fullName: 'Melsi', signature: 'data:image/png;base64,AA', status: 'disetujui' });
  await ownerSet('reports/r1', base(uid, { fotoSections: [{ judul: 'Dokumentasi Kegiatan Pendataan di Desa Leksula',
    groups: [{ judul: 'Sampai di Desa Leksula', photos: [{ id: 'p1', order: 0 }] }] }] }));
  await ownerSet('reports/r2', base(uid, { namaSurvei: 'Laporan Gagal', fotoSections: [] }));
  await page.getByText('Halo, Melsi').waitFor();
});
after(() => env.close());

// Foto dan PDF langsung masuk antrean (seperti addPhoto/queuePdf), dengan ID foto yang sudah ada di laporan.
const queue = (items) => page.evaluate(async (items) => {
  const idb = await import('/js/services/idb.js');
  const c = document.createElement('canvas'); c.width = 8; c.height = 6;
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg'));
  for (const [reportId, id] of items) {
    await idb.putPhoto({ id, reportId, blob, width: 8, height: 6 });
    await idb.enqueue({ id: `photo:${id}`, kind: 'photo', reportId, ref: id });
  }
}, items);
const local = () => page.evaluate(async () => (await (await import('/js/services/idb.js')).photosOf('r1')).map((p) => p.id));

test('photo folder named like the PDF; the PDF waits for its photos and names them in PDF order; copies stay on the phone', async () => {
  await queue([['r1', 'p1']]);
  await page.evaluate(async () => {
    const u = await import('/js/services/uploads.js');
    await u.queuePdf({ id: 'r1', tanggalMulai: '2026-10-26' }, new Blob(['%PDF'], { type: 'application/pdf' }), 'Melsi - Translok - SKP - 26 Okt 2026.pdf');
  });
  await waitDoc('reports/r1', (d) => d.fields.pdfFileId?.stringValue === 'drive-pdf');
  const photo = calls.find((c) => c.action === 'uploadPhoto' && c.reportId === 'r1');
  assert.deepEqual([photo.folderName, photo.tanggal, photo.retry], ['Melsi - Translok - SKP - 26 Okt 2026', '2026-10-26', false]);
  const pdf = calls.find((c) => c.action === 'uploadPdf');
  assert.equal(pdf.folderName, 'Melsi - Translok - SKP - 26 Okt 2026');
  assert.deepEqual(pdf.photos, [{ id: 'drive-p1', name: '01 - Sampai di Desa Leksula' }]);
  const doc = await waitDoc('reports/r1', (d) => d.fields.fotoFolderId);
  assert.equal(doc.fields.fotoFolderId.stringValue, 'folder-r1');

  assert.deepEqual(await local(), ['p1'], 'kept after the PDF is uploaded');
  await page.evaluate(async () => (await import('/js/services/idb.js')).deletePhotosBefore(Date.now() + 1));
  assert.deepEqual(await local(), [], 'removed once its 30 days are over');
});

test('a permanent upload error shows on the report card instead of "Mengunggah" forever', async () => {
  await queue([['r2', 'q1']]);
  await page.evaluate(async () => (await import('/js/services/uploads.js')).runQueue());
  await page.goto('http://127.0.0.1:5050/?emulator#/laporan');
  await page.locator('[data-report="r2"]').getByText('Gagal unggah: Bukan pemilik laporan').waitFor();
  // Jumlah file yang belum terunggah tampil kecil di header, bukan kotak kuning di Beranda.
  await page.goto('http://127.0.0.1:5050/?emulator#/');
  await page.getByText('Halo, Melsi').waitFor();
  const chip = page.locator('[data-net]:visible');
  assert.equal(await chip.getAttribute('title'), '1 file belum terunggah ke Drive');
  assert.match(await chip.textContent(), /1/);
  assert.equal(await page.getByText('file menunggu').count(), 0);
});
