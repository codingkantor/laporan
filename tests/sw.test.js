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
