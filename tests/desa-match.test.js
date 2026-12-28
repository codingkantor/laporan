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

test('P40 dusun or kantor before ", Desa X" is kept as detail of that desa', () => {
  assert.deepEqual(matchDesa('Dusun Fatiban, Desa Hote Kecamatan Waesama', LIST),
    [{ desaId: 'd3', desa: 'Hote', kecamatan: 'Waesama', jenis: 'desa', detail: 'Dusun Fatiban' }]);
  assert.deepEqual(matchDesa('Kantor BPS Kabupaten Buru Selatan, Desa Oki Lama Kecamatan Namrole', LIST).map((x) => [x.desaId, x.detail]),
    [['d2', 'Kantor BPS Kabupaten Buru Selatan']]);
});

test('P40 dusun or kantor without its own desa becomes a place of its own', () => {
  const [k] = matchDesa('Kantor BPS Kabupaten Buru Selatan', LIST);
  assert.equal(k.desa, 'Kantor BPS Kabupaten Buru Selatan');
  assert.match(k.desaId, /^manual-/);
  const two = matchDesa('Desa Leksula Kecamatan Leksula dan Dusun Fatiban, Desa Hote Kecamatan Waesama', LIST);
  assert.deepEqual(two.map((x) => [x.desaId, x.detail]), [['d4', undefined], ['d3', 'Dusun Fatiban']]);
  assert.deepEqual(matchDesa('Kantor BPS dan Desa Hote Kecamatan Waesama', LIST).map((x) => x.detail), [undefined, undefined]);
});

test('P40 an office that is in the list still matches the list', () => {
  const list = [...LIST, { id: 'k1', nama: 'Kantor Camat Waesama', kecamatan: 'Waesama' }];
  assert.deepEqual(matchDesa('Kantor Camat Waesama, Desa Hote Kecamatan Waesama', list).map((x) => x.desaId), ['k1', 'd3']);
});
