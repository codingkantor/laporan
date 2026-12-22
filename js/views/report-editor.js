// Editor laporan 4 langkah dengan simpan otomatis (blueprint §7.2).
// Editor memegang salinan laporan; setiap perubahan lewat ctx.change() lalu disimpan setelah 2 detik.
import { html, icon, mount, on, toast, debounce } from '../ui.js';
import { state } from '../state.js';
import { newReport } from '../lib/report-model.js';
import { newReportId, createReport, saveReport, watchReport, watchMaster } from '../services/data.js';
import { appPage } from './layout.js';
import * as identitas from './step-identitas.js';
import * as kegiatan from './step-kegiatan.js';

const STEPS = [
  { label: 'Identitas', title: 'Buat Laporan', mod: identitas },
  { label: 'Kegiatan', title: 'Kegiatan Harian', mod: kegiatan },
  { label: 'Foto', title: 'Dokumentasi Foto', mod: null },
  { label: 'PDF', title: 'Pratinjau & PDF', mod: null },
];

// Isi laporan tanpa cap waktu, untuk membandingkan dua versi.
const content = ({ createdAt, updatedAt, pdfUpdatedAt, ...rest }) => JSON.stringify(rest);

const localToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// #/laporan/baru: buat draft (tersimpan di cache lokal walau offline) lalu buka editornya.
export function createAndOpen() {
  const id = newReportId();
  createReport(newReport({ id, userId: state.user.uid, userName: state.profile.fullName, today: localToday() }))
    .catch((e) => console.error('Gagal membuat laporan:', e));
  location.replace(`#/laporan/${id}/edit`);
}

export function mountEditor(el, reportId) {
  let report = null, missing = false, step = 0, edited = false, dirty = false;
  let desaReady;
  const master = { desa: [], desaLoaded: false, desaReady: new Promise((r) => { desaReady = r; }), templates: [], categories: [] };

  const persist = debounce(() => {
    dirty = false;
    saveReport(report).catch((e) => console.error('Gagal menyimpan laporan:', e));
  }, 2000);
  const flush = () => { if (dirty) persist.flush(); };

  const ctx = {
    get report() { return report; },
    master,
    // Semua perubahan laporan lewat sini: tandai draft (laporan selesai yang diedit kembali draft) lalu simpan.
    change(mutate, { redraw = false } = {}) {
      mutate(report);
      edited = dirty = true;
      if (report.status === 'selesai') report.status = 'draft';
      persist();
      if (redraw) draw();
    },
    redraw: () => draw(),
    goto: (i) => { step = i; draw(); window.scrollTo(0, 0); },
  };

  function draw() {
    if (missing || !report) {
      const msg = missing ? 'Laporan tidak ditemukan atau bukan milik Anda.' : 'Memuat laporan…';
      mount(el, appPage(null, html`<p class="font-body text-body-md text-light-on-surface-variant">${msg}</p>`, { title: 'Laporan', back: '#/' }));
      return;
    }
    const s = STEPS[step];
    const subtitle = step === 1 ? `${report.days.length} hari otomatis terbentuk` : 'Tersimpan otomatis di perangkat';
    const tabs = html`<nav aria-label="Langkah" class="-mx-gutter-lg -mt-gutter-lg grid grid-cols-4 gap-gutter-xs border-b border-light-outline-variant bg-light-surface-container-lowest px-gutter-lg pt-gutter-sm">
      ${STEPS.map((t, i) => html`<button type="button" data-goto="${i}" ${i === step ? html`aria-current="step"` : ''} class="flex flex-col gap-gutter-xs pb-gutter-sm text-center">
        <span class="h-1 rounded-full ${i < step ? 'bg-light-success' : i === step ? 'bg-light-primary' : 'bg-light-outline-variant'}"></span>
        <span class="font-label text-label-md ${i === step ? 'text-light-primary' : i < step ? 'text-light-success' : 'text-light-on-surface-variant'}">${t.label}</span></button>`)}
    </nav>`;
    const next = STEPS[step + 1];
    const bar = html`<div class="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-md gap-gutter-sm border-t border-light-outline-variant bg-light-surface-container-lowest px-gutter-lg py-gutter-md">
      <button type="button" data-act="prev" class="btn-tonal">${step === 0 ? 'Simpan Draft' : 'Sebelumnya'}</button>
      ${next ? html`<button type="button" data-act="next" class="btn-primary flex-1">Lanjut: ${next.label}${icon('arrow_forward', 'text-[20px]')}</button>` : ''}
    </div>`;
    const body = s.mod ? s.mod.view(ctx) : html`<p class="card p-gutter-lg font-body text-body-md text-light-on-surface-variant">Langkah ${s.label} sedang disiapkan.</p>`;
    mount(el, html`<div data-editor>${appPage(null, html`${tabs}<div data-step-body class="flex flex-col gap-gutter-xl">${body}</div>${bar}`,
      { title: s.title, subtitle, back: '#/', step: `${step + 1} / ${STEPS.length}` })}</div>`);
    const root = el.querySelector('[data-editor]');
    on(root, 'click', '[data-goto]', (e, t) => ctx.goto(Number(t.dataset.goto)));
    on(root, 'click', '[data-act=next]', () => ctx.goto(step + 1));
    on(root, 'click', '[data-act=prev]', () => {
      if (step > 0) return ctx.goto(step - 1);
      flush();
      toast('Draft tersimpan di perangkat.');
    });
    s.mod?.bind(root.querySelector('[data-step-body]'), ctx);
  }

  const stops = [
    watchReport(reportId, (r) => {
      if (!r || r.userId !== state.user.uid) {
        if (!report) { missing = true; draw(); }
        return;
      }
      // Sebelum petugas mengetik, versi server boleh menggantikan salinan editor (mis. cache lama → server).
      // Sesudahnya hanya field milik antrean upload yang diambil, agar ketikan tidak hilang.
      if (!report || !edited) {
        const first = !report, changed = first || content(r) !== content(report);
        report = r; missing = false;
        if (changed) draw(); // konfirmasi server atas data yang sama tidak menggambar ulang (isi kotak cari tetap)
        if (first) identitas.applyQueuedOcr(ctx);
        return;
      }
      Object.assign(report, { driveFiles: r.driveFiles, pdfFileId: r.pdfFileId, pdfUpdatedAt: r.pdfUpdatedAt });
    }),
    watchMaster('desa', (l) => {
      master.desa = l.filter((d) => d.aktif !== false).sort((a, b) => a.nama.localeCompare(b.nama));
      // Hasil OCR antrean butuh daftar desa untuk dicocokkan, jadi dicoba lagi begitu daftar pertama kali ada.
      if (!master.desaLoaded) { master.desaLoaded = true; desaReady(); identitas.applyQueuedOcr(ctx); }
      ctx.refreshDesa?.();
    }),
    watchMaster('activityTemplates', (l) => { master.templates = l.filter((t) => t.aktif !== false).sort((a, b) => a.urutan - b.urutan); }),
    watchMaster('photoCategories', (l) => { master.categories = l; }),
  ];
  const onOcr = (e) => { if (report && e.detail?.reportId === reportId) identitas.applyQueuedOcr(ctx); };
  window.addEventListener('lj-ocr', onOcr);
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', flush);
  draw();

  return () => {
    flush();
    stops.forEach((s) => s());
    stops.length = 0;
    window.removeEventListener('lj-ocr', onOcr);
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', flush);
  };
}
