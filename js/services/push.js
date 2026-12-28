// Notifikasi push: admin menerima pemberitahuan petugas baru yang menunggu persetujuan.
// Apps Script mengirimnya lewat Firebase Cloud Messaging; sw.js yang menampilkannya.
import { app } from '../firebase.js';
import { FIREBASE_VERSION } from '../config.js';
import { callGateway } from './gateway.js';

export const PUSH_UNSUPPORTED = 'Perangkat ini belum bisa menerima notifikasi. Di iPhone/iPad (iOS 16.4 ke atas): buka Lapor Jejak di Safari, '
  + 'ketuk Bagikan → Tambahkan ke Layar Utama, lalu buka dari ikon itu. Di Android: pakai Chrome.';

// 'unsupported' | 'default' | 'denied' | 'granted'
export function pushStatus() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

// Panggil dari ketukan tombol: iOS hanya menampilkan permintaan izin dari ketukan pengguna.
export async function enablePush() {
  if (pushStatus() === 'unsupported') throw new Error(PUSH_UNSUPPORTED);
  if (await Notification.requestPermission() !== 'granted') {
    throw new Error('Notifikasi tidak diizinkan. Izinkan lewat pengaturan notifikasi HP atau browser, lalu coba lagi.');
  }
  const { getMessaging, getToken } = await import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-messaging.js`);
  const token = await getToken(getMessaging(app), { serviceWorkerRegistration: await navigator.serviceWorker.ready });
  await callGateway('savePushToken', { token });
}

// Token perangkat bisa berganti: daftarkan ulang sekali per sesi bila izin sudah diberikan.
let refreshed = false;
export function refreshPush() {
  if (refreshed || pushStatus() !== 'granted') return;
  refreshed = true;
  enablePush().catch((e) => { refreshed = false; console.error('Gagal mendaftarkan notifikasi:', e); });
}

// Petugas di halaman "menunggu persetujuan": beri tahu admin. Apps Script hanya mengirim sekali per akun.
let notified = false;
export function notifyAdmins() {
  if (notified) return;
  notified = true;
  callGateway('notifyPending').catch(() => { notified = false; }); // gagal (mis. tanpa sinyal): coba lagi saat halaman digambar ulang
}
