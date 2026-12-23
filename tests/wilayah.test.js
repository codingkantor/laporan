import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titleCase, parseWilayahTsv, toDesa } from '../js/lib/wilayah.js';
import { SEED_DESA } from '../js/seed-desa.js';
import { matchDesa } from '../js/lib/desa-match.js';

const HEADER_ROW = ['ID SLS', 'Kode Provinsi', 'Nama Provinsi', 'Kode Kabupaten/Kota', 'Nama Kabupaten/Kota',
  'Kode Kecamatan', 'Nama Kecamatan', 'Kode Desa', 'Nama Desa', 'Kode SLS', 'Nama SLS'].join('\t');

test('titleCase', () => {
  assert.equal(titleCase('OKI  LAMA'), 'Oki Lama');
  assert.equal(titleCase('FENA FAFAN'), 'Fena Fafan');
});

test('parseWilayahTsv dedupes SLS rows per desa', () => {
  const tsv = [HEADER_ROW, '\t\t\t', '(2)\t(3)\t(4)',
    '8109030007000100\t81\tMALUKU\t09\tBURU SELATAN\t030\tNAMROLE\t007\tOKI  LAMA\t0001\tLINGKUNGAN 1',
    '8109030007000200\t81\tMALUKU\t09\tBURU SELATAN\t030\tNAMROLE\t007\tOKI  LAMA\t0002\tLINGKUNGAN 2',
    '8109040009000100\t81\tMALUKU\t09\tBURU SELATAN\t040\tWAESAMA\t009\tHOTE\t0001\tDUSUN FATIBAN'].join('\r\n');
  assert.deepEqual(parseWilayahTsv(tsv), [
    { id: '8109030007', nama: 'Oki Lama', kecamatan: 'Namrole', kodeKecamatan: '030' },
    { id: '8109040009', nama: 'Hote', kecamatan: 'Waesama', kodeKecamatan: '040' }]);
});

test('parseWilayahTsv ignores garbage', () => {
  assert.deepEqual(parseWilayahTsv('halo\ndunia'), []);
});

test('seed has 81 desa in 6 kecamatan', () => {
  const list = SEED_DESA.map(toDesa);
  assert.equal(list.length, 81);
  assert.equal(new Set(list.map((d) => d.id)).size, 81);
  assert.equal(new Set(list.map((d) => d.kecamatan)).size, 6);
  assert.ok(list.some((d) => d.id === '8109021001' && d.nama === 'Mngeswaen' && d.kecamatan === 'Fena Fafan'));
});

test('matchDesa against real seed', () => {
  const list = SEED_DESA.map(toDesa);
  assert.deepEqual(matchDesa('Desa Oki Lama Kecamatan Namrole dan Desa Hote Kecamatan Waesama', list).map((x) => x.desaId),
    ['8109030007', '8109040009']);
  assert.deepEqual(matchDesa('Desa Leksula, Desa Waeturen, Desa Waewali, dan Desa Slealale Kecamatan Leksula', list).map((x) => x.desaId),
    ['8109020008', '8109020002', '8109020024', '8109020015']);
});

test('generateKode: next free code in the same kecamatan; offices get a reserved kecamatan code no real kecamatan uses', async () => {
  const { generateKode } = await import('../js/lib/wilayah.js');
  const list = [
    { id: '8109010001', nama: 'Waelo', kecamatan: 'Namrole' }, { id: '8109010002', nama: 'Elfule', kecamatan: 'Namrole' },
    { id: '8109020001', nama: 'Leksula', kecamatan: 'Leksula' },
    { id: '8109999001', nama: 'Dinas Pertanian Kabupaten Buru Selatan', kecamatan: '' },
  ];
  assert.equal(generateKode(list, { kecamatan: 'namrole', jenis: 'desa' }), '8109010003');
  assert.equal(generateKode(list, { kecamatan: '', jenis: 'instansi' }), '8109999002');
  assert.equal(generateKode(list, { kecamatan: 'Namrole', jenis: 'instansi' }), '8109999002'); // instansi tidak memakai kode kecamatan desa
  assert.equal(generateKode(list, { kecamatan: 'Kecamatan Baru', jenis: 'desa' }), '8109999002');
  // Kecamatan sungguhan berkode 999 → kode cadangan pindah ke 998.
  const real999 = [...list, { id: '8109999005', nama: 'Desa Jauh', kecamatan: 'Jauh' }];
  assert.equal(generateKode(real999, { jenis: 'instansi' }), '8109998001');
});
