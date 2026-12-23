import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { generatePdf } from '../js/services/pdf.js';
import { newReport } from '../js/lib/report-model.js';

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const deps = { jsPDF, autoTable };

function tenDayReport() {
  const r = newReport({ id: 'r1', userId: 'u', userName: 'Melsi Solin Syauta', today: '2026-09-16' });
  Object.assign(r, {
    nomorSurat: 'T-112/8109/VS.330/2026', kegiatan: 'Pendataan Survei Kesejahteraan Tahun 2026',
    pembebanan: 'GG.8130.BMA,005 052 A 524113', tanggalMulai: '2026-09-07', tanggalSelesai: '2026-09-16',
    tempatTugas: [{ desaId: 'a', desa: 'Leksula', kecamatan: 'Leksula' }, { desaId: 'b', desa: 'Waewali', kecamatan: 'Leksula' }],
  });
  r.days = Array.from({ length: 10 }, (_, i) => ({
    date: `2026-09-${String(7 + i).padStart(2, '0')}`, desaId: 'a',
    rows: Array.from({ length: 4 }, (_, j) => ({ jamMulai: '08:00', jamSelesai: '10:00',
      kegiatan: `Melakukan Pencacahan di Desa Leksula ${j}`,
      hasil: 'Data SKP sebanyak 3 (sampel) rumah tangga berhasil dicacah, dengan rincian 2 rumah tangga sampel dan 1 sampel pengganti' })),
  }));
  r.fotoSections = r.tempatTugas.map((t, s) => ({
    desaId: t.desaId, judul: `Dokumentasi Kegiatan Pendataan di Desa ${t.desa}`,
    groups: [{ judul: `Sampai di Desa ${t.desa}`, photos: [{ id: `p${s}a`, order: 1 }] },
      { judul: `Kegiatan Pendataan di Desa ${t.desa}`, photos: [{ id: `p${s}b`, order: 1 }, { id: `p${s}c`, order: 2 }, { id: `p${s}d`, order: 3 }] },
      { judul: 'Kosong', photos: [] }],
  }));
  return r;
}

const images = new Map(['p0a', 'p0b', 'p0c', 'p0d', 'p1a', 'p1b', 'p1c', 'p1d']
  .map((id) => [id, { dataUrl: TINY_PNG, width: 4, height: 3 }]));

const pageCount = (s) => (s.match(/\/Type \/Page\b/g) || []).length;

test('generates multi-page pdf for 10-day report', async () => {
  const blob = generatePdf(tenDayReport(), { fullName: 'Melsi Solin Syauta', signature: TINY_PNG }, images, deps);
  const buf = Buffer.from(await blob.arrayBuffer());
  const text = buf.toString('latin1');
  assert.match(text, /^%PDF-/);
  assert.ok(pageCount(text) >= 3, `pages: ${pageCount(text)}`);
  mkdirSync('tests/out', { recursive: true });
  writeFileSync('tests/out/sample.pdf', buf);
});

test('empty optional fields do not throw', () => {
  const r = newReport({ id: 'r2', userId: 'u', userName: 'A', today: '2026-09-16' });
  assert.doesNotThrow(() => generatePdf(r, { fullName: 'A', signature: '' }, new Map(), deps));
});

test('missing photo image is skipped, not thrown', () => {
  assert.doesNotThrow(() => generatePdf(tenDayReport(), { fullName: 'A', signature: '' }, new Map(), deps));
});

test('each desa section and transport photos start new pages; transport leaves the rest of its page blank', async () => {
  const profile = { fullName: 'A', signature: '' };
  const pages = async (r) => pageCount(Buffer.from(await generatePdf(r, profile, images, deps).arrayBuffer()).toString('latin1'));
  const base = tenDayReport();
  base.fotoSections = [];
  const before = await pages(base);
  const r = tenDayReport();
  const g = (judul, id) => ({ judul, photos: [{ id, order: 1 }] });
  r.fotoSections = [
    { desaId: 'a', judul: 'Dokumentasi Kegiatan Pendataan di Desa Leksula',
      groups: [g('Sampai di Desa Leksula', 'p0a'), g('Kegiatan Pendataan di Desa Leksula', 'p0b'), g('Dokumentasi Transport perjalanan ke Desa Leksula', 'p0c')] },
    { desaId: 'b', judul: 'Dokumentasi Kegiatan Pendataan di Desa Waewali', groups: [g('Sampai di Desa Waewali', 'p1a')] },
    { desaId: null, judul: 'Bagian Tambahan (Transport)', custom: true, groups: [g('', 'p1b')] },
    { desaId: null, judul: 'Lain-lain', custom: false, groups: [g('Foto lain', 'p1c')] },
  ];
  // Leksula: Sampai + Pendataan | Transport (sisa kosong) | Waewali | Tambahan Transport (sisa kosong) | Lain-lain
  assert.equal(await pages(r) - before, 5);
});

test('second and later desa sections start a new page even without transport photos', async () => {
  const profile = { fullName: 'A', signature: '' };
  const pages = async (r) => pageCount(Buffer.from(await generatePdf(r, profile, images, deps).arrayBuffer()).toString('latin1'));
  const base = tenDayReport();
  base.fotoSections = [];
  const before = await pages(base);
  const r = tenDayReport();
  const g = (judul, id) => ({ judul, photos: [{ id, order: 1 }] });
  r.fotoSections = ['Leksula', 'Waewali', 'Waelo'].map((d, i) => (
    { desaId: `d${i}`, judul: `Dokumentasi Kegiatan Pendataan di Desa ${d}`, groups: [g(`Sampai di Desa ${d}`, `p${i}a`)] }));
  assert.equal(await pages(r) - before, 3);
});

test('signature keeps its aspect ratio inside the 40x20 mm box', async () => {
  const calls = [];
  function Spy(...args) { const d = new jsPDF(...args); const add = d.addImage.bind(d); d.addImage = (...a) => { calls.push(a); return add(...a); }; return d; }
  // 4x1 px: tanda tangan lebar → 40 x 10 mm, bukan 40 x 20.
  const WIDE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAABCAYAAAD5PA/NAAAADklEQVR4nGNgYGD4j4wBG/UD/YCh7aAAAAAASUVORK5CYII=';
  const r = newReport({ id: 'r9', userId: 'u', userName: 'A', today: '2026-09-16' });
  generatePdf(r, { fullName: 'A', signature: WIDE }, new Map(), { jsPDF: Spy, autoTable });
  const sig = calls.find((c) => c[0] === WIDE);
  assert.ok(sig, 'signature drawn');
  assert.equal(Math.round(sig[4]), 40);
  assert.equal(Math.round(sig[5]), 10);
});

test('kegiatan table: slim Hari/Tanggal and Jam columns, widths fill the 170 mm content width', () => {
  let cols;
  const spy = (doc, opts) => { if (opts.head?.[0]?.[1] === 'Hari/Tanggal') cols = opts.columnStyles; return autoTable(doc, opts); };
  generatePdf(tenDayReport(), { fullName: 'A' }, images, { jsPDF, autoTable: spy });
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => cols[i].cellWidth), [8, 26, 23, 53, 60]);
});

test('kegiatan table prints {tempat} as that day\'s place', () => {
  let body;
  const spy = (doc, opts) => { if (opts.head?.[0]?.[1] === 'Hari/Tanggal') body = opts.body; return autoTable(doc, opts); };
  const r = tenDayReport();
  r.days[0].rows[0].kegiatan = 'Berangkat menuju {tempat}';
  generatePdf(r, { fullName: 'A' }, images, { jsPDF, autoTable: spy });
  assert.equal(body[0][3], 'Berangkat menuju Desa Leksula');
  assert.equal(r.days[0].rows[0].kegiatan, 'Berangkat menuju {tempat}');
});
