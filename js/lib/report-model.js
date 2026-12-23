// Bentuk data laporan (blueprint §6) dan aturan yang mengubahnya.
import { daysInRange, formatHariTanggal, jenisFromRange } from './dates.js';
import { fillPlaceholders, extractNamaSurvei } from './text.js';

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

// Hasil baca surat tugas → perubahan field laporan. Field yang tidak terbaca (null) dilewati.
// onlyEmpty: hasil OCR yang datang belakangan (offline) tidak menimpa isian petugas.
export function applySuratTugas(report, parsed, matchedDesa, { onlyEmpty = false } = {}) {
  const patch = {};
  const take = (key, value) => {
    if (value == null || value === '') return;
    if (onlyEmpty && report[key]) return;
    patch[key] = value;
  };
  take('nomorSurat', parsed.nomor);
  take('kegiatan', parsed.kegiatan);
  if (patch.kegiatan && !report.namaSurveiManual) patch.namaSurvei = extractNamaSurvei(patch.kegiatan);
  take('pembebanan', parsed.pembebanan);
  const desa = (matchedDesa || []).filter((d) => d.desaId);
  if (desa.length && !(onlyEmpty && report.tempatTugas?.length)) patch.tempatTugas = desa;
  if (parsed.tanggalMulai && !(onlyEmpty && report.tanggalMulai)) {
    patch.tanggalMulai = parsed.tanggalMulai;
    patch.tanggalSelesai = parsed.tanggalSelesai || parsed.tanggalMulai;
    patch.jenis = jenisFromRange(patch.tanggalMulai, patch.tanggalSelesai);
  }
  return patch;
}

// Desa tiap hari harus salah satu Tempat Tugas; yang kosong/terhapus mengikuti hari sebelumnya.
// Desa tujuan perjalanan: hari berikutnya pertama yang desanya lain dari hari i (untuk {desaBerikut}).
export function nextDesa(report, i) {
  const here = report.days[i]?.desaId;
  const d = report.days.slice(i + 1).find((x) => x.desaId && x.desaId !== here);
  return (d && report.tempatTugas.find((t) => t.desaId === d.desaId)) || null;
}

export function fillDayDesa(days, tempatTugas) {
  const ids = new Set(tempatTugas.map((t) => t.desaId));
  let prev = tempatTugas[0]?.desaId ?? null;
  return days.map((d) => {
    const desaId = ids.has(d.desaId) ? d.desaId : prev;
    prev = desaId;
    return desaId === d.desaId ? d : { ...d, desaId };
  });
}

// Firestore tidak menjaga urutan kunci map, jadi dua versi dibandingkan setelah kuncinya diurutkan.
const canon = (v) => Array.isArray(v) ? v.map(canon)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v;
export const sameContent = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
