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

// P40: nama = isian "Nama" atau "Kepada" sesudah "Memberi tugas (kepada)"; Pembebanan ditulis apa adanya.
const MENIMBANG = `SURAT TUGAS
NOMOR : T-158/81093/VS.330/2026
Menimbang : a. Surat Kepala Badan Pusat Statistik Provinsi Maluku Nomor B-42/81000/DL.230/2026 tentang Kegiatan Statistik Tahun Anggaran 2026;
b. bahwa maka perlu menugaskan petugas dalam surat tugas ini untuk melaksanakan kegiatan tersebut;
Mengingat : 1. Undang-Undang Nomor 16 Tahun 1997 tentang Statistik;
`;
const SIGN = 'Namrole, 29 Oktober 2026\nKepala BPS Kabupaten Buru\nSelatan\nCitra Wally, SE.\nNIP. 199001012020121001';
const isian = (nama) => [nama, 'Melakukan Perjalanan Dinas dalam Rangka Pendataan\nSurvei Tanaman Pangan/Ubinan Palawija Subround 3\nTahun 2026 di Dusun Fatiban, Desa Hote Kecamatan\nWaesama',
  '2 November 2026 s.d. 4 November 2026', 'WA 8130 BMA 007 005 524113'];
const LAYOUTS = {
  'one row per line': (l, v) => l.map((x, i) => `${x} : ${v[i]}`),
  'labels with colons, then values': (l, v) => [...l.map((x) => `${x} :`), ...v],
  'labels, then values with colons': (l, v) => [...l, ...v.map((x) => `: ${x}`)],
  'labels, colons, values': (l, v) => [...l, ...l.map(() => ':'), ...v],
  'one cell per line': (l, v) => l.flatMap((x, i) => [x, ':', v[i]]),
};
for (const [name, make] of Object.entries(LAYOUTS)) {
  test(`P40 ${name}: nama and pembebanan for Kepada and Nama letters`, () => {
    const a = parseSuratTugas(`${MENIMBANG}Memberi Tugas\n${make(['Kepada', 'Untuk', 'Waktu Pelaksanaan', 'Pembebanan'], isian('Budi Mahulete')).join('\n')}\n${SIGN}`);
    assert.equal(a.nama, 'Budi Mahulete');
    assert.equal(a.pembebanan, 'WA 8130 BMA 007 005 524113');
    assert.equal(a.tempatText, 'Dusun Fatiban, Desa Hote Kecamatan Waesama');
    assert.equal(a.tanggalSelesai, '2026-11-04');

    const v = isian('Johan Latuconsina'); v.splice(1, 0, '-'); v[4] = 'GG.8130.BMA.007.005.0A.524113.000711';
    const b = parseSuratTugas(`${T109_HEAD}${make(['Nama', 'Jabatan', 'Tujuan/Tugas', 'Waktu Pelaksanaan', 'Pembebanan'], v).join('\n')}\n${SIGN}`);
    assert.equal(b.nama, 'Johan Latuconsina');
    assert.equal(b.pembebanan, 'GG.8130.BMA.007.005.0A.524113.000711');
  });
}

test('P40 nama only comes from after "Memberi tugas"; an empty one is not guessed', () => {
  const lain = 'Nama : Citra Wally\nJabatan : Kepala\n';
  assert.equal(parseSuratTugas(`${lain}Memberi tugas kepada:\nNama : Andi Lestaluhu\nJabatan : Mitra BPS`).nama, 'Andi Lestaluhu');
  assert.equal(parseSuratTugas('Memberi Tugas Kepada:\nNama : Andi Lestaluhu\nJabatan : Mitra BPS').nama, 'Andi Lestaluhu');
  assert.equal(parseSuratTugas('Memberi Tugas Kepada : Andi Lestaluhu Untuk : Melakukan Pendataan KSA Tahun 2026').nama, 'Andi Lestaluhu');
  assert.equal(parseSuratTugas('Kepada : Andi Lestaluhu\nUntuk : Melakukan Pendataan KSA Tahun 2026').nama, 'Andi Lestaluhu', 'marker not read');
  assert.equal(parseSuratTugas('Memberi tugas kepada:\nNama :\nJabatan : Mitra BPS').nama, null);
});

test('P40 pembebanan is copied as written, whatever its form', () => {
  const p = (s) => parseSuratTugas(s).pembebanan;
  assert.equal(p('Waktu Pelaksanaan : 6 Agustus 2026\nPembebanan : DIPA BPS Kabupaten Buru Selatan 2026\nNamrole, 1 Agustus 2026'), 'DIPA BPS Kabupaten Buru Selatan 2026');
  assert.equal(p('Pembebanan : WA 8130 BMA 007 005 524113 Namrole, 1 Agustus 2026'), 'WA 8130 BMA 007 005 524113');
  assert.equal(p('Pembebanan :\nNamrole, 1 Agustus 2026'), null);
});

// Dari layar pengguna (T-158): OCR menulis kolom label sebelum "Memberi Tugas", nilainya sesudahnya.
test('P40 label column before "Memberi Tugas", values after it: the marker is never the name', () => {
  const v = isian('Budi Mahulete'), L4 = 'Kepada\nUntuk\nWaktu Pelaksanaan\nPembebanan\n';
  const nama = (s) => parseSuratTugas(`${MENIMBANG}${s}\n${SIGN}`).nama;
  assert.equal(nama(`${L4}Memberi Tugas\n${v.join('\n')}`), 'Budi Mahulete');
  assert.equal(nama(`${L4}Memberi Tugas\n${v.map((x) => `: ${x}`).join('\n')}`), 'Budi Mahulete');
  assert.equal(nama(`${L4}Memberi Tugas\n:\n:\n:\n:\n${v.join('\n')}`), 'Budi Mahulete');
  assert.equal(nama(`${L4}:\n:\n:\n:\nMemberi Tugas\n${v.join('\n')}`), 'Budi Mahulete');
  assert.equal(nama(`${L4}${v.join('\n')}\nMemberi Tugas`), 'Budi Mahulete', 'marker last');
  assert.equal(nama(`${L4}Memberi Tugas\n${v.slice(1).join('\n')}`), null, 'name not read: not guessed');
  const t109 = `${T109_LABELS}${T109_HEAD}Johan Latuconsina\nMitra BPS\n${v.slice(1).join('\n')}`;
  assert.equal(parseSuratTugas(t109).nama, 'Johan Latuconsina');
});

// OCR Drive bisa menulis blok surat dalam urutan apa pun; nama tidak boleh salah di urutan mana pun.
const permutasi = (a) => (a.length < 2 ? [a] : a.flatMap((x, i) => permutasi([...a.slice(0, i), ...a.slice(i + 1)]).map((r) => [x, ...r])));
function cobaSemuaUrutan(blok, nama) {
  const salah = [];
  for (const urutan of permutasi(Object.keys(blok))) {
    const hasil = parseSuratTugas(urutan.map((k) => blok[k]).join('\n')).nama;
    if (hasil !== nama) salah.push(`${urutan.join(' > ')}: ${hasil}`);
  }
  assert.deepEqual(salah.slice(0, 5), [], `${salah.length} urutan salah`);
}
const TTD = 'Namrole, 26 Agustus 2026\nKepala BPS Kabupaten\nBuru Selatan\nCitra Wally, SE.';
for (const [bentuk, titik, awalan] of [['no colons', '', ''], ['colon column', ':\n:\n:\n:\n:', ''], ['values with colons', '', ': ']]) {
  test(`nama right in every block order, Nama/Jabatan letter (${bentuk})`, () => {
    const nilai = (jabatan) => ['Johan Latuconsina', jabatan, 'Melakukan Pemutakhiran SLS Survei Ubinan Palawija\nSubround 3 Tahun 2026 di Desa Waelikut Kecamatan\nWaesama',
      '29 Agustus 2026 s.d 29 Agustus 2026', 'GG.8130.BMA.007.005.0A.524113.000711'].map((x) => awalan + x).join('\n');
    for (const jabatan of ['Mitra BPS', '-']) {
      cobaSemuaUrutan({ kop: 'BADAN PUSAT STATISTIK\nKABUPATEN BURU SELATAN\nSURAT TUGAS\nNOMOR : T-109/81093/VS.310/2026', yang: 'Yang bertandatangan di bawah ini:',
        kepala: 'Kepala BPS Kabupaten Buru Selatan', memberi: 'Memberi tugas kepada:', label: `${T109_LABELS}${titik}`, nilai: nilai(jabatan), ttd: TTD }, 'Johan Latuconsina');
    }
  });
  test(`nama right in every block order, Kepada/Untuk letter (${bentuk})`, () => {
    cobaSemuaUrutan({ kop: 'BADAN PUSAT STATISTIK\nKABUPATEN BURU SELATAN\nSURAT TUGAS\nNOMOR : T-158/81093/VS.330/2026', menimbang: 'Menimbang\nMengingat',
      isi: MENIMBANG.split('\n').slice(2).join('\n').replace(/Menimbang : |Mengingat : /g, ''), memberi: 'Memberi Tugas', label: `Kepada\nUntuk\nWaktu Pelaksanaan\nPembebanan\n${titik}`,
      nilai: isian('Budi Mahulete').map((x) => awalan + x).join('\n'), ttd: TTD }, 'Budi Mahulete');
  });
}

test('nama kept whole when OCR puts all values on one line', () => {
  const s = `${T109_HEAD}Nama Jabatan Tujuan/Tugas Waktu Pelaksanaan Pembebanan\n: Johan Latuconsina : Mitra BPS : Melakukan Pendataan KSA Tahun 2026 di Desa Hote`;
  assert.equal(parseSuratTugas(s).nama, 'Johan Latuconsina');
});

// ── Tanggal pelaksanaan dalam berbagai penulisan ───────────────────────
const surat = (waktu) => `SURAT TUGAS\nNOMOR : T-99/81093/VS.330/2026\nMenimbang : a. Surat tanggal 5 Januari 2026 dan 6 Januari 2026\nMemberi tugas kepada:
Nama : Andi Lestaluhu\nJabatan : Mitra BPS\nTujuan/Tugas : Melakukan Pendataan Lapangan Survei Ubinan Subround 2 Tahun 2026 di Desa Waelikut
Waktu Pelaksanaan : ${waktu}\nPembebanan : GG.8130.BMA.007.005.0A.524113\nNamrole, 1 Agustus 2026\nKepala BPS`;
const waktu = (text) => { const r = parseSuratTugas(text); return [r.tanggalMulai, r.tanggalSelesai]; };

test('execution dates: every common way of writing them', () => {
  const NOV = ['2026-11-03', '2026-11-13'], AGU = ['2026-08-13', '2026-08-13'], SATU = ['2026-11-03', '2026-11-03'];
  const kasus = [
    [AGU, ['13 Agustus s.d. 13 Agustus 2026', '13 Agustus 2026', '13 AGUSTUS 2026', '13 Agustus 2026 s.d. 13 Agustus', '1 (satu) hari, 13 Agustus 2026', '13 Agustus 2026 (1 hari)',
      '13 Agustus s.d.13 Agustus 2026', '13 Agustus s.d. 13\nAgustus 2026', '13 Agustus s,d. 13 Agustus 2026', 'l3 Agustus s.d. 13 Agustus 2026', '13 Agustus 2O26', '13Agustus 2026', '13Agustus2026', '13 Agustu5 2026', '13 Agt 2026', '13 Ags. 2026']],
    [NOV, ['3', '3 November', '3 November 2026', '03 Nov 2026', 'Selasa, 3 November 2026', 'tanggal 3'].flatMap((a) => ['s.d.', 's.d', 's/d', 'sd', 's. d.', 'S.D.', '-', '–', 'sampai', 'sampai dengan', 'hingga'].map((p) => `${a} ${p} 13 November 2026`))],
    [NOV, ['3-13 November 2026', '3 s.d. 13 Nopember 2026', '3 s.d. tanggal 13 November 2026', '3 Nov 2026 s.d. Jumat, 13 Nov 2026', '03/11/2026 s.d. 13/11/2026', '03-11-2026 s.d. 13-11-2026', '03.11.2026 s.d.13.11.2026', '03/11/2026-13/11/2026', '2026-11-03 s.d. 2026-11-13']],
    [['2026-11-03', '2026-11-05'], ['3, 4 dan 5 November 2026', '3, 4, dan 5 November 2026', '3 dan 5 November 2026', '3 November 2026 dan 5 November 2026', '3 & 5 November 2026']],
    [['2026-12-30', '2027-01-02'], ['30 Desember 2026 s.d. 2 Januari 2027', '30 Desember s.d. 2 Januari 2027', '30 Desember 2026 s.d. 2 Januari']],
    [['2026-10-30', '2026-11-02'], ['30 Oktober s.d. 2 November 2026']],
    [['2026-02-03', '2026-02-03'], ['3 Pebruari 2026', '3 Feb 2026']],
    [['2026-06-03', '2026-07-04'], ['3 Juni s.d. 4 Juli 2026', '3 Jun1 s.d. 4 Ju1i 2026']],
    [SATU, ['3 November 2026', '03/11/2026', 'Selasa, 3 November 2026', 'Hari/Tanggal: Selasa / 3 November 2026']],
    [['2026-11-03', null], ['3 November 2026 s.d. selesai', '3 November 2026 s.d. l? Nxvxmber 2026']],
    [[null, null], ['31 November 2026', '13 s.d. 3 November 2026', '30 s.d. 2 Januari 2027', '3 November', '32 Agustus 2026', 'selesai', '', '1 Januari 2026 s.d. 13 November 2028']],
  ];
  const salah = [];
  for (const [harap, daftar] of kasus) for (const w of daftar) {
    const r = waktu(surat(w));
    if (String(r) !== String(harap)) salah.push(`${w}: ${r}`);
  }
  assert.deepEqual(salah, []);
  const r = parseSuratTugas(surat('3 s.d. 13 November 2026'));
  assert.deepEqual([r.tempatText, r.pembebanan, r.nama], ['Desa Waelikut', 'GG.8130.BMA.007.005.0A.524113', 'Andi Lestaluhu']);
});

test('execution dates found in any block order; signature date never used', () => {
  const nilai = (w) => ['Andi Lestaluhu', 'Mitra BPS', 'Melakukan Pendataan Ubinan Tahun 2026 di Desa Waelikut', w, 'GG.8130.BMA.007.005.0A.524113'].join('\n');
  for (const [w, harap] of [['3 s.d. 13 November 2026', ['2026-11-03', '2026-11-13']], ['3 November 2026', ['2026-11-03', '2026-11-03']], ['3 dan 4 November 2026', ['2026-11-03', '2026-11-04']]]) {
    const blok = ['SURAT TUGAS\nNOMOR : T-99/81093/VS.330/2026', 'Memberi tugas kepada:', 'Nama\nJabatan\nTujuan/Tugas\nWaktu Pelaksanaan\nPembebanan', nilai(w), 'Namrole, 1 Agustus 2026\nKepala BPS'];
    for (const u of permutasi(blok)) {
      const r = parseSuratTugas(u.join('\n'));
      assert.deepEqual([r.tanggalMulai, r.tanggalSelesai, r.tempatText], [...harap, 'Desa Waelikut'], u.join('\n'));
    }
  }
  assert.deepEqual(waktu('SURAT TUGAS\nWaktu Pelaksanaan :\nPembebanan :\nNamrole,\n1 Agustus 2026'), [null, null]);
  assert.deepEqual(waktu('SURAT TUGAS\nWaktu Pelaksanaan :\nPembebanan :\nPada tanggal\n: 1 Agustus 2026'), [null, null]);
});
