// Tata letak PDF yang tidak bergantung pada jsPDF (bisa diuji di Node).
import { formatHariTanggal } from './dates.js';
import { formatJam } from './text.js';

// Lebar kolom tabel kegiatan (mm, total 170 = lebar isi A4): No, Hari/Tanggal, Jam, Kegiatan, Hasil Kegiatan.
export const KOLOM_KEGIATAN = [8, 26, 23, 53, 60];

// Baris tabel kegiatan untuk jspdf-autotable. Kolom No & Hari/Tanggal di-merge per hari;
// hari tanpa kegiatan dilewati dan nomor tetap berurutan.
export function buildKegiatanBody(days) {
  const body = [];
  let no = 0;
  for (const day of days || []) {
    const rows = day.rows || [];
    if (!rows.length) continue;
    no++;
    rows.forEach((r, i) => {
      const cells = [formatJam(r.jamMulai, r.jamSelesai), r.kegiatan || '', r.hasil || ''];
      body.push(i === 0
        ? [{ content: String(no), rowSpan: rows.length }, { content: formatHariTanggal(day.date), rowSpan: rows.length }, ...cells]
        : cells);
    });
  }
  return body;
}

// Indeks foto per baris: satu foto sendiri, selebihnya dua per baris.
export function photoRows(count) {
  const rows = [];
  for (let i = 0; i < count; i += 2) rows.push(i + 1 < count ? [i, i + 1] : [i]);
  return rows;
}

// Aturan halaman dokumentasi (permintaan pengguna): bagian per desa "Dokumentasi Kegiatan Pendataan di Desa …"
// selalu mulai di halaman baru, grup di dalamnya mengalir biasa. Dokumentasi transport (grup "Dokumentasi
// Transport…" atau bagian tambahan) juga mulai di halaman baru, dan sisa halamannya dibiarkan kosong untuk
// menempel kwitansi. Dikenali dari awal judul.
export const sectionNewPage = (section) => (section?.judul || '').trim().toLowerCase().startsWith('dokumentasi kegiatan pendataan');

export function pageRule(section, group) {
  const j = (group?.judul || '').trim().toLowerCase();
  if (section.custom || j.startsWith('dokumentasi transport')) return { newPage: true, blankAfter: true };
  return { newPage: false, blankAfter: false };
}

// Gambar (iw×ih) dimuat ke kotak bw×bh tanpa mengubah perbandingan sisi, di tengah kotak.
export function fitBox(iw, ih, bw, bh) {
  if (!iw || !ih) return { w: bw, h: bh, x: 0, y: 0 };
  const k = Math.min(bw / iw, bh / ih);
  const w = iw * k, h = ih * k;
  return { w, h, x: (bw - w) / 2, y: (bh - h) / 2 };
}
