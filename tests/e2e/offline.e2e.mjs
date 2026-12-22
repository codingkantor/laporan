import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, newPage, signIn, ownerSet } from './helpers.mjs';

let env;
before(async () => { env = await setup(); });
after(() => env.close());

test('PWA: opens offline after first visit, draft typed offline survives a reload', async () => {
  const { ctx, page } = await newPage(env.browser, { serviceWorkers: 'allow' });
  await page.getByText('Masuk Petugas Lapangan').waitFor();
  const uid = await signIn(page, 'melsi@example.com', 'melsi');
  await ownerSet(`users/${uid}`, { fullName: 'Melsi Solin Syauta', signature: 'data:image/png;base64,AA', status: 'disetujui' });
  await page.getByText('Halo, Melsi Solin Syauta').waitFor();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  const manifest = await page.evaluate(async () => (await fetch('manifest.json')).json());
  assert.equal(manifest.display, 'standalone');

  await ctx.setOffline(true);
  await page.reload();
  await page.getByText('Halo, Melsi Solin Syauta').waitFor();
  await page.getByRole('link', { name: /Buat Laporan Baru/ }).click();
  await page.getByText('Isi Otomatis dari Surat Tugas').waitFor();
  await page.locator('[data-field=nomorSurat]').fill('T-OFFLINE/2026');
  await page.getByRole('button', { name: 'Simpan Draft' }).click();
  await page.waitForTimeout(500);

  await page.reload();
  await page.getByText('Isi Otomatis dari Surat Tugas').waitFor();
  assert.equal(await page.locator('[data-field=nomorSurat]').inputValue(), 'T-OFFLINE/2026');
  await page.goto('http://127.0.0.1:5050/?emulator#/laporan');
  await page.getByText('T-OFFLINE/2026').waitFor();
});
