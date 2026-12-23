// Antrean upload (foto, PDF, OCR). Item tidak pernah dibuang karena gagal: selalu dicoba lagi
// dengan jeda yang makin panjang. Paling banyak `concurrency` item berjalan bersamaan.

const MAX_WAIT = 600000; // 10 menit
const NOT_SYNCED_WAIT = 30000; // laporan belum sampai server: biasanya beres dalam hitungan detik

export const backoffMs = (attempts) => Math.min(5000 * 2 ** attempts, MAX_WAIT);

export async function processQueue({ store, handlers, now = Date.now(), concurrency = 1 }) {
  let done = 0, failed = 0, stop = false;
  const items = await store.dueItems(now);
  const blocked = new Set(); // laporan yang belum tersinkron: item lainnya menunggu putaran berikutnya

  const work = async () => {
    while (!stop && items.length) {
      const item = items.shift();
      if (blocked.has(item.reportId)) continue;
      const handler = handlers[item.kind];
      try {
        if (!handler) throw Object.assign(new Error(`Jenis antrean tidak dikenal: ${item.kind}`), { code: 'UNKNOWN_KIND' });
        await handler(item);
        await store.removeItem(item.id);
        done++;
      } catch (e) {
        failed++;
        const attempts = (item.attempts || 0) + 1;
        const wait = !e.retryable ? MAX_WAIT : e.code === 'REPORT_NOT_SYNCED' ? Math.min(backoffMs(attempts), NOT_SYNCED_WAIT) : backoffMs(attempts);
        await store.updateItem({
          ...item, attempts, nextAt: now + wait,
          lastError: e.code || e.message, lastMessage: e.message, failed: !e.retryable, // failed: perlu tindakan, tampil "Gagal"
        });
        if (e.code === 'NETWORK') stop = true; // sinyal hilang: sisanya menunggu putaran berikutnya
        if (e.code === 'REPORT_NOT_SYNCED') blocked.add(item.reportId);
      }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, work));
  return { done, failed };
}
