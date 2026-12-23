import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEED_TEMPLATES, SEED_CATEGORIES } from '../js/seed.js';
import { SEED_DESA } from '../js/seed-desa.js';
import { toDesa } from '../js/lib/wilayah.js';

test('seed categories follow the Word documents (5, with {desa})', () => {
  assert.deepEqual(SEED_CATEGORIES.map((c) => c.judul), [
    'Sampai di Desa {desa}', 'Foto di Depan Kantor Desa {desa}', 'Lapor ke Pejabat/Kepala Desa {desa}',
    'Kegiatan Pendataan di Desa {desa}', 'Dokumentasi Transport perjalanan ke Desa {desa}']);
  assert.deepEqual(SEED_CATEGORIES.map((c) => c.urutan), [1, 2, 3, 4, 5]);
});

test('seed templates: 8 rows in order, koordinasi uses {survei}', () => {
  assert.equal(SEED_TEMPLATES.length, 8);
  assert.deepEqual(SEED_TEMPLATES.map((t) => t.urutan), [1, 2, 3, 4, 5, 6, 7, 8]);
  const k = SEED_TEMPLATES.find((t) => t.kegiatan === 'Koordinasi dengan Kepala Desa {desa}');
  assert.equal(k.hasil, 'Melapor dan meminta ijin pelaksanaan kegiatan {survei}. Kemudian Kepala Desa memberikan izin kegiatan.');
  assert.ok(SEED_TEMPLATES.every((t) => typeof t.hasil === 'string'));
});

test('seed desa: 81 desa in 6 kecamatan with unique 10-digit ids', () => {
  const d = SEED_DESA.map(toDesa);
  assert.equal(d.length, 81);
  assert.equal(new Set(d.map((x) => x.kecamatan)).size, 6);
  assert.equal(new Set(d.map((x) => x.id)).size, 81);
  assert.ok(d.every((x) => /^8109\d{6}$/.test(x.id)));
});

test('perjalanan template points to the next day desa', () => {
  assert.ok(SEED_TEMPLATES.some((t) => t.kegiatan === 'Perjalanan dari Desa {desa} ke Desa {desaBerikut}'));
});
