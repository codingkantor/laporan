import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.navigator ??= { onLine: true };
const { state } = await import('../js/state.js');
const { guard } = await import('../js/router.js');

test('admin pages wait for the admin list instead of bouncing to Beranda', () => {
  Object.assign(state, { ready: true, user: { uid: 'a' }, profile: { fullName: 'A', signature: 'x', status: 'disetujui' }, adminUids: [], adminsLoaded: false });
  assert.equal(guard({ admin: true }), 'loading');
  Object.assign(state, { adminUids: ['a'], adminsLoaded: true });
  assert.equal(guard({ admin: true }), null);
  Object.assign(state, { adminUids: [] });
  assert.equal(guard({ admin: true }), '/');
});
