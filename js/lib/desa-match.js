// Mencocokkan teks Tempat Tugas (hasil OCR) dengan daftar desa secara longgar.
import { jenisTempat } from './text.js';

export function levenshtein(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

function similar(a, b) {
  a = norm(a); b = norm(b);
  const max = Math.max(a.length, b.length);
  return max ? 1 - levenshtein(a, b) / max : 0;
}

const SEP = /(?:\s*,\s*(?:dan\s+)?|\s+dan\s+)(?=Desa\s)/i;
const THRESHOLD = 0.75;

// "Desa A dan Desa B Kecamatan X dan Desa C Kecamatan Y" → [{desa:[A,B], kec:X}, {desa:[C], kec:Y}]
function groups(text) {
  const segs = text.split(/\s*\bKecamatan\s+/i);
  const out = [];
  let desaPart = segs[0];
  for (let i = 1; i < segs.length; i++) {
    let kec = segs[i], next = '';
    if (i < segs.length - 1) {
      const m = kec.match(SEP);
      if (m) { next = kec.slice(m.index + m[0].length); kec = kec.slice(0, m.index); }
    }
    out.push({ desaPart, kec: kec.trim() });
    desaPart = next;
  }
  if (segs.length === 1) out.push({ desaPart, kec: '' });
  return out;
}

export function matchDesa(tempatText, desaList) {
  if (!tempatText || !String(tempatText).trim()) return [];
  const result = [];
  for (const { desaPart, kec } of groups(String(tempatText))) {
    const names = desaPart.split(SEP).map((s) => s.replace(/^\s*Desa\s+/i, '').trim()).filter(Boolean);
    for (const raw of names) {
      let best = null, bestScore = 0, bestKec = false;
      for (const d of desaList) {
        const score = similar(raw, d.nama);
        if (score < THRESHOLD) continue;
        const kecOk = !!kec && similar(kec, d.kecamatan) >= THRESHOLD;
        if ((kecOk && !bestKec) || (kecOk === bestKec && score > bestScore)) {
          best = d; bestScore = score; bestKec = kecOk;
        }
      }
      result.push(best
        ? { desaId: best.id, desa: best.nama, kecamatan: best.kecamatan || '', jenis: jenisTempat(best) }
        : { desaId: null, desa: raw, kecamatan: kec });
    }
  }
  return result;
}
