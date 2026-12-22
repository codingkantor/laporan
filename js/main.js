// Titik awal aplikasi: auth, profil, admin, status jaringan, rute.
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { auth } from './firebase.js';
import { USE_EMULATORS } from './config.js';
import { state, setState, subscribe, isAdmin } from './state.js';
import { route, start, renderNow, navigate } from './router.js';
import { watchProfile, watchAdmins } from './services/data.js';
import { startQueue } from './services/uploads.js';
import { html, mount } from './ui.js';
import { renderLogin, renderPending } from './views/login.js';
import { renderProfile } from './views/profile.js';
import { appPage, netChip } from './views/layout.js';
import { createAndOpen, mountEditor } from './views/report-editor.js';
import { renderHome } from './views/home.js';
import { renderReportsList } from './views/reports-list.js';
import { mountReportView } from './views/report-view.js';

// ── Rute ───────────────────────────────────────────────────────────────
route('/login', (el) => renderLogin(el), { public: true });
route('/onboarding', (el) => renderProfile(el, { onboarding: true }), { allowPending: true, onboarding: true });
route('/menunggu', (el) => renderPending(el), { allowPending: true });
route('/profil', (el) => renderProfile(el), { allowPending: true });
route('/', (el) => renderHome(el));
route('/laporan', (el) => renderReportsList(el));
route('/laporan/baru', () => createAndOpen());
route('/laporan/:id/edit', (el, { id }) => mountEditor(el, id));
route('/laporan/:id', (el, { id }) => mountReportView(el, id));
route('.*', (el) => mount(el, appPage('#/', html`<p>Halaman tidak ditemukan. <a class="underline" href="#/">Kembali ke Beranda</a></p>`)), { notFound: true });

// ── Keadaan ────────────────────────────────────────────────────────────
let queueStarted = false;
let stopProfile = null;
let stopAdmins = null;

onAuthStateChanged(auth, (user) => {
  stopProfile?.(); stopAdmins?.();
  stopProfile = stopAdmins = null;
  if (!user) { setState({ ready: true, user: null, profile: undefined, adminUids: [] }); return; }
  setState({ ready: true, user, profile: undefined });
  if (!queueStarted) { queueStarted = true; startQueue(); }
  stopAdmins = watchAdmins((adminUids) => setState({ adminUids }));
  stopProfile = watchProfile(user.uid, (profile) => setState({ profile }));
});

window.addEventListener('online', () => setState({ online: true }));
window.addEventListener('offline', () => setState({ online: false }));

subscribe(() => {
  const path = location.hash.replace(/^#/, '');
  const p = state.profile;
  const complete = p && p.fullName && p.signature;
  // Keluar dari layar login/onboarding/menunggu begitu syaratnya terpenuhi.
  if (state.user && path === '/login') return navigate('/');
  if (complete && path === '/onboarding') return navigate('/');
  if (path === '/menunggu' && (isAdmin() || p?.status === 'disetujui')) return navigate('/');
  document.querySelectorAll('[data-net]').forEach((n) => { n.outerHTML = String(netChip()); });
  renderNow();
});

// Uji otomatis dengan Firebase Emulator saja: login tanpa popup Google.
if (USE_EMULATORS) {
  window.__e2eSignIn = async (email, sub) => {
    const { GoogleAuthProvider, signInWithCredential } = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js');
    const cred = GoogleAuthProvider.credential(JSON.stringify({ sub, email, email_verified: true, name: email.split('@')[0] }));
    return (await signInWithCredential(auth, cred)).user.uid;
  };
}

start();
