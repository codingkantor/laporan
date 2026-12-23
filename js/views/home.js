// Beranda petugas (blueprint §7.6; mockup beranda_petugas).
import { html, icon, mount } from '../ui.js';
import { state } from '../state.js';
import { appPage } from './layout.js';
import { reportCard, bindCardActions, watchMine } from './reports-list.js';
import { watchInbox } from '../services/data.js';
import { inboxCards, bindInbox } from './report-share.js';

const tile = (label, n, color) => html`<div class="card flex flex-col gap-gutter-xs p-gutter-md">
  <span class="font-label text-label-md ${color}">${label}</span><span class="font-headline text-headline-md" data-stat="${label}">${n}</span></div>`;

export function renderHome(el) {
  let reports = [], inbox = [], last = null;
  const draw = (list, pending) => {
    reports = list;
    last = [list, pending];
    const selesai = list.filter((r) => r.status === 'selesai').length;
    const waiting = state.pendingUploads;
    mount(el, appPage('#/', html`
      <section class="flex flex-col gap-gutter-xs">
        <h1 class="font-headline text-headline-md">Halo, ${state.profile.fullName}</h1>
        <p class="font-body text-body-md text-light-on-surface-variant">Susun laporan perjalanan dinas atau translok langsung dari foto surat tugas, termasuk saat tanpa sinyal.</p>
      </section>
      ${inboxCards(inbox)}
      <a href="#/laporan/baru" class="btn-primary w-full lg:w-auto lg:self-start">${icon('add_circle')}Buat Laporan Baru</a>
      <div class="grid grid-cols-3 gap-gutter-sm">
        ${tile('Total', list.length, 'text-light-on-surface-variant')}${tile('Draft', list.length - selesai, 'text-light-warning')}${tile('Selesai', selesai, 'text-light-success')}
      </div>
      ${waiting ? html`<div class="flex items-center gap-gutter-md rounded bg-light-warning-container px-gutter-md py-gutter-sm text-light-on-warning-container">
        ${icon('cloud_upload')}<div class="flex flex-col"><span class="font-label text-label-md">${waiting} file menunggu ${state.online ? 'diunggah' : 'sinyal'}</span>
        <span class="font-body text-body-sm">Akan terunggah otomatis ke Drive kantor</span></div></div>` : ''}
      <section class="flex flex-col gap-gutter-md">
        <div class="flex items-center justify-between"><h2 class="font-headline text-title-lg">Laporan Terbaru</h2>
          <a href="#/laporan" class="font-label text-label-md text-light-secondary">Lihat semua</a></div>
        ${list.length ? html`<div class="grid gap-gutter-md lg:grid-cols-2 xl:grid-cols-3">${list.slice(0, 5).map((r) => reportCard(r, pending.get(r.id)))}</div>`
          : html`<p class="card p-gutter-lg font-body text-body-md text-light-on-surface-variant">Belum ada laporan. Mulai dengan <b>Buat Laporan Baru</b>.</p>`}
      </section>`));
    bindCardActions(el.querySelector('main'), () => reports);
    bindInbox(el.querySelector('main'), () => inbox);
  };
  mount(el, appPage('#/', html`<p class="font-body text-body-md text-light-on-surface-variant">Memuat…</p>`));
  const stopMine = watchMine(draw);
  const stopInbox = watchInbox(state.user.uid, (l) => { inbox = l; if (last) draw(...last); });
  return () => { stopMine(); stopInbox(); };
}
