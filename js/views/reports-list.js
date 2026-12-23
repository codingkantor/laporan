// Laporan Saya + kartu laporan dan aksinya (dipakai juga oleh Beranda). Blueprint §7.6.
import { html, icon, mount, on, toast, confirmDialog, downloadBlob } from '../ui.js';
import { state } from '../state.js';
import { formatTanggalTugas } from '../lib/dates.js';
import { formatTempatTugas, judulLaporan } from '../lib/text.js';
import { pdfFileName } from '../lib/filename.js';
import { watchMyReports, deleteReport } from '../services/data.js';
import { callGateway } from '../services/gateway.js';
import { allItems } from '../services/idb.js';
import { purgeReport, pendingDeletesFor, getPdfBlob } from '../services/uploads.js';
import { appPage } from './layout.js';
import { copyToMine, sendToPetugas } from './report-share.js';

export const JENIS = { translok: 'Translok', perjadin: 'Perjalanan Dinas' };
export const reportTitle = judulLaporan;

// Jumlah item antrean foto/PDF per laporan, untuk ikon sinkron.
export async function pendingByReport() {
  const m = new Map();
  for (const i of await allItems()) if (i.kind === 'photo' || i.kind === 'pdf') m.set(i.reportId, (m.get(i.reportId) || 0) + 1);
  return m;
}

export function statusChips(r, pending) {
  return html`<div class="flex flex-wrap gap-gutter-xs">
    ${r.status === 'selesai' ? html`<span class="chip-done">Selesai</span>` : html`<span class="chip-draft">Draft</span>`}
    ${pending ? html`<span class="chip-wait">${icon('schedule', 'text-[14px]')}${state.online ? 'Mengunggah' : 'Menunggu sinyal'}</span>`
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
    ${r.nomorSurat ? html`<p class="font-mono text-body-sm text-light-on-surface-variant">${r.nomorSurat}</p>` : ''}
    ${r.tempatTugas?.length ? html`<p class="font-body text-body-md">${formatTempatTugas(r.tempatTugas)}</p>` : ''}
    <p class="font-body text-body-sm text-light-on-surface-variant">${JENIS[r.jenis] || ''} • ${tanggal}</p>
    <div class="flex flex-wrap justify-end gap-gutter-sm border-t border-light-outline-variant pt-gutter-sm">
      ${full ? html`<button type="button" data-act="hapus" class="btn-sm btn text-light-error hover:bg-light-error-container">${icon('delete', 'text-[18px]')}Hapus</button>` : ''}
      <button type="button" data-act="salin" class="btn-sm btn-tonal">${icon('playlist_add', 'text-[18px]')}Salin</button>
      <button type="button" data-act="kirim" class="btn-sm btn-tonal">${icon('person_add', 'text-[18px]')}Kirim</button>
      ${!draft || full ? html`<a href="#/laporan/${r.id}" class="btn-sm btn-tonal">${icon('visibility', 'text-[18px]')}Lihat</a>` : ''}
      <a href="#/laporan/${r.id}/edit" class="btn-sm ${draft ? 'btn-primary' : 'btn-outline'}">${icon('edit', 'text-[18px]')}${draft ? 'Lanjutkan' : 'Edit'}</a>
    </div>
  </article>`;
}

export async function downloadReportPdf(r) {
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
  on(root, 'click', '[data-act=pdf]', (e, t) => { const r = find(t); if (r) downloadReportPdf(r); });
  on(root, 'click', '[data-act=hapus]', (e, t) => { const r = find(t); if (r) removeReport(r); });
  on(root, 'click', '[data-act=salin]', (e, t) => { const r = find(t); if (r) copyToMine(r); });
  on(root, 'click', '[data-act=kirim]', (e, t) => { const r = find(t); if (r) sendToPetugas(r); });
}

// Daftar laporan milik petugas, diperbarui langsung dari Firestore dan antrean upload.
export function watchMine(cb) {
  let reports = null, pending = new Map();
  const emit = () => reports && cb(reports, pending);
  const refresh = async () => { pending = await pendingByReport(); emit(); };
  const stop = watchMyReports(state.user.uid, (list) => { reports = list; emit(); });
  window.addEventListener('lj-queue', refresh);
  refresh();
  return () => { stop(); window.removeEventListener('lj-queue', refresh); };
}

export function renderReportsList(el) {
  let reports = [];
  const draw = (list, pending) => {
    reports = list;
    mount(el, appPage('#/laporan', html`
      <div class="flex items-center justify-between gap-gutter-sm">
        <h1 class="font-headline text-headline-md">Laporan Saya</h1>
        <a href="#/laporan/baru" class="btn-sm btn-primary">${icon('add', 'text-[18px]')}Buat</a>
      </div>
      ${list.length ? html`<div class="flex flex-col gap-gutter-md" data-list>${list.map((r) => reportCard(r, pending.get(r.id), { full: true }))}</div>`
        : html`<p class="card p-gutter-lg font-body text-body-md text-light-on-surface-variant">Belum ada laporan.</p>`}`));
    bindCardActions(el.querySelector('main'), () => reports);
  };
  mount(el, appPage('#/laporan', html`<p class="font-body text-body-md text-light-on-surface-variant">Memuat laporan…</p>`));
  return watchMine(draw);
}
