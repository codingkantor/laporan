// Bentuk data laporan (blueprint §6) dan aturan yang mengubahnya.
import { daysInRange, formatHariTanggal, jenisFromRange } from './dates.js';
import { fillPlaceholders, extractNamaSurvei, namaTempat, judulLaporan, KODE_RE, nomorKode, gantiNomorKode } from './text.js';

// userName = nama di laporan (PDF, nama file, folder Drive); bawaannya nama pembuat.
// atasNamaUid = uid petugas di laporan (null: nama diketik, tidak terdaftar); pembuatNama = nama pembuat.
export function newReport({ id, userId, userName, today }) {
  return {
    id, userId, userName, atasNamaUid: userId, pembuatNama: userName,
    jenis: 'perjadin',
    nomorSurat: '', kegiatan: '', namaSurvei: '', namaSurveiManual: false, pembebanan: '',
    tempatTugas: [],
    tanggalMulai: '', tanggalSelesai: '', bulan: '',
    days: [],
    fotoSections: [],
    kotaTtd: 'Namrole', tanggalTtd: today,
    status: 'draft',
    pdfFileId: null, pdfUpdatedAt: null,
  };
}

// Laporan dibuatkan untuk orang lain: PDF tanpa tanda tangan pembuat. Laporan lama (tanpa atasNamaUid) milik sendiri.
export const untukOrangLain = (r) => r.atasNamaUid !== undefined && r.atasNamaUid !== r.userId;

// Laporan tampil di filter petugas uid (Pantau Laporan): menurut nama di laporan.
export const namaPetugas = (r, uid) => (r.atasNamaUid === undefined ? r.userId === uid : r.atasNamaUid === uid);

// Nama yang diketik/dipilih di "Laporan atas nama": dicocokkan ke petugas terdaftar (huruf besar/kecil dan
// gelar di belakang koma diabaikan). asIs (dari surat tugas): nama ditulis persis seperti di surat.
const kunciNama = (s) => String(s || '').split(',')[0].trim().replace(/\s+/g, ' ').toLowerCase();
export function atasNama(typed, petugas, me, { asIs = false } = {}) {
  const nama = String(typed || '').trim().replace(/\s+/g, ' ');
  if (!nama || kunciNama(nama) === kunciNama(me.nama)) return { userName: me.nama, atasNamaUid: me.uid };
  const p = petugas.find((x) => kunciNama(x.nama) === kunciNama(nama));
  return { userName: p && !asIs ? p.nama : nama, atasNamaUid: p ? p.id : null };
}

// templateDays (dari laporan yang disalin): baris kegiatan untuk hari baru menurut urutannya.
export function syncDays(days, start, end, defaultDesaId, templateDays) {
  if (!start || !end) return { days: [], droppedWithData: (days || []).filter((d) => d.rows?.length).map((d) => d.date) };
  const byDate = new Map((days || []).map((d) => [d.date, d]));
  const wanted = daysInRange(start, end);
  const keep = new Set(wanted);
  const out = [];
  let prevDesa = defaultDesaId ?? null;
  for (const [k, date] of wanted.entries()) {
    const day = byDate.get(date) ?? { date, desaId: prevDesa, rows: structuredClone(templateDays?.[k]?.rows || []) };
    out.push(day);
    prevDesa = dayDesaIds(day).at(-1) ?? prevDesa;
  }
  const droppedWithData = (days || []).filter((d) => !keep.has(d.date) && d.rows?.length).map((d) => d.date);
  return { days: out, droppedWithData };
}

export function buildFotoSections(tempatTugas, categories, existing) {
  const cats = categories.filter((c) => c.aktif !== false).sort((a, b) => a.urutan - b.urutan);
  const old = new Map((existing || []).filter((s) => !s.custom).map((s) => [s.desaId ?? s.judul, s]));
  const sections = tempatTugas.map((t) => {
    const judulBagian = `Dokumentasi Kegiatan Pendataan di ${namaTempat(t)}`;
    const prev = old.get(t.desaId ?? judulBagian);
    const prevGroups = new Map((prev?.groups || []).map((g) => [g.judul, g]));
    return {
      desaId: t.desaId ?? null,
      judul: judulBagian,
      groups: cats.map((c) => {
        const judul = fillPlaceholders(c.judul, tempatVars(t));
        return { judul, photos: prevGroups.get(judul)?.photos ?? [] };
      }),
    };
  });
  return [...sections, ...(existing || []).filter((s) => s.custom)];
}

const WAJIB = [
  ['nomorSurat', 'Nomor Surat Tugas'],
  ['kegiatan', 'Kegiatan'],
  ['tempatTugas', 'Tempat Tugas'],
  ['tanggalMulai', 'Tanggal Tugas'],
  ['pembebanan', 'Pembebanan Anggaran'],
];

export function validateReport(r) {
  const w = [];
  for (const [key, label] of WAJIB) {
    const v = r[key];
    if (!v || (Array.isArray(v) && !v.length)) w.push(`${label} belum diisi`);
  }
  for (const d of r.days || []) {
    if (!d.rows?.length) w.push(`Hari ${formatHariTanggal(d.date)} belum berisi kegiatan`);
  }
  renderDays(r).forEach((d) => {
    const jumlah = dayDesaIds(d).length;
    const kode = d.rows.map((x) => `${x.kegiatan} ${x.hasil}`).join(' ').match(KODE_RE);
    const saran = kode?.[1] === 'survei' ? 'isi Nama Survei di langkah Identitas'
      : kode?.[1].endsWith('Berikut') ? 'pilih Tempat tugas hari berikutnya'
        : kode?.[1].endsWith('Sebelumnya') ? 'pilih Tempat tugas hari sebelumnya'
          : kode && jumlah && nomorKode(kode[1]) > jumlah ? `hari itu hanya ada ${jumlah} tempat tugas` : 'pilih Tempat tugas hari ini';
    if (kode) w.push(`Hari ${formatHariTanggal(d.date)} masih berisi kode ${kode[0]}; ${saran}`);
  });
  return w;
}

export function bulanOf(r) {
  return (r.tanggalMulai || '').slice(0, 7);
}

// Hasil baca surat tugas → perubahan field laporan. Field yang tidak terbaca (null) dilewati.
// onlyEmpty: hasil OCR yang datang belakangan (offline) tidak menimpa isian petugas.
export function applySuratTugas(report, parsed, matchedDesa, { onlyEmpty = false } = {}) {
  const patch = {};
  const take = (key, value) => {
    if (value == null || value === '') return;
    if (onlyEmpty && report[key]) return;
    patch[key] = value;
  };
  take('nomorSurat', parsed.nomor);
  take('kegiatan', parsed.kegiatan);
  if (patch.kegiatan && !report.namaSurveiManual) patch.namaSurvei = extractNamaSurvei(patch.kegiatan);
  take('pembebanan', parsed.pembebanan);
  const desa = (matchedDesa || []).filter((d) => d.desaId);
  if (desa.length && !(onlyEmpty && report.tempatTugas?.length)) patch.tempatTugas = desa;
  if (parsed.tanggalMulai && !(onlyEmpty && report.tanggalMulai)) {
    patch.tanggalMulai = parsed.tanggalMulai;
    patch.tanggalSelesai = parsed.tanggalSelesai || parsed.tanggalMulai;
    patch.jenis = jenisFromRange(patch.tanggalMulai, patch.tanggalSelesai);
  }
  return patch;
}

// Tempat tugas satu hari menurut urutan: desaId = tempat pertama, desaLain = tempat ke-2 dan seterusnya (bila ada).
export const dayDesaIds = (day) => [day?.desaId, ...(day?.desaLain || [])].filter(Boolean);
const setDayDesaIds = (day, ids) => {
  day.desaId = ids[0] || null;
  if (ids.length > 1) day.desaLain = ids.slice(1); else delete day.desaLain;
};

// Tujuan berikutnya: tempat pertama sesudah hari i yang lain dari tempat terakhir hari i (untuk {desaBerikut}).
export function nextDesa(report, i) {
  const here = dayDesaIds(report.days[i]).at(-1);
  const id = report.days.slice(i + 1).flatMap(dayDesaIds).find((x) => x !== here);
  return (id && report.tempatTugas.find((t) => t.desaId === id)) || null;
}

// Tempat tugas terakhir sebelum hari i yang berbeda dari tempat pertama hari i (hari tanpa tempat: tempat terakhir dikunjungi).
export function prevDesa(report, i) {
  const here = dayDesaIds(report.days[i])[0];
  const id = report.days.slice(0, i).flatMap(dayDesaIds).findLast((x) => x !== here);
  return (id && report.tempatTugas.find((t) => t.desaId === id)) || null;
}

// Tempat ke-pos dari n dihapus: kode sesudahnya turun satu nomor; kode tempat yang dihapus menjadi nomor n,
// yang tidak terisi lagi sehingga muncul peringatan (bukan diam-diam menunjuk desa lain).
const geserKode = (rows, pos, n) => mapRows(rows, (t) => gantiNomorKode(t, (k) => (k === pos + 1 ? n : k > pos + 1 && k <= n ? k - 1 : k)));

// Tempat tiap hari harus salah satu Tempat Tugas; hari yang kosong/terhapus mengikuti tempat terakhir hari sebelumnya.
export function fillDayDesa(days, tempatTugas) {
  const ids = new Set(tempatTugas.map((t) => t.desaId));
  let prev = tempatTugas[0]?.desaId ?? null;
  return days.map((d) => {
    const lama = dayDesaIds(d), sisa = lama.filter((id) => ids.has(id));
    const baru = sisa.length || !prev ? sisa : [prev];
    prev = baru.at(-1) ?? prev;
    if (d.desaId !== undefined && baru.join() === lama.join()) return d;
    const day = { ...d, rows: structuredClone(d.rows || []) };
    if (sisa.length) for (let k = lama.length - 1, n = lama.length; k >= 0; k--) if (!ids.has(lama[k])) geserKode(day.rows, k, n--);
    setDayDesaIds(day, baru);
    return day;
  });
}

// Firestore tidak menjaga urutan kunci map, jadi dua versi dibandingkan setelah kuncinya diurutkan.
const canon = (v) => Array.isArray(v) ? v.map(canon)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v;
export const sameContent = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

const tempatOf = (r, desaId) => r.tempatTugas.find((t) => t.desaId === desaId);
const tempatHari = (r, day) => dayDesaIds(day).map((id) => tempatOf(r, id)).filter(Boolean);
const escRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Ganti nama tempat lama (mis. "Desa Waelo" atau "Dinas Pertanian …") di teks; to = tempat baru atau placeholder.
const swapTempat = (text, from, to) => (text || '').replace(new RegExp(`${escRe(namaTempat(from))}(?![\\p{L}\\d])`, 'giu'), () => (typeof to === 'string' ? to : namaTempat(to)));

// Nilai placeholder untuk satu tempat (dan tempat hari berikutnya).
export const tempatVars = (own, next, survei, prev, semua = own ? [own] : []) => ({
  desa: own?.desa, kecamatan: own?.kecamatan, tempat: own ? namaTempat(own) : undefined,
  desaBerikut: next?.desa, kecamatanBerikut: next?.kecamatan, tempatBerikut: next ? namaTempat(next) : undefined,
  desaSebelumnya: prev?.desa, kecamatanSebelumnya: prev?.kecamatan, tempatSebelumnya: prev ? namaTempat(prev) : undefined,
  survei: survei || undefined,
  ...Object.fromEntries(semua.flatMap((t, k) => [[`desa${k + 1}`, t.desa], [`kecamatan${k + 1}`, t.kecamatan], [`tempat${k + 1}`, namaTempat(t)]])),
});
const mapRows = (rows, fn) => rows.forEach((row) => { row.kegiatan = fn(row.kegiatan); row.hasil = fn(row.hasil); });

// Salinan laporan untuk perjalanan lain (milik sendiri atau petugas lain): kegiatan dan baris tetap,
// semua yang khusus satu perjalanan dikosongkan; nama desa di teks kembali menjadi {desa}/{desaBerikut}.
export function copyReport(src, { id, userId, userName, today }) {
  const r = newReport({ id, userId, userName, today });
  for (const k of ['jenis', 'kegiatan', 'namaSurvei', 'namaSurveiManual', 'pembebanan', 'kotaTtd']) r[k] = src[k] ?? r[k];
  // Salinan dari salinan yang belum diberi tanggal: baris masih di templateDays.
  if (!src.days?.length) r.templateDays = structuredClone(src.templateDays || []);
  else r.templateDays = src.days.map((day, k) => {
    const rows = structuredClone(day.rows || []);
    const own = tempatHari(src, day), next = nextDesa(src, k), prev = prevDesa(src, k);
    if (next && !own.includes(next)) mapRows(rows, (t) => swapTempat(t, next, 'Desa {desaBerikut}'));
    if (prev && !own.includes(prev)) mapRows(rows, (t) => swapTempat(t, prev, 'Desa {desaSebelumnya}'));
    own.forEach((o, n) => mapRows(rows, (t) => swapTempat(t, o, `Desa {desa${n ? n + 1 : ''}}`)));
    return { rows };
  });
  r.fotoSections = (src.fotoSections || []).filter((s) => s.custom)
    .map((s) => ({ ...s, groups: s.groups.map((g) => ({ ...g, photos: [] })) }));
  return r;
}

// Nilai kode ({tempat}, {desa}, {tempatBerikut}, …) untuk hari k, dari tempat tugas hari itu.
// {survei} = judul di kartu laporan (Nama Survei + "Tahun YYYY").
export const dayVars = (r, k) => {
  const semua = tempatHari(r, r.days[k]);
  return tempatVars(semua[0], nextDesa(r, k), r.namaSurvei ? judulLaporan(r) : '', prevDesa(r, k), semua);
};

// Hari dengan kode di Kegiatan/Hasil sudah diisi, untuk pratinjau dan PDF. Teks tersimpan tetap berisi kode,
// jadi nama selalu mengikuti tempat tugas hari itu walau tempatnya diganti kemudian.
export const renderDays = (r) => (r.days || []).map((day, k) => {
  const vars = dayVars(r, k);
  return { ...day, rows: (day.rows || []).map((row) => ({ ...row, kegiatan: fillPlaceholders(row.kegiatan || '', vars), hasil: fillPlaceholders(row.hasil || '', vars) })) };
});

// Desa hari i diganti: "Desa <lama>" di baris hari itu, dan di baris perjalanan hari sebelumnya yang menuju
// desa lama, ikut diganti ke desa baru (atau kembali ke placeholder bila desa dikosongkan).
// pos: urutan tempat di hari itu (0 = pertama); pos = jumlah tempat → menambah tempat.
export function retargetDayDesa(r, i, newDesaId, pos = 0) {
  const ids = dayDesaIds(r.days[i]);
  const old = tempatOf(r, ids[pos]), neu = tempatOf(r, newDesaId);
  if (old) {
    for (let k = 0; k < i; k++) {
      if (nextDesa(r, k)?.desaId === old.desaId) mapRows(r.days[k].rows, (t) => swapTempat(t, old, neu || 'Desa {desaBerikut}'));
    }
    for (let k = i + 1; k < r.days.length; k++) {
      if (prevDesa(r, k)?.desaId === old.desaId) mapRows(r.days[k].rows, (t) => swapTempat(t, old, neu || 'Desa {desaSebelumnya}'));
    }
    mapRows(r.days[i].rows, (t) => swapTempat(t, old, neu || `Desa {desa${pos ? pos + 1 : ''}}`));
  }
  if (newDesaId) ids[pos] = newDesaId; else ids.splice(pos, 1);
  setDayDesaIds(r.days[i], ids);
}

// Hapus tempat ke-pos dari hari yang punya beberapa tempat; nomor kode di barisnya disesuaikan.
export function hapusTempatHari(r, i, pos) {
  const n = dayDesaIds(r.days[i]).length;
  retargetDayDesa(r, i, null, pos);
  geserKode(r.days[i].rows, pos, n);
}

// Urutan kartu laporan: dibuat paling baru di atas. createdAt null = belum tersinkron (baru dibuat) → paling atas.
export const byNewest = (a, b) => (b.createdAt?.seconds ?? Infinity) - (a.createdAt?.seconds ?? Infinity)
  || (b.updatedAt?.seconds ?? 0) - (a.updatedAt?.seconds ?? 0);

// Satu halaman daftar; halaman di luar jangkauan (mis. setelah menghapus) dijepit ke halaman terakhir.
export function paginate(list, size, page) {
  const total = list.length, pages = Math.max(1, Math.ceil(total / size));
  const p = Math.min(Math.max(1, page), pages), start = (p - 1) * size;
  const items = list.slice(start, start + size);
  return { items, page: p, pages, from: total ? start + 1 : 0, to: start + items.length, total };
}
