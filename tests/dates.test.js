import { test } from 'node:test';
import assert from 'node:assert/strict';
import { daysInRange, formatHariTanggal, formatTanggal, formatTanggalTugas, jenisFromRange } from '../js/lib/dates.js';

test('daysInRange inclusive across month', () => {
  assert.deepEqual(daysInRange('2026-09-29', '2026-10-02'),
    ['2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02']);
  assert.deepEqual(daysInRange('2026-08-06', '2026-08-06'), ['2026-08-06']);
  assert.deepEqual(daysInRange('2026-08-07', '2026-08-06'), []);
});

test('formatHariTanggal', () => {
  assert.equal(formatHariTanggal('2026-08-06'), 'Kamis, 06 Agustus 2026');
  assert.equal(formatHariTanggal('2026-09-07'), 'Senin, 07 September 2026');
});

test('formatTanggal', () => assert.equal(formatTanggal('2026-08-31'), '31 Agustus 2026'));

test('formatTanggalTugas variants', () => {
  assert.equal(formatTanggalTugas('2026-08-06', '2026-08-06'), '6 Agustus 2026');
  assert.equal(formatTanggalTugas('2026-09-07', '2026-09-16'), '7 s.d 16 September 2026');
  assert.equal(formatTanggalTugas('2026-09-30', '2026-10-02'), '30 September s.d 2 Oktober 2026');
  assert.equal(formatTanggalTugas('2026-12-30', '2027-01-02'), '30 Desember 2026 s.d 2 Januari 2027');
});

test('jenisFromRange', () => {
  assert.equal(jenisFromRange('2026-08-06', '2026-08-06'), 'translok');
  assert.equal(jenisFromRange('2026-09-07', '2026-09-16'), 'perjadin');
});
