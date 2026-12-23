// Penghubung antrean ↔ IndexedDB ↔ Apps Script ↔ Firestore.
import { waitForPendingWrites } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import * as idb from './idb.js';
import { processQueue } from '../lib/queue.js';
import { pdfFileName, fotoFileNames } from '../lib/filename.js';
import { compressImage } from './images.js';
import { callGateway, blobToBase64, base64ToBlob } from './gateway.js';
import { getReport, getReportLocal, setDriveFile, setPdfFile } from './data.js';
import { setState } from '../state.js';
import { auth, db } from '../firebase.js';

// Item antrean ditandai pemiliknya: di perangkat bersama, antrean petugas lain tidak dikirim dengan akun yang salah.
const mine = (i) => !i.uid || i.uid === auth.currentUser?.uid;
const enqueue = (item) => idb.enqueue({ uid: auth.currentUser?.uid, ...item });

const newId = () => (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^\w-]/g, '');

// ── Antrekan ───────────────────────────────────────────────────────────
export async function addPhoto(reportId, file) {
  const { blob, width, height } = await compressImage(file);
  const id = newId();
  await idb.putPhoto({ id, reportId, blob, width, height });
  await enqueue({ id: `photo:${id}`, kind: 'photo', reportId, ref: id });
  kick();
  return { id, width, height };
}

export async function queuePdf(report, blob, fileName) {
  const ref = `pdf:${report.id}`;
  await idb.putPhoto({ id: ref, reportId: report.id, blob });
  await enqueue({ id: ref, kind: 'pdf', reportId: report.id, ref, fileName, tanggalMulai: report.tanggalMulai });
  kick();
}

export async function queueOcr(reportId, blob) {
  const ref = `ocr:${reportId}`;
  await idb.putPhoto({ id: ref, reportId, blob });
  await enqueue({ id: ref, kind: 'ocr', reportId, ref });
  kick();
}

export async function queueDeleteFiles(reportId, driveFileIds) {
  if (!driveFileIds.length) return;
  await enqueue({ id: `delete:${newId()}`, kind: 'delete', reportId, driveFileIds });
  kick();
}

// Foto dihapus dari laporan: buang salinan lokal + item antrean, dan Drive bila sudah terunggah.
export async function removePhoto(reportId, photoId, driveFileId) {
  await idb.removeItem(`photo:${photoId}`);
  await idb.deletePhoto(photoId);
  if (driveFileId) await queueDeleteFiles(reportId, [driveFileId]);
}

// Laporan dihapus: buang semua data lokalnya (antrean, foto, PDF, hasil OCR).
export async function purgeReport(reportId) {
  for (const i of await idb.allItems()) if (i.reportId === reportId) await idb.removeItem(i.id);
  for (const p of await idb.photosOf(reportId)) await idb.deletePhoto(p.id);
  await idb.deleteResult(reportId);
  await refreshCount();
}

// ID Drive dari antrean hapus yang belum terkirim: ikut di-Trash sebelum dokumen laporan hilang
// (Apps Script butuh dokumen itu untuk memeriksa izin).
export async function pendingDeletesFor(reportId) {
  return (await idb.allItems()).filter((i) => i.reportId === reportId && i.kind === 'delete').flatMap((i) => i.driveFileIds);
}

// PDF laporan: salinan lokal yang belum terunggah, atau dari Drive.
export async function getPdfBlob(report) {
  const local = await idb.getPhoto(`pdf:${report.id}`);
  if (local?.blob) return local.blob;
  if (!report.pdfFileId) return null;
  const { base64 } = await callGateway('getFile', { reportId: report.id, driveFileId: report.pdfFileId });
  return base64ToBlob(base64, 'application/pdf');
}

// ── Baca gambar (lokal dulu, lalu Drive) ───────────────────────────────
export async function getImage(reportId, photoId, driveFileId) {
  const local = await idb.getPhoto(photoId);
  if (local?.blob) return local;
  if (!driveFileId || !navigator.onLine) return null;
  const { base64, mimeType } = await callGateway('getFile', { reportId, driveFileId });
  const blob = base64ToBlob(base64, mimeType || 'image/jpeg');
  const bmp = await createImageBitmap(blob);
  const rec = { id: photoId, reportId, blob, width: bmp.width, height: bmp.height, driveFileId };
  bmp.close?.();
  await idb.putPhoto(rec);
  return rec;
}

// ── Penanganan item ────────────────────────────────────────────────────
const handlers = {
  async photo(item) {
    const p = await idb.getPhoto(item.ref);
    if (!p) return; // foto sudah dihapus
    // Nama folder foto di Drive mengikuti nama PDF (dirapikan lagi saat PDF disimpan).
    const r = (await getReportLocal(item.reportId).catch(() => null)) || {};
    const tanggal = r.tanggalMulai || new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const folderName = r.userName ? pdfFileName({ ...r, tanggalMulai: tanggal, tanggalSelesai: r.tanggalSelesai || tanggal }).replace(/\.pdf$/, '') : undefined;
    const { driveFileId, folderId } = await callGateway('uploadPhoto', {
      reportId: item.reportId, photoId: item.ref, base64: await blobToBase64(p.blob), tanggal, folderName, retry: (item.attempts || 0) > 0,
    });
    await idb.putPhoto({ ...p, driveFileId });
    // Tidak ditunggu: konfirmasi server bisa lama di sinyal lemah; Firestore mengirimnya sendiri.
    setDriveFile(item.reportId, item.ref, driveFileId, folderId).catch((e) => console.error('Gagal mencatat foto di laporan:', e));
  },
  async pdf(item) {
    const p = await idb.getPhoto(item.ref);
    if (!p) return;
    const report = await getReport(item.reportId);
    if (!report) throw Object.assign(new Error('Laporan belum tersinkron'), { code: 'REPORT_NOT_SYNCED', retryable: true });
    const { driveFileId } = await callGateway('uploadPdf', {
      reportId: item.reportId, fileName: item.fileName, tanggalMulai: item.tanggalMulai,
      base64: await blobToBase64(p.blob), driveFileId: report.pdfFileId || undefined,
      folderName: item.fileName.replace(/\.pdf$/i, ''), photos: fotoFileNames(report),
    });
    setPdfFile(item.reportId, driveFileId).catch((e) => console.error('Gagal mencatat PDF di laporan:', e));
    await idb.deletePhoto(item.ref);
    // Salinan foto tetap di HP agar membuka atau membuat ulang PDF tidak mengunduh semua foto dari Drive;
    // dibersihkan 30 hari setelah PDF terakhir terkirim (pruneOldPhotos).
    const at = Date.now();
    for (const ph of await idb.photosOf(item.reportId)) if (ph.driveFileId) await idb.putPhoto({ ...ph, pdfAt: at });
  },
  async ocr(item) {
    const p = await idb.getPhoto(item.ref);
    if (!p) return;
    const { text } = await callGateway('ocr', { base64: await blobToBase64(p.blob) });
    await idb.putResult({ id: item.reportId, text });
    await idb.deletePhoto(item.ref);
    window.dispatchEvent(new CustomEvent('lj-ocr', { detail: { reportId: item.reportId } }));
  },
  async delete(item) {
    await callGateway('deleteFiles', { reportId: item.reportId, driveFileIds: item.driveFileIds });
  },
};

// ── Menjalankan antrean ────────────────────────────────────────────────
let running = false, again = false;

// PDF menunggu foto laporannya terunggah: nama foto di Drive dirapikan sesuai urutan di PDF.
async function dueItems(now) {
  const all = (await idb.allItems()).filter(mine);
  const photosLeft = new Set(all.filter((i) => i.kind === 'photo' && !i.failed).map((i) => i.reportId));
  return all.filter((i) => i.nextAt <= now && !(i.kind === 'pdf' && photosLeft.has(i.reportId))).sort((a, b) => a.createdAt - b.createdAt);
}

const UPLOAD_SLOTS = 3; // unggah bersamaan: menutup jeda tiap panggilan Apps Script (±2 detik)
const KEEP_PHOTOS_MS = 30 * 864e5;

export async function runQueue() {
  if (running) { again = true; return; }
  running = true;
  try {
    do {
      again = false;
      if (navigator.onLine && (await dueItems(Date.now())).length) {
        // Laporan baru harus sampai server dulu; tanpa ini semua fotonya ditolak "belum tersinkron".
        await Promise.race([waitForPendingWrites(db).catch(() => {}), new Promise((r) => setTimeout(r, 15000))]);
        const { done } = await processQueue({ store: { ...idb, dueItems }, handlers, concurrency: UPLOAD_SLOTS });
        if (done) again = true; // mis. PDF yang tadi menunggu fotonya kini boleh dikirim
      }
    } while (again);
  } catch (e) {
    console.error('Antrean gagal:', e);
  } finally {
    running = false;
    await refreshCount();
  }
}

export async function refreshCount() {
  const items = await idb.allItems();
  setState({ pendingUploads: items.filter((i) => mine(i) && (i.kind === 'photo' || i.kind === 'pdf')).length });
  window.dispatchEvent(new CustomEvent('lj-queue'));
}

function kick() { refreshCount(); setTimeout(runQueue, 0); }

export function startQueue() {
  idb.deletePhotosBefore(Date.now() - KEEP_PHOTOS_MS).catch((e) => console.error('Gagal membersihkan foto lama:', e));
  runQueue();
  window.addEventListener('online', () => runQueue());
  setInterval(runQueue, 30000);
}
