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
// mis. "Nama :" / "Jabatan :" / ... lalu semua nilai. Label tidak pernah dipakai sebagai nama.
const LABEL_BARIS = /^(?:Nama|Jabatan|NIP|Pangkat(?:\s*\/\s*Gol(?:ongan)?)?|Golongan|Tujuan\/Tugas|Untuk|Waktu\s+Pelaksanaan|Pembebanan)\s*:?$/i;
const bukanLabel = (v) => (v && !LABEL_BARIS.test(v) ? v : null);

// Nilai Nama = isi sesudah "Nama :" di baris itu, atau baris pertama sesudahnya yang bukan label dan bukan titik dua saja.
function namaTabel(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const i = lines.findIndex((l) => /^Nama\b\s*:?/i.test(l));
  if (i < 0) return null;
  const own = bukanLabel(lines[i].replace(/^Nama\s*:?\s*/i, '').trim());
  if (own) return own;
  const v = lines.slice(i + 1).find((l) => !LABEL_BARIS.test(l) && !/^:+$/.test(l));
  return v ? bukanLabel(v.replace(/^:\s*/, '').trim()) : null;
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

  // Digit tunggal penutup ("... 524113 1") ikut, tetapi bukan tanggal yang menyusul.
  const pembebanan = first(new RegExp(`(GG[\\s.]*\\d{4}.*?\\d{6}(?:\\s+\\d(?!\\d)(?!\\s+(?:${BULAN_RE})))?)`), t);

  // Nama berhenti sebelum label berikutnya ("Jabatan :", "Untuk :", "Tujuan/Tugas :", "NIP :").
  // "Kepada :" berhuruf besar saja: "Memberi tugas kepada:" bukan label nama.
  const NEXT = String.raw`(?=\s+[A-Za-z/.]+\s*:|\s*:|$)`;
  let nama = bukanLabel(first(new RegExp(String.raw`\bNama\s*:\s*(.+?)` + NEXT, 'i'), t))
    ?? bukanLabel(first(new RegExp(String.raw`\bKepada\s*:\s*(.+?)` + NEXT), t))
    ?? namaTabel(text)
    ?? bukanLabel(first(/\bPembebanan\s*:\s*([^:]+?)\s*:/i, t));
  if (!nama || /\d/.test(nama) || nama.length > 60) nama = null;

  return { nomor, nama, kegiatan, tempatText, tanggalMulai, tanggalSelesai, pembebanan };
}
