import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, newPage, signIn, ownerSet, waitDoc, drawSignature, fakeGateway } from './helpers.mjs';

let env;
before(async () => { env = await setup(); });
after(() => env.close());

test('login → onboarding → menunggu → disetujui admin → beranda', async () => {
  const { page } = await newPage(env.browser);
  const calls = [];
  await fakeGateway(page, (b) => { calls.push(b.action); return { sent: 1 }; });
  await page.getByText('Masuk Petugas Lapangan').waitFor();

  const uid = await signIn(page, 'marvel@example.com', 'marvel');
  await page.getByText('Lengkapi Profil').waitFor();

  // Tanda tangan opsional: dokumen boleh ditandatangani manual.
  await page.fill('input[name=fullName]', 'Marvel Jisen Solissa');
  await page.getByRole('button', { name: 'Simpan Profil' }).click();
  await page.getByText('Menunggu Persetujuan Admin').waitFor();

  const doc = await waitDoc(`users/${uid}`);
  assert.equal(doc.fields.status.stringValue, 'menunggu');
  assert.equal(doc.fields.signature.stringValue, '');
  // Admin diberi tahu lewat notifikasi push, sekali saja walau halaman digambar ulang.
  for (let i = 0; i < 50 && !calls.includes('notifyPending'); i++) await page.waitForTimeout(100);
  await page.goto('http://127.0.0.1:5050/?emulator#/profil');
  await page.goto('http://127.0.0.1:5050/?emulator#/menunggu');
  await page.getByText('Menunggu Persetujuan Admin').waitFor();
  assert.deepEqual(calls, ['notifyPending']);

  // Admin menyetujui → halaman pindah sendiri ke beranda.
  await ownerSet(`users/${uid}`, { fullName: 'Marvel Jisen Solissa', signature: '', status: 'disetujui' });
  await page.getByText('Halo, Marvel Jisen Solissa').waitFor();
});

test('profil: tanda tangan bisa digambar lalu dikosongkan lagi', async () => {
  const { page } = await newPage(env.browser);
  const uid = await signIn(page, 'ttd@example.com', 'ttd');
  await ownerSet(`users/${uid}`, { fullName: 'Petugas Ttd', signature: '', status: 'disetujui' });
  await page.getByText('Halo, Petugas Ttd').waitFor();
  await page.goto('http://127.0.0.1:5050/?emulator#/profil');
  await page.getByText('Tanda Tangan Digital (opsional)').waitFor();

  await drawSignature(page);
  await page.getByRole('button', { name: 'Simpan Profil' }).click();
  await waitDoc(`users/${uid}`, (d) => d.fields.signature.stringValue.startsWith('data:image/png;base64,'));

  await page.getByRole('button', { name: 'Bersihkan' }).click();
  await page.getByRole('button', { name: 'Simpan Profil' }).click();
  await waitDoc(`users/${uid}`, (d) => d.fields.signature.stringValue === '');
});

test('pending user cannot open beranda directly', async () => {
  const { page } = await newPage(env.browser);
  const uid = await signIn(page, 'baru@example.com', 'baru');
  await ownerSet(`users/${uid}`, { fullName: 'Petugas Baru', signature: 'data:image/png;base64,AA', status: 'menunggu' });
  await page.goto('http://127.0.0.1:5050/?emulator#/');
  await page.getByText('Menunggu Persetujuan Admin').waitFor();
});

test('admin without approval status still reaches beranda', async () => {
  const { page } = await newPage(env.browser);
  const uid = await signIn(page, 'admin@example.com', 'adminuid');
  await ownerSet('config/admins', { uids: [uid] });
  await ownerSet(`users/${uid}`, { fullName: 'Admin Kantor', signature: 'data:image/png;base64,AA', status: 'menunggu' });
  await page.getByText('Halo, Admin Kantor').waitFor();
  // Admin disetujui otomatis: masuk daftar "Kirim ke Petugas", dan Profil menandainya Admin (bukan Menunggu).
  await waitDoc(`users/${uid}`, (d) => d.fields.status.stringValue === 'disetujui');
  await waitDoc(`petugas/${uid}`, (d) => d.fields.nama?.stringValue === 'Admin Kantor');
  await page.goto('http://127.0.0.1:5050/?emulator#/profil');
  await page.locator('.chip-done', { hasText: 'Admin' }).waitFor();
  assert.equal(await page.getByText('Menunggu', { exact: true }).count(), 0);

  // Notifikasi petugas baru: diaktifkan per perangkat; izin ditolak diberi tahu.
  await page.goto('http://127.0.0.1:5050/?emulator#/admin/persetujuan');
  await page.getByRole('button', { name: 'Aktifkan Notifikasi' }).click();
  await page.getByText('Notifikasi tidak diizinkan.', { exact: false }).first().waitFor();
});

test('approved petugas can sign out from Profil', async () => {
  const { page } = await newPage(env.browser);
  const uid = await signIn(page, 'keluar@example.com', 'keluar');
  await ownerSet(`users/${uid}`, { fullName: 'Petugas Keluar', signature: 'data:image/png;base64,AA', status: 'disetujui' });
  await page.getByText('Halo, Petugas Keluar').waitFor();
  await page.goto('http://127.0.0.1:5050/?emulator#/profil');
  await page.getByRole('button', { name: 'Keluar' }).click();
  await page.getByText('Masuk Petugas Lapangan').waitFor();
});

test('Keluar warns about unsent files; with nothing pending it wipes local copies', async () => {
  const { page } = await newPage(env.browser);
  const uid = await signIn(page, 'bersih@example.com', 'bersih');
  await ownerSet(`users/${uid}`, { fullName: 'Petugas Bersih', signature: 'data:image/png;base64,AA', status: 'disetujui' });
  await page.getByText('Halo, Petugas Bersih').waitFor();
  const idb = (fn, arg) => page.evaluate(async ([f, a]) => { const m = await import('/js/services/idb.js'); return m[f](a); }, [fn, arg]);
  await idb('putPhoto', { id: 'x1', reportId: 'r', blob: null, driveFileId: 'd1' });
  await idb('enqueue', { id: 'photo:x2', kind: 'photo', reportId: 'r', ref: 'x2', uid });
  await page.goto('http://127.0.0.1:5050/?emulator#/profil');
  await page.getByRole('button', { name: 'Keluar' }).click();
  await page.locator('dialog').getByText('Masih ada 1 file yang belum terkirim').waitFor();
  await page.locator('dialog').getByRole('button', { name: 'Batal' }).click();
  assert.equal(await page.getByRole('button', { name: 'Keluar' }).count(), 1, 'still signed in');

  await idb('removeItem', 'photo:x2');
  // Keluar memuat ulang halaman agar petugas berikutnya mulai bersih.
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Keluar' }).click()]);
  await page.getByText('Masuk Petugas Lapangan').waitFor();
  assert.equal(await idb('getPhoto', 'x1'), undefined, 'local photos wiped');
});
