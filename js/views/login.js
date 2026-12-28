// Login Google dan layar "menunggu persetujuan" (mockup login_persetujuan_akun).
import { GoogleAuthProvider, signInWithPopup } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { logout } from '../services/session.js';
import { notifyAdmins } from '../services/push.js';
import { auth } from '../firebase.js';
import { html, icon, mount, on, toast } from '../ui.js';
import { state } from '../state.js';
import { viewRoot } from './layout.js';

function shell(card) {
  return html`<div class="mx-auto flex min-h-screen max-w-md flex-col gap-gutter-xl bg-light-surface px-gutter-lg py-section">
    <section class="flex flex-col items-center gap-gutter-md text-center">
      <h1><img src="icons/logo.png" alt="Lapor Jejak" class="mx-auto h-44 w-auto rounded-xl"></h1>
      <p class="text-body-md text-light-on-surface-variant">Laporan Perjalanan Dinas &amp; Translok BPS Kabupaten Buru Selatan</p>
    </section>
    <div class="mt-auto flex flex-col gap-gutter-lg">${card}</div>
    <p class="mt-auto text-center text-body-sm text-light-on-surface-variant">BPS Kabupaten Buru Selatan • Namrole</p>
  </div>`;
}

export function renderLogin(el) {
  el = viewRoot(el);
  mount(el, shell(html`<section class="card flex flex-col gap-gutter-lg p-gutter-xl">
    <div><h2 class="font-headline text-title-lg">Masuk Petugas Lapangan</h2>
      <p class="mt-gutter-xs text-body-md text-light-on-surface-variant">Gunakan akun Google Anda. Login pertama membutuhkan koneksi internet, setelah itu aplikasi siap dipakai offline.</p></div>
    <button data-act="login" class="btn-primary w-full">${icon('login')}Masuk dengan Akun Google</button>
    <p class="flex items-start gap-gutter-sm text-body-sm text-light-on-surface-variant">${icon('offline_pin', 'text-light-secondary')}Data &amp; foto tersimpan aman di perangkat saat tanpa sinyal.</p>
  </section>`));
  on(el, 'click', '[data-act=login]', async (e, btn) => {
    if (!navigator.onLine) { toast('Login pertama membutuhkan internet.', 'error'); return; }
    btn.disabled = true;
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (err) {
      if (err.code !== 'auth/popup-closed-by-user') toast(`Gagal login: ${err.code || err.message}`, 'error');
    } finally { btn.disabled = false; }
  });
}

export function renderPending(el) {
  el = viewRoot(el);
  const ditolak = state.profile?.status === 'ditolak';
  mount(el, shell(html`<section class="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant ${ditolak ? 'bg-light-error-container text-light-on-error-container' : 'bg-light-warning-container text-light-on-warning-container'} p-gutter-lg">
      <h2 class="flex items-center gap-gutter-sm font-headline text-title-lg">${icon(ditolak ? 'block' : 'hourglass_top')}${ditolak ? 'Akses Ditolak' : 'Menunggu Persetujuan Admin'}</h2>
      <p class="text-body-md">${ditolak
        ? html`Akun ${state.profile?.fullName} tidak diizinkan memakai Lapor Jejak. Hubungi admin BPS Kabupaten Buru Selatan bila ini keliru.`
        : html`Profil dan tanda tangan ${state.profile?.fullName} sudah tersimpan. Anda dapat mulai membuat laporan setelah admin BPS menyetujui akun Anda. Halaman ini berpindah otomatis saat disetujui.`}</p>
      <div class="flex items-center justify-between font-label text-label-md">
        <span>Status: ${ditolak ? 'Ditolak' : 'Menunggu'}</span>
        <span class="flex gap-gutter-lg"><a href="#/profil" class="underline">Ubah profil</a><button data-act="logout" class="underline">Keluar</button></span>
      </div>
    </section>`));
  on(el, 'click', '[data-act=logout]', () => logout());
  if (!ditolak) notifyAdmins();
}
