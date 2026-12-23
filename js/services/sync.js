// Tombol sinkron (panah melingkar): kirim data yang tertunda, lalu cek versi aplikasi baru.
import { waitForPendingWrites } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { db } from '../firebase.js';
import { state } from '../state.js';
import { toast, confirmDialog } from '../ui.js';
import { APP_VERSION } from '../version.js';
import { runQueue } from './uploads.js';

// true bila promise selesai sebelum batas waktu.
const within = (p, ms) => Promise.race([p.then(() => true, () => false), new Promise((r) => setTimeout(() => r(false), ms))]);

let busy = false;

export async function syncNow(btn) {
  if (busy) return;
  if (!navigator.onLine) { toast('Masih offline. Data akan tersinkron saat ada sinyal.'); return; }
  busy = true;
  btn?.classList.add('animate-spin');
  try {
    await runQueue();
    const sent = await within(waitForPendingWrites(db), 15000);
    const n = state.pendingUploads || 0;
    toast(n ? `${n} file masih menunggu diunggah.` : sent ? 'Semua data tersinkron.' : 'Sebagian data masih dikirim. Coba lagi sebentar.');
    const latest = await latestVersion();
    if (latest && latest !== APP_VERSION
      && await confirmDialog(`Versi baru tersedia (${latest}). Muat ulang sekarang?`, { ok: 'Muat Ulang', cancel: 'Nanti' })) {
      await applyUpdate();
    }
  } finally {
    busy = false;
    btn?.classList.remove('animate-spin');
  }
}

async function latestVersion() {
  try {
    const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    return res.ok ? (await res.json()).version : null;
  } catch { return null; }
}

// Service worker baru (CACHE_VERSION berubah) memasang ulang semua file, lalu halaman dimuat ulang.
async function applyUpdate() {
  const reg = await navigator.serviceWorker?.getRegistration();
  if (reg) {
    await reg.update().catch(() => {});
    const sw = reg.installing || reg.waiting;
    if (sw) await within(new Promise((r) => sw.addEventListener('statechange', () => { if (sw.state === 'activated') r(); })), 20000);
  }
  location.reload();
}
