// Master wilayah BPS: dari baris SLS ke daftar desa.

export function titleCase(s) {
  return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim()
    .replace(/(^|\s)(\S)/g, (m, sp, ch) => sp + ch.toUpperCase());
}

// [kodeKec, namaKec, kodeDesa, namaDesa] → desa
export function toDesa([kodeKec, namaKec, kodeDesa, namaDesa]) {
  return { id: `8109${kodeKec}${kodeDesa}`, nama: titleCase(namaDesa), kecamatan: titleCase(namaKec), kodeKecamatan: kodeKec };
}

// Teks tempel dari Excel master wilayah (kolom: ID SLS, Kode Prov, Nama Prov, Kode Kab, Nama Kab,
// Kode Kec, Nama Kec, Kode Desa, Nama Desa, Kode SLS, Nama SLS). Satu desa per kode, urutan kemunculan.
export function parseWilayahTsv(text) {
  const seen = new Map();
  for (const line of String(text || '').split(/\r?\n/)) {
    const c = line.split('\t').map((x) => x.trim());
    if (!/^\d{16}$/.test(c[0]) || c.length < 9) continue;
    const id = c[0].slice(0, 10);
    if (!seen.has(id)) {
      seen.set(id, { id, nama: titleCase(c[8]), kecamatan: titleCase(c[6]), kodeKecamatan: c[5] });
    }
  }
  return [...seen.values()];
}
