// Menguji apps-script/Code.gs di Node dengan tiruan layanan Apps Script.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import require_crypto from 'node:crypto';

const CODE = readFileSync('apps-script/Code.gs', 'utf8');

// ── Tiruan Drive sederhana ────────────────────────────────────────────
function makeDrive() {
  let seq = 0;
  const files = new Map();
  const folder = (name, parent = null) => {
    const f = {
      id: `fo${++seq}`, name, parent, children: [], files: [],
      getId: () => f.id, getName: () => f.name,
      getFoldersByName: (n) => iter(f.children.filter((c) => c.name === n)),
      createFolder: (n) => { const c = folder(n, f); f.children.push(c); return c; },
      getFilesByName: (n) => iter(f.files.filter((x) => x.name === n && !x.trashed)),
      createFile: (blob) => {
        const file = { id: `fi${++seq}`, name: blob.name, bytes: blob.bytes, mime: blob.mime, parentF: f, trashed: false,
          getId: () => file.id, getName: () => file.name, setName: (n) => { file.name = n; },
          getBlob: () => ({ getBytes: () => file.bytes, getContentType: () => file.mime }),
          getParents: () => iter([file.parentF]), setTrashed: (t) => { file.trashed = t; },
          moveTo: (to) => { file.parentF.files = file.parentF.files.filter((x) => x !== file); to.files.push(file); file.parentF = to; } };
        f.files.push(file); files.set(file.id, file); return file;
      },
      getParents: () => iter(f.parent ? [f.parent] : []),
    };
    return f;
  };
  const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
  const root = folder('Lapor Jejak');
  return { root, files, folder };
}

// ── Firestore palsu (format REST) ─────────────────────────────────────
const fsDoc = (obj) => ({ fields: Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, toV(v)])) });
const toV = (v) => Array.isArray(v) ? { arrayValue: { values: v.map(toV) } }
  : v === null ? { nullValue: null }
    : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toV(x)])) } }
      : { stringValue: String(v) };

function makeEnv({ users = {}, reports = {}, admins = [], tokens = {} } = {}) {
  const drive = makeDrive();
  const fetches = [];
  const cache = new Map();
  const response = (code, body) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(body) });
  const ctx = {
    console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => ({ FIREBASE_API_KEY: 'k', FIREBASE_PROJECT_ID: 'p', ROOT_FOLDER_ID: drive.root.id })[k] }) },
    UrlFetchApp: {
      fetch: (url, opts) => {
        fetches.push(url);
        if (url.includes('accounts:lookup')) {
          const uid = tokens[JSON.parse(opts.payload).idToken];
          return uid ? response(200, { users: [{ localId: uid }] }) : response(400, { error: { message: 'INVALID_ID_TOKEN' } });
        }
        const path = decodeURIComponent(url.split('/documents/')[1]);
        const caller = tokens[opts.headers.Authorization.replace('Bearer ', '')];
        const [col, id] = path.split('/');
        const src = col === 'users' ? users : col === 'reports' ? reports : { admins: { uids: admins } };
        const d = src[id];
        if (!d) return response(404, {});
        if (col === 'reports' && d.userId !== caller && !admins.includes(caller) && users[caller]?.status !== 'disetujui') return response(403, {});
        return response(200, fsDoc(d));
      },
    },
    DriveApp: {
      getFolderById: (id) => (id === drive.root.id ? drive.root : null),
      getFileById: (id) => { const f = drive.files.get(id); if (!f) throw new Error('not found'); return f; },
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      base64Decode: (s) => [...Buffer.from(s, 'base64')],
      base64Encode: (b) => Buffer.from(b).toString('base64'),
      newBlob: (bytes, mime, name) => ({ bytes, mime, name, getBytes: () => bytes }),
      computeDigest: (alg, s) => [...require_crypto.createHash('sha256').update(s).digest()].map((b) => (b > 127 ? b - 256 : b)),
    },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => { assert.ok(k.length <= 250); cache.set(k, v); } }) },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ setMimeType: () => ({ body: s }) }) },
    Drive: { Files: { create: () => ({ id: 'ocrdoc' }), remove: () => {}, update: (meta, id, blob) => { const f = drive.files.get(id); f.bytes = blob.bytes; } } },
    DocumentApp: { openById: () => ({ getBody: () => ({ getText: () => 'NOMOR : T-1/2/VS.3/2026' }) }) },
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx);
  const call = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).body);
  return { call, drive, fetches };
}

const B64 = Buffer.from('jpegbytes').toString('base64');
const base = {
  users: { u1: { status: 'disetujui' }, u2: { status: 'menunggu' }, u3: { status: 'disetujui' }, adm: { status: 'menunggu' } },
  reports: { r1: { userId: 'u1', fotoSections: [], pdfFileId: null } },
  admins: ['adm'],
  tokens: { t1: 'u1', t2: 'u2', t3: 'u3', ta: 'adm' },
};

test('rejects invalid token', () => {
  const { call } = makeEnv(base);
  assert.equal(call({ action: 'ocr', idToken: 'bad', base64: B64 }).code, 'UNAUTHENTICATED');
});

test('rejects user not approved', () => {
  const { call } = makeEnv(base);
  assert.equal(call({ action: 'ocr', idToken: 't2', base64: B64 }).code, 'NOT_APPROVED');
});

test('admin passes approval check', () => {
  const { call } = makeEnv(base);
  assert.equal(call({ action: 'ocr', idToken: 'ta', base64: B64 }).text, 'NOMOR : T-1/2/VS.3/2026');
});

test('unknown action is BAD_REQUEST', () => {
  const { call } = makeEnv(base);
  assert.equal(call({ action: 'hapusSemua', idToken: 't1' }).code, 'BAD_REQUEST');
});

test('uploadPhoto stores under Foto/<uid>/<reportId> and is idempotent', () => {
  const { call, drive } = makeEnv(base);
  const a = call({ action: 'uploadPhoto', idToken: 't1', reportId: 'r1', photoId: 'p1', base64: B64 });
  const b = call({ action: 'uploadPhoto', idToken: 't1', reportId: 'r1', photoId: 'p1', base64: B64 });
  assert.equal(a.ok, true);
  assert.equal(a.driveFileId, b.driveFileId);
  const f = drive.files.get(a.driveFileId);
  assert.equal(f.name, 'p1.jpg');
  assert.equal(f.parentF.name, 'r1');
  assert.equal(f.parentF.parent.name, 'u1');
  assert.equal(f.parentF.parent.parent.name, 'Foto');
});

test('uploadPhoto for report not yet synced', () => {
  const { call } = makeEnv(base);
  assert.equal(call({ action: 'uploadPhoto', idToken: 't1', reportId: 'baru', photoId: 'p1', base64: B64 }).code, 'REPORT_NOT_SYNCED');
});

test("uploadPhoto into someone else's report is forbidden", () => {
  const { call } = makeEnv(base);
  assert.equal(call({ action: 'uploadPhoto', idToken: 't3', reportId: 'r1', photoId: 'p1', base64: B64 }).code, 'FORBIDDEN');
});

test('uploadPdf creates in PDF/<tahun>/<bulan> then overwrites same file', () => {
  const { call, drive } = makeEnv(base);
  const a = call({ action: 'uploadPdf', idToken: 't1', reportId: 'r1', fileName: 'A.pdf', tanggalMulai: '2026-09-07', base64: B64 });
  const f = drive.files.get(a.driveFileId);
  assert.equal(f.parentF.name, '09 - September');
  assert.equal(f.parentF.parent.name, '2026');
  // ID yang tidak tercatat di laporan tidak boleh ditimpa → file baru.
  const stranger = call({ action: 'uploadPdf', idToken: 't1', reportId: 'r1', fileName: 'C.pdf', tanggalMulai: '2026-09-07', base64: B64, driveFileId: a.driveFileId });
  assert.notEqual(stranger.driveFileId, a.driveFileId);
  base.reports.r1.pdfFileId = a.driveFileId; // klien mencatat pdfFileId setelah upload pertama
  const b = call({ action: 'uploadPdf', idToken: 't1', reportId: 'r1', fileName: 'B.pdf', tanggalMulai: '2026-10-01', base64: B64, driveFileId: a.driveFileId });
  assert.equal(b.driveFileId, a.driveFileId);
  assert.equal(f.name, 'B.pdf');
  assert.equal(f.parentF.name, '10 - Oktober');
  base.reports.r1.pdfFileId = null;
});

test('getFile only for files referenced by the report; admin and approved petugas may read', () => {
  const env = makeEnv(base);
  const up = env.call({ action: 'uploadPhoto', idToken: 't1', reportId: 'r1', photoId: 'p1', base64: B64 });
  assert.equal(env.call({ action: 'getFile', idToken: 't1', reportId: 'r1', driveFileId: up.driveFileId }).code, 'FORBIDDEN');
  base.reports.r1.driveFiles = { p1: up.driveFileId };
  const got = env.call({ action: 'getFile', idToken: 't1', reportId: 'r1', driveFileId: up.driveFileId });
  assert.equal(got.base64, B64);
  assert.equal(env.call({ action: 'getFile', idToken: 'ta', reportId: 'r1', driveFileId: up.driveFileId }).base64, B64);
  // Petugas disetujui lain boleh membaca (laporan bisa disalin, P5); menulis tetap hanya pemilik.
  assert.equal(env.call({ action: 'getFile', idToken: 't3', reportId: 'r1', driveFileId: up.driveFileId }).base64, B64);
  delete base.reports.r1.driveFiles;
});

test('deleteFiles trashes own photos even after removal from report, not others', () => {
  const env = makeEnv(base);
  const up = env.call({ action: 'uploadPhoto', idToken: 't1', reportId: 'r1', photoId: 'p9', base64: B64 });
  assert.equal(env.call({ action: 'deleteFiles', idToken: 'ta', reportId: 'r1', driveFileIds: [up.driveFileId] }).code, 'FORBIDDEN');
  assert.equal(env.call({ action: 'deleteFiles', idToken: 't1', reportId: 'r1', driveFileIds: [up.driveFileId] }).ok, true);
  assert.equal(env.drive.files.get(up.driveFileId).trashed, true);
});

test('file IDs written into a report cannot reach Drive files outside that report\'s folders', () => {
  const reports = { r1: { userId: 'u1', fotoSections: [], pdfFileId: null }, r3: { userId: 'u3', fotoSections: [], pdfFileId: null } };
  const { call, drive } = makeEnv({ ...base, reports });
  const secret = drive.root.createFolder('Keuangan').createFile({ name: 'gaji.xlsx', bytes: [1, 2, 3], mime: 'x' });
  const other = call({ action: 'uploadPhoto', idToken: 't3', reportId: 'r3', photoId: 'q1', base64: B64 }).driveFileId;
  // Pemilik laporan bisa menulis driveFiles/pdfFileId sendiri lewat SDK, melewati editor.
  reports.r1.driveFiles = { p8: secret.id, p9: other };
  reports.r1.pdfFileId = secret.id;
  for (const id of [secret.id, other]) {
    assert.equal(call({ action: 'getFile', idToken: 't1', reportId: 'r1', driveFileId: id }).code, 'FORBIDDEN');
    assert.equal(call({ action: 'deleteFiles', idToken: 't1', reportId: 'r1', driveFileIds: [id] }).code, 'FORBIDDEN');
  }
  assert.equal(secret.trashed || drive.files.get(other).trashed, false);
  const up = call({ action: 'uploadPdf', idToken: 't1', reportId: 'r1', fileName: 'x.pdf', tanggalMulai: '2026-09-07', driveFileId: secret.id, base64: B64 });
  assert.notEqual(up.driveFileId, secret.id);
  assert.deepEqual([secret.bytes, secret.parentF.name], [[1, 2, 3], 'Keuangan']);
});

test('identity and approval are cached per token: a second request only reads the report', () => {
  const { call, fetches } = makeEnv(base);
  call({ action: 'uploadPhoto', idToken: 't1', reportId: 'r1', photoId: 'p1', base64: B64 });
  const first = fetches.length;
  call({ action: 'uploadPhoto', idToken: 't1', reportId: 'r1', photoId: 'p2', base64: B64 });
  assert.ok(first >= 3, `first request: ${first}`);
  assert.equal(fetches.length - first, 1, 'second request: only reports/r1');
  assert.equal(call({ action: 'ocr', idToken: 't2', base64: B64 }).code, 'NOT_APPROVED', 'pending user still rejected');
});
