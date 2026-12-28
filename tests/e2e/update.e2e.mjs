// Pembaruan aplikasi (rencana-perbaikan P42): pop up di Beranda, bisa ditunda, tidak mengganggu editor.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, newPage, signIn, ownerSet } from './helpers.mjs';

let env, page;
const URL0 = 'http://127.0.0.1:5050/?emulator#';
const menunggu = () => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting);
const cek = () => page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update().catch(() => {}); });
const versi = () => page.evaluate(async () => (await import('./js/version.js')).APP_VERSION);
const badge = () => page.locator('[data-update-badge]').filter({ visible: true });
const buka = async (hash) => { await page.goto(`${URL0}${hash}`); };

before(async () => {
  env = await setup();
  ({ page } = await newPage(env.browser, { serviceWorkers: 'allow' }));
  page.setDefaultTimeout(10000);
  await page.getByText('Masuk Petugas Lapangan').waitFor();
  const uid = await signIn(page, 'andi@example.com', 'andi');
  await ownerSet(`users/${uid}`, { fullName: 'Andi Lestaluhu', signature: 'data:image/png;base64,AA', status: 'disetujui' });
  await page.getByText('Halo, Andi Lestaluhu').waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
});
after(() => env.close());

test('download cut off: no pop up, no mark, the app keeps working', async () => {
  env.server.uji.versi = '9.9.9';
  env.server.uji.putus = 'pdf.js';
  await cek();
  await page.waitForFunction(async () => !(await navigator.serviceWorker.getRegistration()).installing);
  assert.equal(await menunggu(), false);
  assert.equal(await page.locator('dialog').count(), 0);
  assert.equal(await badge().count(), 0);
});

test('editor is never interrupted and stays on the old version; the pop up waits for Beranda', async () => {
  const lama = await versi();
  await buka('/laporan/baru');
  await page.getByText('Isi Otomatis dari Surat Tugas').waitFor();
  await page.locator('[data-field=nomorSurat]').fill('T-42/2026');
  env.server.uji.putus = null;
  await cek();
  await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration()).waiting);
  await page.waitForTimeout(500);
  assert.equal(await page.locator('dialog').count(), 0);
  assert.equal(await page.locator('[data-field=nomorSurat]').inputValue(), 'T-42/2026');
  assert.match(await page.evaluate(async () => (await fetch('js/version.js')).text()), new RegExp(lama.replaceAll('.', '\\.')), 'files are not mixed');
  await page.getByRole('button', { name: 'Simpan Draft' }).click();
  await buka('/');
  await page.locator('dialog').getByText('Versi baru aplikasi (9.9.9) siap dipakai.').waitFor();
});

test('Nanti: red mark on the sync button, no pop up again for this version', async () => {
  await page.getByRole('button', { name: 'Nanti' }).click();
  await badge().waitFor();
  await page.screenshot({ path: 'tests/out/p42.png' });
  await buka('/laporan');
  await badge().waitFor();
  await buka('/');
  await page.reload();
  await badge().waitFor();
  await page.waitForTimeout(500);
  assert.equal(await page.locator('dialog').count(), 0);
  assert.notEqual(await versi(), '9.9.9');
});

test('sync button offers it again; Perbarui switches to the new version and clears the mark', async () => {
  await page.locator('[data-sync]').click();
  const muat = page.waitForEvent('load');
  await page.getByRole('button', { name: 'Perbarui' }).click();
  await muat;
  await page.getByText('Halo, Andi Lestaluhu').waitFor();
  assert.equal(await versi(), '9.9.9');
  assert.equal(await badge().count(), 0);
  assert.equal(await menunggu(), false);
  await buka('/laporan');
  await page.getByText('T-42/2026').waitFor();
});
