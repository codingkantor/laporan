// IndexedDB: foto terkompres, PDF menunggu upload, antrean, dan hasil OCR yang tertunda.
const DB_NAME = 'lapor-jejak';
let dbPromise;

function open() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('photos', { keyPath: 'id' }).createIndex('reportId', 'reportId');
      db.createObjectStore('queue', { keyPath: 'id' });
      db.createObjectStore('results', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function run(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaksi IndexedDB dibatalkan (penyimpanan penuh?)'));
  });
}

// ── Foto & PDF lokal: { id, reportId, blob, width, height } ───────────
export const putPhoto = (p) => run('photos', 'readwrite', (s) => s.put(p));
export const getPhoto = (id) => run('photos', 'readonly', (s) => s.get(id));
export const deletePhoto = (id) => run('photos', 'readwrite', (s) => s.delete(id));
export const photosOf = (reportId) => run('photos', 'readonly', (s) => s.index('reportId').getAll(reportId));
// Salinan foto yang PDF-nya terkirim sebelum waktu t (pdfAt) dibuang.
export const deletePhotosBefore = (t) => run('photos', 'readwrite', (s) => {
  const req = s.openCursor();
  req.onsuccess = () => {
    const c = req.result;
    if (!c) return;
    if (c.value.pdfAt && c.value.pdfAt < t) c.delete();
    c.continue();
  };
});

// ── Antrean: { id, kind, reportId, ref, attempts, nextAt, createdAt } ─
export const enqueue = (item) => run('queue', 'readwrite', (s) => s.put({ attempts: 0, nextAt: 0, createdAt: Date.now(), ...item }));
export const allItems = () => run('queue', 'readonly', (s) => s.getAll());
export const dueItems = async (now) => (await allItems()).filter((i) => i.nextAt <= now).sort((a, b) => a.createdAt - b.createdAt);
export const updateItem = (item) => run('queue', 'readwrite', (s) => s.put(item));
export const removeItem = (id) => run('queue', 'readwrite', (s) => s.delete(id));

// ── Hasil OCR tertunda: { id: reportId, text } ────────────────────────
export const putResult = (r) => run('results', 'readwrite', (s) => s.put(r));
export const getResult = (id) => run('results', 'readonly', (s) => s.get(id));
export const deleteResult = (id) => run('results', 'readwrite', (s) => s.delete(id));

// Semua data lokal (dipakai saat keluar dari perangkat bersama).
export const clearAll = () => Promise.all(['photos', 'queue', 'results'].map((st) => run(st, 'readwrite', (s) => s.clear())));
