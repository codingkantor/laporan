// Kerangka halaman sesuai mockup Stitch: header biru, navigasi bawah (petugas) dan sidebar (admin).
import { html, icon } from '../ui.js';
import { state, isAdmin } from '../state.js';
import { APP_VERSION } from '../version.js';

const versi = (cls) => html`<p data-versi class="font-body text-body-sm ${cls}">Versi ${APP_VERSION}</p>`;

export const logo = (size = 'w-9 h-9') => html`<img src="icons/icon-192.png" alt="" class="${size} shrink-0 rounded bg-white">`;

// Status sinyal; selama ada foto/PDF belum terunggah, labelnya diganti ikon awan + jumlah file.
export function netChip() {
  const off = !state.online, n = state.pendingUploads;
  return html`<div class="inline-flex items-center gap-1.5 rounded-full bg-light-inverse-surface px-2.5 py-1 text-light-inverse-on-surface" role="status" data-net
    ${n ? html`title="${n} file belum terunggah ke Drive" aria-label="${off ? 'Offline' : 'Online'}, ${n} file belum terunggah ke Drive"` : ''}>
    <span class="inline-block h-2 w-2 rounded-full ${off ? 'bg-light-warning-container' : 'bg-light-success'}"></span>
    ${n ? html`${icon('cloud_upload', 'text-[16px]')}<span class="font-label text-label-sm">${n}</span>`
      : html`<span class="font-label text-label-sm">${off ? 'Offline' : 'Siap Offline'}</span>`}</div>`;
}

// Tombol sinkron (panah melingkar): kirim data tertunda dan cek versi baru (js/services/sync.js, dipasang di main.js).
// Tanda seru merah: versi baru sudah terunduh dan belum dipakai.
export const syncButton = (cls = 'hover:bg-white/10') => html`<span class="relative inline-flex"><button type="button" data-sync class="rounded-full p-1.5 ${cls}"
  aria-label="Sinkronkan data dan cek pembaruan" title="Sinkronkan data dan cek pembaruan">${icon('refresh')}</button><span data-update-badge role="img" aria-label="Versi baru tersedia" ${state.updateReady ? '' : html`hidden`}
  class="pointer-events-none absolute -right-0.5 -top-0.5 h-[18px] w-[18px] rounded-full bg-light-error text-center font-label text-[12px] font-bold leading-[18px] text-light-on-error">!</span></span>`;
export const tandaiPembaruan = () => document.querySelectorAll('[data-update-badge]').forEach((b) => { b.hidden = !state.updateReady; });
const headerRight = () => html`<div class="flex shrink-0 items-center gap-1">${syncButton()}${netChip()}</div>`;

function appHeader({ title, subtitle, back, step } = {}, sidebar = false) {
  if (title) {
    return html`<header class="flex items-center justify-between gap-gutter-sm bg-light-primary px-gutter-lg py-gutter-md text-light-on-primary">
      <div class="flex min-w-0 items-center gap-gutter-md">
        ${back ? html`<a href="${back}" class="-ml-1 rounded p-1 hover:bg-white/10" aria-label="Kembali">${icon('arrow_back')}</a>` : ''}
        <div class="flex min-w-0 flex-col"><span class="truncate font-headline text-title-lg">${title}</span>
          ${subtitle ? html`<span class="truncate font-body text-body-sm text-light-primary-container">${subtitle}</span>` : ''}</div>
      </div>
      ${step ? html`<span class="rounded-full bg-light-inverse-surface px-2.5 py-1 font-label text-label-sm">${step}</span>` : headerRight()}
    </header>`;
  }
  return html`<header class="flex items-center justify-between gap-gutter-sm bg-light-primary px-gutter-lg py-gutter-md text-light-on-primary">
    <a href="#/" class="flex items-center gap-gutter-md ${sidebar ? 'lg:invisible' : ''}">${logo()}
      <div class="flex flex-col"><span class="font-headline text-title-md">Lapor Jejak</span>
        <span class="font-body text-body-sm text-light-primary-container">BPS Kab. Buru Selatan</span></div></a>
    ${headerRight()}
  </header>`;
}

const NAV = [
  ['#/', 'home', 'Beranda'],
  ['#/laporan', 'description', 'Laporan Saya', 'Laporan'], // label pendek: 5 menu muat satu baris di HP
  ['#/kode', 'list_alt', 'Panduan'],
  ['#/profil', 'person', 'Profil'],
];

const navItems = () => (isAdmin() ? [...NAV, ['#/admin', 'admin_panel_settings', 'Admin']] : NAV);

// HP: menu bawah mengambang berbentuk kapsul (seperti WhatsApp); menu aktif diberi latar kapsul.
function bottomNav(active) {
  const items = navItems();
  return html`<nav aria-label="Navigasi utama" class="fixed inset-x-3 bottom-3 z-20 mx-auto grid max-w-[26rem] gap-1 rounded-full border border-light-outline-variant bg-light-surface-container-lowest/90 p-1.5 shadow-lg backdrop-blur lg:hidden" style="grid-template-columns:repeat(${items.length},minmax(0,1fr))">
    ${items.map(([href, ic, label, short]) => {
      const on = href === active;
      return html`<a href="${href}" ${on ? html`aria-current="page"` : ''} class="flex min-w-0 flex-col items-center justify-center rounded-full py-1.5 ${on ? 'bg-light-secondary-container text-light-on-secondary-container' : 'text-light-on-surface-variant hover:text-light-primary'}">
        ${icon(ic, `text-[22px] ${on ? 'icon-fill' : ''}`)}<span class="whitespace-nowrap font-label text-label-sm">${short || label}</span></a>`;
    })}
  </nav>`;
}

// PC (≥1024 px): menu yang sama di samping kiri, gaya Panel Admin.
function sideNav(active) {
  return html`<aside class="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-gutter-lg bg-light-primary p-gutter-lg text-light-on-primary lg:flex">
    <a href="#/" class="flex items-center gap-gutter-md">${logo('w-10 h-10')}
      <div class="flex flex-col"><span class="font-headline text-title-lg">Lapor Jejak</span><span class="text-body-sm text-light-primary-container">BPS Kab. Buru Selatan</span></div></a>
    <nav aria-label="Navigasi utama" class="flex flex-col gap-gutter-xs">
      ${navItems().map(([href, ic, label]) => {
        const on = href === active;
        return html`<a href="${href}" ${on ? html`aria-current="page"` : ''} class="flex items-center gap-gutter-md rounded px-gutter-md py-gutter-sm font-label text-label-lg ${on ? 'bg-light-secondary text-light-on-secondary' : 'text-light-on-primary hover:bg-white/10'}">
          ${icon(ic, on ? 'icon-fill' : '')}${label}</a>`;
      })}
    </nav>
    ${versi('mt-auto text-light-primary-container')}
  </aside>`;
}

// Halaman petugas: di HP satu kolom selebar layar; di PC menu samping dan isi melebar (maks 72rem).
// active === null: tanpa menu (onboarding, editor, lihat laporan). headerOpts.below: ikut terkunci di bawah header.
export function appPage(active, body, headerOpts) {
  const nav = active !== null;
  return html`<div class="min-h-screen bg-light-surface lg:flex">
    ${nav ? sideNav(active) : ''}
    <div class="mx-auto flex min-h-screen w-full min-w-0 max-w-md flex-1 flex-col pb-28 lg:max-w-none">
      <div class="sticky top-0 z-20">${appHeader(headerOpts, nav)}${headerOpts?.below || ''}</div>
      <main class="flex w-full flex-1 flex-col gap-gutter-xl px-gutter-lg py-gutter-lg lg:mx-auto lg:max-w-6xl lg:px-gutter-xl">${body}</main>
      ${nav ? versi('text-center text-light-on-surface-variant lg:hidden') : ''}
    </div>
    ${nav ? bottomNav(active) : ''}
  </div>`;
}

const ADMIN_NAV = [
  ['#/admin', 'fact_check', 'Pantau Laporan'],
  ['#/admin/persetujuan', 'how_to_reg', 'Persetujuan Petugas', 'pending'],
  ['#/admin/desa', 'location_on', 'Desa & Kecamatan'],
  ['#/admin/template', 'list_alt', 'Template Kegiatan'],
  ['#/admin/kategori', 'photo_library', 'Kategori Foto'],
  ['#/admin/admin', 'verified_user', 'Kelola Admin'],
];

export let pendingCount = 0;
export const setPendingCount = (n) => { pendingCount = n; document.querySelectorAll('[data-pending-badge]').forEach((b) => { b.textContent = n; b.hidden = !n; }); };

// Halaman admin: sidebar di layar lebar, menu lipat di HP. Keduanya tetap di layar saat daftar panjang digulir.
// action (opsional): tombol di kiri tombol sinkron.
export function adminPage(active, title, subtitle, body, action = '') {
  const nav = html`${ADMIN_NAV.map(([href, ic, label, badge]) => {
    const on = href === active;
    return html`<a href="${href}" class="flex items-center gap-gutter-md rounded px-gutter-md py-gutter-sm font-label text-label-lg ${on ? 'bg-light-secondary text-light-on-secondary' : 'text-light-on-primary hover:bg-white/10'}">
      ${icon(ic)}<span class="flex-1">${label}</span>
      ${badge ? html`<span data-pending-badge class="rounded-full bg-light-error px-2 text-label-sm text-light-on-error" ${pendingCount ? '' : html`hidden`}>${pendingCount}</span>` : ''}</a>`;
  })}`;
  return html`<div class="min-h-screen bg-light-surface lg:flex">
    <aside class="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-gutter-lg overflow-y-auto bg-light-primary p-gutter-lg text-light-on-primary lg:flex">
      <a href="#/admin" class="flex items-center gap-gutter-md">${logo('w-10 h-10')}
        <div class="flex flex-col"><span class="font-headline text-title-lg">Lapor Jejak</span><span class="text-body-sm text-light-primary-container">Panel Admin BPS</span></div></a>
      <nav class="flex flex-col gap-gutter-xs">${nav}</nav>
      <div class="mt-auto border-t border-white/20 pt-gutter-lg"><a href="#/" class="btn w-full bg-light-surface-container-lowest text-light-primary">${icon('add_circle')}Buat Laporan Saya</a>
        ${versi('mt-gutter-md text-light-primary-container')}</div>
    </aside>
    <details class="sticky top-0 z-20 max-h-screen overflow-y-auto bg-light-primary text-light-on-primary lg:hidden">
      <summary class="flex cursor-pointer list-none items-center justify-between px-gutter-lg py-gutter-md">
        <span class="flex items-center gap-gutter-md">${logo()}<span class="font-headline text-title-md">Panel Admin</span></span>${icon('menu')}</summary>
      <nav class="flex flex-col gap-gutter-xs px-gutter-lg pb-gutter-lg">${nav}<a href="#/" class="flex items-center gap-gutter-md rounded px-gutter-md py-gutter-sm font-label text-label-lg hover:bg-white/10">${icon('home')}Kembali ke Beranda</a></nav>
    </details>
    <div class="flex min-w-0 flex-1 flex-col">
      <header class="flex items-start justify-between gap-gutter-md border-b border-light-outline-variant bg-light-surface-container-lowest px-gutter-xl py-gutter-lg">
        <div><h1 class="font-headline text-headline-md">${title}</h1>
          <p class="text-body-sm text-light-on-surface-variant">${subtitle}</p></div>
        <div class="flex shrink-0 items-center gap-gutter-sm">${action}${syncButton('text-light-primary hover:bg-light-surface-container')}</div>
      </header>
      <main class="flex flex-col gap-gutter-xl p-gutter-lg lg:p-gutter-xl">${body}</main>
    </div>
  </div>`;
}

// Wadah baru per tampilan: listener delegasi dipasang di sini, ikut hilang saat pindah halaman.
export function viewRoot(el) {
  el.innerHTML = '<div></div>';
  return el.firstElementChild;
}
