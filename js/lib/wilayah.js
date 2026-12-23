// Master wilayah BPS: dari baris SLS ke daftar desa.
import { jenisTempat } from './text.js';

export function titleCase(s) {
  return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim()
    .replace(/(^|\s)(\S)/g, (m, sp, ch) => sp + ch.toUpperCase());
}

// [kodeKec, namaKec, kodeDesa, namaDesa] → desa
export function toDesa([kodeKec, namaKec, kodeDesa, namaDesa]) {
  return { id: `8109${kodeKec}${kodeDesa}`, nama: titleCase(namaDesa), kecamatan: titleCase(namaKec), kodeKecamatan: kodeKec };
}

// Teks tempel dari Excel master wilayah (kolom: ID SLS, Kode Prov, Nama Prov, Kode Kab, Nama Kab,
// Kode Kec, Nama Kec, Kode Desa, Nama Desa, Kode SLS, Nama SLS). Satu desa per kode, urutan kemunculan.
export function parseWilayahTsv(text) {
  const seen = new Map();
  for (const line of String(text || '').split(/\r?\n/)) {
    const c = line.split('\t').map((x) => x.trim());
    if (!/^\d{16}$/.test(c[0]) || c.length < 9) continue;
    const id = c[0].slice(0, 10);
    if (!seen.has(id)) {
      seen.set(id, { id, nama: titleCase(c[8]), kecamatan: titleCase(c[6]), kodeKecamatan: c[5] });
    }
  }
  return [...seen.values()];
}

const berKode = (j) => j === 'desa' || j === 'kelurahan';

// Kode 10 digit baru (8109 + kecamatan 3 digit + urut 3 digit) yang belum dipakai di daftar.
// Desa/kelurahan di kecamatan yang sudah ada: nomor kosong pertama di kecamatan itu. Instansi, perusahaan,
// atau kecamatan baru: kode kecamatan cadangan (999 ke bawah) yang tidak dipakai desa di kecamatan mana pun.
export function generateKode(list, { kecamatan = '', jenis = 'desa' } = {}) {
  const ids = new Set(list.map((d) => d.id));
  const desa = list.filter((d) => berKode(jenisTempat(d)) && /^8109\d{6}$/.test(d.id));
  const kec = kecamatan.trim().toLowerCase();
  let kk = berKode(jenis) && kec ? desa.find((d) => (d.kecamatan || '').toLowerCase() === kec)?.id.slice(4, 7) : null;
  if (!kk) {
    const used = new Set(desa.map((d) => d.id.slice(4, 7)));
    for (let n = 999; n >= 900 && !kk; n--) if (!used.has(String(n))) kk = String(n);
  }
  for (let n = 1; n <= 999; n++) {
    const id = `8109${kk}${String(n).padStart(3, '0')}`;
    if (!ids.has(id)) return id;
  }
  return null;
}
