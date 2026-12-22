import { BULAN } from './dates.js';

const SINGKAT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const JENIS = { translok: 'Translok', perjadin: 'Perjalanan Dinas' };

const clean = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim();

function rentangSingkat(start, end) {
  const [y1, m1, d1] = start.split('-');
  const [y2, m2, d2] = (end || start).split('-');
  const a = `${d1} ${SINGKAT[m1 - 1]}`;
  if (start === end || !end) return `${a} ${y1}`;
  if (y1 !== y2) return `${a} ${y1}-${d2} ${SINGKAT[m2 - 1]} ${y2}`;
  if (m1 !== m2) return `${a}-${d2} ${SINGKAT[m2 - 1]} ${y2}`;
  return `${d1}-${d2} ${SINGKAT[m2 - 1]} ${y2}`;
}

export function pdfFileName(r) {
  return [clean(r.userName), JENIS[r.jenis] || '', clean(r.namaSurvei),
    rentangSingkat(r.tanggalMulai, r.tanggalSelesai)].join(' - ') + '.pdf';
}

export function pdfFolderPath(tanggalMulai) {
  const [y, m] = tanggalMulai.split('-');
  return ['Lapor Jejak', 'PDF', y, `${m} - ${BULAN[m - 1]}`];
}
