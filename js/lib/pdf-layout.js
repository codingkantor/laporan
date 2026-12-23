// Tata letak PDF yang tidak bergantung pada jsPDF (bisa diuji di Node).
import { formatHariTanggal } from './dates.js';
import { formatJam } from './text.js';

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

// Aturan halaman dokumentasi (permintaan pengguna): grup "Kegiatan Pendataan…" selalu mulai di halaman baru;
// dokumentasi transport (grup "Dokumentasi Transport…" atau bagian tambahan) juga, dan sisa halamannya
// dibiarkan kosong untuk menempel kwitansi. Dikenali dari awal judul.
export function pageRule(section, group) {
  const j = (group?.judul || '').trim().toLowerCase();
  if (section.custom || j.startsWith('dokumentasi transport')) return { newPage: true, blankAfter: true };
  return { newPage: j.startsWith('kegiatan pendataan'), blankAfter: false };
}

// Gambar (iw×ih) dimuat ke kotak bw×bh tanpa mengubah perbandingan sisi, di tengah kotak.
export function fitBox(iw, ih, bw, bh) {
  if (!iw || !ih) return { w: bw, h: bh, x: 0, y: 0 };
  const k = Math.min(bw / iw, bh / ih);
  const w = iw * k, h = ih * k;
  return { w, h, x: (bw - w) / 2, y: (bh - h) / 2 };
}
