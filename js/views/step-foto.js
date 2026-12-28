// Langkah 3: Dokumentasi Foto (blueprint §7.2 Langkah 3, §7.4; mockup buat_laporan_foto_pratinjau_pdf).
import { html, icon, on, toast, confirmDialog, formDialog } from '../ui.js';
import { buildFotoSections, sameContent } from '../lib/report-model.js';
import { addPhoto, removePhoto, getImage } from '../services/uploads.js';
import { pickPhotos } from './photo-source.js';

export const MAX_PER_GROUP = 10;

const badge = (synced) => synced
  ? html`<span class="chip-done">${icon('check', 'text-[14px]')}Drive</span>`
  : html`<span class="chip-wait">${icon('schedule', 'text-[14px]')}Antre</span>`;

// Browser menghentikan unggahan saat aplikasi ditutup atau layar mati, jadi petugas perlu tahu masih ada yang antre.
const uploadHint = (r) => {
  const n = allPhotos(r).filter((p) => !r.driveFiles?.[p.id]).length;
  return html`<p data-upload-hint class="rounded bg-light-warning-container px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-warning-container" ${n ? '' : html`hidden`}>${n} foto belum terunggah ke Drive. Biarkan aplikasi terbuka: unggahan berhenti bila aplikasi ditutup atau layar HP mati.</p>`;
};

const btn = (attrs, ic, label) => html`<button type="button" ${attrs} aria-label="${label}" title="${label}"
  class="rounded-full bg-black/55 p-1 text-white hover:bg-black/75 disabled:opacity-30">${icon(ic, 'text-[18px]')}</button>`;

function photoView(r, p, k, n) {
  return html`<figure class="relative overflow-hidden rounded border border-light-outline-variant bg-light-surface-container" data-photo="${p.id}" data-k="${k}">
    <img data-thumb="${p.id}" alt="Foto ${k + 1}" class="aspect-[4/3] w-full object-cover">
    <div class="absolute left-1 top-1 flex gap-1">
      ${btn(html`data-pmove="-1" ${k === 0 ? html`disabled` : ''}`, 'arrow_back', 'Geser ke depan')}
      ${btn(html`data-pmove="1" ${k === n - 1 ? html`disabled` : ''}`, 'arrow_forward', 'Geser ke belakang')}
    </div>
    <div class="absolute right-1 top-1">${btn(html`data-pdel`, 'delete', 'Hapus foto')}</div>
    <div class="absolute bottom-1 right-1" data-badge>${badge(r.driveFiles?.[p.id])}</div>
  </figure>`;
}

function groupView(r, g, si, gi) {
  const n = g.photos.length;
  return html`<div class="flex flex-col gap-gutter-sm border-t border-light-outline-variant pt-gutter-md" data-s="${si}" data-g="${gi}">
    <div class="flex items-center justify-between gap-gutter-sm">
      <h3 class="font-label text-label-lg">${g.judul || 'Foto'}${n ? html` <span class="text-light-on-surface-variant">(${n})</span>` : ''}</h3>
      ${n < MAX_PER_GROUP ? html`<button type="button" data-add-photo class="btn-sm btn bg-light-secondary-container text-light-on-secondary-container">${icon('add_a_photo', 'text-[18px]')}Tambah</button>` : html`<span class="font-label text-label-sm text-light-on-surface-variant">Maks ${MAX_PER_GROUP} foto</span>`}
    </div>
    ${n ? html`<div class="grid grid-cols-2 gap-gutter-sm">${g.photos.map((p, k) => photoView(r, p, k, n))}</div>` : ''}
  </div>`;
}

export function view(ctx) {
  const r = ctx.report;
  if (!r.fotoSections.length) {
    return html`<p class="card p-gutter-lg font-body text-body-md text-light-on-surface-variant">${r.tempatTugas.length
      ? 'Memuat kategori foto…' : 'Pilih Tempat Tugas di langkah Identitas; bagian foto per desa terbentuk otomatis.'}</p>
      <button type="button" data-add-section class="btn w-full border border-dashed border-light-outline text-light-primary">${icon('add', 'text-[20px]')}Bagian Tambahan (Transport)</button>`;
  }
  return html`<section class="card flex flex-col gap-gutter-md p-gutter-lg">
    ${uploadHint(r)}
    ${r.fotoSections.map((s, si) => html`<div class="flex flex-col gap-gutter-md ${si ? 'border-t-4 border-light-surface-container pt-gutter-lg' : ''}">
      <div class="flex items-start justify-between gap-gutter-sm">
        <h2 class="font-headline text-title-lg">${s.judul}</h2>
        ${s.custom ? html`<button type="button" data-del-section="${si}" class="rounded p-1 text-light-error hover:bg-light-error-container" aria-label="Hapus bagian ${s.judul}">${icon('delete', 'text-[20px]')}</button>` : ''}
      </div>
      ${s.groups.map((g, gi) => groupView(r, g, si, gi))}
    </div>`)}
    <button type="button" data-add-section class="btn w-full border border-dashed border-light-outline text-light-primary">${icon('add', 'text-[20px]')}Bagian Tambahan (Transport)</button>
  </section>`;
}

// Thumbnail dari blob lokal (atau Drive bila foto dibuat di perangkat lain); URL disimpan per editor.
export async function loadThumbs(root, ctx) {
  for (const img of root.querySelectorAll('img[data-thumb]')) {
    const id = img.dataset.thumb;
    if (!ctx.thumbs.has(id)) {
      const rec = await getImage(ctx.report.id, id, ctx.report.driveFiles?.[id]).catch(() => null);
      ctx.thumbs.set(id, rec?.blob ? URL.createObjectURL(rec.blob) : null);
    }
    const url = ctx.thumbs.get(id);
    if (url) img.src = url; else img.alt = 'Foto belum tersedia di perangkat ini';
  }
}

export const allPhotos = (r) => r.fotoSections.flatMap((s) => s.groups.flatMap((g) => g.photos));

export function bind(root, ctx) {
  const r = ctx.report;
  // Bagian foto mengikuti Tempat Tugas dan kategori admin (kategori bisa termuat belakangan).
  if (ctx.master.categories.length) {
    const want = buildFotoSections(r.tempatTugas, ctx.master.categories, r.fotoSections);
    if (!sameContent(want, r.fotoSections)) {
      queueMicrotask(() => ctx.change((x) => { x.fotoSections = want; }, { redraw: true }));
      return;
    }
  }
  loadThumbs(root, ctx);
  ctx.refreshBadges = () => {
    root.querySelectorAll('[data-photo]').forEach((f) => {
      f.querySelector('[data-badge]').innerHTML = String(badge(ctx.report.driveFiles?.[f.dataset.photo]));
    });
    const hint = root.querySelector('[data-upload-hint]');
    if (hint) hint.outerHTML = String(uploadHint(ctx.report));
  };

  const at = (t) => {
    const g = t.closest('[data-g]'), f = t.closest('[data-photo]');
    return { si: Number(g.dataset.s), gi: Number(g.dataset.g), k: f ? Number(f.dataset.k) : -1 };
  };
  const photosOf = (x, si, gi) => x.fotoSections[si].groups[gi].photos;

  on(root, 'click', '[data-add-photo]', async (e, t) => {
    const { si, gi } = at(t);
    const files = await pickPhotos({ title: ctx.report.fotoSections[si].groups[gi].judul || 'Tambah Foto', multiple: true,
      max: MAX_PER_GROUP - photosOf(ctx.report, si, gi).length });
    const room = MAX_PER_GROUP - photosOf(ctx.report, si, gi).length;
    if (files.length > room) toast(`Maksimal ${MAX_PER_GROUP} foto per grup; ${files.length - room} foto tidak ditambahkan.`, 'error');
    // Tiap foto masuk laporan begitu selesai dikompres: tampil langsung, dan tidak tertinggal bila petugas pindah halaman.
    for (const f of files.slice(0, room)) {
      try {
        const a = await addPhoto(ctx.report.id, f);
        ctx.change((x) => { photosOf(x, si, gi).push({ id: a.id }); renumber(x); }, { redraw: true });
      } catch (err) { toast(`${f.name}: ${err.message}`, 'error'); }
    }
  });

  on(root, 'click', '[data-pmove]', (e, t) => {
    const { si, gi, k } = at(t), j = k + Number(t.dataset.pmove);
    ctx.change((x) => { const p = photosOf(x, si, gi); [p[k], p[j]] = [p[j], p[k]]; renumber(x); }, { redraw: true });
  });

  on(root, 'click', '[data-pdel]', async (e, t) => {
    const { si, gi, k } = at(t);
    if (!(await confirmDialog('Hapus foto ini dari laporan?', { ok: 'Hapus', danger: true }))) return;
    const id = photosOf(ctx.report, si, gi)[k].id;
    ctx.change((x) => { photosOf(x, si, gi).splice(k, 1); renumber(x); }, { redraw: true });
    removePhoto(ctx.report.id, id, ctx.report.driveFiles?.[id]).catch((err) => console.error('Gagal menghapus foto:', err));
  });

  on(root, 'click', '[data-add-section]', async () => {
    const fd = await formDialog('Bagian Tambahan', html`<label class="flex flex-col"><span class="field-label">Judul bagian</span>
      <input class="field" name="judul" required value="Dokumentasi Transport perjalanan dari "></label>`, { ok: 'Tambah' });
    const judul = fd?.get('judul').trim();
    if (judul) ctx.change((x) => { x.fotoSections.push({ desaId: null, judul, custom: true, groups: [{ judul: '', photos: [] }] }); }, { redraw: true });
  });

  on(root, 'click', '[data-del-section]', async (e, t) => {
    const si = Number(t.dataset.delSection);
    const s = ctx.report.fotoSections[si];
    const photos = s.groups.flatMap((g) => g.photos);
    if (!(await confirmDialog(`Hapus bagian "${s.judul}"${photos.length ? ` beserta ${photos.length} foto` : ''}?`, { ok: 'Hapus', danger: true }))) return;
    ctx.change((x) => { x.fotoSections.splice(si, 1); }, { redraw: true });
    for (const p of photos) removePhoto(ctx.report.id, p.id, ctx.report.driveFiles?.[p.id]).catch((err) => console.error(err));
  });
}

// "order" disimpan agar urutan tetap walau array dibaca ulang (blueprint §6).
function renumber(x) {
  for (const s of x.fotoSections) for (const g of s.groups) g.photos.forEach((p, i) => { p.order = i; });
}

