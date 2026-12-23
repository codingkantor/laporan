// Data awal template kegiatan dan kategori foto, diambil dari baris berulang di file Word kantor.
// Spasi di akhir teks hasil sengaja: petugas melengkapi (jenis transportasi, jumlah responden).

export const SEED_TEMPLATES = [
  ['Berangkat dari Namrole menuju Desa {desa}', 'Tiba di kantor Desa {desa} menggunakan transportasi '],
  ['Koordinasi dengan Kepala Desa {desa}', 'Melapor dan meminta ijin pelaksanaan kegiatan {survei}. Kemudian Kepala Desa memberikan izin kegiatan.'],
  ['Pengenalan Wilayah SLS', 'Melakukan penelusuran wilayah SLS guna memastikan tempat tugas.'],
  ['Melakukan Pencacahan di Desa {desa}', 'Berhasil melakukan pendataan {survei} sebanyak  responden'],
  ['Istirahat', ''],
  ['Perjalanan dari Desa {desa} ke Desa {desaBerikut}', 'Perjalanan dilakukan menggunakan '],
  ['Melapor ke BPS dan berkoordinasi dengan PML', 'Melapor bahwa telah melakukan pendataan {survei} dan berkoordinasi dengan PML di kantor BPS Kabupaten Buru Selatan'],
  ['Membuat Laporan Perjalanan Dinas', 'Laporan Perjalanan Dinas {survei} telah selesai dibuat'],
].map(([kegiatan, hasil], i) => ({ kegiatan, hasil, urutan: i + 1 }));

export const SEED_CATEGORIES = [
  'Sampai di Desa {desa}',
  'Foto di Depan Kantor Desa {desa}',
  'Lapor ke Pejabat/Kepala Desa {desa}',
  'Kegiatan Pendataan di Desa {desa}',
  'Dokumentasi Transport perjalanan ke Desa {desa}',
].map((judul, i) => ({ judul, urutan: i + 1 }));
