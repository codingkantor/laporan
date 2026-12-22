// Antrean upload (foto, PDF, OCR). Item tidak pernah dibuang karena gagal: selalu dicoba lagi
// dengan jeda yang makin panjang. Item diproses satu per satu agar Apps Script tidak kebanjiran.

const MAX_WAIT = 600000; // 10 menit

export const backoffMs = (attempts) => Math.min(5000 * 2 ** attempts, MAX_WAIT);

export async function processQueue({ store, handlers, now = Date.now() }) {
  let done = 0, failed = 0;
  for (const item of await store.dueItems(now)) {
    const handler = handlers[item.kind];
    try {
      if (!handler) throw Object.assign(new Error(`Jenis antrean tidak dikenal: ${item.kind}`), { code: 'UNKNOWN_KIND' });
      await handler(item);
      await store.removeItem(item.id);
      done++;
    } catch (e) {
      failed++;
      const attempts = (item.attempts || 0) + 1;
      await store.updateItem({
        ...item,
        attempts,
        nextAt: now + (e.retryable ? backoffMs(attempts) : MAX_WAIT),
        lastError: e.code || e.message,
      });
      if (e.code === 'NETWORK') break; // sinyal hilang: sisanya menunggu putaran berikutnya
    }
  }
  return { done, failed };
}
