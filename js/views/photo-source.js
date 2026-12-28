// Menu sumber foto: kamera, galeri, papan klip (tombol Tempel atau Ctrl+V selama menu terbuka),
// atau link Google Drive / Google Photos (diambil lewat Apps Script karena browser diblokir CORS).
// Link folder Drive menampilkan foto-fotonya dulu untuk dipilih.
import { html, icon, mount } from '../ui.js';
import { callGateway, base64ToBlob } from '../services/gateway.js';

const isLink = (s) => /^https?:\/\/\S+$/.test(String(s || '').trim());
const images = (list) => [...(list || [])].filter((f) => f.type.startsWith('image/'));

const isFolder = (s) => /^https:\/\/drive\.google\.com\/drive\/\S*folders\//.test(s);

// Resolve dengan daftar File; kosong bila dibatalkan. max: batas foto yang bisa dipilih dari folder.
export function pickPhotos({ title = 'Tambah Foto', multiple = false, max = 1 } = {}) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.dataset.picker = '';
    d.className = 'w-[min(28rem,92vw)] rounded-lg p-0 backdrop:bg-black/40';
    mount(d, html`<div class="flex flex-col gap-gutter-md p-gutter-xl">
      <h2 class="font-headline text-title-lg">${title}</h2>
      <div class="grid grid-cols-3 gap-gutter-sm">
        <label class="btn-secondary cursor-pointer flex-col text-center">${icon('photo_camera')}<span>Ambil Foto</span>
          <input type="file" accept="image/*" capture="environment" class="sr-only" data-pick-camera></label>
        <label class="btn-secondary cursor-pointer flex-col text-center">${icon('photo_library')}<span>Galeri</span>
          <input type="file" accept="image/*" ${multiple ? html`multiple` : ''} class="sr-only" data-pick-gallery></label>
        <button type="button" class="btn-secondary flex-col text-center" data-pick-paste>${icon('image')}<span>Tempel</span></button>
      </div>
      <p class="font-body text-body-sm text-light-on-surface-variant">Di komputer, gambar yang disalin bisa langsung ditempel dengan Ctrl+V.</p>
      <form class="flex flex-col gap-gutter-sm" data-pick-link-form>
        <label class="field-label" for="pick-url">Atau dari link Google Drive / Google Photos</label>
        <div class="flex gap-gutter-sm">
          <input id="pick-url" name="url" type="url" inputmode="url" autocomplete="off" required class="field min-w-0 flex-1"
            placeholder="https://drive.google.com/…" data-pick-url>
          <button class="btn-tonal shrink-0">${icon('download')}Ambil</button>
        </div>
        <p class="font-body text-body-sm text-light-on-surface-variant">File atau folder Drive harus dibagikan ke "Siapa saja yang memiliki link". Foto WhatsApp: simpan ke galeri dulu, atau salin lalu tempel.</p>
      </form>
      <form class="flex flex-col gap-gutter-sm" data-pick-folder hidden></form>
      <p role="status" class="font-body text-body-sm" data-pick-note></p>
      <div class="flex justify-end"><button type="button" class="btn-tonal" data-pick-cancel>Batal</button></div>
    </div>`);
    document.body.append(d);

    let picked = [];
    const done = (files) => { picked = files; d.close(); };
    const note = (msg, error = false) => {
      const p = d.querySelector('[data-pick-note]');
      p.textContent = msg;
      p.classList.toggle('text-light-error', error);
    };
    const urlInput = d.querySelector('[data-pick-url]');

    let busy = false;
    const online = async (msg, fn) => {
      if (busy) return;
      if (!navigator.onLine) return note('Mengambil foto dari link perlu koneksi internet.', true);
      busy = true;
      note(msg);
      try { await fn(); } catch (e) { note(e.message, true); } finally { busy = false; }
    };
    const fetchFile = async (url) => {
      const { base64, mimeType } = await callGateway('fetchImage', { url });
      return new File([base64ToBlob(base64, mimeType)], `link.${mimeType.split('/')[1] || 'jpg'}`, { type: mimeType });
    };
    const folder = d.querySelector('[data-pick-folder]');
    const checked = () => [...folder.querySelectorAll('input:checked')].map((i) => i.value);
    const fromLink = (raw) => {
      const url = raw.trim();
      return online('Mengambil foto dari link…', async () => {
        folder.hidden = true;
        if (!isFolder(url)) return done([await fetchFile(url)]);
        const { photos } = await callGateway('listFolder', { url });
        mount(folder, html`<p class="field-label">${multiple ? `Pilih foto (maksimal ${max})` : 'Pilih satu foto'}</p>
          <div class="grid max-h-[40vh] grid-cols-3 gap-gutter-sm overflow-y-auto p-1">
            ${photos.map((p) => html`<label class="cursor-pointer">
              <input type="${multiple ? 'checkbox' : 'radio'}" name="foto" value="${p.url}" class="peer sr-only">
              <span class="relative block overflow-hidden rounded opacity-70 ring-light-primary peer-checked:opacity-100 peer-checked:ring-4 peer-focus-visible:outline peer-focus-visible:outline-2">
                <img src="${p.thumb}" alt="${p.name}" title="${p.name}" loading="lazy" referrerpolicy="no-referrer" class="aspect-square w-full bg-light-surface-container object-cover text-body-sm">
              </span></label>`)}
          </div>
          <button class="btn-primary" data-pick-take disabled>Ambil foto terpilih</button>`);
        folder.hidden = false;
        note(`${photos.length} foto di folder ini.`);
      });
    };
    folder.addEventListener('change', (e) => {
      if (multiple && checked().length > max) {
        e.target.checked = false;
        note(`Maksimal ${max} foto lagi di grup ini.`, true);
      } else note(`${checked().length} foto dipilih.`);
      folder.querySelector('[data-pick-take]').disabled = !checked().length;
    });
    const got = new Map(); // yang sudah terunduh tidak diulang bila sinyal putus di tengah
    folder.addEventListener('submit', (e) => {
      e.preventDefault();
      const urls = checked();
      online('Mengambil foto…', async () => {
        for (const [i, url] of urls.entries()) {
          if (!d.open) return;
          note(`Mengambil foto ${i + 1} dari ${urls.length}…`);
          if (!got.has(url)) got.set(url, await fetchFile(url));
        }
        done(urls.map((u) => got.get(u)));
      });
    });

    d.addEventListener('change', (e) => {
      if (e.target.matches('[data-pick-camera], [data-pick-gallery]')) done(images(e.target.files));
    });
    d.querySelector('[data-pick-link-form]').addEventListener('submit', (e) => { e.preventDefault(); fromLink(urlInput.value); });
    d.querySelector('[data-pick-cancel]').addEventListener('click', () => done([]));

    d.querySelector('[data-pick-paste]').addEventListener('click', async () => {
      if (!navigator.clipboard?.read) return note('Browser ini tidak bisa membaca papan klip. Di komputer, tekan Ctrl+V.', true);
      try {
        for (const item of await navigator.clipboard.read()) {
          const type = item.types.find((t) => t.startsWith('image/'));
          if (type) return done([new File([await item.getType(type)], `tempel.${type.split('/')[1]}`, { type })]);
          if (item.types.includes('text/plain')) {
            const text = await (await item.getType('text/plain')).text();
            if (isLink(text)) { urlInput.value = text.trim(); return fromLink(text); }
          }
        }
        note('Papan klip tidak berisi gambar atau link.', true);
      } catch {
        note('Izin membaca papan klip ditolak. Salin gambarnya lagi, lalu izinkan saat diminta.', true);
      }
    });

    // Ctrl+V hanya selama menu ini terbuka. Teks yang ditempel ke kolom link dibiarkan apa adanya.
    const onPaste = (e) => {
      const files = images(e.clipboardData?.files);
      if (files.length) { e.preventDefault(); return done(multiple ? files : files.slice(0, 1)); }
      const text = e.clipboardData?.getData('text/plain');
      if (e.target !== urlInput && isLink(text)) { e.preventDefault(); urlInput.value = text.trim(); fromLink(text); }
    };
    document.addEventListener('paste', onPaste);
    d.addEventListener('close', () => { document.removeEventListener('paste', onPaste); d.remove(); resolve(picked); });
    d.showModal();
  });
}
