import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pdfFileName, judulLaporan } from '../js/lib/filename.js';

test('pdfFileName', () => {
  assert.equal(pdfFileName({ userName: 'Melsi Solin Syauta', jenis: 'perjadin', namaSurvei: 'Survei Kesejahteraan',
    tanggalMulai: '2026-09-07', tanggalSelesai: '2026-09-16' }),
    'Melsi Solin Syauta - Perjalanan Dinas - Survei Kesejahteraan - 07-16 Sep 2026.pdf');
  assert.equal(pdfFileName({ userName: 'Gafur Pontororeng', jenis: 'translok', namaSurvei: 'Survei Ubinan',
    tanggalMulai: '2026-08-06', tanggalSelesai: '2026-08-06' }),
    'Gafur Pontororeng - Translok - Survei Ubinan - 06 Agu 2026.pdf');
  assert.equal(pdfFileName({ userName: 'A', jenis: 'perjadin', namaSurvei: 'X/Y: "Z"',
    tanggalMulai: '2026-09-30', tanggalSelesai: '2026-10-02' }),
    'A - Perjalanan Dinas - XY Z - 30 Sep-02 Okt 2026.pdf');
});

test('fotoFileNames: uploaded photos numbered in PDF order, named after their group', async () => {
  const { fotoFileNames } = await import('../js/lib/filename.js');
  const r = {
    driveFiles: { a: 'dA', b: 'dB', d: 'dD' },
    fotoSections: [
      { judul: 'Dokumentasi Kegiatan Pendataan di Desa Leksula', groups: [
        { judul: 'Sampai di Desa Leksula', photos: [{ id: 'a' }] },
        { judul: 'Kegiatan: Pendataan', photos: [{ id: 'c' }, { id: 'b' }] }] },
      { judul: 'Dokumentasi Transport', custom: true, groups: [{ judul: '', photos: [{ id: 'd' }] }] }],
  };
  assert.deepEqual(fotoFileNames(r), [
    { id: 'dA', name: '01 - Sampai di Desa Leksula' },
    { id: 'dB', name: '03 - Kegiatan Pendataan' }, // c belum terunggah: nomornya tetap terpakai
    { id: 'dD', name: '04 - Dokumentasi Transport' }]);
});

test('judulLaporan: Translok = Laporan Kunjungan, Perjalanan Dinas tetap', () => {
  assert.equal(judulLaporan('translok'), 'LAPORAN KUNJUNGAN');
  assert.equal(judulLaporan('perjadin'), 'LAPORAN PERJALANAN DINAS');
});
