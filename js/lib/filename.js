const SINGKAT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const JENIS = { translok: 'Translok', perjadin: 'Perjalanan Dinas' };

export const judulLaporan = (jenis) => (jenis === 'translok' ? 'LAPORAN KUNJUNGAN' : 'LAPORAN PERJALANAN DINAS');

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

// Nama foto di Drive (tanpa .jpg) sesuai urutan di PDF: "01 - Sampai di Desa Leksula". Hanya foto yang sudah terunggah.
export function fotoFileNames(r) {
  const out = [];
  let n = 0;
  for (const s of r.fotoSections || []) for (const g of s.groups || []) for (const p of g.photos || []) {
    n++;
    const id = r.driveFiles?.[p.id];
    if (id) out.push({ id, name: `${String(n).padStart(2, '0')} - ${clean(g.judul || s.judul)}`.slice(0, 150) });
  }
  return out;
}
