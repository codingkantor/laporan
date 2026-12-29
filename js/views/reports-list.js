// Laporan Saya + kartu laporan dan aksinya (dipakai juga oleh Beranda). Blueprint §7.6.
import { html, icon, mount, on, toast, confirmDialog, downloadBlob } from '../ui.js';
import { state } from '../state.js';
import { formatTanggalTugas } from '../lib/dates.js';
import { formatTempatTugas, judulLaporan } from '../lib/text.js';
import { pdfFileName, JENIS } from '../lib/filename.js';
import { watchMyReports, deleteReport, markDone } from '../services/data.js';
import { callGateway } from '../services/gateway.js';
import { allItems } from '../services/idb.js';
import { purgeReport, pendingDeletesFor, getPdfBlob } from '../services/uploads.js';
import { paginate, untukOrangLain } from '../lib/report-model.js';
import { appPage } from './layout.js';
import { copyToMine, sendToPetugas } from './report-share.js';
import { savePdf, pdfUsang, chipUsang } from './step-pratinjau.js';

export { JENIS };
export const reportTitle = judulLaporan;

// Antrean foto/PDF per laporan: jumlah file dan pesan gagal permanen, untuk chip status.
export async function pendingByReport() {
  const m = new Map();
  for (const i of await allItems()) {
    if (i.kind !== 'photo' && i.kind !== 'pdf') continue;
    const v = m.get(i.reportId) || { count: 0, error: null };
    v.count++;
    if (i.failed) v.error = i.lastMessage || i.lastError; // gagal permanen: perlu tindakan, bukan menunggu
    m.set(i.reportId, v);
  }
  return m;
}

export function statusChips(r, pending) {
  return html`<div class="flex flex-wrap gap-gutter-xs">
    ${r.status === 'selesai' ? html`<span class="chip-done">Selesai</span>` : html`<span class="chip-draft">Draft</span>`}
    ${pdfUsang(r) ? chipUsang() : ''}
    ${pending?.error ? html`<span class="chip-error">${icon('warning', 'text-[14px]')}Gagal unggah: ${pending.error}</span>`
      : pending ? html`<span class="chip-wait">${icon('schedule', 'text-[14px]')}${state.online ? `Mengunggah ${pending.count} file` : `${pending.count} file menunggu sinyal`}</span>`
      : r.status === 'selesai' && r.pdfFileId ? html`<span class="chip-done">${icon('cloud_done', 'text-[14px]')}Tersimpan di Drive</span>` : ''}
  </div>`;
}

export function reportCard(r, pending, { full = false } = {}) {
  const tanggal = r.tanggalMulai ? formatTanggalTugas(r.tanggalMulai, r.tanggalSelesai || r.tanggalMulai) : 'Tanggal belum diisi';
  const draft = r.status !== 'selesai';
  return html`<article class="card flex flex-col gap-gutter-sm p-gutter-lg" data-report="${r.id}">
    <div class="flex items-start justify-between gap-gutter-sm">${statusChips(r, pending)}
      ${r.status === 'selesai' ? html`<button type="button" data-act="pdf" aria-label="Unduh PDF" title="Unduh PDF"
        class="-mr-1 -mt-1 shrink-0 rounded-full p-1.5 text-light-primary hover:bg-light-surface-container">${icon('download', 'text-[22px]')}</button>` : ''}</div>
    <h3 class="font-headline text-title-md">${reportTitle(r)}</h3>
    ${untukOrangLain(r) ? html`<p class="font-label text-label-md text-light-secondary">Atas nama ${r.userName}</p>` : ''}
    ${r.nomorSurat ? html`<p class="font-mono text-body-sm text-light-on-surface-variant">${r.nomorSurat}</p>` : ''}
    ${r.tempatTugas?.length ? html`<p class="font-body text-body-md">${formatTempatTugas(r.tempatTugas)}</p>` : ''}
    <p class="font-body text-body-sm text-light-on-surface-variant">${JENIS[r.jenis] || ''} • ${tanggal}</p>
    <div class="flex flex-wrap justify-end gap-gutter-sm border-t border-light-outline-variant pt-gutter-sm">
      ${full || draft ? html`<button type="button" data-act="hapus" class="btn-sm btn text-light-error hover:bg-light-error-container">${icon('delete', 'text-[18px]')}Hapus</button>` : ''}
      ${pdfUsang(r) ? html`<button type="button" data-act="perbarui" class="btn-sm btn-tonal">${icon('cloud_upload', 'text-[18px]')}Perbarui PDF</button>` : ''}
      <button type="button" data-act="salin" class="btn-sm btn-tonal">${icon('playlist_add', 'text-[18px]')}Salin</button>
      <button type="button" data-act="kirim" class="btn-sm btn-tonal">${icon('person_add', 'text-[18px]')}Kirim</button>
      ${!draft || full ? html`<a href="#/laporan/${r.id}" class="btn-sm btn-tonal">${icon('visibility', 'text-[18px]')}Lihat</a>` : ''}
      <a href="#/laporan/${r.id}/edit" class="btn-sm ${draft ? 'btn-primary' : 'btn-outline'}">${icon('edit', 'text-[18px]')}${draft ? 'Lanjutkan' : 'Edit'}</a>
    </div>
  </article>`;
}

// Laporan sendiri: PDF dibuat ulang dari data terkini. Laporan petugas lain (hanya admin): PDF tersimpan di Drive,
// karena tanda tangan pemiliknya tidak ada di perangkat ini.
export async function downloadReportPdf(r) {
  if (r.userId === state.user?.uid) return savePdf(r);
  try {
    const blob = await getPdfBlob(r);
    if (!blob) return toast('PDF belum dibuat. Buka laporan lalu tekan Unduh & Simpan PDF.');
    downloadBlob(blob, pdfFileName(r));
  } catch (e) {
    toast(e.code === 'NETWORK' ? 'Mengunduh PDF dari Drive butuh internet.' : `Gagal mengunduh PDF: ${e.message}`, 'error');
  }
}

// Hapus: file Drive (foto + PDF) ke Trash lebih dulu, karena Apps Script memeriksa izin lewat dokumen laporan.
export async function removeReport(r) {
  const ok = await confirmDialog(`Hapus laporan "${reportTitle(r)}"?\nFoto dan PDF-nya di Drive kantor dipindah ke Trash.`, { ok: 'Hapus', danger: true });
  if (!ok) return false;
  const ids = [...new Set([...Object.values(r.driveFiles || {}), r.pdfFileId, ...(await pendingDeletesFor(r.id))].filter(Boolean))];
  if (ids.length) {
    if (!navigator.onLine) { toast('Laporan ini punya file di Drive kantor; menghapusnya butuh internet.', 'error'); return false; }
    try { await callGateway('deleteFiles', { reportId: r.id, driveFileIds: ids }); } catch (e) {
      toast(`Gagal memindahkan file Drive ke Trash: ${e.message}`, 'error');
      return false;
    }
  }
  await purgeReport(r.id);
  deleteReport(r.id).catch((e) => console.error('Gagal menghapus laporan:', e)); // offline: selesai saat ada sinyal
  toast('Laporan dihapus.');
  return true;
}

// Aksi kartu (delegasi) untuk daftar yang dipegang pemanggil.
export function bindCardActions(root, getReports) {
  const find = (t) => getReports().find((r) => r.id === t.closest('[data-report]').dataset.report);
  on(root, 'click', '[data-act=pdf]', (e, t) => {
    const r = find(t);
    if (!r || t.disabled) return;
    t.disabled = true;
    downloadReportPdf(r).finally(() => { t.disabled = false; });
  });
  on(root, 'click', '[data-act=perbarui]', (e, t) => {
    const r = find(t);
    if (!r || t.disabled) return;
    t.disabled = true;
    savePdf(r, () => markDone(r.id).catch((err) => console.error('Gagal menandai laporan selesai:', err)), { download: false })
      .finally(() => { t.disabled = false; });
  });
  on(root, 'click', '[data-act=hapus]', (e, t) => { const r = find(t); if (r) removeReport(r); });
  on(root, 'click', '[data-act=salin]', (e, t) => { const r = find(t); if (r) copyToMine(r); });
  on(root, 'click', '[data-act=kirim]', (e, t) => { const r = find(t); if (r) sendToPetugas(r); });
}

// Daftar laporan milik petugas, diperbarui langsung dari Firestore dan antrean upload.
// cb(reports, pending, problem): reports null = belum termuat; halaman digambar langsung tanpa menunggunya.
// problem: pesan galat, atau 'lambat' bila 8 detik belum ada jawaban (sinyal buruk / penyimpanan HP macet).
export function watchMine(cb) {
  let reports = null, pending = new Map(), problem = null;
  const emit = () => cb(reports, pending, problem);
  const refresh = async () => { pending = await pendingByReport(); emit(); };
  const stop = watchMyReports(state.user.uid, (list) => { reports = list; problem = null; emit(); },
    (e) => { problem = e.message || String(e); emit(); });
  const slow = setTimeout(() => { if (!reports && !problem) { problem = 'lambat'; emit(); } }, 8000);
  window.addEventListener('lj-queue', refresh);
  emit();
  refresh();
  return () => { stop(); clearTimeout(slow); window.removeEventListener('lj-queue', refresh); };
}

// Pengganti daftar selama belum termuat: kerangka kartu, lalu pesan + tombol Muat ulang bila macet.
export function listPlaceholder(problem) {
  if (!problem) return html`<div class="grid gap-gutter-md lg:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Memuat laporan">
    ${[1, 2].map(() => html`<div class="card h-36 animate-pulse bg-light-surface-container"></div>`)}</div>`;
  return html`<div class="card flex flex-col items-start gap-gutter-sm p-gutter-lg" role="alert">
    <p class="flex items-center gap-gutter-xs font-label text-label-lg">${icon('warning', 'text-[20px] text-light-warning')}Daftar laporan belum termuat</p>
    <p class="font-body text-body-sm text-light-on-surface-variant">${problem === 'lambat'
      ? 'Sinyal lemah atau penyimpanan HP sedang sibuk. Foto tetap aman dan terus diunggah.'
      : `Terjadi galat: ${problem}`} Bila tidak muncul juga, muat ulang aplikasi.</p>
    <button type="button" data-reload class="btn-sm btn-tonal">${icon('refresh', 'text-[18px]')}Muat ulang</button>
  </div>`;
}

const PAGE_SIZES = [10, 25, 50, 75, 100];
let pageNo = 1; // halaman terakhir dibuka, bertahan selama aplikasi terbuka (kembali dari editor tetap di halaman yang sama)

function pager(pg, size) {
  return html`<div class="flex flex-wrap items-center justify-between gap-gutter-sm font-body text-body-sm text-light-on-surface-variant">
    <label class="flex items-center gap-gutter-xs">Tampilkan
      <select class="field w-auto py-gutter-xs" data-size aria-label="Laporan per halaman">${PAGE_SIZES.map((n) => html`<option value="${n}" ${n === size ? html`selected` : ''}>${n}</option>`)}</select></label>
    <span>${pg.from}–${pg.to} dari ${pg.total}</span>
    <div class="flex gap-gutter-xs">
      <button type="button" data-page="${pg.page - 1}" class="btn-sm btn-tonal" ${pg.page <= 1 ? html`disabled` : ''}>${icon('arrow_back', 'text-[18px]')}Sebelumnya</button>
      <button type="button" data-page="${pg.page + 1}" class="btn-sm btn-tonal" ${pg.page >= pg.pages ? html`disabled` : ''}>Berikutnya${icon('arrow_forward', 'text-[18px]')}</button>
    </div>
  </div>`;
}

const listHeader = () => html`<div class="flex items-center justify-between gap-gutter-sm">
  <h1 class="font-headline text-headline-md">Laporan Saya</h1>
  <a href="#/laporan/baru" class="btn-sm btn-primary">${icon('add', 'text-[18px]')}Buat</a>
</div>`;

export function renderReportsList(el) {
  let reports = [], last = null;
  const draw = (list, pending, problem) => {
    last = [list, pending, problem];
    if (!list) {
      mount(el, appPage('#/laporan', html`${listHeader()}${listPlaceholder(problem)}`));
      on(el.querySelector('main'), 'click', '[data-reload]', () => location.reload());
      return;
    }
    reports = list;
    const size = PAGE_SIZES.includes(Number(localStorage.getItem('lj-page-size'))) ? Number(localStorage.getItem('lj-page-size')) : 10;
    const pg = paginate(list, size, pageNo);
    pageNo = pg.page;
    mount(el, appPage('#/laporan', html`${listHeader()}
      ${list.length ? html`<div class="grid gap-gutter-md lg:grid-cols-2 xl:grid-cols-3" data-list>${pg.items.map((r) => reportCard(r, pending.get(r.id), { full: true }))}</div>
        ${pager(pg, size)}`
        : html`<p class="card p-gutter-lg font-body text-body-md text-light-on-surface-variant">Belum ada laporan.</p>`}`));
    const main = el.querySelector('main');
    bindCardActions(main, () => reports);
    on(main, 'click', '[data-page]', (e, t) => { pageNo = Number(t.dataset.page); draw(...last); window.scrollTo(0, 0); });
    on(main, 'change', '[data-size]', (e, t) => { localStorage.setItem('lj-page-size', t.value); pageNo = 1; draw(...last); });
  };
  return watchMine(draw);
}
