import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatTempatTugas, fillPlaceholders, formatJam, nextJamMulai, extractNamaSurvei } from '../js/lib/text.js';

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

test('extractNamaSurvei', () => {
  assert.equal(extractNamaSurvei('Pendataan Survei Kesejahteraan Tahun 2026'), 'Survei Kesejahteraan');
  assert.equal(extractNamaSurvei('Melakukan Pendataan KSA Bulan Oktober Tahun 2026'), 'KSA Bulan Oktober');
  assert.equal(extractNamaSurvei('Pendataan Survei Komoditas Strategis (VKOMSTRAT2026) Triwulan III Tahun 2026'),
    'Survei Komoditas Strategis (VKOMSTRAT2026) Triwulan III');
});
