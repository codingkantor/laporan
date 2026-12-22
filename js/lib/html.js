// Template HTML dengan escaping otomatis. Semua isi dari pengguna lewat ${...} di-escape;
// hanya html`` bersarang dan raw() yang disisipkan apa adanya.

class Safe {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}

const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(v) {
  return v == null ? '' : String(v).replace(/[&<>"']/g, (c) => MAP[c]);
}

export const raw = (s) => new Safe(String(s));

function part(v) {
  if (v == null || v === false) return '';
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(part).join('');
  return esc(v);
}

export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => { out += part(v) + strings[i + 1]; });
  return new Safe(out);
}
