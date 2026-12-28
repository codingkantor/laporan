// Titik awal aplikasi: auth, profil, admin, status jaringan, rute.
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { auth } from './firebase.js';
import { USE_EMULATORS } from './config.js';
import { state, setState, subscribe, isAdmin } from './state.js';
import { route, start, renderNow, navigate } from './router.js';
import { watchProfile, watchAdmins, watchUsers, setPetugasName, setUsersStatus } from './services/data.js';
import { startQueue } from './services/uploads.js';
import { syncNow } from './services/sync.js';
import { pasangServiceWorker, tawarkanDiBeranda, berandaDibuka } from './services/update.js';
import { html, mount } from './ui.js';
import { renderLogin, renderPending } from './views/login.js';
import { renderProfile } from './views/profile.js';
import { appPage, netChip, setPendingCount, tandaiPembaruan } from './views/layout.js';
import { createAndOpen, mountEditor } from './views/report-editor.js';
import { renderHome } from './views/home.js';
import { renderReportsList } from './views/reports-list.js';
import { mountReportView } from './views/report-view.js';
import { renderApprovals } from './views/admin-approvals.js';
import { renderAdminReports } from './views/admin-reports.js';
import { renderMaster } from './views/admin-master.js';
import { renderAdmins } from './views/admin-admins.js';
import { renderKodeHelp } from './views/kode-help.js';

// ── Rute ───────────────────────────────────────────────────────────────
route('/login', (el) => renderLogin(el), { public: true });
route('/onboarding', (el) => renderProfile(el, { onboarding: true }), { allowPending: true, onboarding: true });
route('/menunggu', (el) => renderPending(el), { allowPending: true });
route('/profil', (el) => renderProfile(el), { allowPending: true });
route('/kode', (el) => renderKodeHelp(el));
route('/', (el) => renderHome(el));
route('/laporan', (el) => renderReportsList(el));
route('/laporan/baru', () => createAndOpen());
route('/laporan/:id/edit', (el, { id }) => mountEditor(el, id));
route('/laporan/:id', (el, { id }) => mountReportView(el, id));
route('/admin', (el) => renderAdminReports(el), { admin: true });
route('/admin/laporan/:id', (el, { id }) => mountReportView(el, id, { readOnly: true, back: '#/admin' }), { admin: true });
route('/admin/persetujuan', (el) => renderApprovals(el), { admin: true });
route('/admin/desa', (el) => renderMaster(el, 'desa'), { admin: true });
route('/admin/template', (el) => renderMaster(el, 'template'), { admin: true });
route('/admin/kategori', (el) => renderMaster(el, 'kategori'), { admin: true });
route('/admin/admin', (el) => renderAdmins(el), { admin: true });
route('.*', (el) => mount(el, appPage('#/', html`<p>Halaman tidak ditemukan. <a class="underline" href="#/">Kembali ke Beranda</a></p>`)), { notFound: true });

// ── Keadaan ────────────────────────────────────────────────────────────
let queueStarted = false;
let stopProfile = null;
let stopAdmins = null;
let petugasName = null;

onAuthStateChanged(auth, (user) => {
  stopProfile?.(); stopAdmins?.();
  stopProfile = stopAdmins = null;
  petugasName = null;
  if (!user) { setState({ ready: true, user: null, profile: undefined, adminUids: [], adminsLoaded: false }); return; }
  setState({ ready: true, user, profile: undefined, adminsLoaded: false });
  if (!queueStarted) { queueStarted = true; startQueue(); }
  stopAdmins = watchAdmins((adminUids) => setState({ adminUids, adminsLoaded: true }));
  stopProfile = watchProfile(user.uid, (profile) => {
    setState({ profile });
    // Nama di daftar "Kirim ke Petugas" mengikuti profil (juga mengisi daftar untuk petugas lama).
    if (profile?.status === 'disetujui' && profile.fullName && profile.fullName !== petugasName) {
      petugasName = profile.fullName;
      setPetugasName(user.uid, profile.fullName);
    }
  });
});

document.addEventListener('click', (e) => { const btn = e.target.closest('[data-sync]'); if (btn) syncNow(btn); });
window.addEventListener('online', () => setState({ online: true }));
window.addEventListener('offline', () => setState({ online: false }));

// Admin (dari config/admins) yang statusnya belum disetujui disetujui otomatis:
// tanda di Profil benar dan namanya masuk daftar "Kirim ke Petugas".
let selfApproved = null;
subscribe(() => {
  const p = state.profile, uid = state.user?.uid;
  if (!isAdmin() || !p?.fullName || p.status === 'disetujui' || selfApproved === uid) return;
  selfApproved = uid;
  setUsersStatus([uid], 'disetujui', uid, { [uid]: p.fullName }).catch((e) => console.error('Gagal menyetujui admin:', e));
});

// Badge "Persetujuan Petugas" di menu admin.
let stopPending = null;
subscribe(() => {
  if (isAdmin() && !stopPending) stopPending = watchUsers('menunggu', (l) => setPendingCount(l.length));
  if (!isAdmin() && stopPending) { stopPending(); stopPending = null; setPendingCount(0); }
});

subscribe(() => {
  const path = location.hash.replace(/^#/, '');
  const p = state.profile;
  const complete = p && p.fullName;
  // Keluar dari layar login/onboarding/menunggu begitu syaratnya terpenuhi.
  if (state.user && path === '/login') return navigate('/');
  if (complete && path === '/onboarding') return navigate('/');
  if (path === '/menunggu' && (isAdmin() || p?.status === 'disetujui')) return navigate('/');
  document.querySelectorAll('[data-net]').forEach((n) => { n.outerHTML = String(netChip()); });
  tandaiPembaruan();
  renderNow();
  tawarkanDiBeranda();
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

// Minta browser tidak menghapus data situs (foto dan antrean yang belum terkirim) saat memori penuh.
navigator.storage?.persist?.().catch(() => {});

// Aplikasi bisa dibuka tanpa sinyal setelah kunjungan pertama.
pasangServiceWorker();
window.addEventListener('hashchange', berandaDibuka);
document.addEventListener('visibilitychange', () => { if (!document.hidden) berandaDibuka(); });
