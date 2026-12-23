import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processQueue, backoffMs } from '../js/lib/queue.js';

function memStore(items) {
  const map = new Map(items.map((i) => [i.id, { attempts: 0, nextAt: 0, ...i }]));
  return {
    map,
    dueItems: async (now) => [...map.values()].filter((i) => i.nextAt <= now).sort((a, b) => a.createdAt - b.createdAt),
    updateItem: async (i) => { map.set(i.id, { ...i }); },
    removeItem: async (id) => { map.delete(id); },
  };
}

const err = (code, retryable) => Object.assign(new Error(code), { code, retryable });

test('successful item removed', async () => {
  const store = memStore([{ id: 'a', kind: 'photo', createdAt: 1 }]);
  const r = await processQueue({ store, handlers: { photo: async () => {} }, now: 1000 });
  assert.deepEqual(r, { done: 1, failed: 0 });
  assert.equal(store.map.size, 0);
});

test('retries REPORT_NOT_SYNCED without dropping item', async () => {
  const store = memStore([{ id: 'a', kind: 'photo', createdAt: 1 }]);
  const r = await processQueue({ store, handlers: { photo: async () => { throw err('REPORT_NOT_SYNCED', true); } }, now: 1000 });
  assert.deepEqual(r, { done: 0, failed: 1 });
  const item = store.map.get('a');
  assert.equal(item.attempts, 1);
  assert.equal(item.nextAt, 1000 + 10000);
  assert.equal(item.lastError, 'REPORT_NOT_SYNCED');
});

test('backoff capped at 10 minutes', async () => {
  assert.equal(backoffMs(0), 5000);
  assert.equal(backoffMs(1), 10000);
  assert.equal(backoffMs(10), 600000);
  const store = memStore([{ id: 'a', kind: 'photo', createdAt: 1, attempts: 10 }]);
  await processQueue({ store, handlers: { photo: async () => { throw err('NETWORK', true); } }, now: 0 });
  assert.equal(store.map.get('a').nextAt, 600000);
});

test('non-retryable error keeps item, marked failed with its message', async () => {
  const store = memStore([{ id: 'a', kind: 'photo', createdAt: 1 }]);
  await processQueue({ store, handlers: { photo: async () => { throw Object.assign(err('FORBIDDEN', false), { message: 'Bukan pemilik laporan' }); } }, now: 0 });
  assert.equal(store.map.get('a').nextAt, 600000);
  assert.equal(store.map.get('a').attempts, 1);
  assert.equal(store.map.get('a').failed, true);
  assert.equal(store.map.get('a').lastMessage, 'Bukan pemilik laporan');
});

test('report not synced yet: wait at most 30 s, and skip that report\'s other items this round', async () => {
  const store = memStore([{ id: 'a', kind: 'photo', reportId: 'r', createdAt: 1, attempts: 6 },
    { id: 'b', kind: 'photo', reportId: 'r', createdAt: 2 }, { id: 'c', kind: 'photo', reportId: 's', createdAt: 3 }]);
  const seen = [];
  await processQueue({ store, now: 0, handlers: { photo: async (i) => { seen.push(i.id); if (i.reportId === 'r') throw err('REPORT_NOT_SYNCED', true); } } });
  assert.deepEqual(seen, ['a', 'c']);
  assert.equal(store.map.get('a').nextAt, 30000);
  assert.equal(store.map.get('b').attempts, 0, 'untouched, tried next round');
  assert.equal(store.map.get('a').failed, false);
});

test('concurrency: up to N items at once, all processed', async () => {
  const store = memStore(['a', 'b', 'c', 'd', 'e'].map((id, k) => ({ id, kind: 'photo', createdAt: k })));
  let running = 0, peak = 0;
  const r = await processQueue({ store, now: 0, concurrency: 3, handlers: { photo: async () => {
    running++; peak = Math.max(peak, running); await new Promise((res) => setTimeout(res, 5)); running--;
  } } });
  assert.deepEqual([r.done, peak, store.map.size], [5, 3, 0]);
});

test('not-yet-due items skipped', async () => {
  const store = memStore([{ id: 'a', kind: 'photo', createdAt: 1, nextAt: 5000 }]);
  let called = 0;
  await processQueue({ store, handlers: { photo: async () => { called++; } }, now: 1000 });
  assert.equal(called, 0);
  assert.equal(store.map.size, 1);
});

test('unknown kind kept, not thrown', async () => {
  const store = memStore([{ id: 'a', kind: 'aneh', createdAt: 1 }]);
  await assert.doesNotReject(processQueue({ store, handlers: {}, now: 0 }));
  assert.equal(store.map.size, 1);
});

test('items processed sequentially in creation order', async () => {
  const store = memStore([{ id: 'b', kind: 'photo', createdAt: 2 }, { id: 'a', kind: 'photo', createdAt: 1 }]);
  const log = [];
  let running = 0;
  await processQueue({ store, now: 0, handlers: { photo: async (i) => {
    running++; assert.equal(running, 1); log.push(i.id);
    await new Promise((r) => setTimeout(r, 5)); running--;
  } } });
  assert.deepEqual(log, ['a', 'b']);
});

test('network loss stops the run early', async () => {
  const store = memStore([{ id: 'a', kind: 'photo', createdAt: 1 }, { id: 'b', kind: 'photo', createdAt: 2 }]);
  const seen = [];
  await processQueue({ store, now: 0, handlers: { photo: async (i) => { seen.push(i.id); throw err('NETWORK', true); } } });
  assert.deepEqual(seen, ['a']);
});
