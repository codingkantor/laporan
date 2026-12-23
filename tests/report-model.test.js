import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newReport, syncDays, buildFotoSections, validateReport, bulanOf, applySuratTugas, fillDayDesa, sameContent } from '../js/lib/report-model.js';

test('newReport defaults', () => {
  const r = newReport({ id: 'r1', userId: 'u1', userName: 'Melsi', today: '2026-09-16' });
  assert.equal(r.id, 'r1');
  assert.equal(r.status, 'draft');
  assert.equal(r.jenis, 'perjadin');
  assert.equal(r.kotaTtd, 'Namrole');
  assert.equal(r.tanggalTtd, '2026-09-16');
  assert.deepEqual(r.days, []);
  assert.deepEqual(r.fotoSections, []);
  assert.equal(r.nomorSurat, '');
});

test('syncDays keeps existing, adds new with previous desa', () => {
  const days = [{ date: '2026-09-07', desaId: 'd4', rows: [{ kegiatan: 'A' }] }];
  const r = syncDays(days, '2026-09-07', '2026-09-09', 'd9');
  assert.deepEqual(r.days.map((d) => d.date), ['2026-09-07', '2026-09-08', '2026-09-09']);
  assert.equal(r.days[0].rows[0].kegiatan, 'A');
  assert.equal(r.days[1].desaId, 'd4');
  assert.equal(r.days[2].desaId, 'd4');
  assert.deepEqual(r.droppedWithData, []);
});

test('syncDays first new day uses default desa', () => {
  assert.equal(syncDays([], '2026-09-07', '2026-09-07', 'd9').days[0].desaId, 'd9');
});

test('syncDays reports dropped days that had rows', () => {
  const days = [
    { date: '2026-09-07', desaId: 'd4', rows: [{ kegiatan: 'A' }] },
    { date: '2026-09-08', desaId: 'd4', rows: [] },
    { date: '2026-09-09', desaId: 'd4', rows: [{ kegiatan: 'B' }] }];
  const r = syncDays(days, '2026-09-08', '2026-09-08', 'd4');
  assert.deepEqual(r.days.map((d) => d.date), ['2026-09-08']);
  assert.deepEqual(r.droppedWithData, ['2026-09-07', '2026-09-09']);
});

test('syncDays across year boundary', () => {
  assert.equal(syncDays([], '2026-12-30', '2027-01-02', null).days.length, 4);
});

test('syncDays with missing dates returns empty', () => {
  assert.deepEqual(syncDays([], '', '', null), { days: [], droppedWithData: [] });
});

test('buildFotoSections keeps photos, drops removed desa, keeps custom', () => {
  const cats = [{ judul: 'Sampai di Desa {desa}', urutan: 1, aktif: true },
    { judul: 'Lama {desa}', urutan: 2, aktif: false }];
  const existing = [
    { desaId: 'd3', judul: 'Dokumentasi Kegiatan Pendataan di Desa Hote',
      groups: [{ judul: 'Sampai di Desa Hote', photos: [{ id: 'p1', order: 1 }] }] },
    { desaId: 'dX', judul: 'Dokumentasi Kegiatan Pendataan di Desa X', groups: [] },
    { desaId: null, custom: true, judul: 'Dokumentasi Transport perjalanan dari Desa Hote ke Namrole', groups: [{ judul: '', photos: [] }] }];
  const out = buildFotoSections([{ desaId: 'd3', desa: 'Hote', kecamatan: 'Waesama' }], cats, existing);
  assert.equal(out.length, 2);
  assert.equal(out[0].judul, 'Dokumentasi Kegiatan Pendataan di Desa Hote');
  assert.deepEqual(out[0].groups.map((g) => g.judul), ['Sampai di Desa Hote']);
  assert.equal(out[0].groups[0].photos[0].id, 'p1');
  assert.equal(out[1].custom, true);
});

test('buildFotoSections orders categories by urutan', () => {
  const cats = [{ judul: 'B {desa}', urutan: 2, aktif: true }, { judul: 'A {desa}', urutan: 1, aktif: true }];
  const out = buildFotoSections([{ desaId: 'd1', desa: 'Hote', kecamatan: 'Waesama' }], cats, []);
  assert.deepEqual(out[0].groups.map((g) => g.judul), ['A Hote', 'B Hote']);
  assert.deepEqual(out[0].groups[0].photos, []);
});

test('validateReport lists empty day and missing signature', () => {
  const r = newReport({ id: 'r1', userId: 'u', userName: 'N', today: '2026-09-16' });
  r.days = [{ date: '2026-09-07', desaId: null, rows: [] }];
  const w = validateReport(r, { signature: '' });
  assert.ok(w.includes('Hari Senin, 07 September 2026 belum berisi kegiatan'));
  assert.ok(w.some((m) => /tanda tangan/i.test(m)));
  assert.ok(w.some((m) => /Nomor Surat Tugas/.test(m)));
});

test('validateReport ok for complete report', () => {
  const r = newReport({ id: 'r1', userId: 'u', userName: 'N', today: '2026-09-16' });
  Object.assign(r, { nomorSurat: 'T-1', kegiatan: 'K', pembebanan: 'GG', tanggalMulai: '2026-09-07', tanggalSelesai: '2026-09-07',
    tempatTugas: [{ desaId: 'd', desa: 'Hote', kecamatan: 'Waesama' }],
    days: [{ date: '2026-09-07', desaId: 'd', rows: [{ kegiatan: 'x' }] }] });
  assert.deepEqual(validateReport(r, { signature: 'data:image/png;base64,AA' }), []);
});

test('bulanOf', () => {
  assert.equal(bulanOf({ tanggalMulai: '2026-09-07' }), '2026-09');
  assert.equal(bulanOf({ tanggalMulai: '' }), '');
});

const PARSED = {
  nomor: 'T-159B/81093/VS.330/2026', nama: 'Marvel Jisen Solissa',
  kegiatan: 'Melakukan Pendataan KSA Bulan Oktober Tahun 2026',
  tempatText: 'Desa Mngeswaen Kecamatan Fena Fafan',
  tanggalMulai: '2026-10-26', tanggalSelesai: '2026-10-26',
  pembebanan: 'GG 8130 BMA 007 005 A 524113',
};
const MATCHED = [{ desaId: '8109020005', desa: 'Mngeswaen', kecamatan: 'Fena Fafan' }, { desaId: null, desa: 'Xyz', kecamatan: '' }];

test('applySuratTugas fills empty report, keeps only matched desa', () => {
  const r = newReport({ id: 'r', userId: 'u', userName: 'A', today: '2026-10-23' });
  assert.deepEqual(applySuratTugas(r, PARSED, MATCHED), {
    nomorSurat: 'T-159B/81093/VS.330/2026',
    kegiatan: 'Melakukan Pendataan KSA Bulan Oktober Tahun 2026',
    namaSurvei: 'KSA Bulan Oktober',
    pembebanan: 'GG 8130 BMA 007 005 A 524113',
    tempatTugas: [MATCHED[0]],
    tanggalMulai: '2026-10-26', tanggalSelesai: '2026-10-26', jenis: 'translok',
  });
});

test('applySuratTugas onlyEmpty keeps what the user typed', () => {
  const r = { ...newReport({ id: 'r', userId: 'u', userName: 'A', today: '2026-10-23' }),
    nomorSurat: 'MANUAL', tanggalMulai: '2026-10-01', tanggalSelesai: '2026-10-02', tempatTugas: [MATCHED[0]] };
  const p = applySuratTugas(r, { ...PARSED, pembebanan: null }, MATCHED, { onlyEmpty: true });
  assert.deepEqual(Object.keys(p).sort(), ['kegiatan', 'namaSurvei']);
});

test('applySuratTugas leaves manual namaSurvei alone', () => {
  const r = { ...newReport({ id: 'r', userId: 'u', userName: 'A', today: '2026-10-23' }), namaSurvei: 'X', namaSurveiManual: true };
  assert.equal('namaSurvei' in applySuratTugas(r, PARSED, MATCHED), false);
});

test('fillDayDesa gives empty or removed desa the previous day desa', () => {
  const tempat = [{ desaId: 'a' }, { desaId: 'b' }];
  const days = [{ date: '1', desaId: null }, { date: '2', desaId: 'b' }, { date: '3', desaId: 'gone' }, { date: '4', desaId: null }];
  assert.deepEqual(fillDayDesa(days, tempat).map((d) => d.desaId), ['a', 'b', 'b', 'b']);
  assert.deepEqual(fillDayDesa(days, []).map((d) => d.desaId), [null, null, null, null]);
});

test('sameContent ignores key order, not values', () => {
  assert.equal(sameContent({ a: 1, b: [{ x: 1, y: 2 }] }, { b: [{ y: 2, x: 1 }], a: 1 }), true);
  assert.equal(sameContent({ a: 1, b: [1, 2] }, { a: 1, b: [2, 1] }), false);
});

test('nextDesa: first later day with a different desa', async () => {
  const { nextDesa } = await import('../js/lib/report-model.js');
  const r = {
    tempatTugas: [{ desaId: 'a', desa: 'Waelikut', kecamatan: 'Waesama' }, { desaId: 'b', desa: 'Waemasing', kecamatan: 'Waesama' }],
    days: [{ desaId: 'a' }, { desaId: 'a' }, { desaId: 'b' }, { desaId: null }],
  };
  assert.deepEqual(nextDesa(r, 0), { desaId: 'b', desa: 'Waemasing', kecamatan: 'Waesama' });
  assert.deepEqual(nextDesa(r, 1).desa, 'Waemasing');
  assert.equal(nextDesa(r, 2), null, 'later day without desa does not count');
  assert.equal(nextDesa(r, 3), null, 'last day');
});

test('fillPlaceholders knows {desaBerikut} and {kecamatanBerikut}', async () => {
  const { fillPlaceholders } = await import('../js/lib/text.js');
  assert.equal(fillPlaceholders('Perjalanan dari Desa {desa} ke Desa {desaBerikut} ({kecamatanBerikut})', { desa: 'A', desaBerikut: 'B', kecamatanBerikut: 'K' }),
    'Perjalanan dari Desa A ke Desa B (K)');
  assert.equal(fillPlaceholders('ke Desa {desaBerikut}', {}), 'ke Desa {desaBerikut}');
});
