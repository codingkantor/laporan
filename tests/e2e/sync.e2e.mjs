import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, newPage, signIn, ownerSet } from './helpers.mjs';

let env, page, ctx, uid;
before(async () => {
  env = await setup();
  ({ page, ctx } = await newPage(env.browser));
  await page.getByText('Masuk Petugas Lapangan').waitFor();
  uid = await signIn(page, 'melsi@example.com', 'melsi');
  await ownerSet(`users/${uid}`, { fullName: 'Melsi Solin Syauta', signature: 'data:image/png;base64,AA', status: 'disetujui' });
  await page.getByText('Halo, Melsi Solin Syauta').waitFor();
});
after(() => env.close());

test('sync button: online → data synced, same version → no dialog', async () => {
  await page.locator('[data-sync]').click();
  await page.getByText('Semua data tersinkron.').waitFor();
  await page.waitForTimeout(500);
  assert.equal(await page.locator('dialog').count(), 0);
});

test('sync button: newer version.json offers a reload; "Nanti" keeps the page', async () => {
  await page.route('**/version.json*', (r) => r.fulfill({ body: '{"version":"9.9.9"}', contentType: 'application/json' }));
  await page.locator('[data-sync]').click();
  const dlg = page.locator('dialog');
  await dlg.getByText('Versi baru tersedia (9.9.9). Muat ulang sekarang?').waitFor();
  await dlg.getByRole('button', { name: 'Nanti' }).click();
  await page.getByText('Halo, Melsi Solin Syauta').waitFor();
  await page.unroute('**/version.json*');
});

test('admin header has the sync button too', async () => {
  await ownerSet('config/admins', { uids: [uid] });
  await page.getByRole('link', { name: 'Admin' }).waitFor(); // status admin sudah terbaca
  await page.goto('http://127.0.0.1:5050/?emulator#/admin');
  await page.locator('h1', { hasText: 'Pantau Laporan' }).waitFor();
  await page.locator('[data-sync]:visible').click();
  await page.getByText('Semua data tersinkron.').waitFor();
});

test('sync button offline explains data waits for signal', async () => {
  await ctx.setOffline(true);
  await page.locator('[data-sync]').click();
  await page.getByText('Masih offline. Data akan tersinkron saat ada sinyal.').waitFor();
  await ctx.setOffline(false);
});
