// Salin laporan, bagikan tautannya, atau kirim salinannya ke petugas lain (rencana-perbaikan P5).
import { html, icon, toast, formDialog, confirmDialog, on } from '../ui.js';
import { state } from '../state.js';
import { copyReport } from '../lib/report-model.js';
import { listPetugas, sendTransfer, deleteTransfer } from '../services/data.js';
import { createAndOpen } from './report-editor.js';
import { reportTitle } from './reports-list.js';

export function copyToMine(src) {
  createAndOpen(src);
  toast('Laporan disalin. Ganti nomor surat, tanggal, tempat tugas, dan foto.');
}

export async function shareLink(r) {
  const url = `${location.href.split('#')[0]}#/laporan/${r.id}`;
  const title = `Laporan ${reportTitle(r)}`;
  if (navigator.share) {
    try { await navigator.share({ title, text: `${title} — buka lalu pilih "Salin ke Laporan Saya".`, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('Tautan laporan disalin. Kirim lewat WhatsApp ke petugas lain.'); } catch { toast(url); }
}

export async function sendToPetugas(r) {
  let list;
  try { list = (await listPetugas()).filter((p) => p.id !== state.user.uid); } catch { list = []; }
  if (!list.length) { toast(navigator.onLine ? 'Belum ada petugas lain yang terdaftar.' : 'Daftar petugas perlu sinyal. Coba lagi saat online.'); return; }
  const dlg = formDialog('Kirim ke Petugas', html`<div class="flex flex-col gap-gutter-sm">
    <p class="font-body text-body-sm text-light-on-surface-variant">Penerima mendapat salinan tanpa nomor surat, tanggal, tempat tugas, dan foto.</p>
    <input type="search" class="field" placeholder="Cari nama petugas" data-cari aria-label="Cari nama petugas">
    <div class="flex max-h-[45vh] flex-col gap-gutter-xs overflow-y-auto">${list.map((p) => html`<label data-nama="${p.nama.toLowerCase()}"
      class="flex cursor-pointer items-center gap-gutter-sm rounded border border-light-outline-variant p-gutter-md has-[:checked]:border-light-secondary has-[:checked]:bg-light-surface-container-low">
      <input type="checkbox" name="to" value="${p.id}"><span class="font-label text-label-lg">${p.nama}</span></label>`)}</div>
  </div>`, { ok: 'Kirim' });
  const box = document.querySelector('dialog [data-cari]');
  box?.addEventListener('input', () => {
    const q = box.value.trim().toLowerCase();
    document.querySelectorAll('dialog [data-nama]').forEach((l) => { l.hidden = !l.dataset.nama.includes(q); });
  });
  // Minimal 1 penerima. Pesan dipasang di kolom cari karena kotak centang bisa tersembunyi oleh pencarian.
  const need = () => box?.setCustomValidity(document.querySelector('dialog [name=to]:checked') ? '' : 'Pilih minimal 1 petugas.');
  need();
  box?.closest('dialog').addEventListener('change', need);
  const fd = await dlg;
  const ids = fd ? fd.getAll('to') : [];
  const to = list.filter((p) => ids.includes(p.id));
  if (!to.length) return;
  const payload = copyReport(r, { id: null, userId: null, userName: null, today: null });
  for (const p of to) {
    sendTransfer({ fromUid: state.user.uid, fromNama: state.profile.fullName, toUid: p.id, judul: reportTitle(r), payload })
      .catch((e) => toast(`Gagal mengirim ke ${p.nama}: ${e.message}`, 'error'));
  }
  toast(to.length === 1 ? `Laporan dikirim ke ${to[0].nama}.` : `Laporan dikirim ke ${to.length} petugas.`);
}

// Kartu "Laporan masuk" di Beranda.
export const inboxCards = (inbox) => inbox.length ? html`<section class="flex flex-col gap-gutter-sm" aria-label="Laporan masuk">
  ${inbox.map((t) => html`<div class="card flex flex-col gap-gutter-sm border-l-4 border-light-secondary p-gutter-md" data-transfer="${t.id}">
    <span class="flex items-center gap-gutter-xs font-label text-label-md text-light-secondary">${icon('download', 'text-[18px]')}Laporan masuk dari ${t.fromNama}</span>
    <span class="font-headline text-title-md">${t.judul}</span>
    <div class="flex gap-gutter-sm"><button type="button" data-terima class="btn-sm btn-primary">${icon('check', 'text-[18px]')}Terima</button>
      <button type="button" data-tolak class="btn-sm btn-tonal">${icon('close', 'text-[18px]')}Tolak</button></div>
  </div>`)}</section>` : '';

export function bindInbox(root, getInbox) {
  const find = (t) => getInbox().find((x) => x.id === t.closest('[data-transfer]').dataset.transfer);
  on(root, 'click', '[data-terima]', (e, t) => {
    const tr = find(t);
    if (!tr) return;
    deleteTransfer(tr.id);
    createAndOpen(tr.payload);
    toast(`Laporan dari ${tr.fromNama} menjadi draf Anda. Ganti nomor surat, tanggal, tempat tugas, dan foto.`);
  });
  on(root, 'click', '[data-tolak]', async (e, t) => {
    const tr = find(t);
    if (tr && await confirmDialog(`Tolak laporan "${tr.judul}" dari ${tr.fromNama}?`, { ok: 'Tolak', danger: true })) deleteTransfer(tr.id);
  });
}
