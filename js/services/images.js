// Kompresi foto di perangkat: JPEG maks 1280 px dan maks 200 KB agar unggahan di sinyal lemah cepat.
// Kualitas diturunkan dulu, baru ukuran gambar; di PDF foto selebar ±8 cm, jadi 1024 px pun masih tajam.
const STEPS = [[1280, 0.75], [1280, 0.65], [1280, 0.55], [1024, 0.6], [1024, 0.5], [800, 0.5]];
const MAX_BYTES = 200 * 1024;
const MAX_INPUT = 25 * 1024 * 1024;

async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    try { return await createImageBitmap(file); } catch { /* format tidak didukung */ }
  }
  throw new Error('Format foto tidak didukung. Gunakan JPG atau PNG.');
}

const toJpeg = (canvas, q) => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Gagal mengompres foto'))), 'image/jpeg', q));

export async function compressImage(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('File bukan foto');
  if (file.size > MAX_INPUT) throw new Error('Foto terlalu besar (maks 25 MB)');
  const bmp = await decode(file);
  const canvas = document.createElement('canvas');
  let out;
  try {
    for (const [side, q] of STEPS) {
      const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
      const width = Math.round(bmp.width * scale), height = Math.round(bmp.height * scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; // PNG transparan → latar putih
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(bmp, 0, 0, width, height);
      }
      out = { blob: await toJpeg(canvas, q), width, height };
      if (out.blob.size <= MAX_BYTES) break;
    }
  } finally {
    bmp.close?.();
  }
  return out;
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
