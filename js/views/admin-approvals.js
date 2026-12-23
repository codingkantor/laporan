// Admin: Persetujuan Petugas (blueprint §7.7; mockup admin_pantau_laporan_persetujuan).
import { html, icon, mount, on, toast } from '../ui.js';
import { state } from '../state.js';
import { BULAN } from '../lib/dates.js';
import { watchUsers, setUsersStatus } from '../services/data.js';
import { adminPage, viewRoot } from './layout.js';

const TABS = [['menunggu', 'Menunggu'], ['disetujui', 'Disetujui'], ['ditolak', 'Ditolak']];
// Tombol per tab: [status tujuan, label, kelas]
const ACTIONS = {
  menunggu: [['ditolak', 'Tolak terpilih', 'btn-danger'], ['disetujui', 'Setujui terpilih', 'btn-primary']],
  disetujui: [['ditolak', 'Nonaktifkan terpilih', 'btn-danger']],
  ditolak: [['disetujui', 'Setujui kembali terpilih', 'btn-primary']],
};

export function tanggalPendek(ts) {
  const d = ts?.toDate?.();
  return d ? `${String(d.getDate()).padStart(2, '0')} ${BULAN[d.getMonth()].slice(0, 3)} ${d.getFullYear()}` : '–';
}

export function renderApprovals(el) {
  el = viewRoot(el);
  let tab = 'menunggu', users = [], stop = null;
  const picked = new Set();

  const draw = () => {
    const all = users.length > 0 && users.every((u) => picked.has(u.id));
    mount(el, adminPage('#/admin/persetujuan', 'Persetujuan Petugas', 'Akun petugas baru perlu disetujui sebelum bisa membuat laporan', html`
      <section class="card overflow-hidden">
        <div class="flex flex-wrap items-center justify-between gap-gutter-md border-b border-light-outline-variant p-gutter-lg">
          <div role="tablist" class="flex gap-gutter-xs">${TABS.map(([k, label]) => html`<button type="button" role="tab" data-tab="${k}" aria-selected="${tab === k}"
            class="rounded-full px-gutter-md py-gutter-xs font-label text-label-md ${tab === k ? 'bg-light-primary text-light-on-primary' : 'bg-light-surface-container-low text-light-on-surface-variant'}">${label}</button>`)}</div>
          <div class="flex gap-gutter-sm">${ACTIONS[tab].map(([to, label, cls]) => html`<button type="button" data-set="${to}" class="${cls}" ${picked.size ? '' : html`disabled`}>${label}${picked.size ? ` (${picked.size})` : ''}</button>`)}</div>
        </div>
        <div class="max-h-[70vh] overflow-auto"><table class="w-full min-w-[36rem] text-left font-body text-body-md">
          <thead class="sticky top-0 z-10 bg-light-surface-container-low font-label text-label-md"><tr>
            <th class="w-12 p-gutter-md"><input type="checkbox" data-all aria-label="Pilih semua" ${all ? html`checked` : ''}></th>
            <th class="p-gutter-md">Nama Lengkap</th><th class="p-gutter-md">Email Google</th><th class="p-gutter-md">Tanggal Daftar</th></tr></thead>
          <tbody>${users.length ? users.map((u) => html`<tr class="border-t border-light-outline-variant">
            <td class="p-gutter-md"><input type="checkbox" data-pick="${u.id}" aria-label="Pilih ${u.fullName}" ${picked.has(u.id) ? html`checked` : ''}></td>
            <td class="p-gutter-md">${u.fullName}</td><td class="p-gutter-md">${u.email}</td><td class="p-gutter-md">${tanggalPendek(u.createdAt)}</td></tr>`)
            : html`<tr><td colspan="4" class="p-gutter-lg text-center text-light-on-surface-variant">Tidak ada petugas di tab ini.</td></tr>`}</tbody>
        </table></div>
      </section>`));
  };

  const load = () => {
    stop?.();
    picked.clear();
    stop = watchUsers(tab, (list) => { users = list; for (const id of picked) if (!list.some((u) => u.id === id)) picked.delete(id); draw(); });
  };

  on(el, 'click', '[data-tab]', (e, t) => { tab = t.dataset.tab; users = []; draw(); load(); });
  on(el, 'change', '[data-all]', (e, t) => { picked.clear(); if (t.checked) users.forEach((u) => picked.add(u.id)); draw(); });
  on(el, 'change', '[data-pick]', (e, t) => { if (t.checked) picked.add(t.dataset.pick); else picked.delete(t.dataset.pick); draw(); });
  on(el, 'click', '[data-set]', (e, t) => {
    const uids = [...picked];
    // Tidak ditunggu: cache lokal langsung memperbarui daftar; galat dilaporkan bila server menolak.
    const names = Object.fromEntries(users.map((u) => [u.id, u.fullName || '']));
    setUsersStatus(uids, t.dataset.set, state.user.uid, names).catch((err) => toast(`Gagal menyimpan: ${err.message}`, 'error'));
    picked.clear();
    toast(`${uids.length} petugas ${t.dataset.set === 'disetujui' ? 'disetujui' : 'dinonaktifkan/ditolak'}.`);
  });

  draw();
  load();
  return () => stop?.();
}
