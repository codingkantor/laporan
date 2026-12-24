// Admin: master data generik — Desa & Kecamatan, Template Kegiatan, Kategori Foto (blueprint §7.7; mockup admin_master_data).
import { html, icon, mount, on, toast, formDialog } from '../ui.js';
import { watchMaster, saveMaster, saveMasterBatch } from '../services/data.js';
import { toDesa, parseWilayahTsv, titleCase, generateKode } from '../lib/wilayah.js';
import { JENIS_TEMPAT, jenisTempat, namaTempat } from '../lib/text.js';
import { SEED_DESA } from '../seed-desa.js';
import { SEED_TEMPLATES, SEED_CATEGORIES } from '../seed.js';
import { adminPage, viewRoot } from './layout.js';
import { kodeHint, kodeWarn, updateKodeWarn } from './kode-help.js';

const KINDS = {
  desa: {
    coll: 'desa', href: '#/admin/desa', title: 'Desa & Kecamatan', noun: 'Tempat',
    // Desa/kelurahan per kecamatan dulu, lalu instansi, perusahaan, dan tempat lain.
    sort: (a, b) => (a.kecamatan && berKec(a) ? 0 : 1) - (b.kecamatan && berKec(b) ? 0 : 1)
      || (a.kecamatan || '').localeCompare(b.kecamatan || '') || a.nama.localeCompare(b.nama),
    row: (d) => html`<td class="p-gutter-md">${namaTempat(d)}</td><td class="p-gutter-md">${JENIS_TEMPAT[jenisTempat(d)]}</td>
      <td class="p-gutter-md">${d.kecamatan || '–'}</td><td class="p-gutter-md font-mono text-body-sm">${d.id}</td>`,
    head: ['Nama Tempat', 'Jenis', 'Kecamatan', 'Kode BPS'],
    form: (d) => html`
      <label class="flex flex-col"><span class="field-label">Jenis tempat</span>
        <select class="field" name="jenis">${Object.entries(JENIS_TEMPAT).map(([k, v]) => html`<option value="${k}" ${k === jenisTempat(d || {}) ? html`selected` : ''}>${v}</option>`)}</select></label>
      <label class="flex flex-col"><span class="field-label">Nama (tanpa kata "Desa"/"Kelurahan")</span><input class="field" name="nama" required value="${d?.nama || ''}"></label>
      <label class="flex flex-col"><span class="field-label">Kecamatan (wajib untuk desa/kelurahan)</span><input class="field" name="kecamatan" value="${d?.kecamatan || ''}"></label>
      <div class="flex flex-col"><span class="field-label">Kode BPS (10 digit)</span>
        <div class="flex gap-gutter-sm"><input class="field font-mono" name="id" required pattern="8109\\d{6}" value="${d?.id || '8109'}" ${d ? html`readonly` : ''} aria-label="Kode BPS">
          ${d ? '' : html`<button type="button" data-gen-kode class="btn-tonal shrink-0">${icon('refresh', 'text-[20px]')}Buat kode</button>`}</div>
        <span class="mt-gutter-xs text-body-sm text-light-on-surface-variant">Desa: pakai kode resmi BPS bila ada. Instansi/perusahaan: tekan Buat kode.</span></div>`,
    read: (fd) => {
      const id = fd.get('id').trim(), jenis = fd.get('jenis');
      return { id, jenis, nama: titleCase(fd.get('nama')), kecamatan: titleCase(fd.get('kecamatan')), kodeKecamatan: id.slice(4, 7) };
    },
    seed: () => SEED_DESA.map(toDesa),
  },
  template: {
    coll: 'activityTemplates', href: '#/admin/template', title: 'Template Kegiatan', noun: 'Template', ordered: true,
    hint: html`Kode {…} di Kegiatan dan Hasil diganti sesuai tempat tugas hari itu saat PDF dibuat. <a href="#/kode" class="font-label text-light-secondary underline">Panduan kode</a>`,
    row: (t) => html`<td class="p-gutter-md"><div class="font-label text-label-lg">${t.kegiatan}</div><div class="text-body-sm text-light-on-surface-variant">Hasil: ${t.hasil || '–'}</div></td>`,
    head: ['Kegiatan → Hasil'],
    form: (t) => html`
      <label class="flex flex-col"><span class="field-label">Kegiatan</span><textarea class="field" rows="2" name="kegiatan" required>${t?.kegiatan || ''}</textarea>${kodeWarn(t?.kegiatan)}</label>
      <label class="flex flex-col"><span class="field-label">Hasil kegiatan</span><textarea class="field" rows="3" name="hasil">${t?.hasil || ''}</textarea>${kodeWarn(t?.hasil)}</label>
      ${kodeHint({ link: false })}`,
    read: (fd) => ({ kegiatan: fd.get('kegiatan').trim(), hasil: fd.get('hasil') }),
    seed: () => SEED_TEMPLATES,
  },
  kategori: {
    coll: 'photoCategories', href: '#/admin/kategori', title: 'Kategori Foto', noun: 'Kategori', ordered: true,
    hint: html`Grup foto per tempat tugas; {tempat}, {desa}, {kecamatan} diganti sesuai tempatnya. Grup kosong tidak dicetak di PDF. <a href="#/kode" class="font-label text-light-secondary underline">Panduan kode</a>`,
    row: (c) => html`<td class="p-gutter-md">${c.judul}</td>`,
    head: ['Judul grup'],
    form: (c) => html`<label class="flex flex-col"><span class="field-label">Judul grup</span><input class="field" name="judul" required value="${c?.judul || ''}">${kodeWarn(c?.judul, { foto: true })}</label>
      ${kodeHint({ foto: true, link: false })}`,
    read: (fd) => ({ judul: fd.get('judul').trim() }),
    seed: () => SEED_CATEGORIES,
  },
};

const byUrutan = (a, b) => (a.urutan ?? 0) - (b.urutan ?? 0);
const berKec = (d) => ['desa', 'kelurahan'].includes(jenisTempat(d));

export function renderMaster(el, kind) {
  el = viewRoot(el);
  const K = KINDS[kind];
  let items = null, query = '';

  const draw = () => {
    const list = items ? [...items].sort(K.sort || byUrutan) : [];
    const q = query.trim().toLowerCase();
    const shown = q ? list.filter((x) => JSON.stringify(x).toLowerCase().includes(q)) : list;
    const aktif = list.filter((x) => x.aktif !== false);
    const sub = kind === 'desa'
      ? `Kabupaten Buru Selatan • ${new Set(aktif.filter(berKec).map((d) => d.kecamatan)).size} kecamatan, ${aktif.filter(berKec).length} desa/kelurahan, ${aktif.filter((d) => !berKec(d)).length} tempat lain aktif`
      : `${aktif.length} aktif dari ${list.length}`;
    mount(el, adminPage(K.href, K.title, K.hint || 'Kelola desa, instansi, dan tempat lain yang dipilih petugas di Tempat Tugas', html`
      <section class="card overflow-hidden">
        <div class="flex flex-wrap items-center gap-gutter-sm border-b border-light-outline-variant p-gutter-lg">
          <div class="mr-auto"><h2 class="font-headline text-title-lg">${K.title}</h2><p class="text-body-sm text-light-on-surface-variant" data-sub>${items ? sub : 'Memuat…'}</p></div>
          ${items && !items.length ? html`<button type="button" data-seed class="btn-secondary">${icon('playlist_add', 'text-[20px]')}Isi data awal</button>` : ''}
          ${kind === 'desa' ? html`<button type="button" data-import class="btn-tonal">${icon('upload_file', 'text-[20px]')}Impor Daftar Desa</button>` : ''}
          <button type="button" data-add class="btn-primary">${icon('add', 'text-[20px]')}Tambah ${K.noun}</button>
        </div>
        ${kind === 'desa' && list.length ? html`<div class="border-b border-light-outline-variant p-gutter-md"><input type="search" class="field" data-q value="${query}" placeholder="Cari tempat atau kecamatan…" aria-label="Cari"></div>` : ''}
        <div class="max-h-[70vh] overflow-auto"><table class="w-full text-left font-body text-body-md">
          <thead class="sticky top-0 z-10 bg-light-surface-container-low font-label text-label-md"><tr>
            ${K.ordered ? html`<th class="w-10 p-gutter-md">No</th>` : ''}${K.head.map((h) => html`<th class="p-gutter-md">${h}</th>`)}
            <th class="p-gutter-md">Status</th><th class="p-gutter-md text-right">Aksi</th></tr></thead>
          <tbody>${shown.map((x, i) => html`<tr class="border-t border-light-outline-variant" data-id="${x.id}">
            ${K.ordered ? html`<td class="p-gutter-md">${i + 1}</td>` : ''}${K.row(x)}
            <td class="p-gutter-md">${x.aktif === false ? html`<span class="chip-error">Nonaktif</span>` : html`<span class="chip-done">Aktif</span>`}</td>
            <td class="whitespace-nowrap p-gutter-md text-right">
              ${K.ordered ? html`<button type="button" data-move="-1" class="rounded p-1 disabled:opacity-30" aria-label="Naikkan" ${i === 0 ? html`disabled` : ''}>${icon('arrow_upward', 'text-[20px]')}</button>
                <button type="button" data-move="1" class="rounded p-1 disabled:opacity-30" aria-label="Turunkan" ${i === shown.length - 1 ? html`disabled` : ''}>${icon('arrow_downward', 'text-[20px]')}</button>` : ''}
              <button type="button" data-toggle class="btn-sm btn-tonal">${x.aktif === false ? 'Aktifkan' : 'Nonaktifkan'}</button>
              <button type="button" data-edit class="btn-sm btn-tonal">Ubah</button></td></tr>`)}</tbody>
        </table></div>
      </section>`));
  };

  const find = (t) => items.find((x) => x.id === t.closest('[data-id]').dataset.id);
  const nextUrutan = () => Math.max(0, ...items.map((x) => x.urutan ?? 0)) + 1;
  // Penulisan tidak ditunggu (offline: promise baru selesai saat tersambung); galat dilaporkan.
  const fail = (e) => toast(`Gagal menyimpan: ${e.message}`, 'error');

  async function edit(x) {
    const asked = formDialog(x ? `Ubah ${K.noun}` : `Tambah ${K.noun}`, html`<div class="flex flex-col gap-gutter-md">${K.form(x)}</div>`);
    // Tombol "Buat kode" ada di dalam dialog (di luar el): kode unik dari jenis dan kecamatan yang sedang diisi.
    const dlg = document.body.lastElementChild;
    dlg.addEventListener('input', (e) => updateKodeWarn(e.target, { foto: kind === 'kategori' }));
    dlg.querySelector('[data-gen-kode]')?.addEventListener('click', () => {
      const f = dlg.querySelector('form').elements;
      const kode = generateKode(items, { kecamatan: f.namedItem('kecamatan').value, jenis: f.namedItem('jenis').value });
      if (kode) f.namedItem('id').value = kode; else toast('Kode untuk kecamatan ini sudah habis.', 'error');
    });
    const fd = await asked;
    if (!fd) return;
    const data = K.read(fd);
    if (kind === 'desa' && !x && items.some((d) => d.id === data.id)) return toast(`Kode ${data.id} sudah ada.`, 'error');
    if (kind === 'desa' && berKec(data) && !data.kecamatan) return toast('Kecamatan wajib diisi untuk desa/kelurahan.', 'error');
    saveMaster(K.coll, { ...(x ? { id: x.id } : {}), ...data, ...(x ? {} : { aktif: true, ...(K.ordered ? { urutan: nextUrutan() } : {}) }) }).catch(fail);
  }

  on(el, 'click', '[data-add]', () => edit(null));
  on(el, 'click', '[data-edit]', (e, t) => edit(find(t)));
  on(el, 'click', '[data-toggle]', (e, t) => { const x = find(t); saveMaster(K.coll, { id: x.id, aktif: x.aktif === false }).catch(fail); });
  on(el, 'click', '[data-move]', (e, t) => {
    const list = [...items].sort(byUrutan);
    const i = list.findIndex((x) => x.id === t.closest('[data-id]').dataset.id), j = i + Number(t.dataset.move);
    // Urutan ditulis ulang 1..n agar nilai ganda/kosong dari data lama ikut rapi.
    [list[i], list[j]] = [list[j], list[i]];
    saveMasterBatch(K.coll, list.map((x, k) => ({ id: x.id, urutan: k + 1 }))).catch(fail);
  });
  on(el, 'click', '[data-seed]', () => {
    const data = K.seed().map((x) => ({ ...x, aktif: true }));
    saveMasterBatch(K.coll, data).catch(fail);
    toast(`${data.length} data awal ditambahkan.`);
  });
  on(el, 'click', '[data-import]', async () => {
    const fd = await formDialog('Impor Daftar Desa', html`<p class="text-body-sm text-light-on-surface-variant">Tempel baris dari Excel master wilayah BPS (ID SLS, Kode Provinsi, …, Nama Desa, Kode SLS, Nama SLS). Desa yang kodenya sudah ada dilewati.</p>
      <textarea class="field font-mono text-body-sm" rows="8" name="tsv" required></textarea>`, { ok: 'Impor' });
    if (!fd) return;
    const parsed = parseWilayahTsv(fd.get('tsv'));
    const have = new Set(items.map((d) => d.id));
    const baru = parsed.filter((d) => !have.has(d.id)).map((d) => ({ ...d, aktif: true }));
    if (baru.length) saveMasterBatch(K.coll, baru).catch(fail);
    toast(parsed.length ? `${baru.length} desa baru ditambahkan (${parsed.length - baru.length} sudah ada).` : 'Tidak ada baris master wilayah yang dikenali.', parsed.length ? 'info' : 'error');
  });
  on(el, 'input', '[data-q]', (e, t) => {
    query = t.value; draw();
    const s = el.querySelector('[data-q]'); s.focus(); s.setSelectionRange(s.value.length, s.value.length);
  });

  draw();
  return watchMaster(K.coll, (list) => { items = list; draw(); });
}
