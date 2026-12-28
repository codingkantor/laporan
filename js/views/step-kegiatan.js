// Langkah 2: Kegiatan Harian, satu kartu per tanggal (blueprint §7.2 Langkah 2; mockup buat_laporan_kegiatan_harian).
import { html, icon, on, toast, confirmDialog, formDialog } from '../ui.js';
import { formatHariTanggal } from '../lib/dates.js';
import { retargetDayDesa, hapusTempatHari, dayDesaIds, dayVars } from '../lib/report-model.js';
import { fillPlaceholders, nextJamMulai, chainJam, shiftJam, namaTempat, nomoriKode, KODE_RE } from '../lib/text.js';
import { kodeHint, kodeWarn, updateKodeWarn } from './kode-help.js';

const iconBtn = (attrs, ic, label, extra = '') => html`<button type="button" ${attrs} aria-label="${label}" title="${label}"
  class="rounded p-1.5 hover:bg-light-surface-container disabled:opacity-30 ${extra}">${icon(ic, 'text-[20px]')}</button>`;

// Teks berisi kode ({tempat}, …): tampilkan hasil isinya, karena kode baru diganti saat pratinjau dan PDF.
const hint = (text, vars) => html`<span data-hint class="pt-1 font-body text-body-sm text-light-on-surface-variant" ${KODE_RE.test(text) ? '' : html`hidden`}>Di PDF: ${fillPlaceholders(text, vars)}</span>`;

function rowView(row, j, n, vars, jumlah) {
  const time = (k, label) => html`<input type="time" class="field w-[7.5rem] px-gutter-sm py-gutter-xs font-mono text-body-md" data-k="${k}" value="${row[k]}" aria-label="${label}">`;
  return html`<div class="flex flex-col gap-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low p-gutter-md" data-row="${j}">
    <div class="flex flex-wrap items-center gap-gutter-xs">
      ${time('jamMulai', 'Jam mulai')}<span aria-hidden="true">–</span>${time('jamSelesai', 'Jam selesai')}
      <span class="font-mono text-body-sm text-light-on-surface-variant">WIT</span>
      <span class="ml-auto flex">
        ${iconBtn(html`data-move="-1" ${j === 0 ? html`disabled` : ''}`, 'arrow_upward', 'Naikkan baris')}
        ${iconBtn(html`data-move="1" ${j === n - 1 ? html`disabled` : ''}`, 'arrow_downward', 'Turunkan baris')}
        ${iconBtn(html`data-del-row`, 'delete', 'Hapus baris', 'text-light-error')}
      </span>
    </div>
    <label class="flex flex-col"><span class="font-label text-label-sm text-light-on-surface-variant">Kegiatan</span>
      <textarea class="field" rows="2" data-k="kegiatan">${row.kegiatan}</textarea>${hint(row.kegiatan || '', vars)}${kodeWarn(row.kegiatan, { jumlah })}</label>
    <label class="flex flex-col"><span class="font-label text-label-sm text-light-on-surface-variant">Hasil</span>
      <textarea class="field" rows="2" data-k="hasil">${row.hasil}</textarea>${hint(row.hasil || '', vars)}${kodeWarn(row.hasil, { jumlah })}</label>
  </div>`;
}

const labelTempat = (t) => `${namaTempat(t)}${t.kecamatan ? ` — Kec. ${t.kecamatan}` : ''}`;

// Satu pilihan per tempat tugas hari itu; tempat yang sudah dipakai di pilihan lain tidak ditawarkan lagi.
function tempatHari(day, tempat) {
  const ids = dayDesaIds(day), banyak = ids.length > 1;
  return html`<fieldset class="flex flex-col gap-gutter-xs">
    <legend class="field-label">Tempat tugas hari ini (mengisi ${banyak ? '{tempat1}, {tempat2}, …' : '{tempat}'})</legend>
    ${(banyak ? ids : [ids[0] ?? null]).map((id, k) => html`<div class="flex items-center gap-gutter-xs">
      ${banyak ? html`<span class="w-5 shrink-0 text-right font-label text-label-md" aria-hidden="true">${k + 1}.</span>` : ''}
      <select class="field min-w-0 flex-1" data-day-desa data-pos="${k}" aria-label="Tempat tugas hari ini${banyak ? ` ke-${k + 1}` : ''}">
        ${banyak ? '' : html`<option value="">— Tanpa tempat —</option>`}
        ${tempat.filter((t) => t.desaId === id || !ids.includes(t.desaId)).map((t) => html`<option value="${t.desaId}" ${t.desaId === id ? html`selected` : ''}>${labelTempat(t)}</option>`)}
      </select>
      ${banyak ? iconBtn(html`data-del-tempat="${k}"`, 'delete', `Hapus tempat tugas ke-${k + 1}`, 'text-light-error') : ''}</div>`)}
    ${ids.length ? html`<button type="button" data-add-tempat class="btn-outline mt-gutter-xs self-start">${icon('add', 'text-[20px]')}Tambah tempat tugas hari ini</button>` : ''}
  </fieldset>`;
}

function dayCard(day, i, tempat, vars) {
  const n = day.rows.length;
  return html`<section class="card overflow-hidden" data-day="${i}">
    <header class="flex items-center gap-gutter-md border-b border-light-outline-variant bg-light-surface-container-low px-gutter-lg py-gutter-md">
      <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-light-primary font-label text-label-md text-light-on-primary">${i + 1}</span>
      <h2 class="flex-1 font-headline text-title-md">${formatHariTanggal(day.date)}</h2>
      ${n ? html`<span class="font-label text-label-sm text-light-on-surface-variant">${n} baris</span>`
        : html`<span class="font-label text-label-sm text-light-warning">Belum diisi</span>`}
    </header>
    <div class="flex flex-col gap-gutter-md p-gutter-lg">
      ${tempatHari(day, tempat)}
      ${day.rows.map((row, j) => rowView(row, j, n, vars, dayDesaIds(day).length))}
      <div class="grid grid-cols-2 gap-gutter-sm">
        <button type="button" data-add-row class="btn-outline">${icon('add', 'text-[20px]')}Tambah Baris</button>
        <button type="button" data-from-template class="btn bg-light-secondary-container text-light-on-secondary-container">${icon('playlist_add', 'text-[20px]')}Dari Template</button>
      </div>
    </div>
  </section>`;
}

export function view(ctx) {
  const r = ctx.report;
  if (!r.days.length) {
    const n = r.templateDays?.length;
    return html`<p class="card p-gutter-lg font-body text-body-md text-light-on-surface-variant">Isi Tanggal Tugas di langkah Identitas dulu; kartu per hari terbentuk otomatis.${n ? ` Kegiatan ${n} hari dari laporan yang disalin akan terpasang berurutan.` : ''}</p>`;
  }
  return html`${r.tempatTugas.length ? '' : html`<p class="rounded bg-light-warning-container px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-warning-container">Pilih Tempat Tugas di langkah Identitas agar desa per hari bisa dipilih.</p>`}
    ${kodeHint()}
    ${r.days.map((d, i) => dayCard(d, i, r.tempatTugas, dayVars(r, i)))}`;
}

const pos = (t) => {
  const i = Number(t.closest('[data-day]').dataset.day);
  const rowEl = t.closest('[data-row]');
  return { i, j: rowEl ? Number(rowEl.dataset.row) : -1 };
};

function addRows(ctx, i, items) {
  ctx.change((r) => {
    const rows = r.days[i].rows;
    for (const it of items) rows.push({ jamMulai: nextJamMulai(rows) || '', jamSelesai: '', kegiatan: '', hasil: '', ...it });
  }, { redraw: true });
  const rows = document.querySelectorAll(`[data-day="${i}"] [data-row]`);
  rows[rows.length - 1]?.querySelector('[data-k=kegiatan]')?.focus();
}

async function pickTemplates(ctx, i) {
  if (!ctx.master.templates.length) return toast('Belum ada template kegiatan. Minta admin menambahkannya.');
  // Beberapa tempat di hari ini: pilih dulu tempatnya, lalu kode di baris template diberi nomornya.
  const r = ctx.report, tempat = dayDesaIds(r.days[i]).map((id) => r.tempatTugas.find((t) => t.desaId === id)).filter(Boolean);
  let nomor = 1;
  if (tempat.length > 1) {
    const pilih = await formDialog('Kegiatan di tempat mana?', html`<div class="flex flex-col gap-gutter-sm">
      ${tempat.map((t, k) => html`<label class="flex cursor-pointer items-center gap-gutter-sm font-body text-body-md">
        <input type="radio" name="nomor" value="${k + 1}" ${k ? '' : html`checked`}> ${k + 1}. ${labelTempat(t)}</label>`)}</div>`, { ok: 'Lanjut' });
    if (!pilih) return;
    nomor = Number(pilih.get('nomor'));
  }
  // Daftar menampilkan teks yang sudah diisi; baris yang ditambahkan tetap memakai kode agar ikut tempat hari itu.
  const list = ctx.master.templates.map((t) => ({ kegiatan: nomoriKode(t.kegiatan, nomor), hasil: nomoriKode(t.hasil, nomor) }));
  const vars = dayVars(ctx.report, i);
  const filled = list.map((t) => ({ kegiatan: fillPlaceholders(t.kegiatan, vars), hasil: fillPlaceholders(t.hasil || '', vars) }));
  const fd = await formDialog('Pilih dari Template', html`<div class="flex max-h-[60vh] flex-col gap-gutter-sm overflow-y-auto">
    <p class="font-body text-body-sm text-light-on-surface-variant">Centang satu atau beberapa; teks tetap bisa diedit setelah ditambahkan.</p>
    ${filled.map((f, k) => html`<label class="flex cursor-pointer gap-gutter-sm rounded border border-light-outline-variant p-gutter-md has-[:checked]:border-light-secondary has-[:checked]:bg-light-surface-container-low">
      <input type="checkbox" name="t" value="${k}" class="mt-1">
      <span class="flex flex-col"><span class="font-label text-label-lg">${f.kegiatan}</span>
        <span class="font-body text-body-sm text-light-on-surface-variant">${f.hasil}</span></span></label>`)}
  </div>`, { ok: 'Tambahkan' });
  const picked = fd ? fd.getAll('t').map((k) => ({ kegiatan: list[k].kegiatan, hasil: list[k].hasil || '' })) : [];
  if (picked.length) addRows(ctx, i, picked);
}

// Jam selesai selesai diisi (saat keluar dari kolom, bukan tiap ketikan): sambungkan ke baris berikutnya.
async function chainNext(root, ctx, t) {
  const { i, j } = pos(t);
  const old = t.dataset.old ?? '';
  delete t.dataset.old;
  const rows = ctx.report.days[i].rows;
  const now = rows[j]?.jamSelesai;
  const res = chainJam(rows, j, old);
  if (res.action === 'fill') {
    ctx.change((r) => { r.days[i].rows[j + 1].jamMulai = now; });
    const next = root.querySelector(`[data-day="${i}"] [data-row="${j + 1}"] [data-k=jamMulai]`);
    if (next) next.value = now;
  } else if (res.action === 'ask') {
    const m = res.menit;
    const yes = await confirmDialog(`Jam selesai kegiatan ${j + 1} berubah ${old} → ${now}. Geser jam kegiatan berikutnya di hari ini?`,
      { ok: `Geser (${m > 0 ? '+' : ''}${m} menit)`, cancel: 'Tidak' });
    if (!yes) return;
    let clamped = false;
    ctx.change((r) => { ({ rows: r.days[i].rows, clamped } = shiftJam(r.days[i].rows, j + 1, m)); }, { redraw: true });
    if (clamped) toast('Sebagian jam melewati batas hari dan dibatasi 00:00–23:59. Periksa kembali.', 'error');
  }
}

export function bind(root, ctx) {
  on(root, 'focusin', '[data-k=jamSelesai]', (e, t) => { t.dataset.old = t.value; });
  on(root, 'focusout', '[data-k=jamSelesai]', (e, t) => chainNext(root, ctx, t));
  on(root, 'input', '[data-k]', (e, t) => {
    const { i, j } = pos(t);
    ctx.change((r) => { r.days[i].rows[j][t.dataset.k] = t.value; });
    const h = t.parentElement.querySelector('[data-hint]');
    if (h) { h.hidden = !KODE_RE.test(t.value); h.textContent = `Di PDF: ${fillPlaceholders(t.value, dayVars(ctx.report, i))}`; }
    updateKodeWarn(t, { jumlah: dayDesaIds(ctx.report.days[i]).length });
  });
  on(root, 'change', '[data-day-desa]', (e, t) => {
    const { i } = pos(t);
    ctx.change((r) => { retargetDayDesa(r, i, t.value, Number(t.dataset.pos)); }, { redraw: true });
  });
  on(root, 'click', '[data-add-tempat]', (e, t) => {
    const { i } = pos(t), ids = dayDesaIds(ctx.report.days[i]);
    const baru = ctx.report.tempatTugas.find((x) => !ids.includes(x.desaId));
    if (!baru) return toast('Semua Tempat Tugas sudah dipakai di hari ini. Tambahkan tempat lain di langkah Identitas dulu.');
    ctx.change((r) => { retargetDayDesa(r, i, baru.desaId, ids.length); }, { redraw: true });
    document.querySelector(`[data-day="${i}"] [data-day-desa][data-pos="${ids.length}"]`)?.focus();
  });
  on(root, 'click', '[data-del-tempat]', (e, t) => {
    const { i } = pos(t);
    ctx.change((r) => { hapusTempatHari(r, i, Number(t.dataset.delTempat)); }, { redraw: true });
  });
  on(root, 'click', '[data-add-row]', (e, t) => addRows(ctx, pos(t).i, [{}]));
  on(root, 'click', '[data-from-template]', (e, t) => pickTemplates(ctx, pos(t).i));
  on(root, 'click', '[data-move]', (e, t) => {
    const { i, j } = pos(t), k = j + Number(t.dataset.move);
    ctx.change((r) => { const rows = r.days[i].rows; [rows[j], rows[k]] = [rows[k], rows[j]]; }, { redraw: true });
  });
  on(root, 'click', '[data-del-row]', async (e, t) => {
    const { i, j } = pos(t);
    const row = ctx.report.days[i].rows[j];
    if ((row.kegiatan || row.hasil) && !(await confirmDialog('Hapus baris kegiatan ini?', { ok: 'Hapus', danger: true }))) return;
    ctx.change((r) => { r.days[i].rows.splice(j, 1); }, { redraw: true });
  });
}
