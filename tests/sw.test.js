import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const src = readFileSync(new URL('sw.js', root), 'utf8');
const ctx = { self: { addEventListener() {} }, URL };
const [FILES, FIREBASE] = JSON.parse(vm.runInNewContext(`${src}\n;JSON.stringify([FILES, FIREBASE_FILES])`, ctx));

const walk = (dir) => readdirSync(new URL(dir, root)).flatMap((f) => {
  const p = `${dir}/${f}`;
  return statSync(new URL(p, root)).isDirectory() ? walk(p) : [p];
});

test('precache lists every app file the browser loads (js, css, fonts, icons)', () => {
  const needed = [...walk('js'), ...walk('fonts'), ...walk('icons'), 'css/app.css', 'index.html', 'manifest.json', './'];
  const missing = needed.filter((f) => !FILES.includes(f));
  assert.deepEqual(missing, []);
});

test('precache lists only files that exist', () => {
  assert.deepEqual(FILES.filter((f) => f !== './' && !existsSync(new URL(f, root))), []);
});

test('firebase modules precached at the same pinned version as js/config.js', () => {
  const version = readFileSync(new URL('js/config.js', root), 'utf8').match(/FIREBASE_VERSION = '([\d.]+)'/)[1];
  assert.deepEqual(FIREBASE, ['app', 'auth', 'firestore'].map((m) => `https://www.gstatic.com/firebasejs/${version}/firebase-${m}.js`));
});

test('app version is the same in js/version.js, version.json and the sw cache name', () => {
  const app = readFileSync(new URL('js/version.js', root), 'utf8').match(/APP_VERSION = '([^']+)'/)[1];
  const json = JSON.parse(readFileSync(new URL('version.json', root), 'utf8')).version;
  const sw = src.match(/CACHE_VERSION = '([^']+)'/)[1];
  assert.equal(json, app);
  assert.equal(sw, app);
});

test('version.json is never served from the cache', () => {
  assert.ok(!FILES.includes('version.json'));
  assert.match(src, /version\.json/, 'fetch handler skips version.json');
});

// Notifikasi push dari Apps Script (pesan data FCM): service worker yang menampilkannya.
function swEvents() {
  const on = {}, shown = [], opened = [];
  const client = { url: 'https://x.test/laporan/#/', focus: async () => client, navigate: async (u) => { opened.push(['navigate', u]); return client; } };
  const ctx = {
    URL, clients: { matchAll: async () => (ctx.windows ? [client] : []), openWindow: async (u) => { opened.push(['open', u]); } },
    self: { addEventListener: (t, fn) => { on[t] = fn; }, registration: { scope: 'https://x.test/laporan/', showNotification: async (title, o) => { shown.push([title, o]); } } },
  };
  vm.runInNewContext(src, ctx);
  const fire = async (type, ev) => { let p; on[type]({ ...ev, waitUntil: (x) => { p = x; } }); await p; };
  return { ctx, fire, shown, opened };
}

test('push: FCM data message becomes a notification that opens its page', async () => {
  const { ctx, fire, shown, opened } = swEvents();
  const data = { title: 'Petugas baru menunggu persetujuan', body: 'Andi mendaftar di Lapor Jejak.', url: '#/admin/persetujuan' };
  await fire('push', { data: { json: () => ({ data, from: '946692239761', fcmMessageId: 'm1' }) } });
  assert.equal(shown[0][0], data.title);
  assert.equal(shown[0][1].body, data.body);
  let closed = false;
  const notification = { data: shown[0][1].data, close: () => { closed = true; } };
  await fire('notificationclick', { notification });
  assert.ok(closed);
  assert.deepEqual(opened, [['open', 'https://x.test/laporan/#/admin/persetujuan']]);
  ctx.windows = true; // aplikasi sudah terbuka: jendela itu dipindah ke halaman tujuan
  await fire('notificationclick', { notification });
  assert.deepEqual(opened.at(-1), ['navigate', 'https://x.test/laporan/#/admin/persetujuan']);
});

test('push: unreadable payload still shows a notification', async () => {
  const { fire, shown } = swEvents();
  await fire('push', { data: { json: () => { throw new Error('bukan JSON'); } } });
  assert.equal(shown[0][0], 'Lapor Jejak');
});
