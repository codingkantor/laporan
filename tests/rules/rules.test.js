import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch } from 'firebase/firestore';

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-lapor-jejak',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});
after(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'config/admins'), { uids: ['admin'] });
    await setDoc(doc(db, 'users/approved'), { fullName: 'A', status: 'disetujui' });
    await setDoc(doc(db, 'users/other'), { fullName: 'O', status: 'disetujui' });
    await setDoc(doc(db, 'users/pending'), { fullName: 'P', status: 'menunggu' });
    await setDoc(doc(db, 'users/p2'), { fullName: 'P2', status: 'menunggu' });
    await setDoc(doc(db, 'reports/r2'), { userId: 'approved', kegiatan: 'x' });
    await setDoc(doc(db, 'desa/8109040009'), { nama: 'Hote', kecamatan: 'Waesama', aktif: true });
  });
});

const as = (uid) => env.authenticatedContext(uid).firestore();

test('new user can create own profile only with status menunggu', async () => {
  await assertSucceeds(setDoc(doc(as('new'), 'users/new'), { fullName: 'N', status: 'menunggu' }));
  await assertFails(setDoc(doc(as('new2'), 'users/new2'), { fullName: 'N', status: 'disetujui' }));
  await assertFails(setDoc(doc(as('new3'), 'users/someoneelse'), { fullName: 'N', status: 'menunggu' }));
});

test('user cannot change own status', async () => {
  await assertFails(updateDoc(doc(as('approved'), 'users/approved'), { status: 'ditolak' }));
  await assertFails(updateDoc(doc(as('pending'), 'users/pending'), { status: 'disetujui' }));
  await assertSucceeds(updateDoc(doc(as('approved'), 'users/approved'), { fullName: 'A2' }));
});

test('user cannot read other profile, admin can', async () => {
  await assertFails(getDoc(doc(as('approved'), 'users/other')));
  await assertSucceeds(getDoc(doc(as('admin'), 'users/other')));
});

test('admin can approve users in a batch', async () => {
  const db = as('admin');
  const b = writeBatch(db);
  b.update(doc(db, 'users/pending'), { status: 'disetujui', approvedBy: 'admin' });
  b.update(doc(db, 'users/p2'), { status: 'disetujui', approvedBy: 'admin' });
  await assertSucceeds(b.commit());
});

test('admin cannot edit other user name', async () => {
  await assertFails(updateDoc(doc(as('admin'), 'users/other'), { fullName: 'hacked' }));
});

test('pending user cannot create report', async () => {
  await assertFails(setDoc(doc(as('pending'), 'reports/r1'), { userId: 'pending' }));
});

test('approved user CRUD own report', async () => {
  const db = as('approved');
  await assertSucceeds(setDoc(doc(db, 'reports/r3'), { userId: 'approved', kegiatan: 'a' }));
  await assertSucceeds(getDoc(doc(db, 'reports/r3')));
  await assertSucceeds(updateDoc(doc(db, 'reports/r3'), { kegiatan: 'b' }));
  await assertSucceeds(deleteDoc(doc(db, 'reports/r3')));
});

test('owner may read a report that does not exist yet', async () => {
  await assertSucceeds(getDoc(doc(as('approved'), 'reports/belum-ada')));
});

test("approved user may read (copy) another user's report; pending user may not; nobody else edits it", async () => {
  await assertSucceeds(getDoc(doc(as('other'), 'reports/r2')));
  await assertFails(getDoc(doc(as('pending'), 'reports/r2')));
  await assertFails(updateDoc(doc(as('other'), 'reports/r2'), { kegiatan: 'z' }));
  await assertFails(deleteDoc(doc(as('other'), 'reports/r2')));
});

test('petugas directory: approved users read names, write only their own name', async () => {
  await assertSucceeds(setDoc(doc(as('approved'), 'petugas/approved'), { nama: 'A' }));
  await assertSucceeds(getDoc(doc(as('other'), 'petugas/approved')));
  await assertFails(getDoc(doc(as('pending'), 'petugas/approved')));
  await assertFails(setDoc(doc(as('pending'), 'petugas/pending'), { nama: 'P' }));
  await assertFails(setDoc(doc(as('approved'), 'petugas/other'), { nama: 'X' }));
  await assertFails(setDoc(doc(as('approved'), 'petugas/approved'), { nama: 'A', signature: 'data:' }));
  await assertSucceeds(setDoc(doc(as('admin'), 'petugas/other'), { nama: 'O' }));
  await assertSucceeds(deleteDoc(doc(as('admin'), 'petugas/other')));
});

test('transfers: sender creates, only sender and recipient read or delete', async () => {
  const t = { fromUid: 'approved', fromNama: 'A', toUid: 'other', judul: 'KSA', payload: { kegiatan: 'x' } };
  await assertSucceeds(setDoc(doc(as('approved'), 'transfers/t1'), t));
  await assertFails(setDoc(doc(as('approved'), 'transfers/t2'), { ...t, fromUid: 'other' }));
  await assertFails(setDoc(doc(as('pending'), 'transfers/t3'), { ...t, fromUid: 'pending' }));
  await assertSucceeds(getDoc(doc(as('other'), 'transfers/t1')));
  await assertFails(getDoc(doc(as('p2'), 'transfers/t1')));
  await assertFails(updateDoc(doc(as('other'), 'transfers/t1'), { toUid: 'p2' }));
  await assertSucceeds(deleteDoc(doc(as('other'), 'transfers/t1')));
});

test('owner cannot hand report to someone else', async () => {
  await assertFails(updateDoc(doc(as('approved'), 'reports/r2'), { userId: 'other' }));
});

test('admin reads but cannot write reports', async () => {
  await assertSucceeds(getDoc(doc(as('admin'), 'reports/r2')));
  await assertFails(updateDoc(doc(as('admin'), 'reports/r2'), { kegiatan: 'z' }));
  await assertFails(deleteDoc(doc(as('admin'), 'reports/r2')));
});

test('admin can create own report without profile approval', async () => {
  await assertSucceeds(setDoc(doc(as('admin'), 'reports/ra'), { userId: 'admin' }));
});

test('cannot create report for someone else', async () => {
  await assertFails(setDoc(doc(as('approved'), 'reports/r4'), { userId: 'other' }));
});

test('master data read by signed-in, write by admin', async () => {
  await assertSucceeds(getDoc(doc(as('approved'), 'desa/8109040009')));
  await assertFails(setDoc(doc(as('approved'), 'desa/x'), { nama: 'X' }));
  await assertSucceeds(setDoc(doc(as('admin'), 'desa/x'), { nama: 'X', kecamatan: 'Y', aktif: true }));
  await assertSucceeds(setDoc(doc(as('admin'), 'activityTemplates/t1'), { kegiatan: 'K' }));
  await assertSucceeds(setDoc(doc(as('admin'), 'photoCategories/c1'), { judul: 'J' }));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'desa/8109040009')));
});

test('last admin cannot be removed', async () => {
  await assertFails(setDoc(doc(as('admin'), 'config/admins'), { uids: [] }));
  await assertSucceeds(setDoc(doc(as('admin'), 'config/admins'), { uids: ['admin', 'kantor'] }));
});

test('non-admin cannot edit admins', async () => {
  await assertFails(setDoc(doc(as('approved'), 'config/admins'), { uids: ['approved'] }));
  await assertSucceeds(getDoc(doc(as('approved'), 'config/admins')));
});

test('profile email must be the Google account email (admin sees it when approving)', async () => {
  const me = (uid, email) => env.authenticatedContext(uid, { email }).firestore();
  await assertFails(setDoc(doc(me('e1', 'asli@bps.go.id'), 'users/e1'), { fullName: 'E', status: 'menunggu', email: 'kepala@bps.go.id' }));
  await assertSucceeds(setDoc(doc(me('e1', 'asli@bps.go.id'), 'users/e1'), { fullName: 'E', status: 'menunggu', email: 'asli@bps.go.id' }));
  await assertFails(updateDoc(doc(me('e1', 'asli@bps.go.id'), 'users/e1'), { email: 'kepala@bps.go.id' }));
  await assertSucceeds(updateDoc(doc(me('e1', 'asli@bps.go.id'), 'users/e1'), { fullName: 'E2' }));
});
