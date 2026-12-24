import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, newPage, signIn, ownerSet, ownerGet, waitDoc } from './helpers.mjs';

const URL0 = 'http://127.0.0.1:5050/?emulator#';
let env, a, b, uidA, uidB;

const report = (uid) => ({
  userId: uid, userName: 'Melsi Solin Syauta', jenis: 'perjadin', nomorSurat: 'T-1/8109/2026', kegiatan: 'Melakukan Pendataan KSA Tahun 2026',
  namaSurvei: 'KSA', namaSurveiManual: false, pembebanan: 'GG 8130', tanggalMulai: '2026-10-26', tanggalSelesai: '2026-10-27', bulan: '2026-10',
  tempatTugas: [{ desaId: '8109041001', desa: 'Hote', kecamatan: 'Waesama' }, { desaId: '8109030007', desa: 'Oki Lama', kecamatan: 'Namrole' }],
  days: [
    { date: '2026-10-26', desaId: '8109041001', rows: [{ jamMulai: '08:00', jamSelesai: '09:00', kegiatan: 'Perjalanan dari Desa Hote ke Desa Oki Lama', hasil: 'Naik motor' }] },
    { date: '2026-10-27', desaId: '8109030007', rows: [{ jamMulai: '08:00', jamSelesai: '12:00', kegiatan: 'Pencacahan di Desa Oki Lama', hasil: '' }] },
  ],
  fotoSections: [], kotaTtd: 'Namrole', tanggalTtd: '2026-10-28', status: 'selesai', updatedAt: new Date(),
});

before(async () => {
  env = await setup();
  await ownerSet('desa/8109030007', { nama: 'Oki Lama', kecamatan: 'Namrole', kodeKecamatan: '030', aktif: true });
  await ownerSet('desa/8109041001', { nama: 'Hote', kecamatan: 'Waesama', kodeKecamatan: '041', aktif: true });
  ({ page: a } = await newPage(env.browser));
  await a.getByText('Masuk Petugas Lapangan').waitFor();
  uidA = await signIn(a, 'melsi@example.com', 'melsi');
  await ownerSet(`users/${uidA}`, { fullName: 'Melsi Solin Syauta', signature: 'data:image/png;base64,AA', status: 'disetujui' });
  await a.getByText('Halo, Melsi Solin Syauta').waitFor();
  ({ page: b } = await newPage(env.browser));
  await b.getByText('Masuk Petugas Lapangan').waitFor();
  uidB = await signIn(b, 'budi@example.com', 'budi');
  await ownerSet(`users/${uidB}`, { fullName: 'Budi Lesnussa', signature: 'data:image/png;base64,BB', status: 'disetujui' });
  await b.getByText('Halo, Budi Lesnussa').waitFor();
  await ownerSet('reports/r1', report(uidA));
  await waitDoc(`petugas/${uidB}`); // nama petugas masuk daftar saat profil dimuat
  await ownerSet('petugas/uidC', { nama: 'Citra Wally' });
});
after(() => env.close());

test("B opens A's shared link, cannot edit, copies it into a new draft", async () => {
  await b.goto(`${URL0}/laporan/r1`);
  await b.getByRole('button', { name: 'Salin ke Laporan Saya' }).waitFor();
  assert.equal(await b.getByRole('link', { name: 'Edit' }).count(), 0);
  assert.equal(await b.getByRole('button', { name: 'Hapus' }).count(), 0);
  // PDF berisi tanda tangan pemilik: petugas lain tidak bisa mengunduhnya.
  assert.equal(await b.getByRole('button', { name: 'Unduh PDF' }).count(), 0);
  await b.getByRole('button', { name: 'Salin ke Laporan Saya' }).click();
  await b.getByText('Isi Otomatis dari Surat Tugas').waitFor();
  const id = b.url().match(/laporan\/([^/]+)\/edit/)[1];
  assert.notEqual(id, 'r1');
  assert.equal(await b.locator('[data-field=nomorSurat]').inputValue(), '');
  assert.equal(await b.locator('[data-field=kegiatan]').inputValue(), 'Melakukan Pendataan KSA Tahun 2026');
  const d = await waitDoc(`reports/${id}`);
  assert.equal(d.fields.userId.stringValue, uidB);
  assert.equal(d.fields.status.stringValue, 'draft');

  // Tanggal & desa baru: baris dari laporan A terpasang dan nama desa terisi ulang.
  for (const q of ['oki', 'hot']) { await b.locator('[data-desa-search]').fill(q); await b.locator('[data-add-desa]').first().click(); }
  await b.locator('[data-date=mulai]').fill('2026-11-02');
  await b.locator('[data-date=selesai]').fill('2026-11-03');
  await b.getByText('2 s.d 3 November 2026').waitFor();
  await b.getByRole('button', { name: /Lanjut: Kegiatan/ }).click();
  // Kode dari salinan tetap di isian; nama tempat tampil di baris "Di PDF" dan ikut bila tempat hari diganti.
  assert.equal(await b.locator('[data-day="0"] [data-k=kegiatan]').inputValue(), 'Perjalanan dari Desa {desa} ke Desa {desaBerikut}');
  await b.locator('[data-day="0"]').getByText('Di PDF: Perjalanan dari Desa Oki Lama ke Desa {desaBerikut}').waitFor();
  await b.locator('[data-day="1"] [data-day-desa]').selectOption('8109041001');
  await b.locator('[data-day="0"]').getByText('Di PDF: Perjalanan dari Desa Oki Lama ke Desa Hote').waitFor();
  await b.locator('[data-day="1"]').getByText('Di PDF: Pencacahan di Desa Hote').waitFor();
});

test('A sends the report to B and C at once; B accepts it from Beranda', async () => {
  await a.goto(`${URL0}/laporan/r1`);
  await a.getByRole('button', { name: 'Kirim ke Petugas' }).click();
  const dlg = a.locator('dialog');
  // Belum ada yang dicentang: dialog tidak tertutup.
  await dlg.getByRole('button', { name: 'Kirim' }).click();
  assert.equal(await dlg.locator('[data-cari]').evaluate((el) => el.validationMessage), 'Pilih minimal 1 petugas.');
  await dlg.locator('[data-cari]').fill('bud');
  await dlg.getByText('Budi Lesnussa').click();
  await dlg.locator('[data-cari]').fill('cit');
  await dlg.getByText('Citra Wally').click();
  await dlg.locator('[data-cari]').fill('');
  assert.equal(await dlg.locator('input[type=checkbox]:checked').count(), 2); // centang tetap saat mencari
  await dlg.getByRole('button', { name: 'Kirim' }).click();
  await a.getByText('Laporan dikirim ke 2 petugas.').waitFor();
  await waitDoc('transfers', (d) => d.documents?.length === 2);

  await b.goto(`${URL0}/`);
  await b.getByText('Laporan masuk dari Melsi Solin Syauta').waitFor();
  await b.getByRole('button', { name: 'Terima' }).click();
  await b.getByText('Isi Otomatis dari Surat Tugas').waitFor();
  assert.equal(await b.locator('[data-field=kegiatan]').inputValue(), 'Melakukan Pendataan KSA Tahun 2026');
  for (let i = 0; i < 50; i++) {
    const res = await fetch(`http://127.0.0.1:8080/v1/projects/demo-lapor-jejak/databases/(default)/documents/transfers`, { headers: { Authorization: 'Bearer owner' } });
    const docs = (await res.json()).documents ?? [];
    if (!docs.some((d) => d.fields.toUid.stringValue === uidB)) return; // transfer ke C tetap ada
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.fail('transfer not deleted after accepting');
});
