// Helper DOM kecil. Semua markup dibuat dengan html`` (escape otomatis, lihat lib/html.js).
import { html, raw } from './lib/html.js';

export { html, raw };

export const icon = (name, cls = '') => html`<span class="material-symbols-outlined ${cls}" aria-hidden="true">${name}</span>`;

export function mount(el, tpl) {
  el.innerHTML = String(tpl);
}

// Delegasi event: on(root, 'click', '[data-act=save]', (e, target) => ...)
export function on(root, type, selector, fn) {
  root.addEventListener(type, (e) => {
    const t = e.target.closest(selector);
    if (t && root.contains(t)) fn(e, t);
  });
}

let toastTimer;
export function toast(msg, kind = 'info') {
  const box = document.getElementById('toast');
  const color = kind === 'error' ? 'bg-light-error text-light-on-error' : 'bg-light-inverse-surface text-light-inverse-on-surface';
  mount(box, html`<div role="status" class="pointer-events-auto max-w-md rounded px-gutter-lg py-gutter-md font-body text-body-md shadow-lg ${color}">${msg}</div>`);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => mount(box, ''), 4000);
}

// Dialog konfirmasi yang bisa diakses keyboard (elemen <dialog> bawaan).
export function confirmDialog(message, { ok = 'Ya, lanjutkan', cancel = 'Batal', danger = false } = {}) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'max-w-sm rounded-lg p-0 backdrop:bg-black/40';
    mount(d, html`<form method="dialog" class="flex flex-col gap-gutter-lg p-gutter-xl">
      <p class="whitespace-pre-line font-body text-body-lg text-light-on-surface">${message}</p>
      <div class="flex justify-end gap-gutter-sm">
        <button value="no" class="btn-tonal">${cancel}</button>
        <button value="yes" class="${danger ? 'btn-danger' : 'btn-primary'}">${ok}</button>
      </div></form>`);
    document.body.append(d);
    d.addEventListener('close', () => { resolve(d.returnValue === 'yes'); d.remove(); });
    d.showModal();
  });
}

// Dialog berisi formulir bebas; resolve dengan FormData saat disimpan, null saat batal.
export function formDialog(title, bodyTpl, { ok = 'Simpan' } = {}) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'w-[min(32rem,92vw)] rounded-lg p-0 backdrop:bg-black/40';
    mount(d, html`<form method="dialog" class="flex flex-col gap-gutter-lg p-gutter-xl">
      <h2 class="font-headline text-title-lg">${title}</h2>
      ${bodyTpl}
      <div class="flex justify-end gap-gutter-sm">
        <button value="no" formnovalidate class="btn-tonal">Batal</button>
        <button value="yes" class="btn-primary">${ok}</button>
      </div></form>`);
    document.body.append(d);
    const form = d.querySelector('form');
    d.addEventListener('close', () => { resolve(d.returnValue === 'yes' ? new FormData(form) : null); d.remove(); });
    d.showModal();
  });
}

export function debounce(fn, ms) {
  let t;
  const wrapped = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  wrapped.flush = (...args) => { clearTimeout(t); fn(...args); };
  return wrapped;
}

export function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error(`Gagal memuat ${src}`));
    document.head.append(s);
  });
}

export function downloadBlob(blob, fileName) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
