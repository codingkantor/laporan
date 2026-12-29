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
  const files = new Map(), folders = new Map();
  const folder = (name, parent = null) => {
    const f = {
      id: `fo${++seq}`, name, parent, children: [], files: [], desc: '',
      getId: () => f.id, getUrl: () => `https://drive.google.com/drive/folders/${f.id}`, getName: () => f.name, setName: (n) => { f.name = n; },
      getDescription: () => f.desc, setDescription: (d) => { f.desc = d; },
      getFiles: () => iter(f.files.filter((x) => !x.trashed)),
      moveTo: (to) => { f.parent.children = f.parent.children.filter((c) => c !== f); to.children.push(f); f.parent = to; },
      getFoldersByName: (n) => iter(f.children.filter((c) => c.name === n)),
      createFolder: (n) => { const c = folder(n, f); f.children.push(c); return c; },
      getFilesByName: (n) => iter(f.files.filter((x) => x.name === n && !x.trashed)),
      createFile: (blob) => {
        const file = { id: `fi${++seq}`, name: blob.name, bytes: blob.bytes, mime: blob.mime, parentF: f, trashed: false, desc: '',
          getId: () => file.id, getName: () => file.name, setName: (n) => { file.name = n; },
          getDescription: () => file.desc, setDescription: (d) => { file.desc = d; },
          getBlob: () => ({ getBytes: () => file.bytes, getContentType: () => file.mime }),
          getParents: () => iter([file.parentF]), setTrashed: (t) => { file.trashed = t; },
          moveTo: (to) => { file.parentF.files = file.parentF.files.filter((x) => x !== file); to.files.push(file); file.parentF = to; } };
        f.files.push(file); files.set(file.id, file); return file;
      },
      getParents: () => iter(f.parent ? [f.parent] : []),
    };
    folders.set(f.id, f);
    return f;
  };
  const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
  const root = folder('Lapor Jejak');
  return { root, files, folders, folder };
}

// ── Firestore palsu (format REST) ─────────────────────────────────────
const fsDoc = (obj) => ({ fields: Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, toV(v)])) });
const toV = (v) => Array.isArray(v) ? { arrayValue: { values: v.map(toV) } }
  : v === null ? { nullValue: null }
    : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toV(x)])) } }
      : { stringValue: String(v) };

function makeEnv({ users = {}, reports = {}, admins = [], tokens = {}, web = {}, fcm = {} } = {}) {
  const drive = makeDrive();
  const fetches = [];
  const pushes = []; // pesan FCM terkirim: { token, data, auth, quota }
  const props = new Map(Object.entries({ FIREBASE_API_KEY: 'k', FIREBASE_PROJECT_ID: 'p' }));
  const cache = new Map();
  const response = (code, body) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(body) });
  const ctx = {
    console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k === 'ROOT_FOLDER_ID' ? drive.root.id : props.get(k) ?? null), setProperty: (k, v) => { props.set(k, String(v)); } }) },
    ScriptApp: { getOAuthToken: () => 'office-oauth' },
    UrlFetchApp: {
      fetch: (url, opts) => {
        fetches.push(url);
        if (url in web) { // halaman/gambar publik: { code, type, body }
          assert.equal(opts?.headers?.Authorization, undefined, 'link publik diambil tanpa token');
          const w = web[url], bytes = [...Buffer.from(w.body)];
          return { getResponseCode: () => w.code ?? 200, getContentText: () => w.body,
            getBlob: () => ({ getBytes: () => bytes, getContentType: () => w.type }) };
        }
        if (url.startsWith('https://fcm.googleapis.com/')) {
          assert.equal(url, 'https://fcm.googleapis.com/v1/projects/p/messages:send');
          const { message } = JSON.parse(opts.payload);
          pushes.push({ token: message.token, data: message.data, auth: opts.headers.Authorization, quota: opts.headers['x-goog-user-project'] });
          return response(fcm[message.token] ?? 200, {});
        }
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
      getFolderById: (id) => { const f = drive.folders.get(id); if (!f) throw new Error('not found'); return f; },
      getFileById: (id) => { const f = drive.files.get(id); if (!f) throw new Error('not found'); return f; },
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      formatDate: () => '2026-12-23',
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
  return { call, drive, fetches, pushes, props };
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

const FOTO = { folderName: 'Melsi - Translok - SKP - 16 Des 2026', tanggal: '2026-12-16' };
const path = (f) => { const out = []; for (let x = f; x.parent; x = x.parent) out.unshift(x.name); return out.join('/'); };

test('uploadPhoto: Foto/<tahun>/<bulan>/<nama laporan>, one tagged folder per report, retry does not duplicate', () => {
  const { call, drive } = makeEnv(base);
  const a = call({ action: 'uploadPhoto', idToken: 't1', reportId: 'r1', photoId: 'p1', base64: B64, ...FOTO });
  const b = call({ action: 'uploadPhoto', idToken: 't1', reportId: 'r1', photoId: 'p2', base64: B64, ...FOTO, folderName: 'nama lain' });
  const again = call({ action: 'uploadPhoto', idToken: 't1', reportId: 'r1', photoId: 'p1', base64: B64, ...FOTO, retry: true });
  assert.equal(a.ok, true);
  assert.equal(again.driveFileId, a.driveFileId);
  const f = drive.files.get(a.driveFileId);
  assert.equal(f.name, 'p1.jpg');
  assert.equal(path(f.parentF), 'Foto/2026/12 - Desember/Melsi - Translok - SKP - 16 Des 2026');
  assert.equal(f.parentF.desc, 'lj:r1');
  assert.equal(drive.files.get(b.driveFileId).parentF, f.parentF, 'same folder for the whole report');
  assert.deepEqual([a.folderId, b.folderId], [f.parentF.id, f.parentF.id]);
});

test('uploadPhoto: a report started before the update keeps using its old Foto/<uid>/<reportId> folder', () => {
  const { call, drive } = makeEnv(base);
  const old = drive.root.createFolder('Foto').createFolder('u1').createFolder('r1');
  const a = call({ action: 'uploadPhoto', idToken: 't1', reportId: 'r1', photoId: 'p1', base64: B64, ...FOTO });
  assert.equal(drive.files.get(a.driveFileId).parentF, old);
  assert.equal(old.desc, 'lj:r1');
});

test('uploadPdf names the photo folder like the PDF, moves it to the month, renames photos in PDF order', () => {
  const env = makeEnv(base);
  const p1 = env.call({ action: 'uploadPhoto', idToken: 't1', reportId: 'r1', photoId: 'p1', base64: B64, ...FOTO, folderName: 'Draft' }).driveFileId;
  const p2 = env.call({ action: 'uploadPhoto', idToken: 't1', reportId: 'r1', photoId: 'p2', base64: B64, ...FOTO, folderName: 'Draft' }).driveFileId;
  env.call({ action: 'uploadPdf', idToken: 't1', reportId: 'r1', fileName: 'Melsi - Translok - SKP - 07 Sep 2026.pdf', tanggalMulai: '2026-09-07', base64: B64,
    folderName: 'Melsi - Translok - SKP - 07 Sep 2026', photos: [{ id: p2, name: '01 - Sampai di Desa Leksula' }, { id: p1, name: '02 - Kegiatan / Pendataan' }] });
  const a = env.drive.files.get(p1), b = env.drive.files.get(p2);
  assert.equal(path(a.parentF), 'Foto/2026/09 - September/Melsi - Translok - SKP - 07 Sep 2026');
  assert.deepEqual([b.name, a.name], ['01 - Sampai di Desa Leksula.jpg', '02 - Kegiatan  Pendataan.jpg']);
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

test('identity, approval and report owner are cached: a second photo needs no Firestore read', () => {
  const { call, fetches } = makeEnv(base);
  call({ action: 'uploadPhoto', idToken: 't1', reportId: 'r1', photoId: 'p1', base64: B64, ...FOTO });
  const first = fetches.length;
  call({ action: 'uploadPhoto', idToken: 't1', reportId: 'r1', photoId: 'p2', base64: B64, ...FOTO });
  assert.ok(first >= 3, `first request: ${first}`);
  assert.equal(fetches.length - first, 0, 'second request: no fetch');
  assert.equal(call({ action: 'ocr', idToken: 't2', base64: B64 }).code, 'NOT_APPROVED', 'pending user still rejected');
});

test('PDF with the signature: only the owner or an admin may download it', () => {
  const reports = { r1: { userId: 'u1', fotoSections: [], pdfFileId: null } };
  const env = makeEnv({ ...base, reports });
  const pdf = env.call({ action: 'uploadPdf', idToken: 't1', reportId: 'r1', fileName: 'A.pdf', tanggalMulai: '2026-09-07', base64: B64 }).driveFileId;
  reports.r1.pdfFileId = pdf;
  assert.equal(env.call({ action: 'getFile', idToken: 't1', reportId: 'r1', driveFileId: pdf }).base64, B64);
  assert.equal(env.call({ action: 'getFile', idToken: 'ta', reportId: 'r1', driveFileId: pdf }).base64, B64);
  assert.equal(env.call({ action: 'getFile', idToken: 't3', reportId: 'r1', driveFileId: pdf }).code, 'FORBIDDEN');
});

test("pdfFileId pointing at another officer's PDF: cannot read, overwrite or trash it", () => {
  const reports = { r1: { userId: 'u1', fotoSections: [], pdfFileId: null }, r3: { userId: 'u3', fotoSections: [], pdfFileId: null } };
  const { call, drive } = makeEnv({ ...base, reports });
  const victim = call({ action: 'uploadPdf', idToken: 't3', reportId: 'r3', fileName: 'B.pdf', tanggalMulai: '2026-09-07', base64: B64 }).driveFileId;
  reports.r3.pdfFileId = victim;
  reports.r1.pdfFileId = victim; // ditulis sendiri oleh pemilik r1 lewat SDK
  assert.equal(call({ action: 'getFile', idToken: 't1', reportId: 'r1', driveFileId: victim }).code, 'FORBIDDEN');
  const up = call({ action: 'uploadPdf', idToken: 't1', reportId: 'r1', fileName: 'x.pdf', tanggalMulai: '2026-09-07', base64: Buffer.from('serangan').toString('base64'), driveFileId: victim });
  assert.notEqual(up.driveFileId, victim);
  call({ action: 'deleteFiles', idToken: 't1', reportId: 'r1', driveFileIds: [victim] });
  const f = drive.files.get(victim);
  assert.deepEqual([f.name, f.trashed, Buffer.from(f.bytes).toString()], ['B.pdf', false, 'jpegbytes']);
});

test('old untagged PDF: deleting the report skips it instead of failing; only an admin can read it', () => {
  const reports = { r1: { userId: 'u1', fotoSections: [], pdfFileId: null } };
  const { call, drive } = makeEnv({ ...base, reports });
  const old = drive.root.createFolder('PDF').createFolder('2026').createFolder('09 - September')
    .createFile({ name: 'lama.pdf', bytes: [1], mime: 'application/pdf' });
  reports.r1.pdfFileId = old.id;
  assert.equal(call({ action: 'deleteFiles', idToken: 't1', reportId: 'r1', driveFileIds: [old.id] }).ok, true);
  assert.equal(old.trashed, false);
  assert.equal(call({ action: 'getFile', idToken: 't1', reportId: 'r1', driveFileId: old.id }).code, 'FORBIDDEN');
  assert.equal(call({ action: 'getFile', idToken: 'ta', reportId: 'r1', driveFileId: old.id }).ok, true);
});

// ── fetchImage: gambar dari link Google Drive / Google Photos ────────────
const DRIVE_ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345';
const DRIVE_DL = `https://drive.google.com/uc?export=download&id=${DRIVE_ID}`;

test('fetchImage: Drive share link is downloaded as a public file (no office-account access)', () => {
  const web = { [DRIVE_DL]: { type: 'image/jpeg', body: 'jpegbytes' } };
  const { call, fetches } = makeEnv({ ...base, web });
  for (const url of [`https://drive.google.com/file/d/${DRIVE_ID}/view?usp=sharing`, `https://drive.google.com/open?id=${DRIVE_ID}`]) {
    const out = call({ action: 'fetchImage', idToken: 't1', url });
    assert.deepEqual([out.ok, out.mimeType, Buffer.from(out.base64, 'base64').toString()], [true, 'image/jpeg', 'jpegbytes']);
  }
  assert.equal(fetches.filter((u) => u === DRIVE_DL).length, 2);
});

test('fetchImage: Drive file not shared with "anyone with the link" is refused with a hint', () => {
  const web = { [DRIVE_DL]: { type: 'text/html; charset=utf-8', body: '<html>Sign in</html>' } };
  const { call } = makeEnv({ ...base, web });
  const out = call({ action: 'fetchImage', idToken: 't1', url: `https://drive.google.com/file/d/${DRIVE_ID}/view` });
  assert.equal(out.code, 'LINK_DENIED');
  assert.match(out.message, /Siapa saja yang memiliki link/);
});

test('fetchImage: Google Photos share link takes the full-size og:image', () => {
  const share = 'https://photos.app.goo.gl/AbCd1234';
  const img = 'https://lh3.googleusercontent.com/pw/AP1GczXyZ';
  const web = {
    [share]: { type: 'text/html', body: `<head><meta property="og:image" content="${img}=w600-h315-p-k" /></head>` },
    [`${img}=w2048-h2048`]: { type: 'image/jpeg', body: 'fotobytes' },
  };
  const { call } = makeEnv({ ...base, web });
  const out = call({ action: 'fetchImage', idToken: 't1', url: share });
  assert.equal(Buffer.from(out.base64, 'base64').toString(), 'fotobytes');
  const none = makeEnv({ ...base, web: { [share]: { type: 'text/html', body: '<head></head>' } } });
  assert.equal(none.call({ action: 'fetchImage', idToken: 't1', url: share }).code, 'LINK_DENIED');
});

test('fetchImage: other hosts, http and look-alike domains are refused without fetching', () => {
  const { call, fetches } = makeEnv(base);
  for (const url of ['https://example.com/a.jpg', `http://drive.google.com/file/d/${DRIVE_ID}/view`,
    `https://drive.google.com.evil.test/file/d/${DRIVE_ID}/view`, 'https://photos.app.goo.gl.evil.test/x', 'https://wa.me/123', '']) {
    assert.equal(call({ action: 'fetchImage', idToken: 't1', url }).code, 'BAD_REQUEST', url);
  }
  assert.equal(fetches.filter((u) => !u.includes('accounts:lookup') && !u.includes('/documents/')).length, 0);
});

test('fetchImage: pending user is rejected; file over 15 MB is refused', () => {
  const big = { [DRIVE_DL]: { type: 'image/jpeg', body: 'x'.repeat(15 * 1024 * 1024 + 1) } };
  const { call } = makeEnv({ ...base, web: big });
  const url = `https://drive.google.com/file/d/${DRIVE_ID}/view`;
  assert.equal(call({ action: 'fetchImage', idToken: 't2', url }).code, 'NOT_APPROVED');
  assert.match(call({ action: 'fetchImage', idToken: 't1', url }).message, /terlalu besar/);
});

test('fetchImage: "copy image address" links (lh3) work, without office-account access', () => {
  const direct = 'https://lh3.googleusercontent.com/pw/AP1GczXyZ=w1920-h1119';
  const web = { [DRIVE_DL]: { type: 'image/jpeg', body: 'jpegbytes' }, [direct]: { type: 'image/jpeg', body: 'fotobytes' } };
  const { call } = makeEnv({ ...base, web });
  const body = (url) => Buffer.from(call({ action: 'fetchImage', idToken: 't1', url }).base64 || '', 'base64').toString();
  assert.equal(body(`https://lh3.google.com/u/0/d/${DRIVE_ID}=w1920-h1119-iv1?auditContext=forDisplay`), 'jpegbytes');
  assert.equal(body(`https://lh3.googleusercontent.com/d/${DRIVE_ID}=w1000`), 'jpegbytes');
  assert.equal(body(direct), 'fotobytes');
  assert.equal(call({ action: 'fetchImage', idToken: 't1', url: 'https://lh3.googleusercontent.com.evil.test/pw/x' }).code, 'BAD_REQUEST');
});

// ── listFolder: daftar foto di folder Drive publik ───────────────────────
const FOLDER = '1WxYzAbCdEfGhIjKlMnOpQrStUvWx_-01';
const FOLDER_PAGE = `https://drive.google.com/embeddedfolderview?id=${FOLDER}`;
const THUMB = 'https://lh3.googleusercontent.com/drive-storage/Abc=s190';
const entry = (id, type, name, key = '') => `<div class="flip-entry" id="entry-${id}" tabindex="0" role="link"><div class="flip-entry-info"><a href="https://drive.google.com/file/d/${id}/view?usp=drive_web${key}" target="_blank"><div class="flip-entry-thumb"><img src="${THUMB}" alt=""/></div><div class="flip-entry-list-icon"><img src="https://drive-thirdparty.googleusercontent.com/16/type/${type}" alt=""/></div><div class="flip-entry-title">${name}</div></a></div></div>`;
const ID = (n) => `1Foto${n}`.padEnd(33, 'x');

test('listFolder: only photos are listed, and each url works with fetchImage', () => {
  const web = {
    [FOLDER_PAGE]: { type: 'text/html', body: `<html>${entry(ID(1), 'image/jpeg', 'Sawah &amp; Kebun.jpg')}${entry(ID(2), 'application/pdf', 'Surat.pdf')}${entry(ID(3), 'image/png', 'b.png', '&amp;resourcekey=0-kunci')}</html>` },
    [`https://drive.google.com/uc?export=download&id=${ID(3)}&resourcekey=0-kunci`]: { type: 'image/png', body: 'png' },
  };
  const { call } = makeEnv({ ...base, web });
  for (const path of ['drive/folders/', 'drive/u/0/folders/', 'drive/mobile/folders/']) {
    const out = call({ action: 'listFolder', idToken: 't1', url: `https://drive.google.com/${path}${FOLDER}?usp=sharing` });
    assert.equal(out.ok, true, path);
    assert.deepEqual(JSON.parse(JSON.stringify(out.photos)), [
      { name: 'Sawah & Kebun.jpg', thumb: THUMB, url: `https://drive.google.com/file/d/${ID(1)}/view?usp=drive_web` },
      { name: 'b.png', thumb: THUMB, url: `https://drive.google.com/file/d/${ID(3)}/view?usp=drive_web&resourcekey=0-kunci` },
    ]);
    assert.equal(call({ action: 'fetchImage', idToken: 't1', url: out.photos[1].url }).ok, true);
  }
});

test('listFolder: private or photo-less folder, foreign link and pending user are refused', () => {
  const url = `https://drive.google.com/drive/folders/${FOLDER}`;
  for (const page of [{ code: 404, type: 'text/html', body: '' }, { type: 'text/html', body: '<html>Sign in</html>' }]) {
    const out = makeEnv({ ...base, web: { [FOLDER_PAGE]: page } }).call({ action: 'listFolder', idToken: 't1', url });
    assert.equal(out.code, 'LINK_DENIED');
    assert.match(out.message, /Siapa saja yang memiliki link/);
  }
  const { call } = makeEnv(base);
  assert.equal(call({ action: 'listFolder', idToken: 't1', url: `https://drive.google.com.evil.test/drive/folders/${FOLDER}` }).code, 'BAD_REQUEST');
  assert.equal(call({ action: 'listFolder', idToken: 't2', url }).code, 'NOT_APPROVED');
});

test('pdfFolderUrl: only admins get the address of the one PDF folder', () => {
  const { call, drive } = makeEnv(base);
  assert.equal(call({ action: 'pdfFolderUrl', idToken: 't1' }).code, 'FORBIDDEN');
  assert.equal(call({ action: 'pdfFolderUrl', idToken: 't2' }).code, 'NOT_APPROVED');
  const { url } = call({ action: 'pdfFolderUrl', idToken: 'ta' });
  assert.equal(call({ action: 'pdfFolderUrl', idToken: 'ta' }).url, url);
  assert.deepEqual(drive.root.children.map((f) => [f.name, f.getUrl()]), [['PDF', url]]);
});

// ── Notifikasi push admin: petugas baru menunggu persetujuan ───────────
const TOK = (n) => `tok-${n}-${'x'.repeat(30)}`;

test('savePushToken: only admins can register a device', () => {
  const { call, props } = makeEnv(base);
  assert.equal(call({ action: 'savePushToken', idToken: 't1', token: TOK('u1') }).code, 'FORBIDDEN');
  assert.equal(call({ action: 'savePushToken', idToken: 'ta', token: 'pendek' }).code, 'BAD_REQUEST');
  assert.equal(call({ action: 'savePushToken', idToken: 'ta', token: TOK('adm') }).ok, true);
  assert.deepEqual(JSON.parse(props.get('PUSH_TOKENS')), { [TOK('adm')]: 'adm' });
});

test('notifyPending: pending user notifies current admins once, with office OAuth on the Firebase project', () => {
  const env = { ...base, users: { ...base.users, u2: { status: 'menunggu', fullName: 'Andi Lestaluhu' } } };
  const { call, props, pushes } = makeEnv(env);
  call({ action: 'savePushToken', idToken: 'ta', token: TOK('adm') });
  props.set('PUSH_TOKENS', JSON.stringify({ ...JSON.parse(props.get('PUSH_TOKENS')), [TOK('old')]: 'bekasAdmin' }));
  assert.equal(call({ action: 'notifyPending', idToken: 't2' }).sent, 1);
  assert.deepEqual(pushes, [{ token: TOK('adm'), auth: 'Bearer office-oauth', quota: 'p',
    data: { title: 'Petugas baru menunggu persetujuan', body: 'Andi Lestaluhu mendaftar di Lapor Jejak.', url: '#/admin/persetujuan' } }]);
  assert.equal(call({ action: 'notifyPending', idToken: 't2' }).sent, 0); // sekali per akun
  assert.equal(pushes.length, 1);
});

test('notifyPending: approved users send nothing; other actions still need approval', () => {
  const { call, pushes } = makeEnv(base);
  call({ action: 'savePushToken', idToken: 'ta', token: TOK('adm') });
  assert.equal(call({ action: 'notifyPending', idToken: 't1' }).sent, 0);
  assert.equal(call({ action: 'notifyPending', idToken: 'bad' }).code, 'UNAUTHENTICATED');
  assert.equal(call({ action: 'savePushToken', idToken: 't2', token: TOK('u2') }).code, 'NOT_APPROVED');
  assert.equal(pushes.length, 0);
});

test('notifyPending: device tokens FCM reports as gone are removed', () => {
  const { call, props } = makeEnv({ ...base, fcm: { [TOK('mati')]: 404 } });
  call({ action: 'savePushToken', idToken: 'ta', token: TOK('adm') });
  call({ action: 'savePushToken', idToken: 'ta', token: TOK('mati') });
  assert.equal(call({ action: 'notifyPending', idToken: 't2' }).sent, 1);
  assert.deepEqual(Object.keys(JSON.parse(props.get('PUSH_TOKENS'))), [TOK('adm')]);
});
