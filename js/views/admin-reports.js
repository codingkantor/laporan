// Admin: Pantau Laporan (blueprint §7.7). Filter bulan/jenis/status/petugas di server, survei di halaman yang termuat.
import { html, icon, mount, on, toast } from '../ui.js';
import { formatTanggalTugas } from '../lib/dates.js';
import { listReportsAdmin, watchUsers } from '../services/data.js';
import { getPdfBlob } from '../services/uploads.js';
import { callGateway } from '../services/gateway.js';
import { adminPage, viewRoot } from './layout.js';
import { JENIS, reportTitle } from './reports-list.js';

// Filter bertahan selama aplikasi terbuka (kembali dari "Lihat" tidak mengulang dari awal).
const filter = { bulan: '', jenis: '', status: '', userId: '', survei: '' };

// Buka alamat dari getUrl di tab baru; tabnya dibuka saat klik agar tidak diblokir browser.
async function bukaTab(getUrl, gagal) {
  const tab = window.open('', '_blank');
  try {
    const url = await getUrl();
    if (tab) tab.location.href = url; else window.open(url, '_blank');
  } catch (err) {
    tab?.close();
    toast(`${gagal}: ${err.message}`, 'error');
  }
}

export function renderAdminReports(el) {
  el = viewRoot(el);
  let items = [], last = null, more = false, loading = true, error = '', users = [], seq = 0;

  const select = (name, options) => html`<select class="field w-auto py-gutter-sm" data-f="${name}" aria-label="${name}">
    ${options.map(([v, label]) => html`<option value="${v}" ${filter[name] === v ? html`selected` : ''}>${label}</option>`)}</select>`;

  const draw = () => {
    const q = filter.survei.trim().toLowerCase();
    const shown = q ? items.filter((r) => `${r.namaSurvei} ${r.kegiatan}`.toLowerCase().includes(q)) : items;
    mount(el, adminPage('#/admin', 'Pantau Laporan', 'Semua laporan petugas yang sudah masuk (mode baca)', html`
      <section class="card overflow-hidden">
        <div class="flex flex-wrap items-center gap-gutter-sm border-b border-light-outline-variant p-gutter-lg">
          <h2 class="mr-auto font-headline text-title-lg">Daftar Laporan Masuk</h2>
          <button type="button" data-semua-bulan aria-pressed="${!filter.bulan}" class="btn-sm ${filter.bulan ? 'btn-tonal' : 'btn-primary'}">Semua bulan</button>
          <label class="flex items-center gap-gutter-xs font-body text-body-sm text-light-on-surface-variant">Bulan tugas
            <input type="month" class="field w-auto py-gutter-sm" data-f="bulan" value="${filter.bulan}"></label>
          ${select('jenis', [['', 'Semua Jenis'], ['translok', 'Translok'], ['perjadin', 'Perjalanan Dinas']])}
          ${select('status', [['', 'Semua Status'], ['draft', 'Draft'], ['selesai', 'Selesai']])}
          ${select('userId', [['', 'Semua Petugas'], ...users.map((u) => [u.id, u.fullName])])}
          <input type="search" class="field w-44 py-gutter-sm" data-f="survei" value="${filter.survei}" placeholder="Cari survei…" aria-label="Survei">
        </div>
        <div class="max-h-[70vh] overflow-auto"><table class="w-full min-w-[56rem] text-left font-body text-body-md">
          <thead class="sticky top-0 z-10 bg-light-surface-container-low font-label text-label-md"><tr>
            <th class="p-gutter-md">Petugas</th><th class="p-gutter-md">Dibuat oleh</th><th class="p-gutter-md">Survei & Nomor Surat</th><th class="p-gutter-md">Jenis</th>
            <th class="p-gutter-md">Tanggal Tugas</th><th class="p-gutter-md">Status</th><th class="p-gutter-md text-right">Aksi</th></tr></thead>
          <tbody>${shown.map((r) => html`<tr class="border-t border-light-outline-variant" data-report="${r.id}">
            <td class="p-gutter-md">${r.userName}</td>
            <td class="p-gutter-md text-light-on-surface-variant" data-dibuat>${r.pembuatNama || r.userName}</td>
            <td class="p-gutter-md"><div class="font-label text-label-md">${reportTitle(r)}</div><div class="font-mono text-body-sm text-light-on-surface-variant">${r.nomorSurat}</div></td>
            <td class="p-gutter-md">${JENIS[r.jenis] || ''}</td>
            <td class="p-gutter-md">${r.tanggalMulai ? formatTanggalTugas(r.tanggalMulai, r.tanggalSelesai || r.tanggalMulai) : '–'}</td>
            <td class="p-gutter-md">${r.status === 'selesai' ? html`<span class="chip-done">Selesai</span>` : html`<span class="chip-draft">Draft</span>`}</td>
            <td class="whitespace-nowrap p-gutter-md text-right"><a href="#/admin/laporan/${r.id}" class="btn-sm btn-tonal">Lihat</a>
              ${r.pdfFileId ? html`<button type="button" data-pdf class="btn-sm btn-primary">PDF</button>` : ''}</td></tr>`)}
          </tbody></table></div>
        ${loading ? html`<p class="p-gutter-lg text-center text-light-on-surface-variant">Memuat…</p>`
          : error ? html`<div role="alert" class="flex flex-col items-center gap-gutter-sm p-gutter-lg text-center"><p class="text-light-error">Gagal memuat laporan: ${error}</p>
            <button type="button" data-retry class="btn-sm btn-tonal">Coba lagi</button></div>`
          : !shown.length ? html`<p class="p-gutter-lg text-center text-light-on-surface-variant">${more ? 'Belum ada yang cocok di laporan yang sudah dimuat. Tekan Muat lagi.' : 'Tidak ada laporan untuk filter ini.'}</p>` : ''}
        ${more && !loading && !error ? html`<div class="border-t border-light-outline-variant p-gutter-md text-center"><button type="button" data-more class="btn-outline">Muat lagi</button></div>` : ''}
      </section>`, html`<button type="button" data-folder-pdf class="btn-sm btn-tonal whitespace-nowrap">Folder PDF</button>`));
  };

  const load = async (append = false) => {
    const no = ++seq; // filter bisa diganti sebelum jawaban lama datang: hanya permintaan terakhir yang dipakai
    loading = true; error = ''; draw();
    try {
      const { bulan, jenis, status, userId } = filter;
      const res = await listReportsAdmin({ bulan, jenis, status, userId, after: append ? last : null });
      if (no !== seq) return;
      items = append ? [...items, ...res.items] : res.items;
      last = res.last; more = res.more;
    } catch (e) {
      if (no !== seq) return;
      if (!append) { items = []; last = null; more = false; } // baris filter sebelumnya jangan tampil di bawah filter baru
      error = e.message;
    }
    loading = false; draw();
  };

  on(el, 'change', '[data-f]:not([data-f=survei])', (e, t) => {
    // Tahun yang baru diketik sebagian ("2" = 0002) belum dipakai, agar kolom tidak digambar ulang di tengah mengetik.
    if (t.dataset.f === 'bulan' && t.value && t.value < '2000') return;
    filter[t.dataset.f] = t.value; load();
  });
  on(el, 'click', '[data-semua-bulan]', () => { filter.bulan = ''; load(); });
  on(el, 'click', '[data-retry]', () => load(items.length > 0));
  on(el, 'input', '[data-f=survei]', (e, t) => {
    filter.survei = t.value; draw();
    const s = el.querySelector('[data-f=survei]'); s.focus(); s.setSelectionRange(s.value.length, s.value.length);
  });
  on(el, 'click', '[data-more]', () => load(true));
  on(el, 'click', '[data-pdf]', (e, t) => {
    const r = items.find((x) => x.id === t.closest('[data-report]').dataset.report);
    bukaTab(async () => {
      const url = URL.createObjectURL(await getPdfBlob(r));
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return url;
    }, 'Gagal membuka PDF');
  });
  on(el, 'click', '[data-folder-pdf]', () => bukaTab(async () => (await callGateway('pdfFolderUrl')).url, 'Gagal membuka folder PDF'));

  const stop = watchUsers('disetujui', (list) => { users = list.sort((a, b) => a.fullName.localeCompare(b.fullName)); draw(); });
  load();
  return stop;
}
