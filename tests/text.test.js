import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatTempatTugas, fillPlaceholders, formatJam, nextJamMulai, extractNamaSurvei, kodeAsing } from '../js/lib/text.js';

const L = (desa, kecamatan) => ({ desa, kecamatan });

test('formatTempatTugas groups by kecamatan', () => {
  assert.equal(formatTempatTugas([L('Wamsisi', 'Waesama')]), 'Desa Wamsisi Kecamatan Waesama');
  assert.equal(formatTempatTugas([L('Leksula', 'Leksula'), L('Waeturen', 'Leksula'), L('Waewali', 'Leksula'), L('Slealale', 'Leksula')]),
    'Desa Leksula, Desa Waeturen, Desa Waewali, dan Desa Slealale Kecamatan Leksula');
  assert.equal(formatTempatTugas([L('Oki Lama', 'Namrole'), L('Hote', 'Waesama')]),
    'Desa Oki Lama Kecamatan Namrole dan Desa Hote Kecamatan Waesama');
  assert.equal(formatTempatTugas([L('A', 'X'), L('B', 'X')]), 'Desa A dan Desa B Kecamatan X');
  assert.equal(formatTempatTugas([]), '');
});

test('fillPlaceholders', () => {
  assert.equal(fillPlaceholders('Koordinasi dengan Kepala Desa {desa}', { desa: 'Hote' }), 'Koordinasi dengan Kepala Desa Hote');
  assert.equal(fillPlaceholders('{survei} di {desa}', { survei: 'SKP' }), 'SKP di {desa}');
});

test('formatJam & nextJamMulai', () => {
  assert.equal(formatJam('08:00', '08:20'), '08.00 – 08.20 WIT');
  assert.equal(nextJamMulai([]), '08:00');
  assert.equal(nextJamMulai([{ jamSelesai: '08:20' }, { jamSelesai: '12:30' }]), '12:30');
});

test('extractNamaSurvei: starts at Survei/Sensus/Updating Direktori/Pencacahan, else after Pendataan/Pengawasan/dalam rangka; keeps the year', () => {
  assert.equal(extractNamaSurvei('Pendataan Survei Kesejahteraan Tahun 2026'), 'Survei Kesejahteraan Tahun 2026');
  assert.equal(extractNamaSurvei('Melakukan Pendataan KSA Bulan Oktober Tahun 2026'), 'KSA Bulan Oktober Tahun 2026');
  assert.equal(extractNamaSurvei('Pendataan Survei Komoditas Strategis (VKOMSTRAT2026) Triwulan III Tahun 2026'),
    'Survei Komoditas Strategis (VKOMSTRAT2026) Triwulan III Tahun 2026');
  assert.equal(extractNamaSurvei('Melakukan Perjalanan Dinas dalam Rangka Pengawasan Pemutakhiran UTP Tanaman Pangan Survei Ubinan Palawija Subround 1 Tahun 2027'),
    'Survei Ubinan Palawija Subround 1 Tahun 2027');
  assert.equal(extractNamaSurvei('Melakukan kunjungan dalam kota dalam rangka Pemutakhiran Daftar Rumah Tangga Triwulan I Survei Pola Konsumsi Rumah Tangga (SPKRT) Tahun 2027'),
    'Survei Pola Konsumsi Rumah Tangga (SPKRT) Tahun 2027');
  assert.equal(extractNamaSurvei('Melakukan Pendataan Sensus Ekonomi Tahun 2026'), 'Sensus Ekonomi Tahun 2026');
  assert.equal(extractNamaSurvei('Melakukan Pengawasan Updating Direktori Usaha Tahun 2026'), 'Updating Direktori Usaha Tahun 2026');
  assert.equal(extractNamaSurvei('Melakukan Pencacahan Sakernas Agustus Tahun 2026'), 'Pencacahan Sakernas Agustus Tahun 2026');
  assert.equal(extractNamaSurvei('Melakukan kunjungan dalam rangka Koordinasi Statistik Sektoral Tahun 2026'), 'Koordinasi Statistik Sektoral Tahun 2026');
});

test('extractNamaSurvei: starts at known BPS survey names/acronyms (incl. Nerwilis), drops opening verbs, tidies capitals', () => {
  assert.equal(extractNamaSurvei('mengikuti kegiatan SUSENAS maret tahun 2026'), 'SUSENAS Maret Tahun 2026');
  assert.equal(extractNamaSurvei('Melaksanakan kegiatan sakernas agustus tahun 2026'), 'Sakernas Agustus Tahun 2026');
  assert.equal(extractNamaSurvei('mengikuti pelatihan petugas SKTNP triwulan IV tahun 2026'), 'SKTNP Triwulan IV Tahun 2026');
  assert.equal(extractNamaSurvei('Melakukan pengecekan dokumen SKLNPT tahun 2026'), 'SKLNPT Tahun 2026');
  assert.equal(extractNamaSurvei('melaksanakan kegiatan Regsosek di desa leksula tahun 2026'), 'Regsosek di Desa Leksula Tahun 2026');
  assert.equal(extractNamaSurvei('Pemeriksaan dokumen ST2023 tahun 2023'), 'ST2023 Tahun 2023');
  assert.equal(extractNamaSurvei('Melakukan Pengawasan Updating LNPRT tahun 2026'), 'Updating LNPRT Tahun 2026');
  assert.equal(extractNamaSurvei('mengikuti kegiatan rapat koordinasi tahun 2026'), 'Rapat Koordinasi Tahun 2026');
  // Bukan nama survei: kata yang kebetulan memuat singkatan tidak dipotong.
  assert.equal(extractNamaSurvei('Melakukan konsultasi statistik tahun 2026'), 'Konsultasi Statistik Tahun 2026');
});

test('chainJam: next start empty is filled silently', async () => {
  const { chainJam } = await import('../js/lib/text.js');
  const rows = [{ jamMulai: '08:00', jamSelesai: '09:28' }, { jamMulai: '', jamSelesai: '' }];
  assert.deepEqual(chainJam(rows, 0, ''), { action: 'fill' });
  assert.deepEqual(chainJam(rows, 0, '09:00'), { action: 'fill' });
});

test('chainJam: later rows with times ask to shift by the delta', async () => {
  const { chainJam } = await import('../js/lib/text.js');
  const rows = [{ jamMulai: '08:00', jamSelesai: '09:45' }, { jamMulai: '09:28', jamSelesai: '10:00' }];
  assert.deepEqual(chainJam(rows, 0, '09:28'), { action: 'ask', menit: 17 });
  const back = [{ jamMulai: '08:00', jamSelesai: '09:00' }, { jamMulai: '09:28', jamSelesai: '' }, { jamMulai: '', jamSelesai: '11:00' }];
  assert.deepEqual(chainJam(back, 0, '09:28'), { action: 'ask', menit: -28 });
});

test('chainJam: next start still chained and nothing else timed follows along silently', async () => {
  const { chainJam } = await import('../js/lib/text.js');
  const rows = [{ jamMulai: '08:00', jamSelesai: '09:45' }, { jamMulai: '09:28', jamSelesai: '' }];
  assert.deepEqual(chainJam(rows, 0, '09:28'), { action: 'fill' });
});

test('chainJam: no effect on last row, unchanged, cleared, or manual start without old value', async () => {
  const { chainJam } = await import('../js/lib/text.js');
  const one = [{ jamMulai: '08:00', jamSelesai: '09:00' }];
  assert.deepEqual(chainJam(one, 0, '08:30'), { action: 'none' });
  const two = [{ jamMulai: '08:00', jamSelesai: '09:00' }, { jamMulai: '09:30', jamSelesai: '10:00' }];
  assert.deepEqual(chainJam(two, 0, '09:00'), { action: 'none' });
  assert.deepEqual(chainJam(two, 0, ''), { action: 'none' });
  const cleared = [{ jamMulai: '08:00', jamSelesai: '' }, { jamMulai: '', jamSelesai: '' }];
  assert.deepEqual(chainJam(cleared, 0, '09:00'), { action: 'none' });
});

test('shiftJam moves later rows and clamps within the day', async () => {
  const { shiftJam } = await import('../js/lib/text.js');
  const rows = [{ jamMulai: '08:00', jamSelesai: '09:45' }, { jamMulai: '09:28', jamSelesai: '10:00' }, { jamMulai: '', jamSelesai: '23:50' }];
  const r = shiftJam(rows, 1, 17);
  assert.deepEqual(r.rows.map((x) => [x.jamMulai, x.jamSelesai]), [['08:00', '09:45'], ['09:45', '10:17'], ['', '23:59']]);
  assert.equal(r.clamped, true);
  assert.equal(rows[1].jamMulai, '09:28', 'input not mutated');
  const early = shiftJam([{ jamMulai: '00:10', jamSelesai: '01:00' }], 0, -30);
  assert.deepEqual(early.rows[0], { jamMulai: '00:00', jamSelesai: '00:30' });
  assert.equal(early.clamped, true);
  assert.equal(shiftJam(rows, 1, 5).clamped, false);
});

test('judulLaporan adds "Tahun YYYY" from kegiatan, else from tanggal mulai, never twice', async () => {
  const { judulLaporan } = await import('../js/lib/text.js');
  assert.equal(judulLaporan({ namaSurvei: 'Survei Biaya Hidup', kegiatan: 'Pendataan Survei Biaya Hidup Tahun 2026', tanggalMulai: '2027-01-02' }), 'Survei Biaya Hidup Tahun 2026');
  assert.equal(judulLaporan({ namaSurvei: 'KSA', kegiatan: 'KSA', tanggalMulai: '2026-12-14' }), 'KSA Tahun 2026');
  assert.equal(judulLaporan({ namaSurvei: 'SBH Tahun 2025', kegiatan: '', tanggalMulai: '2026-12-14' }), 'SBH Tahun 2025');
  assert.equal(judulLaporan({ namaSurvei: '', kegiatan: 'Melakukan Pendataan KSA Tahun 2026', tanggalMulai: '' }), 'Melakukan Pendataan KSA Tahun 2026');
  assert.equal(judulLaporan({ namaSurvei: 'KSA', kegiatan: '', tanggalMulai: '' }), 'KSA');
  assert.equal(judulLaporan({ namaSurvei: '', kegiatan: '', tanggalMulai: '2026-12-14' }), 'Laporan tanpa judul');
});

test('jenisTempat: explicit jenis wins; otherwise guessed from the name', async () => {
  const { jenisTempat } = await import('../js/lib/text.js');
  assert.equal(jenisTempat({ desa: 'Waelo' }), 'desa');
  assert.equal(jenisTempat({ desa: 'Dinas Pertanian Kabupaten Buru Selatan' }), 'instansi');
  assert.equal(jenisTempat({ nama: 'Badan Pengelolaan Keuangan Dan Aset Daerah Kabupaten Buru Selatan' }), 'instansi');
  assert.equal(jenisTempat({ nama: 'PT Sinar Laut' }), 'perusahaan');
  assert.equal(jenisTempat({ nama: 'Dinasti' }), 'desa');
  assert.equal(jenisTempat({ nama: 'Dinas Sosial', jenis: 'lainnya' }), 'lainnya');
});

test('namaTempat: only desa and kelurahan get a prefix', async () => {
  const { namaTempat } = await import('../js/lib/text.js');
  assert.equal(namaTempat({ desa: 'Waelo' }), 'Desa Waelo');
  assert.equal(namaTempat({ nama: 'Namrole', jenis: 'kelurahan' }), 'Kelurahan Namrole');
  assert.equal(namaTempat({ desa: 'Dinas Pertanian Kabupaten Buru Selatan' }), 'Dinas Pertanian Kabupaten Buru Selatan');
  assert.equal(namaTempat({ desa: 'PT Sinar Laut Namrole', jenis: 'lainnya' }), 'PT Sinar Laut Namrole');
});

test('formatTempatTugas: desa grouped per kecamatan, other places by name alone, in order', () => {
  const list = [
    { desa: 'Waelo', kecamatan: 'Namrole' }, { desa: 'Dinas Pertanian Kabupaten Buru Selatan', kecamatan: 'Namrole' },
    { desa: 'Elfule', kecamatan: 'Namrole' }, { desa: 'PT Sinar Laut', kecamatan: '', jenis: 'lainnya' },
  ];
  assert.equal(formatTempatTugas(list), 'Desa Waelo dan Desa Elfule Kecamatan Namrole, Dinas Pertanian Kabupaten Buru Selatan, dan PT Sinar Laut');
});

test('fillPlaceholders: "Desa {desa}" becomes the place name (tempat), so templates fit offices too', () => {
  const t = 'Koordinasi dengan Kepala Desa {desa}, lalu ke Desa {desaBerikut}';
  assert.equal(fillPlaceholders(t, { desa: 'Dinas Pertanian', tempat: 'Dinas Pertanian', desaBerikut: 'Waelo', tempatBerikut: 'Desa Waelo' }),
    'Koordinasi dengan Kepala Dinas Pertanian, lalu ke Desa Waelo');
  assert.equal(fillPlaceholders(t, { desa: 'Waelo', desaBerikut: 'Elfule' }), 'Koordinasi dengan Kepala Desa Waelo, lalu ke Desa Elfule');
});

test('fillPlaceholders: {tempat} and {tempatBerikut} give the full place name', () => {
  assert.equal(fillPlaceholders('Berangkat menuju {tempat}, lalu ke {tempatBerikut}', { tempat: 'Dinas Pertanian', tempatBerikut: 'Desa Waelo' }),
    'Berangkat menuju Dinas Pertanian, lalu ke Desa Waelo');
  assert.equal(fillPlaceholders('menuju {tempat}', {}), 'menuju {tempat}');
});

test('fillPlaceholders: tempat sebelumnya, and "Desa {desaSebelumnya}" becomes the full place name', () => {
  const vars = { tempat: 'Desa Oki', desa: 'Oki', desaSebelumnya: 'Hote', tempatSebelumnya: 'Desa Hote', kecamatanSebelumnya: 'Waesama' };
  assert.equal(fillPlaceholders('Perjalanan dari Desa {desaSebelumnya} (Kec. {kecamatanSebelumnya}) ke {tempat}', vars),
    'Perjalanan dari Desa Hote (Kec. Waesama) ke Desa Oki');
  assert.equal(fillPlaceholders('Kembali dari {tempatSebelumnya}', { tempatSebelumnya: 'Dinas Pertanian' }), 'Kembali dari Dinas Pertanian');
});

test('fillPlaceholders: letter case in a code does not matter', () => {
  assert.equal(fillPlaceholders('ke Desa {desaberikut}, {SURVEI}', { tempatBerikut: 'Desa Waelo', desaBerikut: 'Waelo', survei: 'SKP' }), 'ke Desa Waelo, SKP');
  assert.equal(fillPlaceholders('dari {tempatsebelumnya}', {}), 'dari {tempatSebelumnya}', 'unfilled code is shown in its proper spelling');
});

test('kodeAsing: warns about unknown {codes} with the closest code as a suggestion', () => {
  assert.equal(kodeAsing('Perjalanan dari Desa {desaSebelumya} ke Desa {desa}'),
    'Kode {desaSebelumya} tidak dikenal. Maksud Anda {desaSebelumnya}?');
  assert.equal(kodeAsing('Desa {DesaBerikut} dan {SURVEI}'), '', 'huruf besar/kecil tidak berpengaruh');
  assert.equal(kodeAsing('Tanpa kode sama sekali'), '');
  assert.equal(kodeAsing('{nama} petugas'), 'Kode {nama} tidak dikenal.', 'tanpa saran bila tidak mirip');
  assert.equal(kodeAsing('{ desa }'), 'Kode { desa } tidak dikenal. Maksud Anda {desa}?', 'spasi di dalam kurung tidak terbaca');
  assert.equal(kodeAsing('{dessa} {dessa}'), 'Kode {dessa} tidak dikenal. Maksud Anda {desa}?', 'sekali saja per kode');
});

test('kodeAsing foto: only tempat/desa/kecamatan are filled in photo titles', () => {
  assert.equal(kodeAsing('Sampai di Desa {desa}', { foto: true }), '');
  assert.equal(kodeAsing('Menuju Desa {desaBerikut}', { foto: true }), 'Kode {desaBerikut} tidak bisa dipakai di sini.');
});

test('P40 formatTempatTugas writes the dusun or kantor before its desa', () => {
  const hote = { desa: 'Hote', kecamatan: 'Waesama', detail: 'Dusun Fatiban' };
  assert.equal(formatTempatTugas([hote]), 'Dusun Fatiban, Desa Hote Kecamatan Waesama');
  assert.equal(formatTempatTugas([{ desa: 'Waelikut', kecamatan: 'Waesama' }, hote]), 'Desa Waelikut dan Dusun Fatiban, Desa Hote Kecamatan Waesama');
});

test('P41 numbered codes: {desa1} is {desa}, {desa2} the second place; "Desa {desa2}" becomes the full name', () => {
  const vars = { desa: 'Hote', desa1: 'Hote', desa2: 'Dinas Sosial', tempat2: 'Dinas Sosial', tempat1: 'Desa Hote' };
  assert.equal(fillPlaceholders('Dari Desa {desa1} ke Desa {DESA2}, {tempat1}', vars), 'Dari Desa Hote ke Dinas Sosial, Desa Hote');
  assert.equal(fillPlaceholders('{desa3}', vars), '{desa3}');
});

test('P41 kodeAsing: numbered codes', () => {
  assert.equal(kodeAsing('{desa1} {Tempat2} {kecamatan3}'), '', 'template: number of places not known');
  assert.equal(kodeAsing('{desa} {desa2}', { jumlah: 2 }), '');
  assert.equal(kodeAsing('{desa3}', { jumlah: 2 }), 'Kode {desa3} tidak terisi: hari ini hanya ada 2 tempat tugas.');
  assert.equal(kodeAsing('{desa 2}'), 'Kode {desa 2} tidak dikenal. Maksud Anda {desa2}?');
  assert.equal(kodeAsing('{desa0}'), 'Kode {desa0} tidak dikenal. Maksud Anda {desa}?');
  assert.equal(kodeAsing('{desa2}', { foto: true }), 'Kode {desa2} tidak bisa dipakai di sini.');
});

test('P41 nomoriKode numbers the codes of the chosen place only', async () => {
  const { nomoriKode } = await import('../js/lib/text.js');
  assert.equal(nomoriKode('Dari Desa {desa} ({Kecamatan}) ke {desaBerikut} {desa3}', 2), 'Dari Desa {desa2} ({kecamatan2}) ke {desaBerikut} {desa3}');
});
