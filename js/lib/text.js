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
  return text.replace(/\{(desa|kecamatan|survei)\}/g, (m, key) => vars[key] ?? m);
}

export function formatJam(mulai, selesai) {
  const dot = (t) => (t || '').replace(':', '.');
  return `${dot(mulai)} – ${dot(selesai)} WIT`;
}

export function nextJamMulai(rows) {
  return rows.length ? rows[rows.length - 1].jamSelesai : '08:00';
}

export function extractNamaSurvei(kegiatan) {
  return (kegiatan || '')
    .replace(/^\s*melakukan\s+/i, '')
    .replace(/^\s*pendataan\s+/i, '')
    .replace(/\s*tahun\s+\d{4}\s*$/i, '')
    .trim();
}
