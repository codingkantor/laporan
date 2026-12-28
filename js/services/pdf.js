// Membuat PDF A4 dengan format Laporan Perjalanan Dinas (blueprint §7.5).
// deps = { jsPDF, autoTable } diinjeksi: di browser dari js/vendor (UMD), di tes dari node_modules.
import { formatTanggal, formatTanggalTugas } from '../lib/dates.js';
import { formatTempatTugas } from '../lib/text.js';
import { KOLOM_KEGIATAN, buildKegiatanBody, photoRows, pageRule, sectionNewPage, fitBox } from '../lib/pdf-layout.js';
import { renderDays, untukOrangLain } from '../lib/report-model.js';
import { judulLaporan } from '../lib/filename.js';

const PAGE_W = 210, PAGE_H = 297, M = 20, CONTENT_W = PAGE_W - 2 * M, BOTTOM = PAGE_H - M;
const LINE = { lineColor: [0, 0, 0], lineWidth: 0.2 };

const imgFormat = (dataUrl) => (/^data:image\/png/i.test(dataUrl) ? 'PNG' : 'JPEG');

export function generatePdf(report, profile, images, { jsPDF, autoTable }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  doc.setFont('times', 'normal');

  // 1. Judul
  doc.setFont('times', 'bold').setFontSize(14);
  doc.text(judulLaporan(report.jenis), PAGE_W / 2, M, { align: 'center' });

  // 2. Identitas
  const tanggal = report.tanggalMulai ? formatTanggalTugas(report.tanggalMulai, report.tanggalSelesai) : '';
  autoTable(doc, {
    startY: M + 6, theme: 'plain', margin: { left: M, right: M },
    styles: { font: 'times', fontSize: 11, cellPadding: 0.8, textColor: 0 },
    columnStyles: { 0: { cellWidth: 45 }, 1: { cellWidth: 5 } },
    body: [
      ['Kegiatan', ':', report.kegiatan || ''],
      ['Nomor Surat Tugas', ':', report.nomorSurat || ''],
      ['Tempat Tugas', ':', formatTempatTugas(report.tempatTugas || [])],
      ['Tanggal Tugas', ':', tanggal],
      ['Pembebanan Anggaran', ':', report.pembebanan || ''],
    ],
  });

  // 3. Tabel kegiatan
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 6, theme: 'grid', margin: { left: M, right: M, top: M, bottom: M },
    showHead: 'everyPage', rowPageBreak: 'avoid',
    styles: { font: 'times', fontSize: 10, cellPadding: 1.5, textColor: 0, valign: 'top', ...LINE },
    headStyles: { fillColor: false, textColor: 0, fontStyle: 'bold', halign: 'center', valign: 'middle', ...LINE },
    columnStyles: { ...KOLOM_KEGIATAN.map((cellWidth) => ({ cellWidth })), 0: { cellWidth: KOLOM_KEGIATAN[0], halign: 'center' } },
    head: [['No', 'Hari/Tanggal', 'Jam', 'Kegiatan', 'Hasil Kegiatan'],
      [{ content: '(1)', styles: { fontStyle: 'normal' } }, { content: '(2)', styles: { fontStyle: 'normal' } },
        { content: '(3)', styles: { fontStyle: 'normal' } }, { content: '(4)', styles: { fontStyle: 'normal' } },
        { content: '(5)', styles: { fontStyle: 'normal' } }]],
    body: buildKegiatanBody(renderDays(report)),
  });

  // 4. Tanda tangan (rata kanan)
  let y = doc.lastAutoTable.finalY + 10;
  if (y + 45 > BOTTOM) { doc.addPage(); y = M; }
  const cx = PAGE_W - M - 35;
  doc.setFont('times', 'normal').setFontSize(11);
  doc.text(`${report.kotaTtd || 'Namrole'}, ${report.tanggalTtd ? formatTanggal(report.tanggalTtd) : ''}`, cx, y, { align: 'center' });
  doc.text('Yang Melakukan Perjalanan', cx, y + 5, { align: 'center' });
  // Dibuatkan untuk orang lain: tanda tangan dikosongkan (ditandatangani manual), nama dari laporan.
  const lain = untukOrangLain(report);
  if (!lain && profile?.signature) {
    try {
      // Kotak 40×20 mm, perbandingan sisi tanda tangan dijaga (tidak melebar/memanjang).
      const { width, height } = doc.getImageProperties(profile.signature);
      const b = fitBox(width, height, 40, 20);
      doc.addImage(profile.signature, imgFormat(profile.signature), cx - 20 + b.x, y + 8 + b.y, b.w, b.h);
    } catch { /* tanda tangan rusak: lewati */ }
  }
  doc.text((lain ? report.userName : profile?.fullName || report.userName) || '', cx, y + 34, { align: 'center' });

  // 5. Dokumentasi
  const sections = (report.fotoSections || []).filter((s) => s.groups?.some((g) => g.photos?.length));
  if (sections.length) {
    doc.addPage();
    y = M;
    const newPage = () => { if (y > M) { doc.addPage(); y = M; } };
    let blank = false; // sisa halaman sebelumnya sengaja dikosongkan (kwitansi)
    for (const s of sections) {
      const groups = s.groups.filter((x) => x.photos?.length);
      if (blank || sectionNewPage(s) || pageRule(s, groups[0]).newPage) newPage();
      blank = false;
      if (y + 30 > BOTTOM) { doc.addPage(); y = M; }
      doc.setFont('times', 'bold').setFontSize(12);
      y = writeCentered(doc, s.judul, y);
      y += 2;
      for (const [gi, g] of groups.entries()) {
        const rule = pageRule(s, g);
        if (gi > 0 && (blank || rule.newPage)) newPage();
        blank = rule.blankAfter;
        const photos = [...g.photos].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        photoRows(photos.length).forEach((idx, rowNo) => {
          const single = idx.length === 1;
          const w = single ? 120 : 80;
          const boxes = idx.map((i) => size(images.get(photos[i].id), w));
          const h = Math.max(...boxes.map((b) => b.h));
          const titleH = rowNo === 0 && g.judul ? 7 : 0;
          if (y + titleH + h > BOTTOM) { doc.addPage(); y = M; }
          if (titleH) {
            doc.setFont('times', 'normal').setFontSize(11);
            y = writeCentered(doc, g.judul, y);
          }
          const totalW = boxes.reduce((a, b) => a + b.w, 0) + (boxes.length - 1) * 6;
          let x = (PAGE_W - totalW) / 2;
          idx.forEach((i, k) => {
            const img = images.get(photos[i].id);
            if (img?.dataUrl) {
              try { doc.addImage(img.dataUrl, imgFormat(img.dataUrl), x, y, boxes[k].w, boxes[k].h); } catch { /* foto rusak: lewati */ }
            }
            x += boxes[k].w + 6;
          });
          y += h + 4;
        });
        y += 2;
      }
      y += 4;
    }
  }

  return doc.output('blob');
}

// Ukuran foto (mm) menjaga rasio; tinggi maksimum 90 mm agar foto potret tidak memenuhi halaman.
function size(img, maxW) {
  const ratio = img?.width && img?.height ? img.height / img.width : 0.75;
  let w = maxW, h = w * ratio;
  if (h > 90) { h = 90; w = h / ratio; }
  return { w, h };
}

function writeCentered(doc, text, y) {
  const lines = doc.splitTextToSize(text || '', CONTENT_W);
  doc.text(lines, PAGE_W / 2, y + 4, { align: 'center' });
  return y + 4 + lines.length * 5;
}
