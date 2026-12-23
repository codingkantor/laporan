// Onboarding & Profil: nama lengkap + tanda tangan (mockup profil_tanda_tangan).
import SignaturePad from '../vendor/signature_pad.mjs';
import { auth } from '../firebase.js';
import { logout } from '../services/session.js';
import { html, icon, mount, on, toast } from '../ui.js';
import { state, isAdmin } from '../state.js';
import { saveProfile } from '../services/data.js';
import { appPage, viewRoot } from './layout.js';
import { fitBox } from '../lib/pdf-layout.js';

const STATUS = {
  disetujui: html`<span class="chip-done">${icon('verified_user', 'text-[14px]')}Disetujui</span>`,
  menunggu: html`<span class="chip-wait">${icon('hourglass_top', 'text-[14px]')}Menunggu</span>`,
  ditolak: html`<span class="chip-error">${icon('block', 'text-[14px]')}Ditolak</span>`,
};

// Gambar tanda tangan dipotong ke area goresan agar rapi di PDF.
function trimmedPng(canvas) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  const data = ctx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return '';
  const pad = 8, out = document.createElement('canvas');
  out.width = x1 - x0 + 2 * pad; out.height = y1 - y0 + 2 * pad;
  out.getContext('2d').drawImage(canvas, x0 - pad, y0 - pad, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

export function renderProfile(el, { onboarding = false } = {}) {
  el = viewRoot(el);
  const p = state.profile;
  const u = state.user;
  const body = html`
    <section class="flex flex-col gap-gutter-xs">
      <div class="flex items-center justify-between gap-gutter-sm">
        <h1 class="font-headline text-headline-md">${onboarding ? 'Lengkapi Profil' : 'Profil & Tanda Tangan'}</h1>
        ${isAdmin() ? html`<span class="chip-done">${icon('admin_panel_settings', 'text-[14px]')}Admin</span>` : p ? STATUS[p.status] || '' : ''}
      </div>
      <p class="text-body-md text-light-on-surface-variant">Nama lengkap Anda tercetak di halaman akhir setiap laporan PDF, begitu pula tanda tangan bila diisi.</p>
    </section>
    <form data-form class="card flex flex-col gap-gutter-lg p-gutter-lg">
      <label class="flex flex-col gap-gutter-xs"><span class="field-label">Nama Lengkap (untuk PDF)</span>
        <input name="fullName" required maxlength="80" autocomplete="name" class="field" value="${p?.fullName || u.displayName || ''}">
        <span class="text-body-sm text-light-on-surface-variant">Gunakan nama lengkap beserta gelar jika diperlukan di dokumen resmi.</span></label>
      <label class="flex flex-col gap-gutter-xs"><span class="field-label">Email Akun Google</span>
        <input disabled class="field cursor-not-allowed bg-light-surface-container-low text-light-on-surface-variant" value="${u.email || ''}"></label>
      <div class="flex flex-col gap-gutter-sm">
        <div class="flex items-center justify-between"><span class="field-label">Tanda Tangan Digital (opsional)</span>
          <button type="button" data-act="clear" class="btn-sm btn rounded bg-light-surface-container-low text-light-error hover:bg-light-error-container">${icon('ink_eraser', 'text-[16px]')}Bersihkan</button></div>
        <div class="relative h-44 w-full rounded border-2 border-dashed border-light-outline-variant bg-light-surface">
          <canvas data-sig class="absolute inset-0 h-full w-full touch-none" aria-label="Area tanda tangan"></canvas>
          <span data-hint class="pointer-events-none absolute inset-x-0 bottom-2 text-center text-body-sm text-light-on-surface-variant">Goreskan jari atau mouse di area ini</span>
        </div>
        <span class="text-body-sm text-light-on-surface-variant">Boleh dikosongkan: PDF menyisakan ruang di atas nama untuk tanda tangan manual. Tekan Bersihkan lalu Simpan Profil untuk menghapus tanda tangan tersimpan.</span>
      </div>
      <button class="btn-primary w-full">${icon('save')}Simpan Profil</button>
    </form>
    ${onboarding ? html`<button data-act="logout" class="text-center font-label text-label-md text-light-on-surface-variant underline">Keluar dan gunakan akun lain</button>`
      : html`<a href="#/kode" class="btn-outline w-full">${icon('list_alt')}Panduan Kode {…} di Kegiatan</a>
        <button type="button" data-act="logout" class="btn-danger w-full font-bold">${icon('logout')}Keluar</button>`}`;
  mount(el, appPage(onboarding || !p || p.status !== 'disetujui' && !isAdmin() ? null : '#/profil', html`<div class="flex w-full flex-col gap-gutter-xl lg:max-w-2xl">${body}</div>`));

  const canvas = el.querySelector('[data-sig]');
  const pad = new SignaturePad(canvas, { penColor: '#173B67', minWidth: 1, maxWidth: 2.5 });
  const hint = el.querySelector('[data-hint]');
  let changed = false;
  const saved = new Image();
  if (p?.signature) saved.src = p.signature;
  // Tanda tangan tersimpan digambar di tengah, perbandingan sisi dijaga, tidak lebih besar dari aslinya.
  const drawSaved = () => {
    if (changed || pad.toData().length) return;
    const W = canvas.offsetWidth, H = canvas.offsetHeight, ratio = Math.max(window.devicePixelRatio || 1, 1);
    const nw = saved.naturalWidth, nh = saved.naturalHeight;
    const box = fitBox(nw, nh, W * 0.9, H * 0.8);
    const k = nw ? Math.min(1, nw / ratio / box.w) : 1;
    const w = box.w * k, h = box.h * k;
    pad.fromDataURL(p.signature, { width: w, height: h, xOffset: (W - w) / 2, yOffset: (H - h) / 2 });
  };
  const fit = () => {
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    const data = pad.toData();
    canvas.width = canvas.offsetWidth * ratio; canvas.height = canvas.offsetHeight * ratio;
    canvas.getContext('2d').scale(ratio, ratio);
    pad.clear();
    if (data.length) pad.fromData(data);
    else if (p?.signature && !changed) { if (saved.complete) drawSaved(); else saved.onload = drawSaved; }
  };
  fit();
  window.addEventListener('resize', fit);
  pad.addEventListener('beginStroke', () => { changed = true; hint.hidden = true; });
  if (p?.signature) hint.hidden = true;

  on(el, 'click', '[data-act=clear]', () => { pad.clear(); changed = true; hint.hidden = false; });
  on(el, 'click', '[data-act=logout]', () => logout());
  el.querySelector('[data-form]').addEventListener('submit', (e) => {
    e.preventDefault();
    const fullName = new FormData(e.target).get('fullName').trim();
    const signature = changed ? trimmedPng(canvas) : p?.signature || '';
    if (!fullName) return toast('Nama lengkap wajib diisi.', 'error');
    // Tidak ditunggu: saat offline promise baru selesai setelah tersinkron.
    saveProfile(u.uid, { fullName, signature, email: u.email || '', photoURL: u.photoURL || '' }, p, isAdmin())
      .catch((err) => toast(`Gagal menyimpan profil: ${err.code || err.message}`, 'error'));
    changed = false;
    toast(navigator.onLine ? 'Profil tersimpan.' : 'Profil tersimpan di perangkat, akan tersinkron saat online.');
  });
  return () => window.removeEventListener('resize', fit);
}
