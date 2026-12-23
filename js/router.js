// Router hash (#/path) dengan guard login → profil → persetujuan → admin.
import { state, isAdmin, isApproved } from './state.js';

const routes = [];
let current = null; // { key, cleanup }

export function route(pattern, render, opts = {}) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ re, keys, render, ...opts });
}

export const navigate = (path) => { if (location.hash !== `#${path}`) location.hash = path; else renderNow(true); };

// Halaman admin menunggu daftar admin terbaca, agar admin yang memuat ulang tidak terlempar ke Beranda.
export function guard(r) {
  if (!state.ready || (state.user && (state.profile === undefined || !state.adminsLoaded))) return 'loading';
  if (r.public) return null;
  if (!state.user) return '/login';
  const p = state.profile;
  if (!p || !p.fullName) return '/onboarding'; // tanda tangan opsional: dokumen boleh ditandatangani manual
  if (!isApproved() && !r.allowPending) return '/menunggu';
  if (r.admin && !isAdmin()) return '/';
  return null;
}

export function renderNow(force = false) {
  const path = location.hash.replace(/^#/, '') || '/';
  const match = routes.map((r) => ({ r, m: path.match(r.re) })).find((x) => x.m) || { r: routes.find((x) => x.notFound), m: [] };
  const { r, m } = match;
  const redirect = guard(r);
  if (redirect === 'loading') return;
  if (redirect && redirect !== path) { location.replace(`#${redirect}`); return; }
  // Halaman yang sama dan tidak dipaksa: biarkan view memperbarui dirinya sendiri.
  const key = `${path}|${state.user?.uid}|${state.profile?.status}|${isAdmin()}`;
  if (!force && current?.key === key) return;
  current?.cleanup?.();
  const params = Object.fromEntries(r.keys?.map((k, i) => [k, decodeURIComponent(m[i + 1])]) || []);
  const el = document.getElementById('app');
  const cleanup = r.render(el, params);
  current = { key, cleanup: typeof cleanup === 'function' ? cleanup : null };
  window.scrollTo(0, 0);
}

export function start() {
  window.addEventListener('hashchange', () => renderNow(true));
  renderNow(true);
}
