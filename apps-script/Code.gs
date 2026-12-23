/**
 * Lapor Jejak — gateway Drive kantor.
 * Deploy: Web app, Execute as: Me (akun kantor), Who has access: Anyone.
 * Script Properties: FIREBASE_API_KEY, FIREBASE_PROJECT_ID, ROOT_FOLDER_ID (folder "Lapor Jejak" di Drive kantor).
 * Advanced service: Drive API v3 (identifier "Drive").
 *
 * Setiap permintaan POST membawa idToken Firebase. Identitas diverifikasi lewat Identity Toolkit,
 * lalu dokumen Firestore dibaca dengan token pengguna itu sendiri sehingga Security Rules tetap berlaku.
 */

var BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function prop(k) { return PropertiesService.getScriptProperties().getProperty(k); }

function fail(code, message) { var e = new Error(message || code); e.code = code; throw e; }

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() { return json({ ok: true, service: 'lapor-jejak' }); }

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var handler = ACTIONS[body.action];
    if (!handler) fail('BAD_REQUEST', 'Aksi tidak dikenal');
    var ctx = checkCaller(body.idToken);
    var out = handler(body, ctx);
    out.ok = true;
    return json(out);
  } catch (err) {
    var code = err.code || 'INTERNAL';
    if (code === 'INTERNAL') console.error(err && err.stack || err);
    return json({ ok: false, code: code, message: String(err.message || err) });
  }
}

// ── Identitas & akses ────────────────────────────────────────────────
function verify(idToken) {
  if (!idToken) fail('UNAUTHENTICATED', 'Token tidak ada');
  var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + prop('FIREBASE_API_KEY'), {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: idToken }), muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) fail('UNAUTHENTICATED', 'Token tidak valid atau kedaluwarsa');
  var users = JSON.parse(res.getContentText()).users;
  if (!users || !users.length) fail('UNAUTHENTICATED', 'Pengguna tidak ditemukan');
  return users[0].localId;
}

// Identitas + status disetujui disimpan 10 menit per token: tiap permintaan cukup 1 panggilan (baca laporan),
// bukan 4. Akun yang dinonaktifkan admin paling lambat 10 menit kemudian tertolak.
function checkCaller(idToken) {
  if (!idToken) fail('UNAUTHENTICATED', 'Token tidak ada');
  var cache = CacheService.getScriptCache();
  var key = 'c:' + Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken)
    .map(function (x) { return ('0' + (x & 255).toString(16)).slice(-2); }).join('');
  var hit = cache.get(key);
  if (hit) { var c = JSON.parse(hit); return { uid: c.uid, admin: c.admin, token: idToken }; }
  var ctx = { uid: verify(idToken), token: idToken };
  requireApproved(ctx);
  cache.put(key, JSON.stringify({ uid: ctx.uid, admin: !!ctx.admin }), 600);
  return ctx;
}

function fsGet(path, token) {
  var url = 'https://firestore.googleapis.com/v1/projects/' + prop('FIREBASE_PROJECT_ID') + '/databases/(default)/documents/' + path;
  var res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  var code = res.getResponseCode();
  if (code === 404) return null;
  if (code === 403) fail('FORBIDDEN', 'Tidak punya akses');
  if (code !== 200) fail('INTERNAL', 'Firestore ' + code);
  return parseFields(JSON.parse(res.getContentText()).fields || {});
}

function parseValue(v) {
  if (v.arrayValue) return (v.arrayValue.values || []).map(parseValue);
  if (v.mapValue) return parseFields(v.mapValue.fields || {});
  if ('nullValue' in v) return null;
  if ('integerValue' in v) return Number(v.integerValue);
  var k = Object.keys(v)[0];
  return v[k];
}

function parseFields(f) {
  var o = {};
  Object.keys(f).forEach(function (k) { o[k] = parseValue(f[k]); });
  return o;
}

function isAdmin(ctx) {
  if (ctx.admin === undefined) {
    var cfg = fsGet('config/admins', ctx.token);
    ctx.admin = !!(cfg && (cfg.uids || []).indexOf(ctx.uid) >= 0);
  }
  return ctx.admin;
}

function requireApproved(ctx) {
  if (isAdmin(ctx)) return;
  var u = fsGet('users/' + ctx.uid, ctx.token);
  if (!u || u.status !== 'disetujui') fail('NOT_APPROVED', 'Akun belum disetujui admin');
}

function readReport(reportId, ctx) {
  if (!reportId || !/^[\w-]+$/.test(reportId)) fail('BAD_REQUEST', 'reportId tidak valid');
  var r = fsGet('reports/' + reportId, ctx.token);
  if (!r) fail('REPORT_NOT_SYNCED', 'Laporan belum tersinkron');
  r.id = reportId;
  return r;
}

function requireOwner(r, ctx) { if (r.userId !== ctx.uid) fail('FORBIDDEN', 'Bukan pemilik laporan'); }

// ID file Drive yang tercatat di laporan: peta driveFiles {photoId: fileId} dan pdfFileId.
function referencedIds(r) {
  var map = r.driveFiles || {};
  var ids = Object.keys(map).map(function (k) { return map[k]; });
  if (r.pdfFileId) ids.push(r.pdfFileId);
  return ids;
}

// driveFiles/pdfFileId ditulis oleh pemilik laporan sendiri, jadi tidak cukup sebagai bukti kepemilikan file.
// Setiap file yang dibaca/ditimpa/dihapus juga harus berada di folder laporan itu di bawah ROOT_FOLDER_ID.
function parentChain(file, n) {
  var out = [], cur = file;
  for (var i = 0; i < n; i++) {
    var p = cur.getParents();
    if (!p.hasNext()) break;
    cur = p.next();
    out.push(cur);
  }
  return out;
}

// Foto laporan: Lapor Jejak/Foto/<pemilik>/<reportId>/<file>.
function isReportPhoto(file, r) {
  var c = parentChain(file, 4);
  return c.length === 4 && c[0].getName() === r.id && c[1].getName() === r.userId
    && c[2].getName() === 'Foto' && c[3].getId() === prop('ROOT_FOLDER_ID');
}

// PDF laporan: pdfFileId yang tercatat, di Lapor Jejak/PDF/<tahun>/<bulan>/.
function isReportPdf(file, r) {
  var c = parentChain(file, 4);
  return file.getId() === r.pdfFileId && c.length === 4 && c[2].getName() === 'PDF' && c[3].getId() === prop('ROOT_FOLDER_ID');
}

function belongsToReport(file, r) { return isReportPhoto(file, r) || isReportPdf(file, r); }

// ── Folder ───────────────────────────────────────────────────────────
function root() {
  var f = DriveApp.getFolderById(prop('ROOT_FOLDER_ID'));
  if (!f) fail('INTERNAL', 'ROOT_FOLDER_ID salah');
  return f;
}

function folderPath(names) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var f = root();
    names.forEach(function (n) {
      var it = f.getFoldersByName(n);
      f = it.hasNext() ? it.next() : f.createFolder(n);
    });
    return f;
  } finally { lock.releaseLock(); }
}

function pdfFolder(tanggalMulai) {
  var m = /^(\d{4})-(\d{2})/.exec(tanggalMulai || '');
  if (!m) fail('BAD_REQUEST', 'tanggalMulai tidak valid');
  return folderPath(['PDF', m[1], m[2] + ' - ' + BULAN[Number(m[2]) - 1]]);
}

function cleanName(s) { return String(s || 'laporan.pdf').replace(/[\\/:*?"<>|]/g, '').slice(0, 200); }

function blobOf(base64, mime, name) {
  if (!base64) fail('BAD_REQUEST', 'Isi file kosong');
  return Utilities.newBlob(Utilities.base64Decode(base64), mime, name);
}

// ── Aksi ─────────────────────────────────────────────────────────────
var ACTIONS = {
  uploadPhoto: function (b, ctx) {
    if (!/^[\w-]+$/.test(b.photoId || '')) fail('BAD_REQUEST', 'photoId tidak valid');
    var r = readReport(b.reportId, ctx);
    requireOwner(r, ctx);
    var folder = folderPath(['Foto', ctx.uid, r.id]);
    var name = b.photoId + '.jpg';
    var existing = folder.getFilesByName(name); // percobaan ulang tidak menggandakan file
    if (existing.hasNext()) return { driveFileId: existing.next().getId() };
    return { driveFileId: folder.createFile(blobOf(b.base64, 'image/jpeg', name)).getId() };
  },

  uploadPdf: function (b, ctx) {
    var r = readReport(b.reportId, ctx);
    requireOwner(r, ctx);
    var name = cleanName(b.fileName);
    var folder = pdfFolder(b.tanggalMulai);
    var blob = blobOf(b.base64, 'application/pdf', name);
    if (b.driveFileId && b.driveFileId === r.pdfFileId) {
      var file = null;
      try { file = DriveApp.getFileById(b.driveFileId); } catch (e) { file = null; }
      if (file && isReportPdf(file, r)) {
        Drive.Files.update({ name: name }, b.driveFileId, blob);
        file.setName(name);
        file.moveTo(folder);
        return { driveFileId: b.driveFileId };
      }
    }
    return { driveFileId: folder.createFile(blob).getId() };
  },

  getFile: function (b, ctx) {
    var r = readReport(b.reportId, ctx); // aturan Firestore: pemilik, admin, atau petugas disetujui (baca saja)
    if (referencedIds(r).indexOf(b.driveFileId) < 0) fail('FORBIDDEN', 'File bukan bagian laporan ini');
    var file = DriveApp.getFileById(b.driveFileId);
    if (!belongsToReport(file, r)) fail('FORBIDDEN', 'File bukan bagian laporan ini');
    var blob = file.getBlob();
    return { base64: Utilities.base64Encode(blob.getBytes()), mimeType: blob.getContentType() };
  },

  deleteFiles: function (b, ctx) {
    var r = readReport(b.reportId, ctx);
    requireOwner(r, ctx);
    var trashed = 0;
    (b.driveFileIds || []).forEach(function (id) {
      var file;
      try { file = DriveApp.getFileById(id); } catch (e) { return; } // sudah tidak ada
      if (!belongsToReport(file, r)) fail('FORBIDDEN', 'File bukan milik laporan ini');
      file.setTrashed(true);
      trashed++;
    });
    return { trashed: trashed };
  },

  ocr: function (b) {
    var blob = blobOf(b.base64, 'image/jpeg', 'surat-tugas.jpg');
    var created = Drive.Files.create({ name: 'ocr-surat-tugas', mimeType: 'application/vnd.google-apps.document' }, blob, { ocrLanguage: 'id' });
    try {
      return { text: DocumentApp.openById(created.id).getBody().getText() };
    } finally {
      Drive.Files.remove(created.id);
    }
  },
};
