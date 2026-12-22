// Tanggal Indonesia. Semua tanggal berupa string ISO "YYYY-MM-DD"; dihitung dalam UTC
// agar zona waktu perangkat tidak menggeser hari.

export const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli',
  'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

const DAY_MS = 86400000;

function toUtc(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toIso(date) {
  return date.toISOString().slice(0, 10);
}

function parts(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
}

export function daysInRange(start, end) {
  const out = [];
  for (let t = toUtc(start).getTime(), last = toUtc(end).getTime(); t <= last; t += DAY_MS) {
    out.push(toIso(new Date(t)));
  }
  return out;
}

export function formatHariTanggal(iso) {
  const { y, m, d } = parts(iso);
  return `${HARI[toUtc(iso).getUTCDay()]}, ${String(d).padStart(2, '0')} ${BULAN[m - 1]} ${y}`;
}

export function formatTanggal(iso) {
  const { y, m, d } = parts(iso);
  return `${d} ${BULAN[m - 1]} ${y}`;
}

export function formatTanggalTugas(start, end) {
  if (!end || start === end) return formatTanggal(start);
  const a = parts(start), b = parts(end);
  if (a.y !== b.y) return `${formatTanggal(start)} s.d ${formatTanggal(end)}`;
  if (a.m !== b.m) return `${a.d} ${BULAN[a.m - 1]} s.d ${formatTanggal(end)}`;
  return `${a.d} s.d ${formatTanggal(end)}`;
}

export function jenisFromRange(start, end) {
  return !end || start === end ? 'translok' : 'perjadin';
}
