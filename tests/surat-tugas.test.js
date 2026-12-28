import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSuratTugas } from '../js/lib/surat-tugas.js';

const LINEAR = `BADAN PUSAT STATISTIK
KABUPATEN BURU SELATAN
SURAT TUGAS
NOMOR : T-159B/81093/VS.330/2026
Yang bertandatangan di bawah ini:
Kepala BPS Kabupaten Buru Selatan
Memberi tugas kepada:
Nama : Marvel Jisen Solissa
Jabatan : -
Tujuan/Tugas : Melakukan Pendataan KSA Bulan Oktober Tahun
2026 di Desa Mngeswaen Kecamatan Fena Fafan
Waktu Pelaksanaan 26 Oktober 2026 s.d. 26 Oktober 2026
Pembebanan GG 8130 BMA 007 005 A 524113
Namrole, 23 Oktober 2026`;

// OCR dua kolom: label dulu, nilai belakangan
const COLUMNS = `SURAT TUGAS
NOMOR : T-112/8109/VS.330/2026
Nama
Jabatan
Tujuan/Tugas
Waktu Pelaksanaan
Pembebanan
: Melsi Solin Syauta
: -
: Melakukan Pendataan Survei Kesejahteraan Tahun 2026 di Desa Leksula dan Desa
Waewali Kecamatan Leksula
7 September 2026 s.d. 16 September 2026
GG.8130.BMA,005 052 A 524113
Namrole, 5 September 2026`;

test('parses linear layout', () => {
  assert.deepEqual(parseSuratTugas(LINEAR), {
    nomor: 'T-159B/81093/VS.330/2026', nama: 'Marvel Jisen Solissa',
    kegiatan: 'Melakukan Pendataan KSA Bulan Oktober Tahun 2026',
    tempatText: 'Desa Mngeswaen Kecamatan Fena Fafan',
    tanggalMulai: '2026-10-26', tanggalSelesai: '2026-10-26',
    pembebanan: 'GG 8130 BMA 007 005 A 524113',
  });
});

test('parses two-column layout', () => {
  const r = parseSuratTugas(COLUMNS);
  assert.equal(r.nomor, 'T-112/8109/VS.330/2026');
  assert.equal(r.nama, 'Melsi Solin Syauta');
  assert.equal(r.kegiatan, 'Melakukan Pendataan Survei Kesejahteraan Tahun 2026');
  assert.equal(r.tempatText, 'Desa Leksula dan Desa Waewali Kecamatan Leksula');
  assert.equal(r.tanggalMulai, '2026-09-07');
  assert.equal(r.tanggalSelesai, '2026-09-16');
  assert.equal(r.pembebanan, 'GG.8130.BMA,005 052 A 524113');
});

test('garbage text returns nulls, no throw', () => {
  const r = parseSuratTugas('foto buram ###');
  assert.deepEqual(Object.values(r), [null, null, null, null, null, null, null]);
  assert.doesNotThrow(() => parseSuratTugas(''));
  assert.doesNotThrow(() => parseSuratTugas(undefined));
});

test('ignores signing date "Namrole, ..."', () => {
  assert.equal(parseSuratTugas(LINEAR).tanggalMulai, '2026-10-26');
  const onlySign = parseSuratTugas('NOMOR : T-1/2/VS.3/2026\nNamrole, 23 Oktober 2026');
  assert.equal(onlySign.tanggalMulai, null);
});

test('single date without range', () => {
  const r = parseSuratTugas('Waktu Pelaksanaan : 6 Agustus 2026\nPembebanan : GG 8130 BMA 007 005 A 524113');
  assert.equal(r.tanggalMulai, '2026-08-06');
  assert.equal(r.tanggalSelesai, '2026-08-06');
});

// Surat "Menimbang / Mengingat / Memberi Tugas / Kepada / Untuk": "untuk melakukan kegiatan tersebut" muncul lebih dulu.
const KEPADA_UNTUK = `SURAT TUGAS NOMOR : T-245/81093/VS.310/2026
Menimbang : 1. Surat Plh. Kepala Badan Pusat Statistik Provinsi Maluku No. B-1020/81000/DL.230/2026 Perihal Survei Ubinan 2027
2. bahwa dalam rangka pengawasan pelaksanaan Kegiatan Pemutakhiran Survei Ubinan Tanaman Pangan Palawija Subround 1 Tahun 2027, BPS Kabupaten Buru Selatan menugaskan petugas pengawas sesuai dengan ketentuan yang berlaku
3. bahwa untuk memenuhi ketentuan butir 1, maka perlu menugaskan Pegawai BPS Kabupaten Buru Selatan tersebut dalam Surat Tugas ini untukmelakukan kegiatan tersebut
Mengingat : 1. Undang-Undang Nomor 16 Tahun 1997 tentang Statistik;
Memberi Tugas
Kepada : Andi Lestaluhu, S.Tr.Stat.
Untuk : Melakukan Perjalanan Dinas dalam Rangka Pengawasan Pemutakhiran UTP Tanaman Pangan Survei Ubinan Palawija Subround 1 Tahun 2027 di
Desa Waelikut dan Desa Waemasing di Kecamatan Waisama pada tanggal 21 Desember 2026 s.d. 23 Desember 2026
Pembebanan : GG 8130 BMA 007 052 A 524113 1
Namrole, 18 Desember 2026`;

test('format Kepada/Untuk: kegiatan from "Untuk :", place stops before "pada tanggal", name from "Kepada :"', () => {
  assert.deepEqual(parseSuratTugas(KEPADA_UNTUK), {
    nomor: 'T-245/81093/VS.310/2026', nama: 'Andi Lestaluhu, S.Tr.Stat.',
    kegiatan: 'Melakukan Perjalanan Dinas dalam Rangka Pengawasan Pemutakhiran UTP Tanaman Pangan Survei Ubinan Palawija Subround 1 Tahun 2027',
    tempatText: 'Desa Waelikut dan Desa Waemasing Kecamatan Waisama',
    tanggalMulai: '2026-12-21', tanggalSelesai: '2026-12-23',
    pembebanan: 'GG 8130 BMA 007 052 A 524113 1',
  });
});

test('"Desa X di Kecamatan Y" and the typo "di Desa di Desa X" drop the extra "di"; trailing ":" of the next column is cut', () => {
  const lektama = `SURAT TUGAS NOMOR : T-508/81094/VS.330/2026 Yang bertandatangan di bawah ini: Kepala BPS Kabupaten Buru Selatan Memberi tugas kepada:
Nama
Jabatan
Tujuan/Tugas
Waktu Pelaksanaan
Pembebanan
: Maria Tasidjawa
: Petugas Pendataan Lapangan (PPL Survei)
: Melakukan kunjungan dalam kota dalam rangka Pemutakhiran Daftar Rumah Tangga Triwulan I Survei Pola Konsumsi Rumah Tangga (SPKRT) Tahun 2027 di Desa Lektama di Kecamatan
Namrole
: 07 Desember 2026 s.d. 07 Desember 2026
: GG 2903 BMA 007 051 A 524113 1
Transport lokal SPKRT`;
  const a = parseSuratTugas(lektama);
  assert.equal(a.tempatText, 'Desa Lektama Kecamatan Namrole');
  assert.equal(a.pembebanan, 'GG 2903 BMA 007 051 A 524113 1');
  assert.equal(a.nama, 'Maria Tasidjawa', '"kepada:" in lower case is not the name label');

  const ganda = parseSuratTugas(`Nama : Johan Latuconsina
Jabatan : -
Tujuan/Tugas : Melakukan Pendataan KSA Bulan Maret Tahun 2026
di Desa di Desa Mngeswaen Kecamatan Fena Fafan
Waktu Pelaksanaan 25 Maret 2026 s.d. 25 Maret 2026
Pembebanan GG 2910 BMA.007 051.0A 524113
Namrole, 24 Maret 2026`);
  assert.equal(ganda.tempatText, 'Desa Mngeswaen Kecamatan Fena Fafan');
  assert.equal(ganda.pembebanan, 'GG 2910 BMA.007 051.0A 524113');
});

test('nama stops before the next label (Tujuan/Tugas, Untuk, NIP, ...)', () => {
  assert.equal(parseSuratTugas('Nama : Maria Tasidjawa Tujuan/Tugas : Melakukan Pendataan KSA Tahun 2026').nama, 'Maria Tasidjawa');
  assert.equal(parseSuratTugas('Nama : MARIA TASIDJAWA, S.ST\nUntuk : Melakukan Pendataan KSA Tahun 2026').nama, 'MARIA TASIDJAWA, S.ST');
  assert.equal(parseSuratTugas('Nama : Johan Latuconsina NIP : 199001012020121001').nama, 'Johan Latuconsina');
});

// Surat tugas berbentuk tabel tanpa garis (T-109): OCR Drive bisa memisah label, titik dua, dan nilai per kolom.
const T109_HEAD = 'SURAT TUGAS\nNOMOR : T-109/81093/VS.310/2026\nYang bertandatangan di bawah ini:\nKepala BPS Kabupaten Buru Selatan\nMemberi tugas kepada:\n';
const T109_LABELS = 'Nama\nJabatan\nTujuan/Tugas\nWaktu Pelaksanaan\nPembebanan\n';
const T109_VALUES = 'Gafur Pontororeng\nMitra BPS\nMelakukan Pemutakhiran SLS Survei Ubinan Palawija\nSubround 3 Tahun 2026 di Desa Waelikut Kecamatan\nWaesama\n29 Agustus 2026 s.d 29 Agustus 2026\nGG.8130.BMA.007.005.0A.524113.000711\n';

test('nama from a borderless table: labels, a column of colons, then values', () => {
  const r = parseSuratTugas(T109_HEAD + T109_LABELS + ':\n:\n:\n:\n:\n' + T109_VALUES);
  assert.equal(r.nama, 'Gafur Pontororeng');
  assert.equal(r.kegiatan, 'Melakukan Pemutakhiran SLS Survei Ubinan Palawija Subround 3 Tahun 2026');
  assert.equal(r.tanggalMulai, '2026-08-29');
});

test('nama from a borderless table: labels, then values without colons', () => {
  assert.equal(parseSuratTugas(T109_HEAD + T109_LABELS + T109_VALUES).nama, 'Gafur Pontororeng');
});

test('nama from a borderless table: one cell per line (Nama / : / value)', () => {
  const rows = 'Nama\n:\nGafur Pontororeng\nJabatan\n:\nMitra BPS\nTujuan/Tugas\n:\nMelakukan Pemutakhiran SLS Survei Ubinan Palawija Subround 3 Tahun 2026 di Desa Waelikut Kecamatan Waesama\n';
  assert.equal(parseSuratTugas(T109_HEAD + rows).nama, 'Gafur Pontororeng');
});

test('nama from a borderless table: every label with its colon, then the values (a label is never the name)', () => {
  const labels = 'Nama :\nJabatan :\nTujuan/Tugas :\nWaktu Pelaksanaan :\nPembebanan :\n';
  assert.equal(parseSuratTugas(T109_HEAD + labels + T109_VALUES).nama, 'Gafur Pontororeng');
  const mixed = 'Nama : Jabatan\n: Gafur Pontororeng\n: Mitra BPS\n';
  assert.equal(parseSuratTugas(T109_HEAD + mixed).nama, 'Gafur Pontororeng');
});
