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

// Kalimat surat lain yang bisa menempati tempat nama bila susunan OCR berubah.
const BUKAN_NAMA = /^(?:Memberi|Melakukan|Kepala|Badan|Kabupaten|Yang|Surat|Nomor|Menimbang|Mengingat|Namrole)(?![A-Za-z])/i;

// Nama = isian "Nama" (atau "Kepada") sesudah "Memberi tugas (kepada)". Bila label terpisah dari nilai:
// isian pertama sesudah deretan label, karena Nama/Kepada selalu baris pertama tabel.
function bacaNama(text) {
  const penanda = [...text.matchAll(/Memberi[ \t]+Tugas(?:[ \t]+kepada\b[ \t]*:?)?/gi)].at(-1);
  const cari = (lines) => {
    let i = lines.findIndex((l) => /^Nama(?![A-Za-z])/i.test(l));
    // "Kepada" berhuruf besar saja: "memberi tugas kepada:" bukan label nama.
    if (i < 0) i = lines.findIndex((l) => /^(?:Kepada|KEPADA)(?![A-Za-z])/.test(l));
    return i < 0 ? null : lines.slice(i).join('\n');
  };
  // Penanda ikut membawa "Kepada :" bila sebaris dengan isinya; karena itu juga dicari dari "kepada" itu.
  const sesudah = penanda && text.slice(penanda.index + penanda[0].length);
  const isi = (tabel) => {
    const awal = tabel.match(new RegExp(`^(?:[\\s:-]|${LABEL})*`, 'i'))[0];
    // Nilai yang sebaris dengan label lain ("Jabatan : Mitra BPS") milik label itu: nama memang kosong.
    if (new RegExp(`(?:Jabatan|NIP|Pangkat.*|Golongan|Tugas|Untuk|Pelaksanaan)[ \\t:-]*$`, 'i').test(awal)) return null;
    const nama = tabel.slice(awal.length).split('\n')[0]
      .replace(new RegExp(`\\s+${LABEL}.*$`, 'i'), '').replace(/\s+[A-Za-z/.]+\s*:.*$/, '').replace(/\s*:.*$/, '').trim();
    return !nama || /\d/.test(nama) || nama.length > 60 || BUKAN_NAMA.test(nama) ? null : nama;
  };
  const tabel = penanda && (cari(barisDari(sesudah)) ?? cari(barisDari(penanda[0].replace(/^Memberi[ \t]+Tugas/i, '') + sesudah)));
  if (tabel) return isi(tabel);
  // Kolom label bisa ditulis OCR sebelum "Memberi Tugas" dan nilainya sesudahnya (T-158).
  const semua = cari(barisDari(text));
  return semua && ((penanda && isi(barisDari(sesudah).join('\n'))) || isi(semua));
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
