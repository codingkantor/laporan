// Akses Firestore. Catatan offline: promise tulis (setDoc/updateDoc) baru selesai setelah server
// menerima data, jadi saat offline tidak pernah selesai. Tampilan TIDAK boleh menunggu promise tulis;
// cache lokal langsung memperbarui pembacaan (onSnapshot).
import {
  doc, getDoc, getDocFromCache, setDoc, updateDoc, deleteDoc, collection, query, where, orderBy, limit, startAfter,
  getDocs, onSnapshot, writeBatch, serverTimestamp, documentId, addDoc, and, or,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { db } from '../firebase.js';
import { bulanOf, byNewest, namaPetugas } from '../lib/report-model.js';

const snapList = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const logErr = (what) => (e) => console.error(`Gagal ${what}:`, e);

// ── Profil ─────────────────────────────────────────────────────────────
export function watchProfile(uid, cb) {
  return onSnapshot(doc(db, 'users', uid), (s) => cb(s.exists() ? { id: s.id, ...s.data() } : null),
    (e) => { logErr('membaca profil')(e); cb(null); });
}

export function saveProfile(uid, { fullName, signature, email, photoURL }, existing, asAdmin = false) {
  const ref = doc(db, 'users', uid);
  if (existing) {
    return updateDoc(ref, { fullName, signature, email, photoURL, updatedAt: serverTimestamp() });
  }
  return setDoc(ref, {
    fullName, signature, email, photoURL,
    status: asAdmin ? 'disetujui' : 'menunggu',
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
}

// ── Admin ──────────────────────────────────────────────────────────────
export function watchAdmins(cb) {
  return onSnapshot(doc(db, 'config', 'admins'), (s) => cb(s.exists() ? s.data().uids || [] : []),
    (e) => { logErr('membaca admin')(e); cb([]); });
}

export const setAdmins = (uids) => setDoc(doc(db, 'config', 'admins'), { uids });

export function watchUsers(status, cb) {
  const q = query(collection(db, 'users'), where('status', '==', status), orderBy('createdAt', 'desc'));
  return onSnapshot(q, (s) => cb(snapList(s)), logErr('membaca pengguna'));
}

// names: {uid: fullName} untuk daftar nama petugas (petugas/{uid}); yang dinonaktifkan dihapus dari daftar.
export async function setUsersStatus(uids, status, adminUid, names = {}) {
  for (let i = 0; i < uids.length; i += 250) {
    const b = writeBatch(db);
    uids.slice(i, i + 250).forEach((uid) => {
      b.update(doc(db, 'users', uid), { status, approvedBy: adminUid, approvedAt: serverTimestamp(), updatedAt: serverTimestamp() });
      if (status === 'disetujui') b.set(doc(db, 'petugas', uid), { nama: names[uid] || '' });
      else b.delete(doc(db, 'petugas', uid));
    });
    await b.commit();
  }
}

// ── Salin & kirim laporan ke petugas lain ─────────────────────────────
export const setPetugasName = (uid, nama) => setDoc(doc(db, 'petugas', uid), { nama }).catch(logErr('menyimpan nama petugas'));

export async function listPetugas() {
  return snapList(await getDocs(collection(db, 'petugas'))).filter((p) => p.nama).sort((a, b) => a.nama.localeCompare(b.nama));
}

export const sendTransfer = (t) => addDoc(collection(db, 'transfers'), { ...t, createdAt: serverTimestamp() });

export function watchInbox(uid, cb) {
  const q = query(collection(db, 'transfers'), where('toUid', '==', uid));
  return onSnapshot(q, (s) => cb(snapList(s).sort((a, b) => (b.createdAt?.seconds ?? 9e9) - (a.createdAt?.seconds ?? 9e9))),
    logErr('membaca laporan masuk'));
}

export const deleteTransfer = (id) => deleteDoc(doc(db, 'transfers', id)).catch(logErr('menghapus laporan masuk'));

export async function getUsersByIds(uids) {
  const out = [];
  for (let i = 0; i < uids.length; i += 30) {
    const s = await getDocs(query(collection(db, 'users'), where(documentId(), 'in', uids.slice(i, i + 30))));
    out.push(...snapList(s));
  }
  return out;
}

// ── Laporan ────────────────────────────────────────────────────────────
export const newReportId = () => doc(collection(db, 'reports')).id;

// Simpan isi laporan dari editor. driveFiles/fotoFolderId/pdfFileId/pdfUpdatedAt hanya ditulis antrean upload
// (setDriveFile/setPdfFile), jadi tidak ikut dikirim di sini agar salinan lama editor tidak menimpanya.
// createdAt/updatedAt juga tidak dikirim: serverTimestamp yang belum sampai terbaca null di editor.
export function saveReport(report) {
  const { id, driveFiles, fotoFolderId, pdfFileId, pdfUpdatedAt, createdAt, updatedAt, ...data } = report;
  return setDoc(doc(db, 'reports', id), { ...data, bulan: bulanOf(report), updatedAt: serverTimestamp() }, { merge: true });
}

export function createReport(report) {
  const { id, ...data } = report;
  return setDoc(doc(db, 'reports', id), { ...data, bulan: bulanOf(report), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
}

export const setDriveFile = (reportId, photoId, fileId, folderId) =>
  updateDoc(doc(db, 'reports', reportId), { [`driveFiles.${photoId}`]: fileId, ...(folderId && { fotoFolderId: folderId }) });

export const setPdfFile = (reportId, fileId) =>
  updateDoc(doc(db, 'reports', reportId), { pdfFileId: fileId, pdfUpdatedAt: serverTimestamp() });

// PDF dibuat ulang dari kartu: hanya status yang ditulis, isi laporan tidak disentuh.
export const markDone = (reportId) =>
  updateDoc(doc(db, 'reports', reportId), { status: 'selesai', updatedAt: serverTimestamp() });

export function watchReport(id, cb) {
  return onSnapshot(doc(db, 'reports', id), (s) => cb(s.exists() ? { id: s.id, ...s.data() } : null),
    (e) => { logErr('membaca laporan')(e); cb(null); });
}

export async function getReport(id) {
  const s = await getDoc(doc(db, 'reports', id));
  return s.exists() ? { id: s.id, ...s.data() } : null;
}

// Dari cache lokal dulu (tanpa menunggu jaringan), baru server bila belum ada di cache.
export async function getReportLocal(id) {
  const s = await getDocFromCache(doc(db, 'reports', id)).catch(() => null);
  return s?.exists() ? { id: s.id, ...s.data() } : getReport(id);
}

export function watchMyReports(uid, cb, onErr) {
  const q = query(collection(db, 'reports'), where('userId', '==', uid), orderBy('updatedAt', 'desc'));
  // Kueri tetap per updatedAt (indeks yang ada); tampilan diurutkan per waktu dibuat, terbaru di atas.
  return onSnapshot(q, (s) => cb(snapList(s).sort(byNewest)), (e) => { logErr('membaca laporan saya')(e); onErr?.(e); });
}

export const deleteReport = (id) => deleteDoc(doc(db, 'reports', id));

// Filter petugas mengikuti nama di laporan: atasNamaUid, atau pembuat untuk laporan lama tanpa atasNamaUid.
// Laporan yang ia buatkan untuk orang lain ikut terambil lewat userId, lalu dibuang di sini.
// bulan kosong = semua bulan, termasuk laporan yang Tanggal Tugasnya belum diisi.
export async function listReportsAdmin({ bulan, jenis, status, userId, after } = {}) {
  const filters = [];
  if (bulan) filters.push(where('bulan', '==', bulan));
  if (jenis) filters.push(where('jenis', '==', jenis));
  if (status) filters.push(where('status', '==', status));
  if (userId) filters.push(or(where('atasNamaUid', '==', userId), where('userId', '==', userId)));
  const parts = [...(filters.length ? [and(...filters)] : []), orderBy('updatedAt', 'desc')];
  if (after) parts.push(startAfter(after));
  parts.push(limit(50));
  const s = await getDocs(query(collection(db, 'reports'), ...parts));
  // Offline: Firestore menjawab kosong dari cache tanpa galat, padahal di server mungkin ada.
  if (s.empty && s.metadata.fromCache) throw new Error('tidak ada koneksi internet');
  const items = snapList(s);
  return { items: userId ? items.filter((r) => namaPetugas(r, userId)) : items, last: s.docs[s.docs.length - 1] || null, more: s.docs.length === 50 };
}

// ── Master data: desa, activityTemplates, photoCategories ─────────────
export function watchMaster(name, cb) {
  return onSnapshot(collection(db, name), (s) => cb(snapList(s)), logErr(`membaca ${name}`));
}

export function saveMaster(name, item) {
  const { id, ...data } = item;
  const ref = id ? doc(db, name, id) : doc(collection(db, name));
  return setDoc(ref, data, { merge: true });
}

export const deleteMaster = (name, id) => deleteDoc(doc(db, name, id));

export async function saveMasterBatch(name, items) {
  for (let i = 0; i < items.length; i += 400) {
    const b = writeBatch(db);
    items.slice(i, i + 400).forEach(({ id, ...data }) => b.set(id ? doc(db, name, id) : doc(collection(db, name)), data, { merge: true }));
    await b.commit();
  }
}
