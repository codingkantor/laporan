// Pembaruan aplikasi: service worker baru mengunduh semua file di latar lalu menunggu. Aplikasi tetap memakai
// versi lama yang utuh sampai pengguna menekan Perbarui (atau aplikasi ditutup penuh lalu dibuka lagi).
import { state, setState } from '../state.js';
import { confirmDialog } from '../ui.js';
import { APP_VERSION } from '../version.js';

const JEDA_CEK = 5 * 60 * 1000;
const KUNCI_TUNDA = 'lj-pembaruan-ditunda';
const sw = navigator.serviceWorker;
let reg = null, terakhirCek = Date.now(), terbuka = false;

const diBeranda = () => ['', '/'].includes(location.hash.replace(/^#/, ''));
const ditunda = () => { try { return localStorage.getItem(KUNCI_TUNDA); } catch { return null; } };
const tunda = (v) => { try { localStorage.setItem(KUNCI_TUNDA, v); } catch { /* penyimpanan penuh: pop up muncul lagi nanti */ } };

const versiDari = (worker) => new Promise((ok) => {
  const ch = new MessageChannel();
  ch.port1.onmessage = (e) => ok(e.data);
  worker.postMessage('versi', [ch.port2]);
  setTimeout(() => ok(null), 3000);
});

async function unduhanSiap() {
  if (!reg?.waiting || !sw.controller) return;
  const versi = await versiDari(reg.waiting);
  // Halaman ini sudah berisi versi yang sama: aktifkan saja, tidak perlu muat ulang.
  if (versi === APP_VERSION) { reg.waiting?.postMessage('perbarui'); return; }
  if (versi) setState({ updateReady: versi });
  else setTimeout(unduhanSiap, 5000); // HP sedang sibuk: tanya lagi
}

// Selesai saat service worker yang sedang dipasang siap atau gagal (sinyal terputus: dicoba lagi lain kali).
const tungguPasang = (worker) => new Promise((ok) => {
  const cek = () => { if (worker.state !== 'installing') ok(); };
  worker.addEventListener('statechange', cek);
  cek();
}).then(unduhanSiap);

export async function pasangServiceWorker() {
  if (!sw) return;
  try { reg = await sw.register('sw.js'); } catch (e) { console.error('Service worker gagal dipasang:', e); return; }
  if (!reg) return;
  reg.addEventListener('updatefound', () => { if (reg.installing) tungguPasang(reg.installing); });
  if (reg.installing) tungguPasang(reg.installing);
  unduhanSiap();
}

// Mengunduh versi baru bila ada. true = siap dipakai; gagal atau offline: diam saja.
export async function cekPembaruan() {
  if (!reg || !navigator.onLine) return !!state.updateReady;
  terakhirCek = Date.now();
  try { await reg.update(); } catch { return !!state.updateReady; }
  if (reg.installing) await tungguPasang(reg.installing); else await unduhanSiap();
  return !!state.updateReady;
}

export async function perbarui() {
  if (reg?.waiting) {
    const aktif = new Promise((ok) => sw.addEventListener('controllerchange', ok, { once: true }));
    reg.waiting.postMessage('perbarui');
    await Promise.race([aktif, new Promise((r) => setTimeout(r, 10000))]);
  }
  location.reload();
}

export const tawarkan = async (versi) => {
  terbuka = true;
  const ya = await confirmDialog(`Versi baru aplikasi (${versi}) siap dipakai. Perbarui sekarang?\n\nLaporan dan foto Anda tetap tersimpan.`, { ok: 'Perbarui', cancel: 'Nanti' });
  terbuka = false;
  if (ya) await perbarui(); else tunda(versi);
};

// Pop up hanya di Beranda, sekali per versi; sesudah Nanti cukup tanda seru merah di tombol panah melingkar.
export function tawarkanDiBeranda() {
  const versi = state.updateReady;
  if (versi && state.profile && diBeranda() && !terbuka && ditunda() !== versi && !document.querySelector('dialog[open]')) tawarkan(versi);
}

// Aplikasi yang lama tidak ditutup tetap mengecek versi baru saat Beranda dibuka.
export function berandaDibuka() {
  if (!diBeranda()) return;
  if (Date.now() - terakhirCek > JEDA_CEK) cekPembaruan();
  tawarkanDiBeranda();
}
