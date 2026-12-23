import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, newPage, signIn, ownerSet, waitDoc, fakeGateway } from './helpers.mjs';

let env, page;
before(async () => {
  env = await setup();
  ({ page } = await newPage(env.browser));
  let n = 0;
  await fakeGateway(page, (b) => ({ driveFileId: b.action === 'uploadPdf' ? 'drive-pdf' : `drive-${++n}` }));
  await page.getByText('Masuk Petugas Lapangan').waitFor();
  const uid = await signIn(page, 'melsi@example.com', 'melsi');
  await ownerSet(`users/${uid}`, { fullName: 'Melsi', signature: 'data:image/png;base64,AA', status: 'disetujui' });
  await ownerSet('reports/r1', { userId: uid, userName: 'Melsi', jenis: 'translok', tanggalMulai: '2026-10-26', tanggalSelesai: '2026-10-26',
    days: [], fotoSections: [], tempatTugas: [], status: 'selesai', bulan: '2026-10' });
  await page.getByText('Halo, Melsi').waitFor();
});
after(() => env.close());

const local = () => page.evaluate(async () => (await (await import('/js/services/idb.js')).photosOf('r1')).map((p) => p.id));

test('after the PDF reaches Drive, uploaded photo copies are removed from the phone', async () => {
  await page.evaluate(async () => {
    const u = await import('/js/services/uploads.js');
    const c = document.createElement('canvas'); c.width = 8; c.height = 6;
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    await u.addPhoto('r1', new File([blob], 'a.png', { type: 'image/png' }));
  });
  await waitDoc('reports/r1', (d) => d.fields.driveFiles?.mapValue?.fields);
  assert.equal((await local()).length, 1, 'kept until the PDF is uploaded');
  await page.evaluate(async () => {
    const u = await import('/js/services/uploads.js');
    await u.queuePdf({ id: 'r1', tanggalMulai: '2026-10-26' }, new Blob(['%PDF'], { type: 'application/pdf' }), 'a.pdf');
  });
  await waitDoc('reports/r1', (d) => d.fields.pdfFileId?.stringValue === 'drive-pdf');
  for (let i = 0; i < 50 && (await local()).length; i++) await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(await local(), []);
});
