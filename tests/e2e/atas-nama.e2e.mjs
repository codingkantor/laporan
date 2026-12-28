// Laporan dibuatkan untuk petugas lain (rencana-perbaikan P36).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, newPage, signIn, ownerSet, waitDoc } from './helpers.mjs';

const URL0 = 'http://127.0.0.1:5050/?emulator#';
const thisMonth = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 7);
let env, page, uid;

const report = (userId, userName, over) => ({
  userId, userName, atasNamaUid: userId, pembuatNama: userName, jenis: 'translok', nomorSurat: 'T-9/8109/2026',
  kegiatan: 'Melakukan Pendataan Survei Kesejahteraan Tahun 2026', namaSurvei: 'Survei Kesejahteraan', namaSurveiManual: false, pembebanan: '',
  tempatTugas: [], tanggalMulai: `${thisMonth}-07`, tanggalSelesai: `${thisMonth}-07`, bulan: thisMonth,
  days: [], fotoSections: [], kotaTtd: 'Namrole', tanggalTtd: `${thisMonth}-07`, status: 'draft', updatedAt: new Date(), ...over,
});

before(async () => {
  env = await setup();
  ({ page } = await newPage(env.browser));
  await page.getByText('Masuk Petugas Lapangan').waitFor();
  uid = await signIn(page, 'andi@example.com', 'andi');
  await ownerSet(`users/${uid}`, { fullName: 'Andi Lestaluhu', email: 'andi@example.com', signature: 'data:image/png;base64,AA', status: 'disetujui', createdAt: new Date() });
  await ownerSet('users/u2', { fullName: 'Maria Tasidjawa', email: 'maria@example.com', signature: '', status: 'disetujui', createdAt: new Date() });
  await ownerSet('petugas/u2', { nama: 'Maria Tasidjawa' });
  await ownerSet(`petugas/${uid}`, { nama: 'Andi Lestaluhu' });
  await ownerSet('reports/r1', report(uid, 'Andi Lestaluhu'));
  await ownerSet('reports/r2', report(uid, 'Andi Lestaluhu', { namaSurvei: 'KSA' }));
  const { atasNamaUid, pembuatNama, ...old } = report(uid, 'Andi Lestaluhu', { namaSurvei: 'Laporan Lama' }); // laporan sebelum fitur ini
  await ownerSet('reports/old', old);
  await page.getByText('Halo, Andi Lestaluhu').waitFor();
});
after(() => env.close());

test('Laporan atas nama: own name by default, confirm before another name, Batal reverts', async () => {
  await page.goto(`${URL0}/laporan/r1/edit`);
  const field = page.locator('[data-atas-nama]');
  assert.equal(await field.inputValue(), 'Andi Lestaluhu');

  await field.fill('maria tasidjawa');
  await field.press('Enter');
  const dlg = page.locator('dialog');
  await dlg.getByText('Laporan ini akan dibuat atas nama Maria Tasidjawa.', { exact: false }).waitFor();
  await dlg.getByRole('button', { name: 'Batal' }).click();
  assert.equal(await field.inputValue(), 'Andi Lestaluhu');

  await field.fill('maria tasidjawa');
  await field.press('Enter');
  await dlg.getByRole('button', { name: 'Ya, lanjutkan' }).click();
  await waitDoc('reports/r1', (d) => d.fields.userName.stringValue === 'Maria Tasidjawa' && d.fields.atasNamaUid?.stringValue === 'u2');
  assert.equal(await field.inputValue(), 'Maria Tasidjawa');
  await page.getByText('Tanda tangan dikosongkan', { exact: false }).first().waitFor();

  // Pratinjau: nama di laporan, tanpa tanda tangan pembuat.
  await page.locator('[data-goto="3"]').click();
  await page.getByText('LAPORAN KUNJUNGAN').waitFor();
  await page.getByText('Maria Tasidjawa', { exact: true }).last().waitFor();
  assert.equal(await page.locator('img[alt="Tanda tangan"]').count(), 0);

  // Nama yang tidak terdaftar boleh diketik; kembali ke nama sendiri tanpa konfirmasi.
  await page.locator('[data-goto="0"]').click();
  await field.fill('Budi Mahulete');
  await field.press('Enter');
  await dlg.getByRole('button', { name: 'Ya, lanjutkan' }).click();
  await waitDoc('reports/r1', (d) => d.fields.userName.stringValue === 'Budi Mahulete' && 'nullValue' in d.fields.atasNamaUid);
  await field.fill('Andi Lestaluhu');
  await field.press('Enter');
  await waitDoc('reports/r1', (d) => d.fields.userName.stringValue === 'Andi Lestaluhu' && d.fields.atasNamaUid?.stringValue === uid);
  assert.equal(await page.locator('dialog').count(), 0);
});

test('Laporan Saya labels reports made for someone else', async () => {
  await ownerSet('reports/r2', report(uid, 'Maria Tasidjawa', { namaSurvei: 'KSA', atasNamaUid: 'u2', pembuatNama: 'Andi Lestaluhu' }));
  await page.goto(`${URL0}/laporan`);
  await page.locator('[data-report=r2]').getByText('Atas nama Maria Tasidjawa').waitFor();
  assert.equal(await page.locator('[data-report=r1]').getByText('Atas nama', { exact: false }).count(), 0);
});

test('Pantau Laporan: petugas filter follows the name on the report, with a Dibuat oleh column', async () => {
  await ownerSet('config/admins', { uids: [uid] });
  await page.locator('a[href="#/admin"]').first().waitFor({ state: 'attached' }); // status admin sudah terbaca
  await page.goto(`${URL0}/admin`);
  await page.locator('[data-report=r2]').waitFor();
  assert.equal(await page.locator('[data-report=r2] [data-dibuat]').textContent(), 'Andi Lestaluhu');
  assert.equal(await page.locator('[data-report=old] [data-dibuat]').textContent(), 'Andi Lestaluhu');

  const rows = (n) => page.waitForFunction((n) => document.querySelectorAll('tbody [data-report]').length === n, n);
  await page.locator('[data-f=userId]').selectOption('u2');
  await rows(1);
  assert.deepEqual(await page.locator('tbody [data-report]').evaluateAll((l) => l.map((x) => x.dataset.report)), ['r2']);

  await page.locator('[data-f=userId]').selectOption(uid);
  await rows(2);
  assert.deepEqual((await page.locator('tbody [data-report]').evaluateAll((l) => l.map((x) => x.dataset.report))).sort(), ['old', 'r1']);
});
