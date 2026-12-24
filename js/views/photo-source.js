// Menu sumber foto: kamera, galeri, papan klip (tombol Tempel atau Ctrl+V selama menu terbuka),
// atau link Google Drive / Google Photos (diambil lewat Apps Script karena browser diblokir CORS).
import { html, icon, mount } from '../ui.js';
import { callGateway, base64ToBlob } from '../services/gateway.js';

const isLink = (s) => /^https?:\/\/\S+$/.test(String(s || '').trim());
const images = (list) => [...(list || [])].filter((f) => f.type.startsWith('image/'));

// Resolve dengan daftar File; kosong bila dibatalkan.
export function pickPhotos({ title = 'Tambah Foto', multiple = false } = {}) {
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
        <p class="font-body text-body-sm text-light-on-surface-variant">File Drive harus dibagikan ke "Siapa saja yang memiliki link". Foto WhatsApp: simpan ke galeri dulu, atau salin lalu tempel.</p>
      </form>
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
    const fromLink = async (url) => {
      if (busy) return;
      if (!navigator.onLine) return note('Mengambil foto dari link perlu koneksi internet.', true);
      busy = true;
      note('Mengambil foto dari link…');
      try {
        const { base64, mimeType } = await callGateway('fetchImage', { url: url.trim() });
        done([new File([base64ToBlob(base64, mimeType)], `link.${mimeType.split('/')[1] || 'jpg'}`, { type: mimeType })]);
      } catch (e) {
        note(e.message, true);
      } finally { busy = false; }
    };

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
