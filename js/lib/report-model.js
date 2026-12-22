// Bentuk data laporan (blueprint §6) dan aturan yang mengubahnya.
import { daysInRange, formatHariTanggal } from './dates.js';
import { fillPlaceholders } from './text.js';

export function newReport({ id, userId, userName, today }) {
  return {
    id, userId, userName,
    jenis: 'perjadin',
    nomorSurat: '', kegiatan: '', namaSurvei: '', namaSurveiManual: false, pembebanan: '',
    tempatTugas: [],
    tanggalMulai: '', tanggalSelesai: '', bulan: '',
    days: [],
    fotoSections: [],
    kotaTtd: 'Namrole', tanggalTtd: today,
    status: 'draft',
    pdfFileId: null, pdfUpdatedAt: null,
  };
}

export function syncDays(days, start, end, defaultDesaId) {
  if (!start || !end) return { days: [], droppedWithData: (days || []).filter((d) => d.rows?.length).map((d) => d.date) };
  const byDate = new Map((days || []).map((d) => [d.date, d]));
  const wanted = daysInRange(start, end);
  const keep = new Set(wanted);
  const out = [];
  let prevDesa = defaultDesaId ?? null;
  for (const date of wanted) {
    const day = byDate.get(date) ?? { date, desaId: prevDesa, rows: [] };
    out.push(day);
    prevDesa = day.desaId ?? prevDesa;
  }
  const droppedWithData = (days || []).filter((d) => !keep.has(d.date) && d.rows?.length).map((d) => d.date);
  return { days: out, droppedWithData };
}

export function buildFotoSections(tempatTugas, categories, existing) {
  const cats = categories.filter((c) => c.aktif !== false).sort((a, b) => a.urutan - b.urutan);
  const old = new Map((existing || []).filter((s) => !s.custom).map((s) => [s.desaId ?? s.judul, s]));
  const sections = tempatTugas.map((t) => {
    const prev = old.get(t.desaId ?? `Dokumentasi Kegiatan Pendataan di Desa ${t.desa}`);
    const prevGroups = new Map((prev?.groups || []).map((g) => [g.judul, g]));
    return {
      desaId: t.desaId ?? null,
      judul: `Dokumentasi Kegiatan Pendataan di Desa ${t.desa}`,
      groups: cats.map((c) => {
        const judul = fillPlaceholders(c.judul, { desa: t.desa, kecamatan: t.kecamatan });
        return { judul, photos: prevGroups.get(judul)?.photos ?? [] };
      }),
    };
  });
  return [...sections, ...(existing || []).filter((s) => s.custom)];
}

const WAJIB = [
  ['nomorSurat', 'Nomor Surat Tugas'],
  ['kegiatan', 'Kegiatan'],
  ['tempatTugas', 'Tempat Tugas'],
  ['tanggalMulai', 'Tanggal Tugas'],
  ['pembebanan', 'Pembebanan Anggaran'],
];

export function validateReport(r, profile) {
  const w = [];
  for (const [key, label] of WAJIB) {
    const v = r[key];
    if (!v || (Array.isArray(v) && !v.length)) w.push(`${label} belum diisi`);
  }
  for (const d of r.days || []) {
    if (!d.rows?.length) w.push(`Hari ${formatHariTanggal(d.date)} belum berisi kegiatan`);
  }
  if (!profile?.signature) w.push('Tanda tangan belum dibuat (isi di halaman Profil)');
  return w;
}

export function bulanOf(r) {
  return (r.tanggalMulai || '').slice(0, 7);
}
