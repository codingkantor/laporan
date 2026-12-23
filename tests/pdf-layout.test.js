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

test('pageRule: desa section starts a page, its groups flow; transport starts a page and leaves the rest blank', async () => {
  const { pageRule, sectionNewPage } = await import('../js/lib/pdf-layout.js');
  const desa = { desaId: 'a', judul: 'Dokumentasi Kegiatan Pendataan di Desa A' };
  assert.equal(sectionNewPage(desa), true);
  assert.equal(sectionNewPage({ desaId: null, judul: 'Bagian Tambahan', custom: true }), false);
  assert.deepEqual(pageRule(desa, { judul: 'Sampai di Desa A' }), { newPage: false, blankAfter: false });
  assert.deepEqual(pageRule(desa, { judul: 'Kegiatan Pendataan di Desa A' }), { newPage: false, blankAfter: false });
  assert.deepEqual(pageRule(desa, { judul: 'dokumentasi transport perjalanan ke Desa A' }), { newPage: true, blankAfter: true });
  assert.deepEqual(pageRule({ desaId: null, judul: 'Bagian Tambahan (Transport)', custom: true }, { judul: '' }), { newPage: true, blankAfter: true });
});

test('fitBox keeps the aspect ratio and centers inside the box', async () => {
  const { fitBox } = await import('../js/lib/pdf-layout.js');
  assert.deepEqual(fitBox(400, 100, 40, 20), { w: 40, h: 10, x: 0, y: 5 });   // lebar: penuh lebar, tengah vertikal
  assert.deepEqual(fitBox(100, 100, 40, 20), { w: 20, h: 20, x: 10, y: 0 });  // persegi: penuh tinggi, tengah horizontal
  assert.deepEqual(fitBox(0, 0, 40, 20), { w: 40, h: 20, x: 0, y: 0 });       // ukuran tidak diketahui
});
