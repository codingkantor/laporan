// Panduan Kode {…}: kode yang diisi otomatis di laporan, artinya, dan contoh pemakaian.
import { html, mount, on } from '../ui.js';
import { KODE, kodeAsing } from '../lib/text.js';
import { appPage, viewRoot } from './layout.js';

const chip = (k) => html`<code class="rounded bg-light-surface-container px-1.5 py-0.5 font-mono text-body-sm text-light-on-surface">{${k}}</code>`;

// Peringatan merah di bawah isian bila ada kode { } yang tidak akan terisi (salah ketik).
// Diletakkan di elemen yang sama dengan isiannya; updateKodeWarn memperbaruinya saat mengetik.
export const kodeWarn = (text, opts) => {
  const msg = kodeAsing(text, opts);
  return html`<span data-kode-warn class="pt-1 font-body text-body-sm text-light-error" ${msg ? '' : html`hidden`}>${msg}</span>`;
};
export function updateKodeWarn(field, opts) {
  const w = field.parentElement.querySelector('[data-kode-warn]');
  if (!w) return;
  w.textContent = kodeAsing(field.value, opts);
  w.hidden = !w.textContent;
}

// Keterangan di bawah/atas form: kode yang bisa dipakai, dan tautan ke halaman panduan (tidak di dalam dialog).
export function kodeHint({ foto = false, link = true } = {}) {
  return html`<p class="flex flex-wrap items-center gap-1 font-body text-body-sm text-light-on-surface-variant" data-kode-hint>
    <span>Kode yang bisa dipakai:</span>${KODE.filter((k) => !foto || k.foto).map((k) => chip(k.kode))}
    ${foto ? '' : html`<span>Beberapa tempat sehari:</span>${chip('desa1')}${chip('desa2')}`}
    ${link ? html`<a href="#/kode" class="ml-1 font-label text-label-md text-light-secondary underline">Panduan kode</a>` : ''}</p>`;
}

const CONTOH = [
  ['Melakukan pendataan {survei} di {tempat}', 'Melakukan pendataan Survei Kesejahteraan Petani (SKP) Tahun 2026 di Desa Leksula'],
  ['Koordinasi dengan Kepala Desa {desa}', 'Koordinasi dengan Kepala Desa Leksula (untuk dinas: Koordinasi dengan Kepala Dinas …)'],
  ['Perjalanan dari Desa {desaSebelumnya} ke Desa {desa}', 'Perjalanan dari Desa Ewiri ke Desa Leksula'],
  ['Perjalanan dari Desa {desa1} ke Desa {desa2}', 'Perjalanan dari Desa Leksula ke Desa Waeturen (dua desa di hari yang sama)'],
  ['Berangkat menuju {tempatBerikut}, Kecamatan {kecamatanBerikut}', 'Berangkat menuju Desa Waeturen, Kecamatan Leksula'],
  ['Kembali dari {tempatSebelumnya} ke Namrole', 'Kembali dari Desa Waeturen ke Namrole (hari pulang tanpa tempat tugas)'],
];

const section = (title, body) => html`<section class="card flex flex-col gap-gutter-sm p-gutter-lg">
  <h2 class="font-headline text-title-md">${title}</h2>${body}</section>`;
const li = (t) => html`<li class="font-body text-body-md">${t}</li>`;

export function renderKodeHelp(el) {
  const body = html`<div class="flex w-full flex-col gap-gutter-lg lg:max-w-3xl">
    <p class="font-body text-body-md text-light-on-surface-variant">Tulis kode di dalam kurung kurawal, misalnya ${chip('tempat')}.
      Saat pratinjau dan PDF dibuat, kode diganti dengan nama sebenarnya sesuai tempat tugas hari itu. Teks yang tersimpan tetap berisi kode,
      jadi bila tempat tugas atau Nama Survei diubah, isinya ikut berubah.</p>
    ${section('Daftar kode', html`<div class="flex flex-col divide-y divide-light-outline-variant">
      ${KODE.map((k) => html`<div data-kode class="flex flex-col gap-1 py-gutter-sm lg:grid lg:grid-cols-[13rem_1fr_1fr] lg:gap-gutter-md">
        <span>${chip(k.kode)}</span><span class="font-body text-body-md">${k.isi}</span>
        <span class="font-body text-body-sm text-light-on-surface-variant">Contoh: ${k.contoh}</span></div>`)}</div>`)}
    ${section('Beberapa tempat tugas dalam satu hari', html`<ul class="flex list-disc flex-col gap-gutter-xs pl-5">
      ${li('Di langkah Kegiatan, tekan "Tambah tempat tugas hari ini" pada kartu hari itu.')}
      ${li(html`${chip('desa1')} = tempat pertama, ${chip('desa2')} = tempat kedua, dan seterusnya. ${chip('desa')} sama dengan ${chip('desa1')}.`)}
      ${li(html`Berlaku juga untuk ${chip('tempat2')} dan ${chip('kecamatan2')}.`)}
      ${li('"Dari Template" menanyakan tempatnya dulu, lalu kode di barisnya otomatis bernomor.')}
      ${li('Bila satu tempat dihapus, nomor kode tempat lain ikut disesuaikan; kode tempat yang dihapus diberi peringatan.')}</ul>`)}
    ${section('Tempat berikutnya dan sebelumnya', html`<ul class="flex list-disc flex-col gap-gutter-xs pl-5">
      ${li('Berikutnya: tempat tugas pertama setelah hari itu yang berbeda dari tempat terakhir hari itu.')}
      ${li('Sebelumnya: tempat tugas terakhir sebelum hari itu yang berbeda dari tempat pertama hari itu.')}
      ${li('Hari tanpa tempat tugas (mis. hari berangkat atau pulang): berikutnya = tempat pertama yang akan dikunjungi, sebelumnya = tempat terakhir yang dikunjungi.')}
      ${li('Hari pertama tidak punya tempat sebelumnya, dan hari terakhir tidak punya tempat berikutnya.')}</ul>`)}
    ${section('Di mana kode bisa dipakai', html`<ul class="flex list-disc flex-col gap-gutter-xs pl-5">
      ${li('Kegiatan dan Hasil Kegiatan di langkah Kegiatan: semua kode. Hasilnya terlihat di bawah isian ("Di PDF: …").')}
      ${li('Template Kegiatan (admin): semua kode.')}
      ${li(html`Judul Kategori Foto (admin): hanya ${chip('tempat')}, ${chip('desa')}, dan ${chip('kecamatan')}.`)}</ul>`)}
    ${section('Contoh', html`<div class="flex flex-col gap-gutter-sm">${CONTOH.map(([a, b]) => html`<div class="flex flex-col rounded bg-light-surface-container-low p-gutter-md">
      <span class="font-mono text-body-sm">${a}</span><span class="font-body text-body-sm text-light-on-surface-variant">→ ${b}</span></div>`)}</div>`)}
    ${section('Aturan penulisan', html`<ul class="flex list-disc flex-col gap-gutter-xs pl-5">
      ${li(html`Huruf besar/kecil tidak berpengaruh: ${chip('desaberikut')} sama dengan ${chip('desaBerikut')}.`)}
      ${li(html`"Desa ${chip('desa')}" diganti nama tempat lengkap, jadi untuk dinas atau perusahaan tidak tertulis "Desa Dinas …". Berlaku juga untuk "Desa ${chip('desaBerikut')}" dan "Desa ${chip('desaSebelumnya')}".`)}
      ${li('Kode yang tidak bisa diisi (salah ketik, hari tanpa tempat tugas, atau tidak ada tempat berikutnya/sebelumnya) tetap tertulis apa adanya, dan pratinjau PDF memberi peringatan.')}</ul>`)}
  </div>`;
  el = viewRoot(el);
  mount(el, appPage('#/kode', body, { title: 'Panduan Kode {…}', subtitle: 'Teks otomatis di laporan', back: '#/' }));
  // Kembali ke halaman asal (mis. editor), bukan selalu ke Beranda.
  on(el, 'click', 'a[aria-label=Kembali]', (e) => { if (history.length > 1) { e.preventDefault(); history.back(); } });
}
