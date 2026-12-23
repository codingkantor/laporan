// Penghubung antrean ↔ IndexedDB ↔ Apps Script ↔ Firestore.
import * as idb from './idb.js';
import { processQueue } from '../lib/queue.js';
import { compressImage } from './images.js';
import { callGateway, blobToBase64, base64ToBlob } from './gateway.js';
import { getReport, setDriveFile, setPdfFile } from './data.js';
import { setState } from '../state.js';
import { auth } from '../firebase.js';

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
    const { driveFileId } = await callGateway('uploadPhoto', { reportId: item.reportId, photoId: item.ref, base64: await blobToBase64(p.blob) });
    await idb.putPhoto({ ...p, driveFileId });
    await setDriveFile(item.reportId, item.ref, driveFileId);
  },
  async pdf(item) {
    const p = await idb.getPhoto(item.ref);
    if (!p) return;
    const report = await getReport(item.reportId);
    if (!report) throw Object.assign(new Error('Laporan belum tersinkron'), { code: 'REPORT_NOT_SYNCED', retryable: true });
    const { driveFileId } = await callGateway('uploadPdf', {
      reportId: item.reportId, fileName: item.fileName, tanggalMulai: item.tanggalMulai,
      base64: await blobToBase64(p.blob), driveFileId: report.pdfFileId || undefined,
    });
    await setPdfFile(item.reportId, driveFileId);
    await idb.deletePhoto(item.ref);
    // Laporan sudah utuh di Drive: salinan foto yang sudah terunggah tidak perlu memenuhi memori HP lagi
    // (bila perlu, diambil ulang dari Drive lewat getImage).
    for (const ph of await idb.photosOf(item.reportId)) if (ph.driveFileId) await idb.deletePhoto(ph.id);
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

export async function runQueue() {
  if (running) { again = true; return; }
  running = true;
  try {
    do {
      again = false;
      if (navigator.onLine) await processQueue({ store: { ...idb, dueItems: async (now) => (await idb.dueItems(now)).filter(mine) }, handlers });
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
  runQueue();
  window.addEventListener('online', () => runQueue());
  setInterval(runQueue, 30000);
}
