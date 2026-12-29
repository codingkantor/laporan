import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, newPage, signIn, ownerSet, ownerGet, waitDoc, fakeGateway } from './helpers.mjs';
import { SEED_DESA } from '../../js/seed-desa.js';

const URL0 = 'http://127.0.0.1:5050/?emulator#';
const thisMonth = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 7);
let env, page, ctx, adminUid;
const calls = [];

const report = (userId, userName, over) => ({
  userId, userName, jenis: 'perjadin', nomorSurat: 'T-142A/81093/KS.110/2026', kegiatan: 'Melakukan Pendataan Survei Kesejahteraan Tahun 2026',
  namaSurvei: 'Survei Kesejahteraan', tempatTugas: [], tanggalMulai: `${thisMonth}-07`, tanggalSelesai: `${thisMonth}-09`, bulan: thisMonth,
  days: [], fotoSections: [], kotaTtd: 'Namrole', tanggalTtd: `${thisMonth}-09`, status: 'draft', updatedAt: new Date(), ...over,
});

before(async () => {
  env = await setup();
  ({ page, ctx } = await newPage(env.browser));
  await fakeGateway(page, (b) => { calls.push(b); return b.action === 'getFile' ? { base64: Buffer.from('%PDF-1.4').toString('base64'), mimeType: 'application/pdf' }
    : b.action === 'pdfFolderUrl' ? { url: 'http://127.0.0.1:5050/version.json?folder' } : {}; });
  await page.getByText('Masuk Petugas Lapangan').waitFor();
  adminUid = await signIn(page, 'admin@example.com', 'admin');
  await ownerSet('config/admins', { uids: [adminUid] });
  await ownerSet(`users/${adminUid}`, { fullName: 'Admin Kantor', email: 'admin@example.com', signature: 'data:image/png;base64,AA', status: 'disetujui', createdAt: new Date() });
  for (const [i, n] of ['Marvel Jisen Solissa', 'Yosafat Lesnussa', 'Melsi Solin Syauta'].entries()) {
    await ownerSet(`users/p${i}`, { fullName: n, email: `p${i}@example.com`, signature: 'data:image/png;base64,AA', status: 'menunggu', createdAt: new Date(Date.UTC(2026, 11, 20 + i)) });
  }
  await ownerSet('reports/rA', report('p0', 'Marvel Jisen Solissa', { status: 'selesai', pdfFileId: 'pdf-A' }));
  await ownerSet('reports/rB', report('p1', 'Yosafat Lesnussa', { namaSurvei: 'KSA' }));
  await ownerSet('reports/rC', report('p1', 'Yosafat Lesnussa', { tanggalMulai: '2025-01-07', tanggalSelesai: '2025-01-07', bulan: '2025-01', namaSurvei: 'Bulan Lain' }));
  await ownerSet('reports/rD', report('p1', 'Yosafat Lesnussa', { tanggalMulai: '', tanggalSelesai: '', bulan: '', namaSurvei: 'Tanpa Tanggal' }));
  await page.getByText('Halo, Admin Kantor').waitFor();
});
after(() => env.close());

test('persetujuan: badge, pilih semua, setujui terpilih dalam satu batch', async () => {
  await page.goto(`${URL0}/admin/persetujuan`);
  await page.getByText('p2@example.com').waitFor();
  assert.equal(await page.locator('[data-pending-badge]').first().textContent(), '3');
  await page.locator('[data-all]').check();
  await page.getByRole('button', { name: 'Setujui terpilih (3)' }).click();
  await page.getByText('Tidak ada petugas di tab ini.').waitFor();
  for (const i of [0, 1, 2]) {
    const d = await waitDoc(`users/p${i}`, (x) => x.fields.status.stringValue === 'disetujui');
    assert.equal(d.fields.approvedBy.stringValue, adminUid);
  }
});

test('desa: isi data awal 81 desa; impor hanya menambah kode baru', async () => {
  await page.goto(`${URL0}/admin/desa`);
  await page.getByRole('button', { name: /Isi data awal/ }).click();
  await page.getByText('6 kecamatan, 81 desa/kelurahan, 0 tempat lain aktif').waitFor();
  const [kk, nk, kd, nd] = SEED_DESA[0];
  const row = (kec, namaKec, desa, namaDesa, sls) => [`8109${kec}${desa}${sls}`, '81', 'MALUKU', '09', 'BURU SELATAN', kec, namaKec, desa, namaDesa, sls, `RT ${sls}`].join('\t');
  const tsv = [row(kk, nk, kd, nd, '000100'), row(kk, nk, kd, nd, '000200'), row('010', 'NAMROLE', '999', 'DESA  BARU', '000100')].join('\n');
  await page.getByRole('button', { name: /Impor Daftar Desa/ }).click();
  await page.locator('dialog textarea[name=tsv]').fill(tsv);
  await page.locator('dialog').getByRole('button', { name: 'Impor' }).click();
  await page.getByText('1 desa baru ditambahkan (1 sudah ada).').waitFor();
  assert.equal((await waitDoc('desa/8109010999')).fields.nama.stringValue, 'Desa Baru');
});

test('template & kategori: isi data awal lalu ubah urutan', async () => {
  await page.goto(`${URL0}/admin/template`);
  await page.getByRole('button', { name: /Isi data awal/ }).click();
  await page.locator('tbody tr').nth(7).waitFor();
  await page.locator('tbody tr').nth(1).locator('[data-move="-1"]').click();
  await page.waitForFunction(() => document.querySelector('tbody tr').textContent.includes('Koordinasi dengan Kepala Desa'));
  await page.getByRole('button', { name: /Tambah/ }).first().click();
  await page.locator('dialog textarea[name=kegiatan]').fill('Menuju Desa {desaBerikt}');
  await page.locator('dialog').getByText('Kode {desaBerikt} tidak dikenal. Maksud Anda {desaBerikut}?').waitFor();
  await page.locator('dialog').getByRole('button', { name: 'Batal' }).click();
  await page.goto(`${URL0}/admin/kategori`);
  await page.getByRole('button', { name: /Isi data awal/ }).click();
  await page.getByText('Dokumentasi Transport perjalanan ke Desa {desa}').waitFor();
  assert.equal(await page.locator('tbody tr').count(), 5);
});

test('pantau laporan: awalnya semua bulan, filter bulan + status, lihat tanpa edit, PDF dari Drive', async () => {
  await page.goto(`${URL0}/admin`);
  for (const id of ['rA', 'rB', 'rC', 'rD']) await page.locator(`[data-report="${id}"]`).waitFor();
  const bulan = page.locator('[data-f=bulan]');
  // Diketik angka demi angka: kolom tidak boleh digambar ulang di tahun "2" (0002).
  await bulan.focus();
  await page.keyboard.type('01');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('2025', { delay: 150 });
  await page.locator('[data-report="rB"]').waitFor({ state: 'detached' });
  await page.locator('[data-report="rC"]').waitFor();
  assert.equal(await page.locator('[data-report]').count(), 1);
  await page.getByRole('button', { name: 'Semua bulan' }).click();
  await page.locator('[data-report="rD"]').waitFor();
  assert.equal(await bulan.inputValue(), '');
  await bulan.fill(thisMonth);
  await page.locator('[data-report="rC"]').waitFor({ state: 'detached' });
  await page.locator('[data-report="rB"]').waitFor();
  await page.locator('[data-f=status]').selectOption('selesai');
  await page.locator('[data-report="rB"]').waitFor({ state: 'detached' });
  assert.equal(await page.locator('[data-report]').count(), 1);

  const [popup] = await Promise.all([ctx.waitForEvent('page'), page.locator('[data-report="rA"] [data-pdf]').click()]);
  await popup.waitForLoadState().catch(() => {});
  for (let i = 0; i < 50 && calls.at(-1)?.action !== 'getFile'; i++) await page.waitForTimeout(100); // tab PDF bisa terbuka sebelum gateway dipanggil
  assert.deepEqual([calls.at(-1).action, calls.at(-1).reportId, calls.at(-1).driveFileId], ['getFile', 'rA', 'pdf-A']);
  await page.bringToFront(); // tab PDF di depan membuat klik Playwright di halaman ini menunggu tanpa akhir

  await page.locator('[data-report="rA"]').getByRole('link', { name: 'Lihat' }).click();
  await page.getByText('LAPORAN PERJALANAN DINAS').waitFor();
  assert.equal(await page.getByRole('link', { name: 'Edit' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Hapus' }).count(), 0);
});

test('pantau laporan: gagal memuat tampil sebagai galat di tabel, bukan "Tidak ada laporan"', async () => {
  await page.goto(`${URL0}/admin`);
  await page.locator('[data-f=status]').selectOption('');
  await page.locator('[data-report="rB"]').waitFor();
  await ctx.setOffline(true);
  try {
    await page.locator('[data-f=bulan]').fill('2001-01');
    await page.getByText('Gagal memuat laporan: tidak ada koneksi internet').waitFor();
    assert.equal(await page.getByText('Tidak ada laporan untuk filter ini.').count(), 0);
  } finally { await ctx.setOffline(false); }
  for (let i = 0; i < 20 && !await page.getByText('Tidak ada laporan untuk filter ini.').count(); i++) {
    await page.getByRole('button', { name: 'Coba lagi' }).click({ timeout: 1000 }).catch(() => {});
    await page.waitForTimeout(500);
  }
  assert.equal(await page.getByText('Tidak ada laporan untuk filter ini.').count(), 1);
});

test('pantau laporan: tombol Folder PDF membuka folder di tab baru; muat di layar HP', async () => {
  await page.goto(`${URL0}/admin`);
  const btn = page.getByRole('button', { name: 'Folder PDF' });
  const b = await btn.boundingBox();
  assert.ok(b.x >= 0 && b.x + b.width <= 400, JSON.stringify(b));
  await page.screenshot({ path: 'tests/out/p48hp.png' });
  await page.setViewportSize({ width: 1440, height: 600 });
  await page.screenshot({ path: 'tests/out/p48pc.png' });
  await page.setViewportSize({ width: 400, height: 860 });
  const [popup] = await Promise.all([ctx.waitForEvent('page'), btn.click()]);
  await popup.waitForURL(/version\.json\?folder$/);
  assert.equal(calls.at(-1).action, 'pdfFolderUrl');
  await popup.close();
});

test('kelola admin: admin terakhir tidak bisa dicabut; tambah lalu cabut', async () => {
  await page.goto(`${URL0}/admin/admin`);
  await page.getByText('Admin Kantor (Anda)').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Cabut' }).isDisabled(), true);
  await page.locator('[data-candidate]').selectOption('p2');
  await page.getByRole('button', { name: /Jadikan admin/ }).click();
  await page.getByText('p2@example.com').first().waitFor();
  await waitDoc('config/admins', (d) => d.fields.uids.arrayValue.values.length === 2);
  await page.locator('[data-uid="p2"] [data-revoke]').click();
  await page.locator('dialog').getByRole('button', { name: 'Cabut' }).click();
  await waitDoc('config/admins', (d) => d.fields.uids.arrayValue.values.length === 1);
  assert.equal((await ownerGet('config/admins')).fields.uids.arrayValue.values[0].stringValue, adminUid);
});
