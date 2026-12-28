// Mengurai teks hasil OCR surat tugas. Setiap field dicari di seluruh teks (bukan per baris)
// agar tahan tata letak dua kolom. Field yang tidak ditemukan bernilai null; tidak pernah melempar.
import { BULAN, daysInRange } from './dates.js';
import { levenshtein } from './desa-match.js';

const BULAN_RE = BULAN.join('|');
const DATE = `(\\d{1,2})\\s+(${BULAN_RE})\\s+(\\d{4})`;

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

// ── Waktu pelaksanaan ─────────────────────────────────────────────────
// Semua tanggal dulu disamakan menjadi <hari-bulan-tahun> (tahun boleh kosong), baru rentangnya dibaca.
const SINGKATAN = { jan: 1, feb: 2, peb: 2, mar: 3, mrt: 3, apr: 4, jun: 6, jul: 7, ags: 8, agt: 8, agu: 8, agus: 8, aug: 8, sep: 9, sept: 9, okt: 10, oct: 10, nov: 11, nop: 11, des: 12, dec: 12 };
function nomorBulan(kata) {
  const k = kata.toLowerCase().replace(/[01358]/g, (c) => ({ 0: 'o', 1: 'l', 3: 'e', 5: 's', 8: 'b' })[c]);
  if (SINGKATAN[k]) return SINGKATAN[k];
  const jarak = BULAN.map((b) => levenshtein(k, b.toLowerCase()));
  const min = Math.min(...jarak); // ejaan lama (Nopember, Pebruari) dan salah baca OCR berbeda satu huruf
  return min <= (k.length > 3 ? 1 : 0) && jarak.filter((x) => x === min).length === 1 ? jarak.indexOf(min) + 1 : 0;
}
const angka = (s) => Number(s.replace(/[lI|]/g, '1').replace(/[oO]/g, '0'));
const tanda = (asli, d, m, y) => (d >= 1 && d <= 31 && m >= 1 && m <= 12 ? ` <${d}-${m}-${y || ''}> ` : asli);
const TAHUN = '2[0Oo][\\dOolI]{2}';

const samakanTanggal = (s) => s.replace(/[<>]/g, ' ')
  .replace(/(?<!\d)(20\d\d)-(\d\d)-(\d\d)(?!\d)/g, (a, y, m, d) => tanda(a, +d, +m, y))
  .replace(/(?<![\d<]|\d[/.])(\d{1,2})\s*([/.-])\s*(\d{1,2})\s*\2\s*(20\d\d)(?!\d)/g, (a, d, _, m, y) => tanda(a, +d, +m, y))
  .replace(new RegExp(`(?<![A-Za-z0-9])(?=[lIOo|]?\\d)([\\dlIOo|]{1,2})\\s*([A-Za-z][A-Za-z0-9]{2,8}?)(?:\\.?\\s*(${TAHUN}))?(?![A-Za-z0-9])`, 'g'),
    (a, d, m, y) => tanda(a, angka(d), nomorBulan(m), y && angka(y)))
  .replace(/\d+\s*(?:\([^)]*\)\s*)?hari(?:\s+kerja)?\b/gi, ' ')
  .replace(/\b(?:hari|tanggal|tgl|selama|Senin|Selasa|Rabu|Kamis|Jum['’]?at|Sabtu|Minggu)\b[.,]?|[()]/gi, ' ')
  .replace(/\s+/g, ' ').trim();

const KUAT = String.raw`(?:s[\s.,/]*d\b[.,]?|sampai(?:\s+dengan)?\b|hingga\b)`;
const PISAH = `(?:${KUAT}|,\\s*dan\\b|dan\\b|[-–—~&,])`;
const BUTIR = String.raw`(?:<[\d-]+>|\d{1,2}(?![\w<]))`;

// Rentang atau satu tanggal -> [mulai, selesai]. Yang mustahil atau terbalik: [null, null], tidak ditebak.
function rentang(teks, sisa = '') {
  const butir = (teks.match(/<[\d-]+>|\d+/g) || []).map((x) => {
    const [d, m, y] = x.replace(/[<>]/g, '').split('-').map(Number);
    return { d, m: m || 0, y: y || 0 };
  });
  while (butir.length && !butir.at(-1).m) butir.pop();
  const a = { ...butir[0] }, b = { ...butir.at(-1) };
  if (!a.y && !b.y) return [null, null];
  const lengkap = a.m && b.m;
  a.m ||= b.m;
  // Tahun yang tidak ditulis ikut tanggal pasangannya; "30 Desember s.d. 2 Januari 2027" melewati tahun baru.
  const lewatTahun = lengkap && a.m > b.m ? 1 : 0;
  if (!a.y) a.y = b.y - lewatTahun; else if (!b.y) b.y = a.y + lewatTahun;
  const iso = ({ d, m, y }) => {
    const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return new Date(Date.UTC(y, m - 1, d)).toISOString().startsWith(s) ? s : null;
  };
  const mulai = iso(a), selesai = iso(b);
  if (!mulai || !selesai || selesai < mulai || daysInRange(mulai, selesai).length > 366) return [null, null];
  // "3 November 2026 s.d. selesai": tanggal akhir ada tetapi tidak terbaca.
  return [mulai, butir.length === 1 && new RegExp(`^\\s*(?:${KUAT}|dan\\b)`, 'i').test(sisa) ? null : selesai];
}

function bacaWaktu(text) {
  const t = samakanTanggal(String(text || '').replace(/\s+/g, ' '));
  // 1. Tepat sesudah label.
  const sesudah = new RegExp(`(?:Pelaksanaan|Waktu)(?:[\\s:;.,/]|(?:kegiatan|tugas|mulai|dari|pada|yaitu|sejak)\\b)*(${BUTIR}(?:\\s*${PISAH}\\s*${BUTIR})*)`, 'gi');
  for (const m of t.matchAll(sesudah)) if (m[1].includes('<')) return rentang(m[1], t.slice(m.index + m[0].length));
  // 2. Kolom terpisah dari labelnya: rentang dengan "s.d." di mana saja.
  const kuat = t.match(new RegExp(`(?<![\\w./-])${BUTIR}\\s*${KUAT}\\s*<[\\d-]+>`, 'i'));
  if (kuat) return rentang(kuat[0]);
  // 3. Baris yang isinya hanya tanggal, asal satu-satunya dan bukan tanggal tanda tangan surat.
  if (!/Pelaksanaan|Waktu/i.test(t)) return [null, null];
  const semua = barisDari(text);
  const baris = semua.filter((l, i) => !/^\W*(?:tanggal|tgl)\b/i.test(l) && !/,$|(?:tanggal|tgl)\W*$/i.test(semua[i - 1] || ''))
    .map((l) => samakanTanggal(l).match(new RegExp(`^[:\\s]*(${BUTIR}(?:\\s*${PISAH}\\s*${BUTIR})*)$`, 'i'))?.[1])
    .filter((x) => x?.includes('<'));
  return new Set(baris).size === 1 ? rentang(baris[0]) : [null, null];
}

export function parseSuratTugas(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();

  const nomor = first(/\b([A-Z]-\w+\/\d+\/[\w.]+\/\d{4})\b/, t);

  const [tanggalMulai, tanggalSelesai] = bacaWaktu(text);

  let kegiatan = null, tempatText = null;
  // Label "Untuk :" / "Tujuan/Tugas :" dulu; cadangannya "Melakukan" berhuruf besar, karena
  // "untuk melakukan kegiatan tersebut" di bagian Menimbang juga diakhiri "... Tahun 1997".
  const keg = t.match(/\b(?:Untuk|Tujuan\/Tugas)\s*:\s*(Melakukan\s.+?Tahun\s+\d{4})/i)
    ?? t.match(/\b(Melakukan\s.+?Tahun\s+\d{4})/);
  if (keg) {
    kegiatan = keg[1];
    const rest = t.slice(keg.index + keg[0].length);
    tempatText = first(new RegExp(`^\\s*di\\s+(.+?)(?=\\s+(?:Waktu|Pembebanan)\\b|\\s+pada\\s+tanggal\\b|\\s*:|\\s+\\d{1,2}\\s*(?:${BULAN_RE}|s[\\s.,/]*d\\b|dan\\s+\\d|[-–]\\s*\\d|sampai|hingga)|$)`, 'i'), rest);
    // "Desa X di Kecamatan Y" -> "Desa X Kecamatan Y"; salah ketik "Desa di Desa X" -> "Desa X".
    if (tempatText) tempatText = tempatText.replace(/\b(?:Desa\s+)?di\s+(?=(?:Desa|Kecamatan)\b)/gi, '').trim() || null;
  }

  const nama = bacaNama(String(text || '')), pembebanan = bacaPembebanan(text, t);

  return { nomor, nama, kegiatan, tempatText, tanggalMulai, tanggalSelesai, pembebanan };
}
