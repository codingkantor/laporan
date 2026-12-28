// Server statis kecil untuk uji E2E (hanya melayani file aplikasi dari root proyek).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

const ROOT = resolve('.');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

export function serve(port = 5050) {
  // Untuk uji pembaruan: versi = nomor yang dibagikan server; putus = file yang gagal diambil.
  const uji = { versi: null, putus: null };
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
    const file = join(ROOT, path || 'index.html');
    if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    try {
      if (uji.putus && path.endsWith(uji.putus)) throw new Error('putus');
      let body = await readFile(file);
      if (uji.versi && /^(sw\.js|version\.json|js[/\\]version\.js)$/.test(path)) body = String(body).replace(/(version"?: ?"|VERSION = ')[\d.]+/i, `$1${uji.versi}`);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
    } catch { res.writeHead(404).end('not found'); }
  });
  server.uji = uji;
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}
