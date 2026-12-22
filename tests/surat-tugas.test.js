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
