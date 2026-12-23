// Lihat laporan (baca saja) sebagai pratinjau A4. Dipakai petugas (#/laporan/:id) dan admin.
import { html, icon, mount, on } from '../ui.js';
import { state, isAdmin } from '../state.js';
import { watchReport, getUsersByIds } from '../services/data.js';
import { appPage } from './layout.js';
import { a4 } from './step-pratinjau.js';
import { loadThumbs } from './step-foto.js';
import { statusChips, reportTitle, downloadReportPdf, removeReport, pendingByReport } from './reports-list.js';
import { copyToMine, shareLink, sendToPetugas } from './report-share.js';

export function mountReportView(el, reportId, { readOnly = false, back = '#/laporan' } = {}) {
  const ctx = { report: null, thumbs: new Map() };
  let profile = null;
  const page = (body) => appPage(null, body, { title: 'Lihat Laporan', back });

  const draw = async () => {
    const r = ctx.report;
    const pending = (await pendingByReport()).get(r.id);
    const mine = r.userId === state.user.uid;
    mount(el, page(html`
      <section class="flex flex-col gap-gutter-sm">
        ${statusChips(r, pending)}
        <h1 class="font-headline text-headline-md">${reportTitle(r)}</h1>
        <p class="font-body text-body-sm text-light-on-surface-variant">${r.userName}</p>
        <div class="flex flex-wrap gap-gutter-sm">
          ${r.status === 'selesai' && (mine || isAdmin()) ? html`<button type="button" data-act="pdf" class="btn-sm btn-tonal">${icon('download', 'text-[18px]')}Unduh PDF</button>` : ''}
          ${readOnly || !mine ? '' : html`<a href="#/laporan/${r.id}/edit" class="btn-sm btn-primary">${icon('edit', 'text-[18px]')}Edit</a>
            <button type="button" data-act="hapus" class="btn-sm btn text-light-error hover:bg-light-error-container">${icon('delete', 'text-[18px]')}Hapus</button>`}
          <button type="button" data-act="salin" class="btn-sm btn-tonal">${icon('playlist_add', 'text-[18px]')}${mine ? 'Salin Laporan' : 'Salin ke Laporan Saya'}</button>
          ${mine ? html`<button type="button" data-act="bagikan" class="btn-sm btn-tonal">${icon('arrow_forward', 'text-[18px]')}Bagikan</button>
            <button type="button" data-act="kirim" class="btn-sm btn-tonal">${icon('person_add', 'text-[18px]')}Kirim ke Petugas</button>` : ''}
        </div>
      </section>
      ${a4(r, profile)}`));
    const main = el.querySelector('main');
    on(main, 'click', '[data-act=pdf]', () => downloadReportPdf(ctx.report));
    on(main, 'click', '[data-act=hapus]', async () => { if (await removeReport(ctx.report)) location.hash = back; });
    on(main, 'click', '[data-act=salin]', () => copyToMine(ctx.report));
    on(main, 'click', '[data-act=bagikan]', () => shareLink(ctx.report));
    on(main, 'click', '[data-act=kirim]', () => sendToPetugas(ctx.report));
    loadThumbs(main, ctx);
  };

  mount(el, page(html`<p class="font-body text-body-md text-light-on-surface-variant">Memuat laporan…</p>`));
  const stop = watchReport(reportId, async (r) => {
    if (!r) { mount(el, page(html`<p class="font-body text-body-md">Laporan tidak ditemukan.</p>`)); return; }
    ctx.report = r;
    // Tanda tangan dan nama dari profil pemilik laporan (admin melihat laporan petugas lain).
    // Petugas lain tidak boleh membaca profil (NIP, tanda tangan): pratinjau tanpa tanda tangan.
    if (!profile) profile = r.userId === state.user.uid ? state.profile : (await getUsersByIds([r.userId]).catch(() => []))[0] || null;
    draw();
  });
  return () => { stop(); ctx.thumbs.forEach((u) => u && URL.revokeObjectURL(u)); };
}
