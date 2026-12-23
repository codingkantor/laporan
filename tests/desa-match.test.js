import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchDesa, levenshtein } from '../js/lib/desa-match.js';

const LIST = [
  { id: 'd1', nama: 'Mngeswaen', kecamatan: 'Fena Fafan' },
  { id: 'd2', nama: 'Oki Lama', kecamatan: 'Namrole' },
  { id: 'd3', nama: 'Hote', kecamatan: 'Waesama' },
  { id: 'd4', nama: 'Leksula', kecamatan: 'Leksula' },
  { id: 'd5', nama: 'Waewali', kecamatan: 'Leksula' },
];

test('levenshtein', () => {
  assert.equal(levenshtein('kitten', 'sitting'), 3);
  assert.equal(levenshtein('', 'abc'), 3);
});

test('exact and typo match', () => {
  assert.deepEqual(matchDesa('Desa Mngeswaen Kecamatan Fena Fafan', LIST),
    [{ desaId: 'd1', desa: 'Mngeswaen', kecamatan: 'Fena Fafan', jenis: 'desa' }]);
  assert.equal(matchDesa('Desa Mngeswaon Kecamatan Fena Fafan', LIST)[0].desaId, 'd1');
});

test('multiple desa and kecamatan', () => {
  assert.deepEqual(matchDesa('Desa Oki Lama Kecamatan Namrole dan Desa Hote Kecamatan Waesama', LIST).map((x) => x.desaId), ['d2', 'd3']);
  assert.deepEqual(matchDesa('Desa Leksula dan Desa Waewali Kecamatan Leksula', LIST).map((x) => x.desaId), ['d4', 'd5']);
});

test('unknown desa kept with null id', () => {
  assert.deepEqual(matchDesa('Desa Antah Kecamatan Berantah', LIST),
    [{ desaId: null, desa: 'Antah', kecamatan: 'Berantah' }]);
});

test('empty or null text returns []', () => {
  assert.deepEqual(matchDesa('', LIST), []);
  assert.deepEqual(matchDesa(null, LIST), []);
});
