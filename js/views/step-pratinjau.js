// Langkah 4: Pratinjau HTML mirip A4 + Unduh & Simpan PDF (blueprint §7.2 Langkah 4, §7.5).
// Bukan iframe PDF: Chrome Android tidak bisa menampilkan PDF di dalam iframe.
import { html, icon, on, toast, confirmDialog, loadScript, downloadBlob } from '../ui.js';
import { state } from '../state.js';
import { validateReport, renderDays, untukOrangLain } from '../lib/report-model.js';
import { formatTanggal, formatTanggalTugas } from '../lib/dates.js';
import { formatTempatTugas } from '../lib/text.js';
import { KOLOM_KEGIATAN, buildKegiatanBody, photoRows, pageRule, sectionNewPage } from '../lib/pdf-layout.js';
import { pdfFileName, judulLaporan } from '../lib/filename.js';
import { generatePdf } from '../services/pdf.js';
import { getImage, queuePdf } from '../services/uploads.js';
import { blobToDataUrl } from '../services/images.js';
import { allPhotos, loadThumbs } from './step-foto.js';

const cell = (c) => typeof c === 'object'
  ? html`<td rowspan="${c.rowSpan}" class="border border-black p-1 align-top">${c.content}</td>`
  : html`<td class="border border-black p-1 align-top">${c}</td>`;

export function a4(r, profile) {
  const ident = [
    ['Kegiatan', r.kegiatan], ['Nomor Surat Tugas', r.nomorSurat], ['Tempat Tugas', formatTempatTugas(r.tempatTugas)],
    ['Tanggal Tugas', r.tanggalMulai ? formatTanggalTugas(r.tanggalMulai, r.tanggalSelesai || r.tanggalMulai) : ''],
    ['Pembebanan Anggaran', r.pembebanan],
  ];
  const body = buildKegiatanBody(renderDays(r));
  const sections = r.fotoSections.filter((s) => s.groups.some((g) => g.photos.length));
  return html`<div class="flex flex-col gap-gutter-md overflow-x-auto bg-white p-gutter-lg text-[12px] leading-snug text-black shadow" style="font-family:'Times New Roman',Times,serif">
    <h3 class="text-center text-[15px] font-bold">${judulLaporan(r.jenis)}</h3>
    <table><tbody>${ident.map(([k, v]) => html`<tr><td class="w-32 align-top">${k}</td><td class="w-3 align-top">:</td><td>${v}</td></tr>`)}</tbody></table>
    <table class="w-full table-fixed border-collapse">
      <colgroup>${KOLOM_KEGIATAN.map((mm) => html`<col style="width:${(mm / 1.7).toFixed(1)}%">`)}</colgroup>
      <thead class="text-center font-bold"><tr>${['No', 'Hari/Tanggal', 'Jam', 'Kegiatan', 'Hasil Kegiatan'].map((h) => html`<th class="border border-black p-1">${h}</th>`)}</tr>
        <tr class="font-normal">${[1, 2, 3, 4, 5].map((n) => html`<td class="border border-black p-1">(${n})</td>`)}</tr></thead>
      <tbody>${body.length ? body.map((row) => html`<tr>${row.map(cell)}</tr>`)
        : html`<tr><td colspan="5" class="border border-black p-2 text-center italic">Belum ada kegiatan</td></tr>`}</tbody>
    </table>
    <div class="ml-auto flex w-48 flex-col items-center text-center">
      <span>${r.kotaTtd}, ${r.tanggalTtd ? formatTanggal(r.tanggalTtd) : ''}</span><span>Yang Melakukan Perjalanan</span>
      ${!untukOrangLain(r) && profile?.signature ? html`<img src="${profile.signature}" alt="Tanda tangan" class="my-1 h-14 object-contain">` : html`<span class="my-1 h-14"></span>`}
      <span>${untukOrangLain(r) ? r.userName : profile?.fullName || r.userName}</span>
    </div>
    ${sections.map((s, si) => html`<div class="mt-gutter-md flex flex-col gap-2 border-t border-dashed border-gray-400 pt-gutter-md">
      ${si > 0 && sectionNewPage(s) ? html`<p class="text-center text-[10px] italic text-gray-500" data-page-break>— halaman baru —</p>` : ''}
      <h4 class="text-center font-bold">${s.judul}</h4>
      ${s.groups.filter((g) => g.photos.length).map((g) => { const rule = pageRule(s, g); return html`
        ${rule.newPage ? html`<p class="text-center text-[10px] italic text-gray-500" data-page-break>— halaman baru —</p>` : ''}
        ${g.judul ? html`<p class="text-center">${g.judul}</p>` : ''}
        ${photoRows(g.photos.length).map((idx) => html`<div class="flex justify-center gap-2">${idx.map((i) => html`
          <img data-thumb="${g.photos[i].id}" alt="" class="${idx.length === 1 ? 'w-3/5' : 'w-2/5'} object-contain">`)}</div>`)}
        ${rule.blankAfter ? html`<div class="flex h-24 items-center justify-center border border-dashed border-gray-400 text-[11px] italic text-gray-500" data-kwitansi>Sisa halaman dikosongkan untuk menempel kwitansi</div>` : ''}`; })}
    </div>`)}
  </div>`;
}

// Sudah punya PDF di Drive lalu diedit (status kembali draft): PDF itu versi lama.
export const pdfUsang = (r) => r.status !== 'selesai' && !!r.pdfFileId;
export const chipUsang = () => html`<span class="chip-wait">${icon('warning', 'text-[14px]')}PDF perlu diperbarui</span>`;

export const pdfState = (r) => r.status === 'selesai'
    ? (r.pdfFileId ? html`<span class="chip-done">${icon('cloud_done', 'text-[14px]')}PDF tersimpan di Drive</span>` : html`<span class="chip-wait">${icon('cloud_upload', 'text-[14px]')}PDF menunggu diunggah</span>`)
    : pdfUsang(r) ? chipUsang() : html`<span class="chip-draft">Draft</span>`;

export function view(ctx) {
  const r = ctx.report;
  const warnings = validateReport(r);
  return html`<section id="pratinjau" class="flex scroll-mt-32 flex-col gap-gutter-md">
    <div class="flex items-center justify-between gap-gutter-sm"><h2 class="font-headline text-title-lg">Pratinjau Dokumen PDF A4</h2><span data-pdf-state>${pdfState(r)}</span></div>
    ${warnings.length ? html`<div class="rounded bg-light-warning-container px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-warning-container">
      <p class="flex items-center gap-gutter-xs font-label text-label-md">${icon('warning', 'text-[18px]')}Periksa sebelum membuat PDF</p>
      <ul class="ml-gutter-lg list-disc">${warnings.map((w) => html`<li>${w}</li>`)}</ul></div>` : ''}
    <div class="grid grid-cols-2 gap-gutter-sm">
      <label class="flex flex-col"><span class="field-label">Kota tanda tangan</span><input class="field" data-ttd="kotaTtd" value="${r.kotaTtd}"></label>
      <label class="flex flex-col"><span class="field-label">Tanggal tanda tangan</span><input type="date" class="field" data-ttd="tanggalTtd" value="${r.tanggalTtd}"></label>
    </div>
    <div data-a4>${a4(r, state.profile)}</div>
  </section>`;
}

// Kedua tombol tampil sejak PDF ada di Drive, bukan baru setelah diedit: tombol yang berganti saat kolom isian
// ditinggalkan akan menelan ketukan pada tombol itu.
export const barAction = ({ report: r }) => r.pdfFileId
  ? html`<button type="button" data-act="pdf" aria-label="Unduh & Simpan PDF" title="Unduh & Simpan PDF" class="btn-tonal">${icon('download', 'text-[20px]')}</button>
    <button type="button" data-act="perbarui" class="btn-primary flex-1">${icon('cloud_upload', 'text-[20px]')}Perbarui PDF</button>`
  : html`<button type="button" data-act="pdf" class="btn-primary flex-1">${icon('download', 'text-[20px]')}Unduh & Simpan PDF</button>`;

export function bind(root, ctx) {
  on(root, 'change', '[data-ttd]', (e, t) => {
    ctx.change((x) => { x[t.dataset.ttd] = t.value; });
    root.querySelector('[data-a4]').innerHTML = String(a4(ctx.report, state.profile));
    loadThumbs(root.querySelector('[data-a4]'), ctx);
  });
  on(root, 'click', '[data-act=pdf], [data-act=perbarui]', (e, t) => {
    t.disabled = true;
    makePdf(ctx, { download: t.dataset.act === 'pdf' }).finally(() => { if (t.isConnected) t.disabled = false; });
  });
}

const makePdf = (ctx, opts) => savePdf(ctx.report, () => ctx.change((x) => { x.status = 'selesai'; }, { keepStatus: true, now: true, redraw: true }), opts);

// Buat PDF dari data terkini, unduh, lalu kirim ke Drive kantor (dipakai editor dan tombol PDF di kartu).
// download: false = "Perbarui PDF", hanya mengganti file di Drive.
// onMade dipanggil setelah PDF aman di antrean, agar laporan tidak ditandai selesai bila penyimpanan HP penuh.
export async function savePdf(r, onMade, { download = true } = {}) {
  const warnings = validateReport(r);
  if (warnings.length && !(await confirmDialog(`Masih ada yang perlu diperiksa:\n• ${warnings.join('\n• ')}\n\nTetap buat PDF?`, { ok: 'Tetap buat PDF' }))) return;

  // Gambar: lokal dulu, lalu Drive. PDF tidak dibuat bila ada foto yang tidak tersedia.
  const images = new Map();
  let missing = 0;
  for (const p of allPhotos(r)) {
    const rec = await getImage(r.id, p.id, r.driveFiles?.[p.id]).catch(() => null);
    if (!rec?.blob) { missing++; continue; }
    images.set(p.id, { dataUrl: await blobToDataUrl(rec.blob), width: rec.width, height: rec.height });
  }
  if (missing) { toast(`${missing} foto belum tersedia di perangkat ini, sambungkan internet.`, 'error'); return; }

  try {
    await loadScript('js/vendor/jspdf.umd.min.js');
    await loadScript('js/vendor/jspdf.plugin.autotable.min.js');
  } catch (e) { toast(`${e.message}. Buka aplikasi sekali saat online agar tersimpan.`, 'error'); return; }
  const blob = generatePdf(r, state.profile, images, { jsPDF: window.jspdf.jsPDF, autoTable: window.autoTable });
  const fileName = pdfFileName(r);

  if (download) downloadBlob(blob, fileName);

  try { await queuePdf(r, blob, fileName); } catch (e) { toast(`PDF gagal disimpan untuk dikirim ke Drive: ${e.message}`, 'error'); return; }
  onMade?.();
  const done = download ? 'PDF diunduh' : 'PDF diperbarui';
  toast(navigator.onLine ? `${done} dan sedang dikirim ke Drive kantor.` : `${done}. Akan dikirim ke Drive kantor saat ada sinyal.`);
}
