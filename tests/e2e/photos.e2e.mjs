import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, newPage } from './helpers.mjs';

let env;
before(async () => { env = await setup(); });
after(() => env.close());

test('compressImage: 4000x3000 photo → max 1280px JPEG, portrait kept', async () => {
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
  assert.deepEqual(r.land.slice(0, 3), [1280, 960, 'image/jpeg']);
  assert.ok(r.land[3] < 800 * 1024, `size ${r.land[3]}`);
  assert.deepEqual(r.port, [768, 1280]);
  assert.equal(r.err, 'File bukan foto');
});

test('compressImage: foto penuh detail tetap ≤ 200 KB', async () => {
  const { page } = await newPage(env.browser);
  await page.getByText('Masuk Petugas Lapangan').waitFor();
  const r = await page.evaluate(async () => {
    const { compressImage } = await import('/js/services/images.js');
    const c = new OffscreenCanvas(4000, 3000), g = c.getContext('2d');
    for (let k = 0; k < 40000; k++) { g.fillStyle = `hsl(${k * 37 % 360},${40 + k % 50}%,${30 + k % 40}%)`; g.fillRect(Math.random() * 4000, Math.random() * 3000, 6 + k % 30, 6 + k % 25); }
    const out = await compressImage(new File([await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })], 'f.jpg', { type: 'image/jpeg' }));
    return [out.blob.size, out.width, out.height];
  });
  assert.ok(r[0] <= 200 * 1024, `ukuran ${Math.round(r[0] / 1024)} KB`);
  assert.ok(r[1] <= 1280 && r[1] / r[2] === 4 / 3, `ukuran gambar ${r[1]}x${r[2]}`);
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
