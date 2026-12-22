// Admin: Kelola Admin (blueprint §7.7). Admin terakhir tidak bisa dicabut (juga dijaga aturan Firestore).
import { html, icon, mount, on, toast, confirmDialog } from '../ui.js';
import { state } from '../state.js';
import { watchAdmins, setAdmins, watchUsers, getUsersByIds } from '../services/data.js';
import { adminPage, viewRoot } from './layout.js';

export function renderAdmins(el) {
  el = viewRoot(el);
  let uids = null, approved = [], profiles = new Map();

  const name = (uid) => profiles.get(uid) || approved.find((u) => u.id === uid);
  const draw = () => {
    const candidates = approved.filter((u) => !uids?.includes(u.id));
    mount(el, adminPage('#/admin/admin', 'Kelola Admin', 'Admin mengelola petugas, master data, dan memantau semua laporan', html`
      <section class="card overflow-hidden">
        <h2 class="border-b border-light-outline-variant p-gutter-lg font-headline text-title-lg">Admin saat ini</h2>
        <ul>${(uids || []).map((uid) => {
          const u = name(uid);
          return html`<li class="flex items-center justify-between gap-gutter-md border-b border-light-outline-variant p-gutter-lg last:border-0" data-uid="${uid}">
            <div><div class="font-label text-label-lg">${u?.fullName || uid}${uid === state.user.uid ? ' (Anda)' : ''}</div>
              <div class="text-body-sm text-light-on-surface-variant">${u?.email || ''}</div></div>
            <button type="button" data-revoke class="btn-sm btn-danger" ${uids.length <= 1 ? html`disabled title="Admin terakhir tidak bisa dicabut"` : ''}>Cabut</button></li>`;
        })}</ul>
      </section>
      <section class="card flex flex-col gap-gutter-md p-gutter-lg">
        <h2 class="font-headline text-title-lg">Tambah admin</h2>
        <p class="text-body-sm text-light-on-surface-variant">Pilih dari petugas yang sudah disetujui. Untuk memindahkan admin ke email kantor: tambahkan akun kantor, login dengan akun itu, lalu cabut admin pribadi.</p>
        <div class="flex flex-wrap gap-gutter-sm">
          <select class="field w-auto flex-1" data-candidate aria-label="Petugas">
            ${candidates.length ? candidates.map((u) => html`<option value="${u.id}">${u.fullName} — ${u.email}</option>`) : html`<option value="">Tidak ada petugas lain yang disetujui</option>`}</select>
          <button type="button" data-grant class="btn-primary" ${candidates.length ? '' : html`disabled`}>${icon('verified_user', 'text-[20px]')}Jadikan admin</button>
        </div>
      </section>`));
  };

  const fail = (e) => toast(`Gagal menyimpan: ${e.message}`, 'error');
  on(el, 'click', '[data-grant]', () => {
    const uid = el.querySelector('[data-candidate]').value;
    if (uid && !uids.includes(uid)) { setAdmins([...uids, uid]).catch(fail); toast('Admin ditambahkan.'); }
  });
  on(el, 'click', '[data-revoke]', async (e, t) => {
    const uid = t.closest('[data-uid]').dataset.uid;
    if (uids.length <= 1) return;
    const self = uid === state.user.uid;
    const ok = await confirmDialog(self ? 'Cabut akses admin Anda sendiri? Anda akan kembali menjadi petugas biasa.' : `Cabut akses admin ${name(uid)?.fullName || uid}?`, { ok: 'Cabut', danger: true });
    if (ok) setAdmins(uids.filter((x) => x !== uid)).catch(fail);
  });

  const stops = [
    watchAdmins(async (list) => {
      uids = list;
      const missing = list.filter((u) => !profiles.has(u));
      if (missing.length) (await getUsersByIds(missing).catch(() => [])).forEach((u) => profiles.set(u.id, u));
      draw();
    }),
    watchUsers('disetujui', (list) => { approved = list; draw(); }),
  ];
  draw();
  return () => stops.forEach((s) => s());
}
