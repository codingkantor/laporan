// Kompresi foto di perangkat: sisi terpanjang 1600 px, JPEG kualitas 0.8 (cukup tajam untuk cetak A4).
const MAX_SIDE = 1600;
const QUALITY = 0.8;
const MAX_INPUT = 25 * 1024 * 1024;

async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    try { return await createImageBitmap(file); } catch { /* format tidak didukung */ }
  }
  throw new Error('Format foto tidak didukung. Gunakan JPG atau PNG.');
}

export async function compressImage(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('File bukan foto');
  if (file.size > MAX_INPUT) throw new Error('Foto terlalu besar (maks 25 MB)');
  const bmp = await decode(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const width = Math.round(bmp.width * scale), height = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // PNG transparan → latar putih
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bmp, 0, 0, width, height);
  bmp.close?.();
  const blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Gagal mengompres foto'))), 'image/jpeg', QUALITY));
  return { blob, width, height };
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
