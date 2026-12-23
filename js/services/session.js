// Keluar dengan aman di perangkat bersama: peringatkan file yang belum terkirim, lalu hapus salinan lokal
// (foto, antrean, cache Firestore) bila tidak ada lagi yang menunggu, agar petugas berikutnya mulai bersih.
import { signOut } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { terminate, clearIndexedDbPersistence, waitForPendingWrites } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { auth, db } from '../firebase.js';
import { confirmDialog } from '../ui.js';
import * as idb from './idb.js';

const within = (p, ms) => Promise.race([p.then(() => true, () => false), new Promise((r) => setTimeout(() => r(false), ms))]);

export async function logout() {
  const uid = auth.currentUser?.uid;
  const mine = (await idb.allItems()).filter((i) => !i.uid || i.uid === uid);
  if (mine.length && !(await confirmDialog(
    `Masih ada ${mine.length} file yang belum terkirim ke Drive kantor. File itu baru terkirim saat Anda masuk lagi di perangkat ini.\n\nTetap keluar?`,
    { ok: 'Tetap keluar', danger: true }))) return;
  // Perubahan laporan yang belum sampai server tidak boleh ikut terhapus: cache hanya dibersihkan bila semua terkirim.
  const synced = navigator.onLine && await within(waitForPendingWrites(db), 5000);
  await signOut(auth);
  if (synced && !(await idb.allItems()).length) {
    await idb.clearAll();
    await terminate(db);
    await clearIndexedDbPersistence(db).catch(() => {});
  }
  location.reload();
}
