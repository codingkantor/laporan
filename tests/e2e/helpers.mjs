// Helper uji E2E: browser Edge/Chrome terpasang + Firebase Emulator.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { serve } from './server.mjs';

export const PROJECT = 'demo-lapor-jejak';
const FS = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`;
const OWNER = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

const BROWSERS = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'];

export async function setup() {
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  const server = await serve(5050);
  const browser = await chromium.launch({ executablePath: BROWSERS.find(existsSync), headless: true });
  return { server, browser, close: async () => { await browser.close(); server.close(); } };
}

// Service worker diblokir kecuali diminta: page.route (Apps Script palsu) tidak melihat permintaan lewat SW.
export async function newPage(browser, { serviceWorkers = 'block', viewport = { width: 400, height: 860 } } = {}) {
  const ctx = await browser.newContext({ viewport, serviceWorkers });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('[pageerror]', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error('[console]', m.text()); });
  await page.goto('http://127.0.0.1:5050/?emulator#/');
  return { ctx, page };
}

export const signIn = (page, email, sub) => page.evaluate(([e, s]) => window.__e2eSignIn(e, s), [email, sub]);

// Tulis dokumen Firestore tanpa aturan keamanan (akses "owner" emulator).
const toValue = (v) => v === null ? { nullValue: null }
  : v instanceof Date ? { timestampValue: v.toISOString() }
  : Array.isArray(v) ? { arrayValue: { values: v.map(toValue) } }
  : typeof v === 'boolean' ? { booleanValue: v }
    : typeof v === 'number' ? { integerValue: String(v) }
      : v && typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } }
        : { stringValue: String(v) };

export async function ownerSet(path, data) {
  const res = await fetch(`${FS}/${path}`, { method: 'PATCH', headers: OWNER,
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toValue(v)])) }) });
  if (!res.ok) throw new Error(`ownerSet ${path}: ${res.status} ${await res.text()}`);
}

export async function ownerGet(path) {
  const res = await fetch(`${FS}/${path}`, { headers: OWNER });
  return res.ok ? res.json() : null;
}

// Tunggu sampai dokumen ada di server (tulisan klien sampai setelah cache lokal diperbarui).
export async function waitDoc(path, ok = () => true, ms = 10000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) {
    const d = await ownerGet(path);
    if (d && ok(d)) return d;
  }
  throw new Error(`waitDoc timeout: ${path}`);
}

export async function drawSignature(page) {
  const box = await page.locator('[data-sig]').boundingBox();
  await page.mouse.move(box.x + 30, box.y + 100);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(box.x + 30 + i * 20, box.y + 100 + (i % 2 ? -30 : 30));
  await page.mouse.up();
}

// Apps Script palsu: config.js disajikan dengan GATEWAY_URL https, dan permintaan ke sana dijawab handler(body).
export async function fakeGateway(page, handler) {
  const { readFile } = await import('node:fs/promises');
  const config = (await readFile(new URL('../../js/config.js', import.meta.url), 'utf8'))
    .replace(/GATEWAY_URL = '[^']*'/, "GATEWAY_URL = 'https://gateway.test/exec'");
  await page.route('**/js/config.js', (r) => r.fulfill({ body: config, contentType: 'text/javascript' }));
  await page.route('https://gateway.test/**', async (r) => {
    const out = await handler(JSON.parse(r.request().postData()));
    r.fulfill({ body: JSON.stringify({ ok: true, ...out }), contentType: 'application/json' });
  });
  await page.reload();
}
