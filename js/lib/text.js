// Teks yang dibentuk otomatis untuk laporan.
import { levenshtein } from './desa-match.js';

// "A" | "A dan B" | "A, B, dan C"
export function joinIndo(items) {
  if (items.length <= 1) return items.join('');
  if (items.length === 2) return `${items[0]} dan ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, dan ${items[items.length - 1]}`;
}

// Tempat tugas: desa, kelurahan, instansi (dinas/badan), perusahaan, atau tempat lain yang diketik petugas.
// Data tanpa field jenis (data lama, hasil impor) ditebak dari awal namanya.
export const JENIS_TEMPAT = { desa: 'Desa', kelurahan: 'Kelurahan', instansi: 'Instansi Pemerintah', perusahaan: 'Perusahaan', lainnya: 'Lainnya' };
const INSTANSI = /^(dinas|badan|kantor|sekretariat|inspektorat|satuan|rsud|rumah sakit|puskesmas|dprd|polres|polsek|kodim|koramil|pengadilan|kejaksaan|kementerian|bappeda|bapenda|camat)\b/i;
const PERUSAHAAN = /^(pt|cv|ud|bank|koperasi)\b/i;

export function jenisTempat(t) {
  if (t?.jenis) return t.jenis;
  const n = (t?.desa ?? t?.nama ?? '').trim();
  return INSTANSI.test(n) ? 'instansi' : PERUSAHAAN.test(n) ? 'perusahaan' : 'desa';
}

// Nama tempat seperti tercetak: hanya desa dan kelurahan yang diberi awalan.
export function namaTempat(t) {
  const n = t?.desa ?? t?.nama ?? '';
  const j = jenisTempat(t);
  return j === 'desa' || j === 'kelurahan' ? `${JENIS_TEMPAT[j]} ${n}` : n;
}

// Dengan dusun atau kantor di dalam desa itu (dari surat tugas): "Dusun Fatiban, Desa Hote".
export const tempatLengkap = (t) => (t.detail ? `${t.detail}, ${namaTempat(t)}` : namaTempat(t));

const berKecamatan = (t) => t.kecamatan && ['desa', 'kelurahan'].includes(jenisTempat(t));

// Desa/kelurahan dikelompokkan per kecamatan; tempat lain ditulis namanya saja, sesuai urutan dipilih.
export function formatTempatTugas(list) {
  const parts = [], groups = new Map();
  for (const t of list) {
    if (!berKecamatan(t)) { parts.push(tempatLengkap(t)); continue; }
    if (!groups.has(t.kecamatan)) { groups.set(t.kecamatan, []); parts.push(groups.get(t.kecamatan)); }
    groups.get(t.kecamatan).push(tempatLengkap(t));
  }
  const kec = new Map([...groups].map(([k, v]) => [v, k]));
  return joinIndo(parts.map((p) => (typeof p === 'string' ? p : `${joinIndo(p)} Kecamatan ${kec.get(p)}`)));
}

// "Desa {desa}" di template berarti nama tempat lengkap (vars.tempat), sehingga "Kepala Desa {desa}"
// menjadi "Kepala Dinas …" untuk instansi. Tanpa vars.tempat, {desa} diisi biasa.
// Kode yang diisi otomatis di teks kegiatan, judul foto, dan template. Satu daftar untuk pengisi,
// peringatan PDF, keterangan di form, dan halaman Panduan Kode. foto: ikut diisi di judul kategori foto.
export const KODE = [
  { kode: 'tempat', isi: 'Nama lengkap tempat tugas hari itu', contoh: 'Desa Leksula', foto: true },
  { kode: 'desa', isi: 'Nama desa hari itu, tanpa kata "Desa"', contoh: 'Leksula', foto: true },
  { kode: 'kecamatan', isi: 'Kecamatan tempat tugas hari itu', contoh: 'Leksula', foto: true },
  { kode: 'tempatBerikut', isi: 'Nama lengkap tempat tugas berikutnya', contoh: 'Desa Waeturen' },
  { kode: 'desaBerikut', isi: 'Nama desa berikutnya, tanpa kata "Desa"', contoh: 'Waeturen' },
  { kode: 'kecamatanBerikut', isi: 'Kecamatan tempat tugas berikutnya', contoh: 'Leksula' },
  { kode: 'tempatSebelumnya', isi: 'Nama lengkap tempat tugas sebelumnya', contoh: 'Desa Ewiri' },
  { kode: 'desaSebelumnya', isi: 'Nama desa sebelumnya, tanpa kata "Desa"', contoh: 'Ewiri' },
  { kode: 'kecamatanSebelumnya', isi: 'Kecamatan tempat tugas sebelumnya', contoh: 'Leksula' },
  { kode: 'survei', isi: 'Nama Survei beserta tahunnya (seperti judul di kartu laporan)', contoh: 'Survei Kesejahteraan Petani (SKP) Tahun 2026' },
];
const EJAAN = new Map(KODE.map((k) => [k.kode.toLowerCase(), k.kode]));
// {desa1}, {desa2}, …: tempat ke-1, ke-2, … di hari yang sama; {desa} = {desa1}.
const BERNOMOR = '(?:tempat|desa|kecamatan)[1-9]\\d?';
const KODE_SRC = `\\{(${KODE.map((k) => k.kode).join('|')}|${BERNOMOR})\\}`;
export const KODE_RE = new RegExp(KODE_SRC, 'i');

// Kode dalam { } yang tidak akan terisi (biasanya salah ketik): peringatan berisi saran kode terdekat.
// foto: judul kategori foto, yang hanya mengisi kode bertanda foto. jumlah: banyaknya tempat tugas hari itu (bila diketahui).
export function kodeAsing(text, { foto = false, jumlah } = {}) {
  const boleh = KODE.filter((k) => !foto || k.foto).map((k) => k.kode);
  const out = new Set();
  for (const [, isi] of String(text || '').matchAll(/\{([^{}\n]{1,40})\}/g)) {
    if (boleh.some((b) => b.toLowerCase() === isi.toLowerCase())) continue;
    if (EJAAN.has(isi.toLowerCase())) { out.add(`Kode {${isi}} tidak bisa dipakai di sini.`); continue; }
    if (new RegExp(`^${BERNOMOR}$`, 'i').test(isi)) {
      if (foto) out.add(`Kode {${isi}} tidak bisa dipakai di sini.`);
      else if (jumlah !== undefined && nomorKode(isi) > Math.max(1, jumlah)) out.add(`Kode {${isi}} tidak terisi: hari ini hanya ada ${jumlah} tempat tugas.`);
      continue;
    }
    const cari = isi.trim().toLowerCase();
    const nomor = foto ? null : cari.match(/[1-9]\d?$/)?.[0];
    const calon = nomor ? [...boleh, ...['tempat', 'desa', 'kecamatan'].map((k) => k + nomor)] : boleh;
    const [jarak, saran] = calon.map((b) => [levenshtein(cari, b.toLowerCase()), b]).sort((x, y) => x[0] - y[0])[0];
    out.add(`Kode {${isi}} tidak dikenal.${jarak <= Math.max(1, Math.floor(saran.length / 3)) ? ` Maksud Anda {${saran}}?` : ''}`);
  }
  return [...out].join(' ');
}

export const nomorKode = (kode) => Number(kode.match(/\d+$/)?.[0] ?? 1);

// Ganti nomor kode tempat hari itu: fn(nomor) → nomor baru; {desa} tanpa nomor = nomor 1. Nomor yang tetap tidak ditulis ulang.
export const gantiNomorKode = (text, fn) => (text || '').replace(/\{(tempat|desa|kecamatan)([1-9]\d?)?\}/gi, (m, k, n) => {
  const lama = Number(n ?? 1), baru = fn(lama, !n);
  return baru === lama ? m : `{${k.toLowerCase()}${baru}}`;
});
// Baris template untuk tempat ke-n: {desa} → {desa2}. Kode yang sudah bernomor dibiarkan.
export const nomoriKode = (text, n) => gantiNomorKode(text, (lama, polos) => (polos ? n : lama));

// Huruf besar/kecil kode tidak berpengaruh: {desaberikut} dibaca {desaBerikut}.
export function fillPlaceholders(text, vars) {
  return text
    .replace(new RegExp(KODE_SRC, 'gi'), (m, key) => `{${EJAAN.get(key.toLowerCase()) ?? key.toLowerCase()}}`)
    .replace(/Desa \{(desa(?:\d+|Berikut|Sebelumnya)?)\}/g, (m, key) => vars[key.replace('desa', 'tempat')] ?? m)
    .replace(new RegExp(KODE_SRC, 'g'), (m, key) => vars[key] ?? m);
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

// Nama dan singkatan kegiatan lapangan BPS (Kalender Kerja BPS, survei fungsi Nerwilis).
// Tambahkan di sini bila ada survei baru yang tidak diawali kata Survei/Sensus.
const SURVEI_BPS = [
  'Susenas', 'Sakernas', 'Podes', 'Supas', 'Sutas', 'Regsosek', 'Seruti', 'SPAK', 'SKKRT', 'SPKRT',
  'KSA', 'Ubinan', 'SOUT', 'SKP', 'VKOMSTRAT', 'IBS', 'IMK',
  'SHK', 'SBH', 'HKD', 'HPB', 'HPP', 'VHTL', 'VHTS', 'SHBJ', 'SSB', 'SKD',
  'SKTNP', 'SKLNP', 'SKLNPT', 'SKLNPRT', 'SKSPPI', 'SMAK', 'SKTIR', 'PMTB', 'LNPRT',
];
// Kata utuh (singkatan boleh diikuti angka, mis. VKOMSTRAT2026), atau sensus bertahun: ST2023, SP2020, SE2026.
const AWAL_SURVEI = new RegExp(`\\b(?:Survei|Sensus|Updating|Pencacahan|${SURVEI_BPS.join('|')}|S[EPT]\\d{4})(?![a-z])`, 'i');
const KATA_KECIL = new Set(['di', 'ke', 'dari', 'dan', 'yang', 'untuk', 'pada', 'dalam', 'atau', 'serta']);

// Huruf awal kata yang ditulis kecil dibesarkan; singkatan dan kata berhuruf besar dibiarkan; kata sambung tetap kecil.
const rapikanJudul = (t) => t.split(/\s+/).filter(Boolean).map((w, i) => {
  if (i && KATA_KECIL.has(w.toLowerCase())) return w.toLowerCase();
  return /^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w;
}).join(' ');

// Nama survei dari kalimat kegiatan, "Tahun YYYY" tetap ikut: mulai di nama survei/sensus BPS yang paling awal
// (Survei, Sensus, Updating, Pencacahan, atau SURVEI_BPS), atau setelah Pendataan/Pengawasan/dalam rangka terakhir.
export function extractNamaSurvei(kegiatan) {
  let t = (kegiatan || '').replace(/^\s*(?:melakukan|melaksanakan|mengikuti)\s+(?:kegiatan\s+)?/i, '').trim();
  const k = t.search(AWAL_SURVEI);
  if (k >= 0) t = t.slice(k);
  else {
    const m = [...t.matchAll(/\b(?:pendataan|pengawasan|dalam\s+rangka)\s+/gi)].pop();
    if (m) t = t.slice(m.index + m[0].length);
  }
  return rapikanJudul(t);
}

// Judul laporan di kartu dan daftar: nama survei + "Tahun YYYY" (dari kegiatan, atau tahun tanggal tugas).
export function judulLaporan(r) {
  const base = (r.namaSurvei || r.kegiatan || '').trim();
  if (!base) return 'Laporan tanpa judul';
  if (/\btahun\s+\d{4}\s*$/i.test(base)) return base;
  const tahun = (r.kegiatan || '').match(/\btahun\s+(\d{4})/i)?.[1] || (r.tanggalMulai || '').slice(0, 4);
  return tahun ? `${base} Tahun ${tahun}` : base;
}
