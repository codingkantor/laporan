// Klien Apps Script (Drive kantor + OCR).
import { auth } from '../firebase.js';
import { GATEWAY_URL } from '../config.js';

const RETRYABLE = new Set(['NETWORK', 'REPORT_NOT_SYNCED', 'INTERNAL', 'UNAUTHENTICATED']);

export class GatewayError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
    this.retryable = RETRYABLE.has(code);
  }
}

export async function callGateway(action, payload = {}) {
  if (!navigator.onLine) throw new GatewayError('NETWORK', 'Tidak ada koneksi internet');
  if (!GATEWAY_URL.startsWith('https://')) throw new GatewayError('NOT_CONFIGURED', 'URL Apps Script belum diisi di js/config.js');
  const user = auth.currentUser;
  if (!user) throw new GatewayError('UNAUTHENTICATED', 'Belum login');
  const idToken = await user.getIdToken();
  const body = JSON.stringify({ action, idToken, ...payload });
  // Sinyal putus di tengah kiriman bisa membuat fetch menggantung tanpa batas dan menahan seluruh antrean.
  // Batas waktu: 1 menit + waktu kirim pada ±200 kbps.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000 + body.length / 25);
  let res;
  try {
    // text/plain: permintaan "sederhana" tanpa preflight CORS (Apps Script tidak menjawab OPTIONS).
    res = await fetch(GATEWAY_URL, {
      method: 'POST', redirect: 'follow', signal: ctrl.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body,
    });
  } catch (e) {
    throw new GatewayError('NETWORK', ctrl.signal.aborted ? 'Koneksi terlalu lambat (waktu habis)' : e.message);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new GatewayError(res.status === 429 || res.status >= 500 ? 'INTERNAL' : 'BAD_REQUEST', `HTTP ${res.status}`);
  let data;
  try { data = await res.json(); } catch { throw new GatewayError('INTERNAL', 'Balasan Apps Script bukan JSON'); }
  if (!data.ok) throw new GatewayError(data.code || 'INTERNAL', data.message);
  return data;
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export function base64ToBlob(base64, type) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}
