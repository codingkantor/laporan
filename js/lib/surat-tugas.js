// Mengurai teks hasil OCR surat tugas. Setiap field dicari di seluruh teks (bukan per baris)
// agar tahan tata letak dua kolom. Field yang tidak ditemukan bernilai null; tidak pernah melempar.
import { BULAN } from './dates.js';

const BULAN_RE = BULAN.join('|');
const DATE = `(\\d{1,2})\\s+(${BULAN_RE})\\s+(\\d{4})`;

function iso(d, bulan, y) {
  const m = BULAN.findIndex((b) => b.toLowerCase() === bulan.toLowerCase()) + 1;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function first(re, t, group = 1) {
  const m = t.match(re);
  return m ? m[group].trim() : null;
}

// Surat bertabel tanpa garis: OCR bisa memisah label, titik dua, dan nilai per kolom atau per sel,
// mis. "Nama :" / "Jabatan :" / ... lalu semua nilai. Label tidak pernah dipakai sebagai nilai.
const LABEL = String.raw`(?:Nama|Kepada|Jabatan|NIP|Pangkat(?:\s*\/\s*Gol(?:ongan)?)?|Golongan|Tujuan\s*\/\s*Tugas|Untuk|Waktu\s+Pelaksanaan|Pembebanan)(?![A-Za-z])`;
const barisDari = (text) => String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

// Kata di kop, kalimat surat, dan jabatan: baris yang memuatnya bukan nama orang.
const BUKAN_NAMA = /(?<!\p{L})(?:Memberi|Tugas|Melakukan|Kepala|Badan|Pusat|Statistik|BPS|Kabupaten|Buru|Selatan|Yang|Surat|Nomor|Menimbang|Mengingat|Namrole|Undang|Peraturan|Presiden|Tahun|DIPA|Mitra|Petugas|Pegawai|Staf|Statistisi|Pranata)(?!\p{L})/iu;
// Tiap kata berawalan huruf besar ("Johan Latuconsina, S.Tr.Stat."), kecuali bin/binti.
const NAMA_ORANG = /^\p{Lu}[\p{L}.'’`-]*(?:(?:\s*,\s*|\s+)(?:\p{Lu}[\p{L}.'’`-]*|bin|binti))*[.,]?$/u;

function namaOrang(v) {
  // Baris berawalan ":" berisi nilai saja (": Nama : Jabatan : ..."), jadi kata sebelum ":" berikutnya bukan label.
  const n = (/^\s*:/.test(v) ? v.replace(/^[\s:-]+/, '').split(':')[0] : v).replace(/^[\s:-]+/, '').replace(new RegExp(`\\s+${LABEL}.*$`, 'i'), '').replace(/\s+[A-Za-z/.]+\s*:.*$/, '').replace(/\s*:.*$/, '').trim();
  return n.length <= 60 && NAMA_ORANG.test(n) && !BUKAN_NAMA.test(n) ? n : null;
}

// Nama = isian "Nama" (atau "Kepada") sesudah "Memberi tugas (kepada)". OCR bisa menulis kop, label, dan
// nilai dalam urutan apa pun, jadi dicari berturut-turut: isian sebaris dengan label; baris tepat di atas
// "Melakukan ..." (melewati Jabatan); lalu baris pertama sesudah label yang berbentuk nama orang.
function bacaNama(text) {
  const lines = barisDari(text.replace(/(Memberi[ \t]+Tugas)[ \t]+/gi, '$1\n')).filter((l) => !/^:+$/.test(l));
  const penanda = lines.findLastIndex((l) => /^Memberi\s+Tugas/i.test(l));
  const deretLabel = new RegExp(`^(?:[\\s:]|${LABEL})+`, 'i');
  const nilaiDari = (l) => l.replace(deretLabel, '');
  // "Kepada" berhuruf besar saja: "memberi tugas kepada:" bukan label nama.
  const cari = (dari) => {
    for (const re of [/^Nama(?![A-Za-z])/i, /^(?:Kepada|KEPADA)(?![A-Za-z])/]) {
      const i = lines.findIndex((l, n) => n > dari && re.test(l));
      if (i >= 0) return i;
    }
    return -1;
  };
  let label = cari(penanda);
  if (label < 0) label = cari(-1);
  if (label < 0) return null;
  const sebaris = namaOrang(nilaiDari(lines[label]));
  if (sebaris) return sebaris;

  const k = lines.findIndex((l) => /^[:\s]*Melakukan\s/.test(l));
  const nama = k - (lines.some((l) => /^Jabatan(?![A-Za-z])/i.test(l)) ? 2 : 1);
  if (nama >= 0 && !lines.slice(nama, k).some((l) => deretLabel.test(l) && !/^:/.test(l))) {
    const n = namaOrang(lines[nama]);
    if (n) return n;
  }

  for (const l of lines.slice(label + 1)) {
    const v = nilaiDari(l);
    // Nilai yang sebaris dengan label lain ("Jabatan : Mitra BPS"): nama memang kosong.
    if (/^Melakukan\s/.test(v) || new RegExp(DATE, 'i').test(v) || (v && v !== l && !/^:/.test(l))) return null;
    const n = namaOrang(/^:/.test(l) ? l : v);
    if (n) return n;
  }
  return null;
}

// Pembebanan ditulis apa adanya. Bila label terpisah dari nilai: baris sesudah tanggal pelaksanaan
// (tata letak per kolom), atau baris sesudah label (satu sel per baris).
function bacaPembebanan(text, t) {
  const lines = barisDari(text);
  const i = lines.findLastIndex((l) => /^Pembebanan(?![A-Za-z])/i.test(l));
  if (i >= 0) {
    const isi = (l = '') => l.replace(/^[\s:]+/, '').replace(new RegExp(`(?:^|\\s+)[A-Za-z]+\\s*,\\s*${DATE}.*$`, 'i'), '').trim();
    const own = isi(lines[i].replace(/^Pembebanan/i, ''));
    if (/\d/.test(own)) return own;
    const sisa = lines.slice(i + 1).filter((l) => !/^:+$/.test(l));
    const k = sisa.findIndex((l) => new RegExp(`^[^,]*${DATE}$`, 'i').test(l));
    const v = isi(sisa[k + 1]);
    if (/\d/.test(v)) return v;
  }
  // Digit tunggal penutup ("... 524113 1") ikut, tetapi bukan tanggal yang menyusul.
  return first(new RegExp(`\\b([A-Z]{2}[\\s.]*\\d{4}[A-Z\\d\\s.,]*?\\d{6}(?:\\.\\d+)*(?:\\s+\\d(?!\\d)(?!\\s+(?:${BULAN_RE})))?)`), t);
}

export function parseSuratTugas(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();

  const nomor = first(/\b([A-Z]-\w+\/\d+\/[\w.]+\/\d{4})\b/, t);

  let tanggalMulai = null, tanggalSelesai = null;
  const range = t.match(new RegExp(`${DATE}\\s*s\\.?\\s*d\\.?\\s*${DATE}`, 'i'));
  const single = t.match(new RegExp(`Pelaksanaan\\s*:?\\s*${DATE}`, 'i'));
  if (range) {
    tanggalMulai = iso(range[1], range[2], range[3]);
    tanggalSelesai = iso(range[4], range[5], range[6]);
  } else if (single) {
    tanggalMulai = tanggalSelesai = iso(single[1], single[2], single[3]);
  }

  let kegiatan = null, tempatText = null;
  // Label "Untuk :" / "Tujuan/Tugas :" dulu; cadangannya "Melakukan" berhuruf besar, karena
  // "untuk melakukan kegiatan tersebut" di bagian Menimbang juga diakhiri "... Tahun 1997".
  const keg = t.match(/\b(?:Untuk|Tujuan\/Tugas)\s*:\s*(Melakukan\s.+?Tahun\s+\d{4})/i)
    ?? t.match(/\b(Melakukan\s.+?Tahun\s+\d{4})/);
  if (keg) {
    kegiatan = keg[1];
    const rest = t.slice(keg.index + keg[0].length);
    tempatText = first(new RegExp(`^\\s*di\\s+(.+?)(?=\\s+(?:Waktu|Pembebanan)\\b|\\s+pada\\s+tanggal\\b|\\s*:|\\s+${DATE}|$)`, 'i'), rest);
    // "Desa X di Kecamatan Y" -> "Desa X Kecamatan Y"; salah ketik "Desa di Desa X" -> "Desa X".
    if (tempatText) tempatText = tempatText.replace(/\b(?:Desa\s+)?di\s+(?=(?:Desa|Kecamatan)\b)/gi, '').trim() || null;
  }

  const nama = bacaNama(String(text || '')), pembebanan = bacaPembebanan(text, t);

  return { nomor, nama, kegiatan, tempatText, tanggalMulai, tanggalSelesai, pembebanan };
}
