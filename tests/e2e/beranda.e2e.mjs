// Beranda tetap bisa dipakai saat daftar laporan dari Firestore tidak kunjung datang (sinyal buruk, penyimpanan HP macet).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, newPage, signIn, ownerSet } from './helpers.mjs';

let env;
before(async () => { env = await setup(); });
after(() => env.close());

test('beranda: tampil langsung walau daftar laporan tidak termuat; muncul pesan dan tombol Muat ulang', async () => {
  const { page } = await newPage(env.browser);
  const uid = await signIn(page, 'lambat@example.com', 'lambat');
  await ownerSet(`users/${uid}`, { fullName: 'Petugas Lambat', signature: 'data:image/png;base64,AA', status: 'disetujui' });
  await page.getByText('Halo, Petugas Lambat').waitFor();

  // Perangkat lain (cache kosong): permintaan daftar laporan ke Firestore tidak pernah dijawab.
  const { page: hp } = await newPage(env.browser);
  const hang = (r) => (/reports/.test(r.request().postData() || '') ? undefined : r.continue());
  await hp.route(/Firestore\/Listen\/channel/, hang);
  await signIn(hp, 'lambat@example.com', 'lambat');
  await hp.getByText('Halo, Petugas Lambat').waitFor({ timeout: 5000 });
  assert.equal(await hp.getByText('Buat Laporan Baru').count(), 1);
  await hp.getByText('Daftar laporan belum termuat').waitFor({ timeout: 15000 });

  await Promise.all([hp.waitForEvent('load'), hp.getByRole('button', { name: 'Muat ulang' }).click()]);
  await hp.unroute(/Firestore\/Listen\/channel/, hang);
  await hp.getByText('Belum ada laporan').waitFor({ timeout: 20000 });
});
