// Teks yang dibentuk otomatis untuk laporan.

// "A" | "A dan B" | "A, B, dan C"
export function joinIndo(items) {
  if (items.length <= 1) return items.join('');
  if (items.length === 2) return `${items[0]} dan ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, dan ${items[items.length - 1]}`;
}

export function formatTempatTugas(list) {
  const groups = new Map();
  for (const { desa, kecamatan } of list) {
    if (!groups.has(kecamatan)) groups.set(kecamatan, []);
    groups.get(kecamatan).push(`Desa ${desa}`);
  }
  return joinIndo([...groups].map(([kec, desa]) => `${joinIndo(desa)} Kecamatan ${kec}`));
}

export function fillPlaceholders(text, vars) {
  return text.replace(/\{(desaBerikut|kecamatanBerikut|desa|kecamatan|survei)\}/g, (m, key) => vars[key] ?? m);
}

export function formatJam(mulai, selesai) {
  const dot = (t) => (t || '').replace(':', '.');
  return `${dot(mulai)} – ${dot(selesai)} WIT`;
}

export function nextJamMulai(rows) {
  return rows.length ? rows[rows.length - 1].jamSelesai : '08:00';
}

const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fromMin = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

// Jam selesai baris j berubah dari oldSelesai: 'fill' = isi jam mulai baris berikutnya,
// 'ask' = baris sesudahnya sudah berjam, tanyakan geser sebesar menit.
export function chainJam(rows, j, oldSelesai) {
  const now = rows[j]?.jamSelesai, next = rows[j + 1];
  if (!next || !now || now === oldSelesai) return { action: 'none' };
  if (!next.jamMulai) return { action: 'fill' };
  if (!oldSelesai) return { action: 'none' };
  const laterTimed = next.jamSelesai || rows.slice(j + 2).some((r) => r.jamMulai || r.jamSelesai);
  if (laterTimed) return { action: 'ask', menit: toMin(now) - toMin(oldSelesai) };
  return { action: next.jamMulai === oldSelesai ? 'fill' : 'none' };
}

// Geser jam baris fromIndex dan sesudahnya; jam dibatasi 00:00–23:59 (clamped = ada yang terpotong).
export function shiftJam(rows, fromIndex, menit) {
  let clamped = false;
  const move = (t) => {
    if (!t) return t;
    const n = toMin(t) + menit;
    if (n < 0 || n > 1439) clamped = true;
    return fromMin(Math.min(1439, Math.max(0, n)));
  };
  const out = rows.map((r, k) => (k < fromIndex ? r : { ...r, jamMulai: move(r.jamMulai), jamSelesai: move(r.jamSelesai) }));
  return { rows: out, clamped };
}

export function extractNamaSurvei(kegiatan) {
  return (kegiatan || '')
    .replace(/^\s*melakukan\s+/i, '')
    .replace(/^\s*pendataan\s+/i, '')
    .replace(/\s*tahun\s+\d{4}\s*$/i, '')
    .trim();
}

// Judul laporan di kartu dan daftar: nama survei + "Tahun YYYY" (dari kegiatan, atau tahun tanggal tugas).
export function judulLaporan(r) {
  const base = (r.namaSurvei || r.kegiatan || '').trim();
  if (!base) return 'Laporan tanpa judul';
  if (/\btahun\s+\d{4}\s*$/i.test(base)) return base;
  const tahun = (r.kegiatan || '').match(/\btahun\s+(\d{4})/i)?.[1] || (r.tanggalMulai || '').slice(0, 4);
  return tahun ? `${base} Tahun ${tahun}` : base;
}
