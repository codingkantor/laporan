/**
 * Lapor Jejak — gateway Drive kantor.
 * Deploy: Web app, Execute as: Me (akun kantor), Who has access: Anyone.
 * Script Properties: FIREBASE_API_KEY, FIREBASE_PROJECT_ID, ROOT_FOLDER_ID (folder "Lapor Jejak" di Drive kantor).
 * PUSH_TOKENS ditulis otomatis (perangkat admin penerima notifikasi). Akun kantor harus Owner project Firebase
 * agar boleh mengirim notifikasi (scope firebase.messaging di appsscript.json).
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
    // notifyPending dipanggil petugas yang justru belum disetujui: cukup token valid.
    var ctx = body.action === 'notifyPending' ? { uid: verify(body.idToken), token: body.idToken } : checkCaller(body.idToken);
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
// Bukti kepemilikan: tanda "lj:<reportId>" di keterangan (description) folder foto dan file PDF. Tanda hanya
// ditulis gateway ini; petugas tidak punya akses langsung ke Drive kantor.
function tag(r) { return 'lj:' + r.id; }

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

// Foto laporan: di folder bertanda laporan itu, atau (sebelum v1.2.0) di Lapor Jejak/Foto/<pemilik>/<reportId>/.
function isReportPhoto(file, r) {
  var c = parentChain(file, 4);
  if (c.length && c[0].getDescription() === tag(r)) return true;
  return c.length === 4 && c[0].getName() === r.id && c[1].getName() === r.userId
    && c[2].getName() === 'Foto' && c[3].getId() === prop('ROOT_FOLDER_ID');
}

// PDF laporan: pdfFileId yang tercatat dan bertanda laporan itu.
function isReportPdf(file, r) { return file.getId() === r.pdfFileId && file.getDescription() === tag(r); }

// PDF dari sebelum v1.2.0 (tanpa tanda) di Lapor Jejak/PDF/<tahun>/<bulan>/: pemiliknya tidak bisa dipastikan.
function isOldPdf(file, r) {
  if (file.getId() !== r.pdfFileId || file.getDescription()) return false;
  var c = parentChain(file, 4);
  return c.length === 4 && c[2].getName() === 'PDF' && c[3].getId() === prop('ROOT_FOLDER_ID');
}

function belongsToReport(file, r) { return isReportPhoto(file, r) || isReportPdf(file, r); }

// ── Folder ───────────────────────────────────────────────────────────
function cache() { return CacheService.getScriptCache(); }

function root() { return DriveApp.getFolderById(prop('ROOT_FOLDER_ID')); }

function withLock(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

// Panggil di dalam withLock: dua permintaan bersamaan tidak membuat folder kembar.
function folderPath(names) {
  var f = root();
  names.forEach(function (n) {
    var it = f.getFoldersByName(n);
    f = it.hasNext() ? it.next() : f.createFolder(n);
  });
  return f;
}

function monthNames(tanggal) {
  var m = /^(\d{4})-(\d{2})/.exec(tanggal || '');
  if (!m) fail('BAD_REQUEST', 'Tanggal tidak valid');
  return [m[1], m[2] + ' - ' + BULAN[Number(m[2]) - 1]];
}

function pdfFolder(tanggalMulai) {
  return withLock(function () { return folderPath(['PDF'].concat(monthNames(tanggalMulai))); });
}

function cleanName(s) { return String(s || 'laporan.pdf').replace(/[\\/:*?"<>|]/g, '').slice(0, 200); }

function taggedFolder(id, r) {
  try {
    var f = DriveApp.getFolderById(id);
    return f.getDescription() === tag(r) ? f : null;
  } catch (e) { return null; }
}

function oldPhotoFolder(r) {
  var f = root(), names = ['Foto', r.userId, r.id];
  for (var i = 0; i < names.length; i++) {
    var it = f.getFoldersByName(names[i]);
    if (!it.hasNext()) return null;
    f = it.next();
  }
  return f;
}

// Folder foto laporan: Lapor Jejak/Foto/<tahun>/<bulan>/<nama laporan>/, satu per laporan, bertanda lj:<reportId>.
// ID-nya disimpan 6 jam agar foto berikutnya tidak perlu kunci dan pencarian folder.
// create: buat bila belum ada (unggah foto); tanpa create hanya dicari (merapikan saat PDF).
function photoFolder(r, b, create) {
  var key = 'f:' + r.id, id = cache().get(key);
  var f = (id && taggedFolder(id, r)) || (r.fotoFolderId && taggedFolder(r.fotoFolderId, r));
  if (!f) {
    f = withLock(function () {
      var again = cache().get(key);
      var g = (again && taggedFolder(again, r)) || oldPhotoFolder(r);
      if (!g && create) g = folderPath(['Foto'].concat(monthNames(b.tanggal))).createFolder(cleanName(b.folderName || r.id));
      if (g) g.setDescription(tag(r));
      return g;
    });
  }
  if (f) cache().put(key, f.getId(), 21600);
  return f;
}

// Saat PDF disimpan: folder foto dinamai seperti PDF, dipindah ke bulan tanggal tugas, foto dinamai sesuai urutan di PDF.
function tidyPhotos(r, b) {
  if (!b.folderName || !b.photos) return;
  var folder = photoFolder(r, null, false);
  if (!folder) return;
  var name = cleanName(b.folderName);
  if (folder.getName() !== name) folder.setName(name);
  var month = withLock(function () { return folderPath(['Foto'].concat(monthNames(b.tanggalMulai))); });
  var up = folder.getParents();
  if (!up.hasNext() || up.next().getId() !== month.getId()) folder.moveTo(month);
  var want = {};
  b.photos.forEach(function (p) { want[p.id] = cleanName(p.name) + '.jpg'; });
  var it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next(), n = want[f.getId()];
    if (n && f.getName() !== n) f.setName(n);
  }
}

function blobOf(base64, mime, name) {
  if (!base64) fail('BAD_REQUEST', 'Isi file kosong');
  return Utilities.newBlob(Utilities.base64Decode(base64), mime, name);
}

// Pemilik laporan untuk unggah foto, disimpan 6 jam (pemilik tidak pernah berubah): foto kedua dst. tanpa baca Firestore.
function reportForPhoto(reportId, ctx) {
  if (!reportId || !/^[\w-]+$/.test(reportId)) fail('BAD_REQUEST', 'reportId tidak valid');
  var key = 'r:' + reportId, hit = cache().get(key);
  if (hit) { var c = JSON.parse(hit); c.id = reportId; return c; }
  var r = readReport(reportId, ctx);
  cache().put(key, JSON.stringify({ userId: r.userId, fotoFolderId: r.fotoFolderId || null }), 21600);
  return r;
}

function today() { return Utilities.formatDate(new Date(), 'Asia/Jayapura', 'yyyy-MM-dd'); }

// ── Gambar dari link (Google Drive / Google Photos) ──────────────────
// Diambil tanpa token akun kantor, jadi hanya file yang dibagikan "Siapa saja yang memiliki link"
// yang bisa dibuka; file pribadi di Drive kantor tidak bisa dibaca lewat jalur ini.
var LINK_MAX = 15 * 1024 * 1024;
var LINK_HINT = 'Buka berbagi file itu, ubah akses menjadi "Siapa saja yang memiliki link", lalu coba lagi.';

function publicFetch(url) {
  return UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
}

function driveLinkUrl(url) {
  var m = url.match(/^https:\/\/(?:drive|docs)\.google\.com\/(?:file\/d\/([\w-]{20,})|(?:open|uc)\?(?:[^#]*&)?id=([\w-]{20,}))/);
  // "Salin alamat gambar" dari Drive: lh3.google.com/u/0/d/ID=w1920 perlu login, tetapi ID-nya bisa diunduh.
  if (!m) m = url.match(/^https:\/\/lh\d\.google(?:usercontent)?\.com\/(?:u\/\d+\/)?d\/([\w-]{20,})/);
  if (!m) return null;
  var key = url.match(/[?&]resourcekey=([\w-]+)/);
  return 'https://drive.google.com/uc?export=download&id=' + (m[1] || m[2]) + (key ? '&resourcekey=' + key[1] : '');
}

function unescapeHtml(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
}

// Isi folder publik dibaca dari halaman sematan Drive, juga tanpa token akun kantor. Hanya foto; subfolder dilewati.
// shortcut: bergantung pada bentuk halaman Google; bila berubah, ganti ke Drive API dengan API key.
function folderPhotos(url) {
  var m = url.match(/^https:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/|mobile\/)*folders\/([\w-]{20,})/);
  if (!m) fail('BAD_REQUEST', 'Link folder harus dari Google Drive');
  var key = url.match(/[?&]resourcekey=([\w-]+)/);
  var page = publicFetch('https://drive.google.com/embeddedfolderview?id=' + m[1] + (key ? '&resourcekey=' + key[1] : ''));
  var photos = page.getResponseCode() !== 200 ? [] : page.getContentText().split('class="flip-entry"').slice(1).map(function (s) {
    var href = s.match(/href="(https:\/\/drive\.google\.com\/file\/d\/[^"]+)"/);
    var thumb = s.match(/src="(https:\/\/lh\d\.googleusercontent\.com\/[^"]+)"/);
    var name = s.match(/class="flip-entry-title">([^<]*)</);
    if (!href || !/\/type\/image\//.test(s)) return null;
    return { name: name ? unescapeHtml(name[1]) : 'Foto', thumb: thumb ? unescapeHtml(thumb[1]) : '', url: unescapeHtml(href[1]) };
  }).filter(Boolean);
  if (!photos.length) fail('LINK_DENIED', 'Folder itu tidak berisi foto atau belum dibagikan. Buka berbagi folder itu, ubah akses menjadi "Siapa saja yang memiliki link", lalu coba lagi.');
  return photos;
}

function photosImageUrl(url) {
  if (/^https:\/\/lh\d\.googleusercontent\.com\//.test(url)) return url; // alamat gambar langsung
  if (!/^https:\/\/(?:photos\.app\.goo\.gl|photos\.google\.com)\//.test(url)) return null;
  var page = publicFetch(url);
  var m = page.getResponseCode() === 200 &&
    page.getContentText().match(/property="og:image"\s+content="(https:\/\/lh\d\.googleusercontent\.com\/[^"=\s]+)/);
  if (!m) fail('LINK_DENIED', 'Foto di link Google Photos tidak bisa dibuka. Pastikan link berbagi masih aktif.');
  return m[1] + '=w2048-h2048';
}

// ── Notifikasi push ke admin (Firebase Cloud Messaging) ──────────────
// Token perangkat admin disimpan di Script Properties: {token: uid admin}.
function pushTokens() { return JSON.parse(prop('PUSH_TOKENS') || '{}'); }
function setPushTokens(t) { PropertiesService.getScriptProperties().setProperty('PUSH_TOKENS', JSON.stringify(t)); }

// Pesan data (bukan notification): service worker aplikasi yang menampilkan notifikasinya.
// x-goog-user-project: kuota dibebankan ke project Firebase, bukan project bawaan Apps Script.
function sendPush(token, data) {
  var project = prop('FIREBASE_PROJECT_ID');
  return UrlFetchApp.fetch('https://fcm.googleapis.com/v1/projects/' + project + '/messages:send', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': project },
    payload: JSON.stringify({ message: { token: token, data: data, webpush: { headers: { Urgency: 'high', TTL: '86400' } } } }),
  });
}

// ── Aksi ─────────────────────────────────────────────────────────────
var ACTIONS = {
  uploadPhoto: function (b, ctx) {
    if (!/^[\w-]+$/.test(b.photoId || '')) fail('BAD_REQUEST', 'photoId tidak valid');
    var r = reportForPhoto(b.reportId, ctx);
    requireOwner(r, ctx);
    var folder = photoFolder(r, { tanggal: b.tanggal || today(), folderName: b.folderName }, true);
    var name = b.photoId + '.jpg';
    if (b.retry) { // percobaan ulang (balasan pertama mungkin hilang): jangan menggandakan file
      var existing = folder.getFilesByName(name);
      if (existing.hasNext()) return { driveFileId: existing.next().getId(), folderId: folder.getId() };
    }
    return { driveFileId: folder.createFile(blobOf(b.base64, 'image/jpeg', name)).getId(), folderId: folder.getId() };
  },

  uploadPdf: function (b, ctx) {
    var r = readReport(b.reportId, ctx);
    requireOwner(r, ctx);
    var name = cleanName(b.fileName);
    var folder = pdfFolder(b.tanggalMulai);
    var blob = blobOf(b.base64, 'application/pdf', name);
    var id = null;
    if (b.driveFileId && b.driveFileId === r.pdfFileId) {
      var file = null;
      try { file = DriveApp.getFileById(b.driveFileId); } catch (e) { file = null; }
      if (file && isReportPdf(file, r)) {
        Drive.Files.update({ name: name }, b.driveFileId, blob);
        file.setName(name);
        file.moveTo(folder);
        id = b.driveFileId;
      }
    }
    if (!id) {
      var created = folder.createFile(blob);
      created.setDescription(tag(r));
      id = created.getId();
    }
    try { tidyPhotos(r, b); } catch (e) { console.error('Gagal merapikan folder foto: ' + (e && e.stack || e)); }
    return { driveFileId: id };
  },

  getFile: function (b, ctx) {
    var r = readReport(b.reportId, ctx); // aturan Firestore: pemilik, admin, atau petugas disetujui (baca saja)
    if (referencedIds(r).indexOf(b.driveFileId) < 0) fail('FORBIDDEN', 'File bukan bagian laporan ini');
    var file = DriveApp.getFileById(b.driveFileId);
    if (b.driveFileId === r.pdfFileId) {
      // PDF memuat tanda tangan: hanya pemilik atau admin.
      var ok = isAdmin(ctx) ? isReportPdf(file, r) || isOldPdf(file, r) : r.userId === ctx.uid && isReportPdf(file, r);
      if (!ok) fail('FORBIDDEN', 'PDF hanya untuk pemilik laporan dan admin');
    } else if (!isReportPhoto(file, r)) fail('FORBIDDEN', 'File bukan bagian laporan ini');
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
      if (isOldPdf(file, r)) return; // PDF lama tanpa tanda: dibiarkan, laporan tetap bisa dihapus
      if (!belongsToReport(file, r)) fail('FORBIDDEN', 'File bukan milik laporan ini');
      file.setTrashed(true);
      trashed++;
    });
    return { trashed: trashed };
  },

  listFolder: function (b) {
    return { photos: folderPhotos(String(b.url || '').trim()) };
  },

  fetchImage: function (b) {
    var url = String(b.url || '').trim();
    var src = driveLinkUrl(url) || photosImageUrl(url);
    if (!src) fail('BAD_REQUEST', 'Link harus dari Google Drive atau Google Photos');
    var res = publicFetch(src);
    var blob = res.getBlob(), type = String(blob.getContentType() || '');
    if (res.getResponseCode() !== 200 || type.indexOf('image/') !== 0) fail('LINK_DENIED', 'File di link itu tidak bisa dibuka atau bukan foto. ' + LINK_HINT);
    var bytes = blob.getBytes();
    if (bytes.length > LINK_MAX) fail('BAD_REQUEST', 'Foto di link terlalu besar (maks 15 MB)');
    return { base64: Utilities.base64Encode(bytes), mimeType: type.split(';')[0] };
  },

  // Alamat folder PDF untuk tombol "Folder PDF" admin. Izin membuka folder tetap diatur Drive.
  pdfFolderUrl: function (b, ctx) {
    if (!isAdmin(ctx)) fail('FORBIDDEN', 'Hanya admin');
    return { url: withLock(function () { return folderPath(['PDF']); }).getUrl() };
  },

  savePushToken: function (b, ctx) {
    if (!isAdmin(ctx)) fail('FORBIDDEN', 'Hanya admin');
    var token = String(b.token || '');
    if (!/^[\w:-]{20,4096}$/.test(token)) fail('BAD_REQUEST', 'Token perangkat tidak valid');
    withLock(function () {
      var t = pushTokens();
      delete t[token];
      t[token] = ctx.uid;
      var keys = Object.keys(t); // batas nilai Script Property 9 KB: simpan 30 perangkat terbaru
      keys.slice(0, Math.max(0, keys.length - 30)).forEach(function (k) { delete t[k]; });
      setPushTokens(t);
    });
    return {};
  },

  // Petugas baru menunggu persetujuan: kirim notifikasi ke perangkat admin, sekali per akun.
  notifyPending: function (b, ctx) {
    var u = fsGet('users/' + ctx.uid, ctx.token);
    if (!u || u.status !== 'menunggu') return { sent: 0 };
    var key = 'n:' + ctx.uid, props = PropertiesService.getScriptProperties();
    var first = withLock(function () {
      if (props.getProperty(key)) return false;
      props.setProperty(key, '1');
      return true;
    });
    if (!first) return { sent: 0 };
    var cfg = fsGet('config/admins', ctx.token), admins = (cfg && cfg.uids) || [];
    var tokens = pushTokens(), sent = 0, gone = [];
    var data = { title: 'Petugas baru menunggu persetujuan', body: String(u.fullName || 'Petugas').slice(0, 80) + ' mendaftar di Lapor Jejak.', url: '#/admin/persetujuan' };
    Object.keys(tokens).forEach(function (t) {
      if (admins.indexOf(tokens[t]) < 0) return; // perangkat bekas admin tidak dikirimi
      var res = sendPush(t, data), code = res.getResponseCode();
      if (code === 200) sent++;
      else if (code === 404) gone.push(t); // aplikasi dihapus atau izin dicabut
      else console.error('FCM ' + code + ': ' + res.getContentText());
    });
    if (gone.length) withLock(function () {
      var t = pushTokens();
      gone.forEach(function (g) { delete t[g]; });
      setPushTokens(t);
    });
    return { sent: sent };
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
