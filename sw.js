// Service worker Lapor Jejak: aplikasi tetap terbuka tanpa sinyal (blueprint §5).
// File aplikasi disimpan saat pemasangan, lalu disajikan dari cache sambil diperbarui di latar
// (deploy baru terpakai pada pembukaan berikutnya, atau lewat tombol sinkron). Naikkan versi setiap deploy.
const CACHE_VERSION = '1.2.12'; // sama dengan js/version.js dan version.json
const APP_CACHE = `lj-app-${CACHE_VERSION}`;

// Setiap file yang dimuat browser wajib ada di sini (diperiksa tests/sw.test.js).
const FILES = [
  './',
  'index.html',
  'manifest.json',
  'css/app.css',
  'fonts/material-symbols.woff2',
  'fonts/radio-canada-big.woff2',
  'fonts/red-hat-mono.woff2',
  'fonts/red-hat-text.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/logo.png',
  'js/config.js',
  'js/firebase.js',
  'js/lib/dates.js',
  'js/lib/desa-match.js',
  'js/lib/filename.js',
  'js/lib/html.js',
  'js/lib/pdf-layout.js',
  'js/lib/queue.js',
  'js/lib/report-model.js',
  'js/lib/surat-tugas.js',
  'js/lib/text.js',
  'js/lib/wilayah.js',
  'js/main.js',
  'js/router.js',
  'js/seed-desa.js',
  'js/seed.js',
  'js/services/data.js',
  'js/services/gateway.js',
  'js/services/idb.js',
  'js/services/images.js',
  'js/services/pdf.js',
  'js/services/push.js',
  'js/services/session.js',
  'js/services/sync.js',
  'js/services/uploads.js',
  'js/state.js',
  'js/ui.js',
  'js/version.js',
  'js/vendor/jspdf.plugin.autotable.min.js',
  'js/vendor/jspdf.umd.min.js',
  'js/vendor/signature_pad.mjs',
  'js/views/admin-admins.js',
  'js/views/admin-approvals.js',
  'js/views/admin-master.js',
  'js/views/admin-reports.js',
  'js/views/home.js',
  'js/views/kode-help.js',
  'js/views/layout.js',
  'js/views/login.js',
  'js/views/profile.js',
  'js/views/report-editor.js',
  'js/views/report-view.js',
  'js/views/report-share.js',
  'js/views/reports-list.js',
  'js/views/step-foto.js',
  'js/views/photo-source.js',
  'js/views/step-identitas.js',
  'js/views/step-kegiatan.js',
  'js/views/step-pratinjau.js',
];

const FIREBASE_FILES = ['app', 'auth', 'firestore'].map((m) => `https://www.gstatic.com/firebasejs/13.5.1/firebase-${m}.js`);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP_CACHE)
    .then((c) => c.addAll([...FILES, ...FIREBASE_FILES].map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('lj-') && k !== APP_CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Pustaka Firebase dipin ke satu versi, jadi isinya tidak berubah: cukup dari cache.
async function cacheFirst(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) (await caches.open(APP_CACHE)).put(req, res.clone());
  return res;
}

// File aplikasi: langsung dari cache, sambil mengambil versi terbaru untuk pembukaan berikutnya.
async function staleWhileRevalidate(req, key) {
  const cache = await caches.open(APP_CACHE);
  const hit = await cache.match(key, { ignoreSearch: true });
  const fresh = fetch(req).then((res) => { if (res.ok) cache.put(key, res.clone()); return res; });
  if (hit) { fresh.catch(() => {}); return hit; }
  return fresh;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.href.startsWith('https://www.gstatic.com/firebasejs/')) { e.respondWith(cacheFirst(req)); return; }
  if (url.origin !== self.location.origin) return; // Firestore, Auth, Apps Script: selalu ke jaringan
  if (url.pathname.endsWith('/version.json')) return; // cek pembaruan selalu ke jaringan
  // Navigasi (rute hash) selalu ke index.html.
  const key = req.mode === 'navigate' ? new URL('index.html', self.registration.scope).href : url.origin + url.pathname;
  e.respondWith(staleWhileRevalidate(req, key));
});

// Notifikasi push dari Apps Script (pesan data FCM). Selalu ditampilkan: iOS mencabut izin push
// bila pesan masuk tanpa notifikasi.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data?.json()?.data || {}; } catch { /* isi tidak terbaca: tampilkan notifikasi umum */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Lapor Jejak', {
    body: d.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: d.url || '#/' },
  }));
});

// Ketuk notifikasi: buka halaman tujuan (di jendela aplikasi yang sudah terbuka bila ada).
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '#/', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (list) => {
    const c = list[0];
    if (!c) return clients.openWindow(url);
    await c.focus();
    return c.navigate(url).catch(() => clients.openWindow(url));
  }));
});
