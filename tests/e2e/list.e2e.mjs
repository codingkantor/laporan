// Daftar laporan: urut waktu dibuat (terbaru di atas), halaman 10/25/50/75/100, tombol Hapus di kartu draft.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, newPage, signIn, ownerSet } from './helpers.mjs';

let env, page;
const base = 'http://127.0.0.1:5050/?emulator';
const report = (uid, i, over = {}) => ({
  userId: uid, userName: 'Petugas Daftar', jenis: 'translok', nomorSurat: `T-${i}`, kegiatan: '', namaSurvei: `Survei ${String(i).padStart(2, '0')}`,
  namaSurveiManual: true, pembebanan: '', tempatTugas: [], tanggalMulai: '', tanggalSelesai: '', bulan: '', days: [], fotoSections: [],
  kotaTtd: 'Namrole', tanggalTtd: '', status: 'draft',
  createdAt: new Date(Date.UTC(2026, 11, 1, i)), updatedAt: new Date(Date.UTC(2026, 11, 1, i)), ...over,
});

before(async () => {
  env = await setup();
  ({ page } = await newPage(env.browser));
  const uid = await signIn(page, 'daftar@example.com', 'daftar');
  await ownerSet(`users/${uid}`, { fullName: 'Petugas Daftar', signature: 'data:image/png;base64,AA', status: 'disetujui' });
  for (let i = 1; i <= 12; i++) {
    // Survei 01 paling lama dibuat tapi paling baru diubah: tidak boleh naik ke atas.
    await ownerSet(`reports/r${i}`, report(uid, i, i === 1 ? { updatedAt: new Date(Date.UTC(2026, 11, 20)) } : i === 11 ? { status: 'selesai' } : {}));
  }
  await page.getByText('Halo, Petugas Daftar').waitFor();
});
after(() => env.close());

const titles = () => page.locator('[data-report] h3').allTextContents();

test('laporan saya: urut waktu dibuat, 10 per halaman, bisa pindah halaman dan ganti jumlah', async () => {
  await page.goto(`${base}#/laporan`);
  await page.getByText('1–10 dari 12').waitFor();
  const first = await titles();
  assert.equal(first.length, 10);
  assert.match(first[0], /^Survei 12/);
  assert.match(first[9], /^Survei 03/);
  await page.getByRole('button', { name: 'Berikutnya' }).click();
  await page.getByText('11–12 dari 12').waitFor();
  assert.deepEqual((await titles()).map((t) => t.slice(0, 9)), ['Survei 02', 'Survei 01']);
  await page.getByLabel('Laporan per halaman').selectOption('25');
  await page.getByText('1–12 dari 12').waitFor();
  assert.equal((await titles()).length, 12);
});

test('beranda: kartu draft punya tombol Hapus, kartu selesai tidak', async () => {
  await page.goto(`${base}#/`);
  await page.getByText('Laporan Terbaru').waitFor();
  const draft = page.locator('[data-report="r12"]');
  await draft.waitFor();
  assert.equal(await draft.getByRole('button', { name: 'Hapus' }).count(), 1);
  assert.equal(await page.locator('[data-report="r11"]').getByRole('button', { name: 'Hapus' }).count(), 0);
});
