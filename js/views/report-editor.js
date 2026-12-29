// Editor laporan 4 langkah dengan simpan otomatis (blueprint §7.2).
// Editor memegang salinan laporan; setiap perubahan lewat ctx.change() lalu disimpan setelah 2 detik.
import { html, icon, mount, on, toast, debounce } from '../ui.js';
import { state } from '../state.js';
import { newReport, sameContent, copyReport } from '../lib/report-model.js';
import { newReportId, createReport, saveReport, watchReport, watchMaster } from '../services/data.js';
import { appPage } from './layout.js';
import * as identitas from './step-identitas.js';
import * as kegiatan from './step-kegiatan.js';
import * as foto from './step-foto.js';
import * as pratinjau from './step-pratinjau.js';

// Langkah 3 dan 4 satu layar (mockup "3–4 / 4"): foto di atas, pratinjau PDF di bawah (di PC: kiri dan kanan).
const sticky = 'lg:sticky lg:top-32 lg:max-h-[calc(100vh-10rem)] lg:overflow-y-auto';
const fotoPdf = {
  view: (ctx) => html`<div class="flex min-w-0 flex-col gap-gutter-xl">${foto.view(ctx)}</div><div class="min-w-0 ${sticky}">${pratinjau.view(ctx)}</div>`,
  bind: (root, ctx) => { foto.bind(root, ctx); pratinjau.bind(root, ctx); },
  barAction: pratinjau.barAction,
};

const STEPS = [
  { label: 'Identitas', title: 'Buat Laporan', mod: identitas },
  { label: 'Kegiatan', title: 'Kegiatan Harian', mod: kegiatan },
  { label: 'Foto', title: 'Dokumentasi & PDF', mod: fotoPdf },
  { label: 'PDF', title: 'Dokumentasi & PDF', mod: fotoPdf },
];

// Isi laporan tanpa cap waktu, untuk membandingkan dua versi.
const content = ({ createdAt, updatedAt, pdfUpdatedAt, ...rest }) => rest;

// PC: editor dua kolom, pratinjau PDF ikut tampil di kanan pada langkah Identitas dan Kegiatan.
const wide = matchMedia('(min-width: 1024px)');

const localToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// #/laporan/baru: buat draft (tersimpan di cache lokal walau offline) lalu buka editornya.
// src (opsional): laporan yang disalin, milik sendiri atau petugas lain (lihat copyReport).
export function createAndOpen(src) {
  const id = newReportId();
  const who = { id, userId: state.user.uid, userName: state.profile.fullName, today: localToday() };
  createReport(src ? copyReport(src, who) : newReport(who))
    .catch((e) => console.error('Gagal membuat laporan:', e));
  location.replace(`#/laporan/${id}/edit`);
}

export function mountEditor(el, reportId) {
  let report = null, missing = false, step = 0, edited = false, dirty = false;
  let desaReady;
  const master = { desa: [], desaLoaded: false, desaReady: new Promise((r) => { desaReady = r; }), templates: [], categories: [], petugas: [] };

  const persist = debounce(() => {
    dirty = false;
    saveReport(report).catch((e) => console.error('Gagal menyimpan laporan:', e));
  }, 2000);
  const flush = () => { if (dirty) persist.flush(); };

  const ctx = {
    get report() { return report; },
    master,
    // Semua perubahan laporan lewat sini: tandai draft (laporan selesai yang diedit kembali draft) lalu simpan.
    change(mutate, { redraw = false, keepStatus = false, now = false } = {}) {
      mutate(report);
      edited = dirty = true;
      if (report.status === 'selesai' && !keepStatus) report.status = 'draft';
      const chip = el.querySelector('[data-pdf-state]');
      if (chip) chip.innerHTML = String(pratinjau.pdfState(report));
      if (now) persist.flush(); else persist();
      if (redraw) draw(); else refreshSide();
    },
    thumbs: new Map(), // photoId → object URL thumbnail
    redraw: () => draw(),
    goto: (i) => {
      step = i; draw();
      if (i === 3) document.getElementById('pratinjau')?.scrollIntoView(); else window.scrollTo(0, 0);
    },
  };

  let closed = false;
  function draw() {
    if (closed) return; // perubahan tanggal bisa selesai sesudah halaman ditinggalkan
    if (missing || !report) {
      const msg = missing ? 'Laporan tidak ditemukan atau bukan milik Anda.' : 'Memuat laporan…';
      mount(el, appPage(null, html`<p class="font-body text-body-md text-light-on-surface-variant">${msg}</p>`, { title: 'Laporan', back: '#/' }));
      return;
    }
    const s = STEPS[step];
    const subtitle = step === 1 ? `${report.days.length} hari otomatis terbentuk` : step >= 2 ? 'Grup kosong tidak ikut dicetak' : 'Tersimpan otomatis di perangkat';
    const tabs = html`<nav aria-label="Langkah" class="mx-auto grid max-w-md grid-cols-4 gap-gutter-xs border-b border-light-outline-variant bg-light-surface-container-lowest px-gutter-lg pt-gutter-sm lg:max-w-6xl">
      ${STEPS.map((t, i) => html`<button type="button" data-goto="${i}" ${i === step ? html`aria-current="step"` : ''} class="flex flex-col gap-gutter-xs pb-gutter-sm text-center">
        <span class="h-1 rounded-full ${i < step ? 'bg-light-success' : i === step ? 'bg-light-primary' : 'bg-light-outline-variant'}"></span>
        <span class="font-label text-label-md ${i === step ? 'text-light-primary' : i < step ? 'text-light-success' : 'text-light-on-surface-variant'}">${t.label}</span></button>`)}
    </nav>`;
    const next = STEPS[step + 1];
    const bar = html`<div class="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-md gap-gutter-sm lg:max-w-6xl border-t border-light-outline-variant bg-light-surface-container-lowest px-gutter-lg py-gutter-md">
      <button type="button" data-act="prev" class="btn-tonal">${step === 0 ? 'Simpan Draft' : 'Sebelumnya'}</button>
      ${s.mod?.barAction ? s.mod.barAction(ctx) : next ? html`<button type="button" data-act="next" class="btn-primary flex-1">Lanjut: ${next.label}${icon('arrow_forward', 'text-[20px]')}</button>` : ''}
    </div>`;
    const body = s.mod ? s.mod.view(ctx) : html`<p class="card p-gutter-lg font-body text-body-md text-light-on-surface-variant">Langkah ${s.label} sedang disiapkan.</p>`;
    const side = step < 2 && wide.matches ? html`<aside class="flex min-w-0 flex-col gap-gutter-md ${sticky}">
      <h2 class="font-headline text-title-lg">Pratinjau Dokumen PDF A4</h2><div data-live-a4>${pratinjau.a4(report, state.profile)}</div></aside>` : '';
    const cols = step >= 2 ? body : html`<div class="flex min-w-0 flex-col gap-gutter-xl">${body}</div>${side}`;
    mount(el, html`<div data-editor>${appPage(null, html`<div data-step-body class="flex flex-col gap-gutter-xl lg:grid lg:grid-cols-2 lg:items-start">${cols}</div>${bar}`,
      { title: s.title, subtitle, back: '#/', step: step >= 2 ? '3–4 / 4' : `${step + 1} / ${STEPS.length}`, below: tabs })}</div>`);
    const root = el.querySelector('[data-editor]');
    on(root, 'click', '[data-goto]', (e, t) => ctx.goto(Number(t.dataset.goto)));
    on(root, 'click', '[data-act=next]', () => ctx.goto(step + 1));
    on(root, 'click', '[data-act=prev]', () => {
      if (step > 0) return ctx.goto(step - 1);
      flush();
      toast('Draft tersimpan di perangkat.');
    });
    s.mod?.bind(root, ctx);
    const live = root.querySelector('[data-live-a4]');
    if (live) foto.loadThumbs(live, ctx);
  }

  const refreshSide = debounce(() => {
    const live = el.querySelector('[data-live-a4]');
    if (!live || !report) return;
    live.innerHTML = String(pratinjau.a4(report, state.profile));
    foto.loadThumbs(live, ctx);
  }, 400);
  const onWide = () => { if (report) draw(); };
  wide.addEventListener('change', onWide);

  const stops = [
    watchReport(reportId, (r) => {
      if (!r || r.userId !== state.user.uid) {
        if (!report) { missing = true; draw(); }
        return;
      }
      // Sebelum petugas mengetik, versi server boleh menggantikan salinan editor (mis. cache lama → server).
      // Sesudahnya hanya field milik antrean upload yang diambil, agar ketikan tidak hilang.
      if (!report || !edited) {
        const first = !report, changed = first || !sameContent(content(r), content(report));
        report = r; missing = false;
        if (changed) draw(); // konfirmasi server atas data yang sama tidak menggambar ulang (isi kotak cari tetap)
        if (first) identitas.applyQueuedOcr(ctx);
        return;
      }
      const pdfChanged = r.pdfFileId !== report.pdfFileId;
      Object.assign(report, { driveFiles: r.driveFiles, fotoFolderId: r.fotoFolderId, pdfFileId: r.pdfFileId, pdfUpdatedAt: r.pdfUpdatedAt });
      if (pdfChanged && step >= 2) draw(); else ctx.refreshBadges?.();
    }),
    watchMaster('desa', (l) => {
      master.desa = l.filter((d) => d.aktif !== false).sort((a, b) => a.nama.localeCompare(b.nama));
      // Hasil OCR antrean butuh daftar desa untuk dicocokkan, jadi dicoba lagi begitu daftar pertama kali ada.
      if (!master.desaLoaded) { master.desaLoaded = true; desaReady(); identitas.applyQueuedOcr(ctx); }
      ctx.refreshDesa?.();
    }),
    watchMaster('activityTemplates', (l) => { master.templates = l.filter((t) => t.aktif !== false).sort((a, b) => a.urutan - b.urutan); }),
    watchMaster('photoCategories', (l) => { master.categories = l; if (report && step >= 2) draw(); }),
    // Nama petugas untuk "Laporan atas nama".
    watchMaster('petugas', (l) => { master.petugas = l.filter((p) => p.nama).sort((a, b) => a.nama.localeCompare(b.nama)); ctx.refreshPetugas?.(); }),
  ];
  const onOcr = (e) => { if (report && e.detail?.reportId === reportId) identitas.applyQueuedOcr(ctx); };
  window.addEventListener('lj-ocr', onOcr);
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', flush);
  draw();

  return () => {
    closed = true;
    flush();
    stops.forEach((s) => s());
    ctx.thumbs.forEach((url) => url && URL.revokeObjectURL(url));
    stops.length = 0;
    window.removeEventListener('lj-ocr', onOcr);
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', flush);
    wide.removeEventListener('change', onWide);
  };
}
