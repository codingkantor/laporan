import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, newPage } from './helpers.mjs';

let env;
before(async () => { env = await setup(); });
after(() => env.close());

test('compressImage: 4000x3000 photo → max 1600px JPEG, portrait kept', async () => {
  const { page } = await newPage(env.browser);
  await page.getByText('Masuk Petugas Lapangan').waitFor();
  const r = await page.evaluate(async () => {
    const { compressImage } = await import('/js/services/images.js');
    const make = async (w, h) => {
      const c = new OffscreenCanvas(w, h);
      const g = c.getContext('2d');
      for (let i = 0; i < 200; i++) { g.fillStyle = `hsl(${i * 7},70%,50%)`; g.fillRect(Math.random() * w, Math.random() * h, 300, 300); }
      return new File([await c.convertToBlob({ type: 'image/png' })], 'foto.png', { type: 'image/png' });
    };
    const land = await compressImage(await make(4000, 3000));
    const port = await compressImage(await make(1200, 2000));
    let err = '';
    try { await compressImage(new File(['x'], 'a.txt', { type: 'text/plain' })); } catch (e) { err = e.message; }
    return { land: [land.width, land.height, land.blob.type, land.blob.size], port: [port.width, port.height], err };
  });
  assert.deepEqual(r.land.slice(0, 3), [1600, 1200, 'image/jpeg']);
  assert.ok(r.land[3] < 800 * 1024, `size ${r.land[3]}`);
  assert.deepEqual(r.port, [960, 1600]);
  assert.equal(r.err, 'File bukan foto');
});

test('queue items survive page reload', async () => {
  const { page } = await newPage(env.browser);
  await page.getByText('Masuk Petugas Lapangan').waitFor();
  await page.evaluate(async () => {
    const idb = await import('/js/services/idb.js');
    await idb.putPhoto({ id: 'p1', reportId: 'r1', blob: new Blob(['x']), width: 1, height: 1 });
    await idb.enqueue({ id: 'photo:p1', kind: 'photo', reportId: 'r1', ref: 'p1' });
  });
  await page.reload();
  const items = await page.evaluate(async () => {
    const idb = await import('/js/services/idb.js');
    return { q: (await idb.allItems()).map((i) => i.id), photos: (await idb.photosOf('r1')).map((p) => p.id) };
  });
  assert.deepEqual(items, { q: ['photo:p1'], photos: ['p1'] });
});
