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

test('validateReport lists empty day; no signature is fine (signed by hand)', () => {
  const r = newReport({ id: 'r1', userId: 'u', userName: 'N', today: '2026-09-16' });
  r.days = [{ date: '2026-09-07', desaId: null, rows: [] }];
  const w = validateReport(r);
  assert.ok(w.includes('Hari Senin, 07 September 2026 belum berisi kegiatan'));
  assert.ok(!w.some((m) => /tanda tangan/i.test(m)));
  assert.ok(w.some((m) => /Nomor Surat Tugas/.test(m)));
});

test('validateReport ok for complete report', () => {
  const r = newReport({ id: 'r1', userId: 'u', userName: 'N', today: '2026-09-16' });
  Object.assign(r, { nomorSurat: 'T-1', kegiatan: 'K', pembebanan: 'GG', tanggalMulai: '2026-09-07', tanggalSelesai: '2026-09-07',
    tempatTugas: [{ desaId: 'd', desa: 'Hote', kecamatan: 'Waesama' }],
    days: [{ date: '2026-09-07', desaId: 'd', rows: [{ kegiatan: 'x' }] }] });
  assert.deepEqual(validateReport(r), []);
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
    namaSurvei: 'KSA Bulan Oktober Tahun 2026',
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

const sourceReport = () => ({
  id: 'src', userId: 'a', userName: 'Petugas A', jenis: 'perjadin', status: 'selesai',
  nomorSurat: 'T-1/2026', kegiatan: 'Melakukan Pendataan KSA Tahun 2026', namaSurvei: 'KSA', namaSurveiManual: false,
  pembebanan: 'GG 8130', kotaTtd: 'Namrole', tanggalTtd: '2026-10-28', tanggalMulai: '2026-10-26', tanggalSelesai: '2026-10-27',
  tempatTugas: [{ desaId: 'w', desa: 'Waelikut', kecamatan: 'Waesama' }, { desaId: 'm', desa: 'Waemasing', kecamatan: 'Waesama' }],
  days: [
    { date: '2026-10-26', desaId: 'w', rows: [
      { jamMulai: '08:00', jamSelesai: '09:00', kegiatan: 'Koordinasi dengan Kepala Desa Waelikut', hasil: 'Izin KSA' },
      { jamMulai: '09:00', jamSelesai: '10:00', kegiatan: 'Perjalanan dari Desa Waelikut ke Desa Waemasing', hasil: 'Naik motor' }] },
    { date: '2026-10-27', desaId: 'm', rows: [{ jamMulai: '08:00', jamSelesai: '12:00', kegiatan: 'Pencacahan di Desa Waemasing', hasil: '' }] },
  ],
  fotoSections: [
    { desaId: 'w', judul: 'Dokumentasi Kegiatan Pendataan di Desa Waelikut', groups: [{ judul: 'Sampai di Desa Waelikut', photos: [{ id: 'p1', order: 1 }] }] },
    { desaId: null, judul: 'Bagian Tambahan (Transport)', custom: true, groups: [{ judul: '', photos: [{ id: 'p2', order: 1 }] }] },
  ],
  driveFiles: { p1: 'd1' }, pdfFileId: 'pdf1', pdfUpdatedAt: 'x',
});

test('copyReport keeps the activity, clears what belongs to one trip, turns desa names into placeholders', async () => {
  const { copyReport } = await import('../js/lib/report-model.js');
  const c = copyReport(sourceReport(), { id: 'new', userId: 'b', userName: 'Petugas B', today: '2026-11-02' });
  assert.equal(c.id, 'new'); assert.equal(c.userId, 'b'); assert.equal(c.userName, 'Petugas B');
  assert.equal(c.status, 'draft');
  assert.deepEqual([c.jenis, c.kegiatan, c.namaSurvei, c.pembebanan, c.kotaTtd], ['perjadin', 'Melakukan Pendataan KSA Tahun 2026', 'KSA', 'GG 8130', 'Namrole']);
  assert.deepEqual([c.nomorSurat, c.tanggalMulai, c.tanggalSelesai, c.tanggalTtd], ['', '', '', '2026-11-02']);
  assert.deepEqual(c.tempatTugas, []);
  assert.deepEqual(c.days, []);
  assert.equal(c.pdfFileId, null);
  assert.equal(c.driveFiles, undefined);
  assert.deepEqual(c.templateDays.map((d) => d.rows.map((r) => r.kegiatan)), [
    ['Koordinasi dengan Kepala Desa {desa}', 'Perjalanan dari Desa {desa} ke Desa {desaBerikut}'],
    ['Pencacahan di Desa {desa}']]);
  assert.equal(c.templateDays[0].rows[0].jamMulai, '08:00');
  assert.deepEqual(c.fotoSections, [{ desaId: null, judul: 'Bagian Tambahan (Transport)', custom: true, groups: [{ judul: '', photos: [] }] }]);
});

test('syncDays places template rows on new days by position', async () => {
  const { syncDays } = await import('../js/lib/report-model.js');
  const tpl = [{ rows: [{ kegiatan: 'A' }] }, { rows: [{ kegiatan: 'B' }] }];
  const { days } = syncDays([], '2026-11-03', '2026-11-05', 'x', tpl);
  assert.deepEqual(days.map((d) => d.rows.map((r) => r.kegiatan)), [['A'], ['B'], []]);
  days[0].rows[0].kegiatan = 'ubah';
  assert.equal(tpl[0].rows[0].kegiatan, 'A', 'template rows are copied');
});

test('renderDays fills {tempat}, {desa}, {desaBerikut} per day at print time and leaves the stored text alone', async () => {
  const { renderDays } = await import('../js/lib/report-model.js');
  const r = {
    namaSurvei: 'KSA',
    tempatTugas: [{ desaId: 'h', desa: 'Hote', kecamatan: 'Waesama' }, { desaId: 'o', desa: 'Oki', kecamatan: 'Namrole' },
      { desaId: 'i', desa: 'Dinas Pendapatan Daerah', kecamatan: '', jenis: 'instansi' }],
    days: [{ desaId: 'h', rows: [{ kegiatan: 'Dari Desa {desa} ke {tempatBerikut}', hasil: '{survei}' }] },
      { desaId: 'o', rows: [{ kegiatan: 'Di {tempat}', hasil: '' }] },
      { desaId: 'i', rows: [{ kegiatan: 'Menuju {tempat}', hasil: 'Tiba di Desa {desa}' }] },
      { desaId: null, rows: [{ kegiatan: '{tempat}', hasil: '' }] }],
  };
  const before = structuredClone(r);
  const out = renderDays(r);
  assert.deepEqual(out.map((d) => d.rows[0].kegiatan), ['Dari Desa Hote ke Desa Oki', 'Di Desa Oki', 'Menuju Dinas Pendapatan Daerah', '{tempat}']);
  assert.equal(out[0].rows[0].hasil, 'KSA');
  assert.equal(out[2].rows[0].hasil, 'Tiba di Dinas Pendapatan Daerah');
  assert.deepEqual(r, before, 'stored rows keep their codes');
  r.days[1].desaId = 'i';
  assert.equal(renderDays(r)[1].rows[0].kegiatan, 'Di Dinas Pendapatan Daerah', 'follows the day\'s place when it changes');
});

test('retargetDayDesa swaps the old desa name for the new one in that day and in the previous trip row', async () => {
  const { retargetDayDesa } = await import('../js/lib/report-model.js');
  const r = {
    tempatTugas: [{ desaId: 'h', desa: 'Hote', kecamatan: 'Waesama' }, { desaId: 'o', desa: 'Oki', kecamatan: 'Namrole' }, { desaId: 'l', desa: 'Leksula', kecamatan: 'Leksula' }],
    days: [{ desaId: 'h', rows: [{ kegiatan: 'Dari Desa Hote ke Desa Oki', hasil: '' }] },
      { desaId: 'o', rows: [{ kegiatan: 'Koordinasi dengan Kepala Desa Oki', hasil: 'Desa Oki aman' }] }],
  };
  retargetDayDesa(r, 1, 'l');
  assert.equal(r.days[1].desaId, 'l');
  assert.equal(r.days[1].rows[0].kegiatan, 'Koordinasi dengan Kepala Desa Leksula');
  assert.equal(r.days[1].rows[0].hasil, 'Desa Leksula aman');
  assert.equal(r.days[0].rows[0].kegiatan, 'Dari Desa Hote ke Desa Leksula');
});

test('retargetDayDesa ignores letter case in the old place name', async () => {
  const { retargetDayDesa } = await import('../js/lib/report-model.js');
  const r = {
    tempatTugas: [{ desaId: 'k', desa: 'Dinas Komunikasi dan Informatika', jenis: 'instansi' }, { desaId: 'p', desa: 'Dinas Pendapatan Daerah', jenis: 'instansi' }],
    days: [{ desaId: 'k', rows: [{ kegiatan: 'Menuju Dinas Komunikasi Dan Informatika', hasil: '' }] }],
  };
  retargetDayDesa(r, 0, 'p');
  assert.equal(r.days[0].rows[0].kegiatan, 'Menuju Dinas Pendapatan Daerah');
});

test('copyReport of a copy (sent payload, no days yet) keeps its template rows', async () => {
  const { copyReport } = await import('../js/lib/report-model.js');
  const payload = copyReport(sourceReport(), { id: null, userId: null, userName: null, today: null });
  const c = copyReport(payload, { id: 'n2', userId: 'c', userName: 'C', today: '2026-11-05' });
  assert.deepEqual(c.templateDays, payload.templateDays);
  assert.equal(c.userId, 'c');
  assert.equal(c.tanggalTtd, '2026-11-05');
});

test('byNewest: newest createdAt first; unsynced (null createdAt) on top', async () => {
  const { byNewest } = await import('../js/lib/report-model.js');
  const t = (s) => ({ seconds: s });
  const list = [{ id: 'a', createdAt: t(100), updatedAt: t(900) }, { id: 'b', createdAt: null }, { id: 'c', createdAt: t(300), updatedAt: t(301) }];
  assert.deepEqual(list.sort(byNewest).map((r) => r.id), ['b', 'c', 'a']);
});

test('paginate: slices pages, clamps the page, reports the range', async () => {
  const { paginate } = await import('../js/lib/report-model.js');
  const list = Array.from({ length: 37 }, (_, i) => i);
  assert.deepEqual(paginate(list, 10, 1), { items: list.slice(0, 10), page: 1, pages: 4, from: 1, to: 10, total: 37 });
  assert.deepEqual(paginate(list, 10, 4).items, [30, 31, 32, 33, 34, 35, 36]);
  assert.equal(paginate(list, 10, 9).page, 4); // halaman terlalu besar (mis. setelah hapus) → halaman terakhir
  assert.deepEqual(paginate([], 10, 1), { items: [], page: 1, pages: 1, from: 0, to: 0, total: 0 });
});

test('offices as tempat tugas: photo titles, retarget and copy use the place name without "Desa"', async () => {
  const { buildFotoSections, retargetDayDesa, copyReport, renderDays } = await import('../js/lib/report-model.js');
  const dinas = { desaId: 'i1', desa: 'Dinas Pertanian Kabupaten Buru Selatan', kecamatan: 'Namrole' };
  const waelo = { desaId: 'd1', desa: 'Waelo', kecamatan: 'Namrole' };
  const [s] = buildFotoSections([dinas], [{ judul: 'Sampai di Desa {desa}', urutan: 1 }], []);
  assert.equal(s.judul, 'Dokumentasi Kegiatan Pendataan di Dinas Pertanian Kabupaten Buru Selatan');
  assert.equal(s.groups[0].judul, 'Sampai di Dinas Pertanian Kabupaten Buru Selatan');

  const r = newReport({ id: 'x', userId: 'u', userName: 'A', today: '2026-12-23' });
  r.tempatTugas = [waelo, dinas];
  r.days = [{ date: '2026-12-23', desaId: 'd1', rows: [{ kegiatan: 'Koordinasi dengan Kepala Desa Waelo', hasil: '' }] }];
  retargetDayDesa(r, 0, 'i1');
  assert.equal(r.days[0].rows[0].kegiatan, 'Koordinasi dengan Kepala Dinas Pertanian Kabupaten Buru Selatan');

  const c = copyReport(r, { id: 'y', userId: 'u', userName: 'A', today: '2026-12-24' });
  assert.equal(c.templateDays[0].rows[0].kegiatan, 'Koordinasi dengan Kepala Desa {desa}');

  r.days[0].rows[0].kegiatan = 'Berangkat menuju Desa {desa}';
  assert.equal(renderDays(r)[0].rows[0].kegiatan, 'Berangkat menuju Dinas Pertanian Kabupaten Buru Selatan');
});

test('validateReport warns when a code cannot be filled (day without a place)', () => {
  const r = newReport({ id: 'v', userId: 'u', userName: 'A', today: '2026-12-23' });
  r.tempatTugas = [{ desaId: 'w', desa: 'Waelo', kecamatan: 'Namrole' }];
  r.days = [{ date: '2026-12-23', desaId: null, rows: [{ kegiatan: 'Menuju {tempat}', hasil: '' }] },
    { date: '2026-12-24', desaId: 'w', rows: [{ kegiatan: 'Di {tempat}', hasil: '' }] }];
  const w = validateReport(r).filter((x) => x.includes('{'));
  assert.deepEqual(w, ['Hari Rabu, 23 Desember 2026 masih berisi kode {tempat}; pilih Tempat tugas hari ini']);
});

test('dayVars: {survei} carries the year like the card title (P28)', async () => {
  const { dayVars } = await import('../js/lib/report-model.js');
  const r = { tempatTugas: [], days: [{ desaId: null, rows: [] }], tanggalMulai: '2026-10-26',
    kegiatan: 'Melakukan Survei Kesejahteraan Petani (SKP) Tahun 2026', namaSurvei: 'Survei Kesejahteraan Petani (SKP)' };
  assert.equal(dayVars(r, 0).survei, 'Survei Kesejahteraan Petani (SKP) Tahun 2026');
  assert.equal(dayVars({ ...r, namaSurvei: 'SKP' }, 0).survei, 'SKP Tahun 2026', 'follows a hand-edited Nama Survei');
  assert.equal(dayVars({ ...r, kegiatan: '', namaSurvei: 'SKP' }, 0).survei, 'SKP Tahun 2026', 'year from the task date');
  assert.equal(dayVars({ ...r, namaSurvei: '' }, 0).survei, undefined, 'empty Nama Survei leaves the code');
});

test('dayVars: tempat sebelumnya = last different place before that day; a day without a place uses the last one visited (P29)', async () => {
  const { dayVars } = await import('../js/lib/report-model.js');
  const r = {
    tempatTugas: [{ desaId: 'h', desa: 'Hote', kecamatan: 'Waesama' }, { desaId: 'o', desa: 'Oki', kecamatan: 'Namrole' }],
    days: [{ desaId: 'h', rows: [] }, { desaId: 'h', rows: [] }, { desaId: 'o', rows: [] }, { desaId: 'o', rows: [] }, { desaId: null, rows: [] }],
  };
  const prev = (k) => { const v = dayVars(r, k); return [v.tempatSebelumnya, v.desaSebelumnya, v.kecamatanSebelumnya]; };
  assert.deepEqual(prev(0), [undefined, undefined, undefined]);
  assert.deepEqual(prev(1), [undefined, undefined, undefined], 'same place as the day before');
  assert.deepEqual(prev(2), ['Desa Hote', 'Hote', 'Waesama']);
  assert.deepEqual(prev(3), ['Desa Hote', 'Hote', 'Waesama'], 'second day at Oki still came from Hote');
  assert.deepEqual(prev(4), ['Desa Oki', 'Oki', 'Namrole'], 'return day: last place visited');
});

test('validateReport: {desaSebelumnya} on the first day asks for the previous day\'s place', async () => {
  const { validateReport } = await import('../js/lib/report-model.js');
  const r = newReport({ id: 'r1', userId: 'u', userName: 'N', today: '2026-09-16' });
  r.tempatTugas = [{ desaId: 'h', desa: 'Hote', kecamatan: 'Waesama' }];
  r.days = [{ date: '2026-09-07', desaId: 'h', rows: [{ kegiatan: 'Dari Desa {desaSebelumnya}', hasil: '' }] }];
  assert.ok(validateReport(r).includes('Hari Senin, 07 September 2026 masih berisi kode {desaSebelumnya}; pilih Tempat tugas hari sebelumnya'));
});

test('copyReport and retargetDayDesa turn the previous place name back into {desaSebelumnya}', async () => {
  const { copyReport, retargetDayDesa } = await import('../js/lib/report-model.js');
  const src = sourceReport();
  src.days[1].rows[0].kegiatan = 'Tiba dari Desa Waelikut di Desa Waemasing';
  const c = copyReport(src, { id: 'new', userId: 'b', userName: 'Petugas B', today: '2026-11-02' });
  assert.equal(c.templateDays[1].rows[0].kegiatan, 'Tiba dari Desa {desaSebelumnya} di Desa {desa}');

  const r = sourceReport();
  r.days[1].rows[0].kegiatan = 'Tiba dari Desa Waelikut';
  retargetDayDesa(r, 0, null);
  assert.equal(r.days[1].rows[0].kegiatan, 'Tiba dari Desa {desaSebelumnya}');
});

// ── Laporan atas nama petugas lain (rencana-perbaikan P36) ─────────────
test('atas nama: new report is in the maker\'s own name; copies return to the copier', async () => {
  const { copyReport, untukOrangLain } = await import('../js/lib/report-model.js');
  const r = newReport({ id: 'r1', userId: 'u1', userName: 'Andi Lestaluhu', today: '2026-12-28' });
  assert.equal(r.atasNamaUid, 'u1');
  assert.equal(r.pembuatNama, 'Andi Lestaluhu');
  assert.equal(untukOrangLain(r), false);
  const c = copyReport({ ...r, userName: 'Maria Tasidjawa', atasNamaUid: 'u2' }, { id: 'c', userId: 'u3', userName: 'Johan Latuconsina', today: '2026-12-28' });
  assert.deepEqual([c.userName, c.atasNamaUid, c.pembuatNama], ['Johan Latuconsina', 'u3', 'Johan Latuconsina']);
});

test('atas nama: untukOrangLain for other uid or typed name; old reports without the field are own', async () => {
  const { untukOrangLain } = await import('../js/lib/report-model.js');
  assert.equal(untukOrangLain({ userId: 'u1' }), false);
  assert.equal(untukOrangLain({ userId: 'u1', atasNamaUid: 'u1' }), false);
  assert.equal(untukOrangLain({ userId: 'u1', atasNamaUid: 'u2' }), true);
  assert.equal(untukOrangLain({ userId: 'u1', atasNamaUid: null }), true);
});

test('atas nama: typed name matches a registered petugas (any case), own name, or stays unregistered', async () => {
  const { atasNama } = await import('../js/lib/report-model.js');
  const petugas = [{ id: 'u2', nama: 'Maria Tasidjawa' }, { id: 'u3', nama: 'Johan Latuconsina' }];
  const me = { uid: 'u1', nama: 'Andi Lestaluhu' };
  assert.deepEqual(atasNama('  maria   tasidjawa ', petugas, me), { userName: 'Maria Tasidjawa', atasNamaUid: 'u2' });
  assert.deepEqual(atasNama('andi lestaluhu', petugas, me), { userName: 'Andi Lestaluhu', atasNamaUid: 'u1' });
  assert.deepEqual(atasNama('', petugas, me), { userName: 'Andi Lestaluhu', atasNamaUid: 'u1' });
  assert.deepEqual(atasNama('Budi Mahulete', petugas, me), { userName: 'Budi Mahulete', atasNamaUid: null });
  // Dari surat tugas: ditulis apa adanya (gelar, huruf kapital); gelar di belakang koma diabaikan saat mencocokkan.
  assert.deepEqual(atasNama('MARIA TASIDJAWA, S.ST', petugas, me, { asIs: true }), { userName: 'MARIA TASIDJAWA, S.ST', atasNamaUid: 'u2' });
  assert.deepEqual(atasNama('Andi Lestaluhu, S.Si', petugas, me, { asIs: true }), { userName: 'Andi Lestaluhu', atasNamaUid: 'u1' });
  assert.deepEqual(atasNama('Budi Mahulete, SE', petugas, me, { asIs: true }), { userName: 'Budi Mahulete, SE', atasNamaUid: null });
});

test('atas nama: admin filter by petugas follows the name on the report', async () => {
  const { namaPetugas } = await import('../js/lib/report-model.js');
  assert.equal(namaPetugas({ userId: 'u1' }, 'u1'), true); // laporan lama
  assert.equal(namaPetugas({ userId: 'u1', atasNamaUid: 'u1' }, 'u1'), true);
  assert.equal(namaPetugas({ userId: 'u1', atasNamaUid: 'u2' }, 'u1'), false); // dibuatkan u1 untuk u2
  assert.equal(namaPetugas({ userId: 'u1', atasNamaUid: 'u2' }, 'u2'), true);
  assert.equal(namaPetugas({ userId: 'u1', atasNamaUid: null }, 'u1'), false);
});

// ── Beberapa tempat tugas dalam satu hari (rencana-perbaikan P41) ─────────────
const T41 = ['Wamsisi', 'Hote', 'Waelikut', 'Waemasing', 'Leksula'].map((desa) => ({ desaId: desa[0] + desa.length, desa, kecamatan: 'Waesama', jenis: 'desa' }));
const [WAM, HOT, WAL, WAS, LEK] = T41.map((t) => t.desaId);
const hari41 = (...ids) => ({ date: '', desaId: ids[0] ?? null, ...(ids.length > 1 ? { desaLain: ids.slice(1) } : {}), rows: [{ kegiatan: '', hasil: '' }] });
const lap41 = (...hari) => ({ tempatTugas: T41, namaSurvei: '', days: hari.map((h, i) => ({ ...hari41(...h), date: `2026-12-0${i + 1}` })) });

test('P41 dayVars: numbered places, next = first place of the next day, previous = last place of the day before', async () => {
  const { dayVars } = await import('../js/lib/report-model.js');
  const r = lap41([WAM, HOT], [WAL, WAS], [LEK]);
  const v = [0, 1, 2].map((k) => dayVars(r, k));
  assert.deepEqual([v[0].desa, v[0].desa1, v[0].desa2, v[0].tempat2, v[0].kecamatan2, v[0].desa3], ['Wamsisi', 'Wamsisi', 'Hote', 'Desa Hote', 'Waesama', undefined]);
  assert.deepEqual(v.map((x) => x.desaBerikut), ['Waelikut', 'Leksula', undefined]);
  assert.deepEqual(v.map((x) => x.desaSebelumnya), [undefined, 'Hote', 'Waemasing']);
  const sama = lap41([WAM], [WAM], [HOT]);
  assert.equal(dayVars(sama, 0).desaBerikut, 'Hote', 'the same place on the next day is skipped, as before');
});

test('P41 hapusTempatHari: codes keep pointing at the same place; the removed one warns', async () => {
  const { hapusTempatHari, dayDesaIds, renderDays, validateReport: cek } = await import('../js/lib/report-model.js');
  const r = lap41([WAM, HOT, WAL]);
  r.days[0].rows = [{ kegiatan: '{desa} {desa1} {desa2} {desa3}', hasil: 'Desa Hote' }];
  hapusTempatHari(r, 0, 1);
  assert.deepEqual(dayDesaIds(r.days[0]), [WAM, WAL]);
  assert.deepEqual(r.days[0].rows[0], { kegiatan: '{desa} {desa1} {desa3} {desa2}', hasil: 'Desa {desa3}' });
  assert.equal(renderDays(r)[0].rows[0].kegiatan, 'Wamsisi Wamsisi {desa3} Waelikut');
  assert.ok(cek(r).some((w) => /\{desa3\}; hari itu hanya ada 2 tempat tugas/.test(w)));
  hapusTempatHari(r, 0, 0);
  assert.deepEqual(r.days[0].desaId, WAL);
  assert.equal(r.days[0].rows[0].kegiatan, '{desa2} {desa2} {desa3} {desa1}');
});

test('P41 retargetDayDesa changes only the chosen position', async () => {
  const { retargetDayDesa, dayDesaIds } = await import('../js/lib/report-model.js');
  const r = lap41([WAM, HOT]);
  r.days[0].rows = [{ kegiatan: 'Desa Wamsisi, Desa Hote', hasil: '' }];
  retargetDayDesa(r, 0, LEK, 1);
  assert.deepEqual(dayDesaIds(r.days[0]), [WAM, LEK]);
  assert.equal(r.days[0].rows[0].kegiatan, 'Desa Wamsisi, Desa Leksula');
});

test('P41 fillDayDesa: a removed Tempat Tugas leaves the day\'s other places, without touching the source rows', () => {
  const days = lap41([WAM, HOT, WAL], [HOT]).days;
  days[0].rows = [{ kegiatan: '{desa2} {desa3}', hasil: '' }];
  const out = fillDayDesa(days, T41.filter((t) => t.desaId !== HOT));
  assert.deepEqual([out[0].desaId, out[0].desaLain], [WAM, [WAL]]);
  assert.equal(out[0].rows[0].kegiatan, '{desa3} {desa2}');
  assert.equal(days[0].rows[0].kegiatan, '{desa2} {desa3}');
  assert.equal(out[1].desaId, WAL, 'an emptied day follows the last place of the day before');
});

test('P41 copyReport turns every place name of the day back into its numbered code', async () => {
  const { copyReport } = await import('../js/lib/report-model.js');
  const r = { ...sourceReport(), ...lap41([WAM, HOT], [WAM]) };
  r.days[0].rows = [{ kegiatan: 'Dari Desa Wamsisi ke Desa Hote', hasil: '{desa2}' }];
  const c = copyReport(r, { id: 'n', userId: 'b', userName: 'B', today: '2026-12-20' });
  assert.deepEqual(c.templateDays[0].rows[0], { kegiatan: 'Dari Desa {desa} ke Desa {desa2}', hasil: '{desa2}' });
});
