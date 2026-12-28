// Langkah 1: Identitas + baca surat tugas (blueprint §7.2 Langkah 1, §7.3; mockup buat_laporan_identitas).
import { html, icon, on, toast, confirmDialog, formDialog } from '../ui.js';
import { formatTempatTugas, extractNamaSurvei, namaTempat, tempatLengkap, jenisTempat } from '../lib/text.js';
import { formatTanggalTugas, formatHariTanggal, daysInRange } from '../lib/dates.js';
import { syncDays, buildFotoSections, applySuratTugas, fillDayDesa, untukOrangLain, atasNama } from '../lib/report-model.js';
import { state } from '../state.js';
import { parseSuratTugas } from '../lib/surat-tugas.js';
import { matchDesa } from '../lib/desa-match.js';
import { compressImage } from '../services/images.js';
import { callGateway, blobToBase64 } from '../services/gateway.js';
import { queueOcr } from '../services/uploads.js';
import { pickPhotos } from './photo-source.js';
import { getResult, deleteResult } from '../services/idb.js';

const NOTE = {
  ok: ['bg-light-success-container text-light-on-success-container', 'check_circle', 'Surat Tugas terbaca — silakan periksa kembali sebelum lanjut.'],
  queued: ['bg-light-warning-container text-light-on-warning-container', 'schedule', 'Foto surat tugas disimpan. Akan dibaca otomatis saat ada sinyal; Anda tetap bisa mengisi manual.'],
  busy: ['bg-light-surface-container-low text-light-on-surface-variant', 'hourglass_top', 'Membaca surat tugas…'],
};

const note = (kind) => {
  if (!kind) return '';
  const [cls, ic, text] = NOTE[kind];
  return html`<div class="flex items-start gap-gutter-sm rounded px-gutter-md py-gutter-sm font-body text-body-sm ${cls}">${icon(ic, 'text-[20px]')}<span>${text}</span></div>`;
};

const preview = (text) => html`<div class="rounded bg-light-surface-container-low px-gutter-md py-gutter-sm">
  <span class="font-label text-label-sm text-light-on-surface-variant">Format di PDF: </span><span class="font-body text-body-sm text-light-on-surface">${text}</span></div>`;

function desaResults(ctx, raw) {
  const typed = raw.trim().replace(/\s+/g, ' '), q = typed.toLowerCase();
  if (!q) return '';
  const chosen = new Set(ctx.report.tempatTugas.map((t) => t.desaId));
  const hits = ctx.master.desa.filter((d) => !chosen.has(d.id)
    && (d.nama.toLowerCase().includes(q) || (d.kecamatan || '').toLowerCase().includes(q))).slice(0, 8);
  // Tempat yang tidak ada di daftar admin (mis. perusahaan sekali kunjungan) bisa ditambahkan apa adanya.
  const manual = html`<li><button type="button" data-add-manual class="flex w-full items-center gap-gutter-sm px-gutter-md py-gutter-sm text-left text-light-primary hover:bg-light-surface-container-low">
    ${icon('add', 'text-[20px]')}<span class="font-body text-body-md">Tambah "<b>${typed}</b>" sebagai tempat tugas</span></button></li>`;
  const note = !ctx.master.desa.length ? (ctx.master.desaLoaded ? 'Daftar tempat belum diisi admin.' : 'Memuat daftar tempat…') : hits.length ? '' : 'Tidak ada di daftar.';
  return html`${note ? html`<p class="px-gutter-xs pb-gutter-xs font-body text-body-sm text-light-on-surface-variant">${note}</p>` : ''}
    <ul class="card divide-y divide-light-outline-variant overflow-hidden">${hits.map((d) => html`<li>
    <button type="button" data-add-desa="${d.id}" class="flex w-full items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm text-left hover:bg-light-surface-container-low">
      <span class="font-body text-body-md">${namaTempat(d)}</span>${d.kecamatan ? html`<span class="font-body text-body-sm text-light-on-surface-variant">Kec. ${d.kecamatan}</span>` : ''}</button></li>`)}${manual}</ul>`;
}

const petugasOptions = (ctx) => html`${ctx.master.petugas.map((p) => html`<option value="${p.nama}"></option>`)}`;

export function view(ctx) {
  const r = ctx.report;
  const translok = r.jenis === 'translok';
  const jenisBtn = (val, label) => html`<button type="button" role="radio" aria-checked="${r.jenis === val}" data-jenis="${val}"
    class="rounded py-gutter-sm font-label text-label-md ${r.jenis === val ? 'bg-light-primary text-light-on-primary' : 'text-light-on-surface-variant hover:bg-light-surface-container'}">${label}</button>`;
  const dateInput = (which, label, value, min) => html`<label class="flex flex-col"><span class="field-label">${label}</span>
    <input type="date" class="field" data-date="${which}" value="${value}" ${min ? html`min="${min}"` : ''}></label>`;

  return html`
  <section class="card flex flex-col gap-gutter-md p-gutter-lg">
    <div class="flex gap-gutter-md">
      <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-light-secondary-container text-light-on-secondary-container">${icon('document_scanner')}</div>
      <div><h2 class="font-headline text-title-lg">Isi Otomatis dari Surat Tugas</h2>
        <p class="font-body text-body-sm text-light-on-surface-variant">Potret surat tugas, pilih dari galeri, tempel, atau ambil dari link untuk membaca nomor surat, kegiatan, desa tujuan, tanggal, dan anggaran.</p></div>
    </div>
    <button type="button" class="btn-secondary w-full" data-ocr-pick>${icon('photo_camera')}Foto Surat Tugas</button>
    <div data-ocr-note>${note(ctx.ocrNote)}</div>
  </section>

  <section class="card flex flex-col gap-gutter-lg p-gutter-lg">
    <div class="flex flex-col gap-gutter-xs">
      <label class="field-label" for="atas-nama">Laporan atas nama</label>
      <input id="atas-nama" class="field" list="petugas-list" data-atas-nama value="${r.userName}" autocomplete="off" enterkeyhint="done">
      <datalist id="petugas-list" data-petugas-list>${petugasOptions(ctx)}</datalist>
      <p class="font-body text-body-sm ${untukOrangLain(r) ? 'text-light-secondary' : 'text-light-on-surface-variant'}">${untukOrangLain(r)
        ? 'Dibuatkan untuk orang lain: tanda tangan dikosongkan, ditandatangani manual.'
        : 'Bawaan nama Anda. Ganti bila membuatkan laporan petugas lain (pilih dari daftar atau ketik nama).'}</p>
    </div>

    <div class="flex flex-col gap-gutter-xs">
      <span class="field-label" id="jenis-label">Jenis Laporan</span>
      <div role="radiogroup" aria-labelledby="jenis-label" class="grid grid-cols-2 gap-1 rounded border border-light-outline-variant bg-light-surface-container-low p-1">
        ${jenisBtn('translok', 'Translok (1 Hari)')}${jenisBtn('perjadin', 'Perjalanan Dinas')}</div>
      <p class="font-body text-body-sm text-light-on-surface-variant">Otomatis sesuai rentang tanggal tugas, dapat diubah manual.</p>
    </div>

    <label class="flex flex-col"><span class="field-label">Nomor Surat Tugas</span>
      <input class="field font-mono" data-field="nomorSurat" value="${r.nomorSurat}" autocomplete="off"></label>
    <label class="flex flex-col"><span class="field-label">Kegiatan</span>
      <textarea class="field" rows="2" data-field="kegiatan">${r.kegiatan}</textarea></label>
    <label class="flex flex-col"><span class="field-label">Nama Survei (untuk template {survei})</span>
      <input class="field" data-field="namaSurvei" value="${r.namaSurvei}" autocomplete="off"></label>

    <div class="flex flex-col gap-gutter-sm">
      <label for="desa-search" class="field-label">Tempat Tugas (Desa, Instansi, atau Tempat Lain)</label>
      <div class="relative flex items-center">${icon('search', 'pointer-events-none absolute left-3 text-[20px] text-light-on-surface-variant')}
        <input id="desa-search" type="search" class="field pl-10" placeholder="Cari atau ketik nama tempat..." data-desa-search autocomplete="off"></div>
      <div data-desa-results></div>
      ${r.tempatTugas.length ? html`<div class="flex flex-wrap gap-gutter-xs">${r.tempatTugas.map((t) => html`
        <span class="inline-flex items-center gap-1 rounded-full bg-light-primary-container py-1 pl-2.5 pr-1 font-label text-label-sm text-light-on-primary-container">
          ${tempatLengkap(t)}${t.kecamatan ? ` (${t.kecamatan})` : ''}
          <button type="button" data-remove-desa="${t.desaId}" class="rounded-full p-0.5 hover:bg-white/20" aria-label="Hapus ${namaTempat(t)}">${icon('close', 'text-[14px]')}</button></span>`)}</div>
        ${preview(formatTempatTugas(r.tempatTugas))}` : ''}
    </div>

    <div class="flex flex-col gap-gutter-sm">
      ${translok ? dateInput('mulai', 'Tanggal Tugas', r.tanggalMulai)
        : html`<div class="grid grid-cols-2 gap-gutter-sm">${dateInput('mulai', 'Tanggal Mulai', r.tanggalMulai)}${dateInput('selesai', 'Tanggal Selesai', r.tanggalSelesai, r.tanggalMulai)}</div>`}
      ${r.tanggalMulai ? preview(formatTanggalTugas(r.tanggalMulai, r.tanggalSelesai || r.tanggalMulai)) : ''}
    </div>

    <label class="flex flex-col"><span class="field-label">Pembebanan Anggaran</span>
      <input class="field font-mono" data-field="pembebanan" value="${r.pembebanan}" autocomplete="off"></label>
  </section>`;
}

export function bind(root, ctx) {
  ctx.refreshPetugas = () => {
    const dl = root.querySelector('[data-petugas-list]');
    if (dl?.isConnected) dl.innerHTML = String(petugasOptions(ctx));
  };
  // Enter = selesai mengetik. preventDefault: tanpa ini Enter yang sama langsung menekan tombol di dialog konfirmasi.
  on(root, 'keydown', '[data-atas-nama]', (e, t) => { if (e.key === 'Enter') { e.preventDefault(); t.blur(); } });
  on(root, 'change', '[data-atas-nama]', async (e, t) => {
    if (await setAtasNama(ctx, t.value)) return;
    const input = root.querySelector('[data-atas-nama]'); // kolom bisa sudah digambar ulang
    if (input) input.value = ctx.report.userName;
  });

  on(root, 'input', '[data-field]', (e, t) => {
    const key = t.dataset.field, value = t.value;
    ctx.change((r) => {
      r[key] = value;
      if (key === 'namaSurvei') r.namaSurveiManual = value.trim() !== '';
      if (key === 'kegiatan' && !r.namaSurveiManual) {
        r.namaSurvei = extractNamaSurvei(value);
        root.querySelector('[data-field=namaSurvei]').value = r.namaSurvei;
      }
    });
  });

  on(root, 'click', '[data-jenis]', (e, t) => {
    const r = ctx.report;
    if (t.dataset.jenis === 'translok') commit(ctx, { jenis: 'translok', tanggalSelesai: r.tanggalMulai });
    else ctx.change((x) => { x.jenis = 'perjadin'; }, { redraw: true });
  });

  // Saat tahun diketik, browser mengirim change di tiap angka ("2" = tahun 0002). Tanggal yang diketik baru
  // dipakai saat kolom ditinggalkan atau Enter; yang dipilih di kalender langsung dipakai.
  let ditekan = false;
  root.addEventListener('pointerdown', () => { ditekan = true; }, true);
  for (const type of ['pointerup', 'pointercancel']) root.addEventListener(type, () => { ditekan = false; }, true);
  on(root, 'keydown', '[data-date]', (e, t) => {
    if (e.key === 'Enter') { e.preventDefault(); t.blur(); } else if (/^(\d|Backspace|Delete|Arrow(Up|Down))$/.test(e.key)) t.dataset.diketik = '';
  });
  on(root, 'change', '[data-date]', (e, t) => { if (!('diketik' in t.dataset)) terapkanTanggal(ctx, t); });
  on(root, 'focusout', '[data-date]', (e, t) => {
    if (!('diketik' in t.dataset)) return;
    delete t.dataset.diketik;
    const tuju = e.relatedTarget?.dataset, kolom = ['date', 'field'].find((k) => tuju?.[k]);
    const terapkan = async () => {
      await terapkanTanggal(ctx, t);
      if (kolom) document.querySelector(`[data-${kolom}="${tuju[kolom]}"]`)?.focus();
    };
    // Menggambar ulang di tengah klik menghilangkan tombol yang sedang ditekan: tunggu kliknya selesai.
    if (ditekan) window.addEventListener('pointerup', () => setTimeout(terapkan), { once: true }); else terapkan();
  });

  const search = root.querySelector('[data-desa-search]'), results = root.querySelector('[data-desa-results]');
  ctx.refreshDesa = () => { if (search.isConnected) results.innerHTML = String(desaResults(ctx, search.value)); };
  on(root, 'input', '[data-desa-search]', ctx.refreshDesa);
  on(root, 'click', '[data-add-desa]', (e, t) => {
    const d = ctx.master.desa.find((x) => x.id === t.dataset.addDesa);
    if (d) commit(ctx, { tempatTugas: [...ctx.report.tempatTugas, { desaId: d.id, desa: d.nama, kecamatan: d.kecamatan || '', jenis: jenisTempat(d) }] });
  });
  on(root, 'click', '[data-add-manual]', () => {
    const nama = search.value.trim().replace(/\s+/g, ' ');
    if (!nama) return;
    const id = `manual-${Date.now().toString(36)}`;
    commit(ctx, { tempatTugas: [...ctx.report.tempatTugas, { desaId: id, desa: nama, kecamatan: '', jenis: 'lainnya' }] });
  });
  on(root, 'click', '[data-remove-desa]', (e, t) => {
    commit(ctx, { tempatTugas: ctx.report.tempatTugas.filter((x) => x.desaId !== t.dataset.removeDesa) });
  });

  on(root, 'click', '[data-ocr-pick]', async () => {
    const [file] = await pickPhotos({ title: 'Foto Surat Tugas' });
    if (file) readSuratTugas(ctx, file, root);
  });
}

// Ganti nama di laporan; nama orang lain dikonfirmasi dulu. false: dibatalkan atau tidak berubah.
async function setAtasNama(ctx, typed, opts) {
  const r = ctx.report;
  const next = atasNama(typed, ctx.master.petugas, { uid: r.userId, nama: state.profile.fullName }, opts);
  if (next.userName === r.userName && next.atasNamaUid === r.atasNamaUid) return false;
  if (next.atasNamaUid !== r.userId && !await confirmDialog(`Laporan ini akan dibuat atas nama ${next.userName}. `
    + 'Tanda tangan dikosongkan untuk ditandatangani manual. Lanjutkan?')) return false;
  ctx.change((x) => {
    x.userName = next.userName;
    x.atasNamaUid = next.atasNamaUid;
    x.pembuatNama ||= state.profile.fullName; // laporan lama
  }, { redraw: true });
  return true;
}

const MIN_TANGGAL = '2000-01-01', MAX_TANGGAL = '2100-12-31', MAX_HARI = 366;
const terlaluPanjang = (start, end) => start && end > start && daysInRange(start, end).length > MAX_HARI;

async function terapkanTanggal(ctx, t) {
  const r = ctx.report, mulai = t.dataset.date === 'mulai';
  if (t.value === (mulai ? r.tanggalMulai : r.tanggalSelesai) && !t.validity.badInput) return;
  const tolak = (msg) => { toast(msg, 'error'); ctx.redraw(); };
  if (t.validity.badInput) return tolak('Tanggal belum lengkap atau tidak ada di kalender. Tanggal sebelumnya dipakai lagi.');
  if (t.value && (t.value < MIN_TANGGAL || t.value > MAX_TANGGAL)) return tolak('Tahun harus antara 2000 dan 2100. Tanggal sebelumnya dipakai lagi.');
  const start = mulai ? t.value : r.tanggalMulai;
  let end = mulai ? r.tanggalSelesai : t.value;
  if (r.jenis === 'translok' || !end || end < start || (mulai && terlaluPanjang(start, end))) end = start;
  if (terlaluPanjang(start, end)) return tolak('Rentang tugas lebih dari 1 tahun. Periksa tanggalnya.');
  // Rentang lebih dari sehari selalu Perjalanan Dinas; satu hari mempertahankan pilihan petugas.
  await commit(ctx, { tanggalMulai: start, tanggalSelesai: end, jenis: start !== end ? 'perjadin' : r.jenis });
}

// Terapkan perubahan tanggal/tempat dengan konfirmasi bila ada isi yang akan terhapus.
async function commit(ctx, patch) {
  const r = ctx.report;
  const start = patch.tanggalMulai ?? r.tanggalMulai, end = patch.tanggalSelesai ?? r.tanggalSelesai;
  const tempat = patch.tempatTugas ?? r.tempatTugas;
  const { days, droppedWithData } = syncDays(r.days, start, end || start, tempat[0]?.desaId, r.templateDays);
  const lost = [];
  if (droppedWithData.length) lost.push(`Kegiatan pada hari berikut akan dihapus:\n${droppedWithData.map(formatHariTanggal).join('\n')}`);
  if (patch.tempatTugas) {
    const keep = new Set(tempat.map((t) => t.desaId));
    for (const s of r.fotoSections) {
      const n = s.custom ? 0 : s.groups.reduce((a, g) => a + g.photos.length, 0);
      if (n && !keep.has(s.desaId)) lost.push(`${s.judul} berisi ${n} foto dan akan dihapus dari laporan.`);
    }
  }
  if (lost.length && !(await confirmDialog(lost.join('\n\n'), { ok: 'Ya, hapus', danger: true }))) { ctx.redraw(); return; }
  ctx.change((x) => {
    Object.assign(x, patch);
    x.days = fillDayDesa(days, tempat);
    // Baris laporan salinan dipakai sampai semua harinya terbentuk (tanggal mulai biasanya diisi dulu).
    if (x.templateDays && x.days.length >= x.templateDays.length) x.templateDays = null;
    // Tanpa daftar kategori (belum termuat) bagian foto tidak dibangun ulang agar isinya tidak hilang.
    if (patch.tempatTugas && ctx.master.categories.length) x.fotoSections = buildFotoSections(tempat, ctx.master.categories, x.fotoSections);
  }, { redraw: true });
}

function setNote(ctx, root, kind) {
  ctx.ocrNote = kind;
  const box = root?.isConnected && root.querySelector('[data-ocr-note]');
  if (box) box.innerHTML = String(note(kind));
}

async function readSuratTugas(ctx, file, root) {
  let blob;
  try { ({ blob } = await compressImage(file)); } catch (e) { toast(e.message, 'error'); return; }
  const offline = async () => { await queueOcr(ctx.report.id, blob); setNote(ctx, root, 'queued'); };
  if (!navigator.onLine) return offline();
  setNote(ctx, root, 'busy');
  try {
    const { text } = await callGateway('ocr', { base64: await blobToBase64(blob) });
    setNote(ctx, root, null);
    await reviewAndApply(ctx, text);
  } catch (e) {
    if (e.code === 'NETWORK') return offline();
    setNote(ctx, root, null);
    toast(`Gagal membaca surat tugas: ${e.message}`, 'error');
  }
}

const unread = html`<span class="chip-wait ml-gutter-xs">tidak terbaca</span>`;

// Hasil OCR ditampilkan untuk diperiksa dan diedit; "Pakai" mengisi field laporan.
async function reviewAndApply(ctx, text) {
  await ctx.master.desaReady;
  const p = parseSuratTugas(text);
  const matched = matchDesa(p.tempatText, ctx.master.desa);
  const known = matched.filter((m) => m.desaId), unknown = matched.filter((m) => !m.desaId);
  const field = (name, label, value, tag = 'input') => html`<label class="flex flex-col"><span class="field-label">${label}${value ? '' : unread}</span>
    ${tag === 'textarea' ? html`<textarea class="field" rows="2" name="${name}">${value || ''}</textarea>` : html`<input class="field" name="${name}" value="${value || ''}">`}</label>`;
  const fd = await formDialog('Hasil Baca Surat Tugas', html`<div class="flex max-h-[60vh] flex-col gap-gutter-md overflow-y-auto">
    ${field('nomor', 'Nomor Surat Tugas', p.nomor)}
    ${field('atasNama', 'Laporan atas nama', p.nama)}
    ${field('kegiatan', 'Kegiatan', p.kegiatan, 'textarea')}
    <fieldset class="flex flex-col gap-gutter-xs"><legend class="field-label">Tempat Tugas${known.length ? '' : unread}</legend>
      ${known.map((m) => html`<label class="flex items-center gap-gutter-sm font-body text-body-md"><input type="checkbox" name="desa" value="${m.desaId}" checked> ${tempatLengkap(m)}${m.kecamatan ? ` (${m.kecamatan})` : ''}</label>`)}
      ${unknown.length ? html`<p class="font-body text-body-sm text-light-error">Tidak ada di daftar: ${unknown.map((m) => (m.detail ? tempatLengkap(m) : m.desa)).join(', ')}. Cari atau ketik manual setelah ini.</p>` : ''}
    </fieldset>
    <div class="grid grid-cols-2 gap-gutter-sm">
      <label class="flex flex-col"><span class="field-label">Mulai${p.tanggalMulai ? '' : unread}</span><input type="date" class="field" name="mulai" min="${MIN_TANGGAL}" max="${MAX_TANGGAL}" value="${p.tanggalMulai || ''}"></label>
      <label class="flex flex-col"><span class="field-label">Selesai${p.tanggalSelesai ? '' : unread}</span><input type="date" class="field" name="selesai" min="${MIN_TANGGAL}" max="${MAX_TANGGAL}" value="${p.tanggalSelesai || ''}"></label>
    </div>
    ${field('pembebanan', 'Pembebanan Anggaran', p.pembebanan)}
  </div>`, { ok: 'Pakai' });
  if (!fd) return;
  const desa = known.filter((m) => fd.getAll('desa').includes(m.desaId));
  const edited = { nomor: fd.get('nomor').trim(), kegiatan: fd.get('kegiatan').trim(), pembebanan: fd.get('pembebanan').trim(),
    tanggalMulai: fd.get('mulai'), tanggalSelesai: fd.get('selesai') };
  if (edited.tanggalSelesai && (edited.tanggalSelesai < edited.tanggalMulai || terlaluPanjang(edited.tanggalMulai, edited.tanggalSelesai))) {
    edited.tanggalSelesai = edited.tanggalMulai;
    toast('Tanggal selesai tidak cocok dengan tanggal mulai, jadi disamakan. Periksa lagi.', 'error');
  }
  ctx.ocrNote = 'ok';
  await commit(ctx, applySuratTugas(ctx.report, edited, desa));
  // Setelah isi surat: Batal hanya menolak nama. Kosong (tidak terbaca): nama laporan tidak diubah.
  if (fd.get('atasNama').trim()) await setAtasNama(ctx, fd.get('atasNama'), { asIs: true });
}

// Hasil OCR dari antrean (dibaca saat offline): hanya mengisi field yang masih kosong.
export async function applyQueuedOcr(ctx) {
  if (!ctx.master.desaLoaded || !ctx.report) return;
  const id = ctx.report.id;
  const res = await getResult(id);
  if (!res) return;
  await deleteResult(id);
  const p = parseSuratTugas(res.text);
  const patch = applySuratTugas(ctx.report, p, matchDesa(p.tempatText, ctx.master.desa), { onlyEmpty: true });
  ctx.ocrNote = 'ok';
  if (Object.keys(patch).length) await commit(ctx, patch);
  else ctx.redraw();
  toast(Object.keys(patch).length ? 'Surat tugas terbaca: field yang masih kosong sudah diisi. Silakan periksa.'
    : 'Surat tugas terbaca, tetapi semua field sudah terisi.');
}
