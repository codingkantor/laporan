import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pdfFileName, pdfFolderPath } from '../js/lib/filename.js';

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

test('pdfFolderPath', () => {
  assert.deepEqual(pdfFolderPath('2026-09-07'), ['Lapor Jejak', 'PDF', '2026', '09 - September']);
});
