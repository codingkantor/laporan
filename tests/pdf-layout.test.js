import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildKegiatanBody, photoRows } from '../js/lib/pdf-layout.js';

test('rowSpan per day and consecutive numbering skipping empty days', () => {
  const days = [
    { date: '2026-08-06', rows: [
      { jamMulai: '08:00', jamSelesai: '08:20', kegiatan: 'Berangkat', hasil: 'Tiba' },
      { jamMulai: '08:20', jamSelesai: '08:40', kegiatan: 'Koordinasi', hasil: 'Izin' }] },
    { date: '2026-08-07', rows: [] },
    { date: '2026-08-08', rows: [{ jamMulai: '09:00', jamSelesai: '10:00', kegiatan: 'X', hasil: 'Y' }] }];
  const b = buildKegiatanBody(days);
  assert.equal(b.length, 3);
  assert.deepEqual(b[0][0], { content: '1', rowSpan: 2 });
  assert.deepEqual(b[0][1], { content: 'Kamis, 06 Agustus 2026', rowSpan: 2 });
  assert.equal(b[0][2], '08.00 – 08.20 WIT');
  assert.equal(b[0][3], 'Berangkat');
  assert.equal(b[0][4], 'Tiba');
  assert.equal(b[1].length, 3);
  assert.deepEqual(b[2][0], { content: '2', rowSpan: 1 });
});

test('photoRows', () => {
  assert.deepEqual(photoRows(1), [[0]]);
  assert.deepEqual(photoRows(2), [[0, 1]]);
  assert.deepEqual(photoRows(3), [[0, 1], [2]]);
  assert.deepEqual(photoRows(0), []);
});
