# Lapor Jejak

Aplikasi web (PWA) untuk menyusun **Laporan Perjalanan Dinas** dan **Laporan Translok** petugas lapangan
BPS Kabupaten Buru Selatan. Laporan bisa disusun tanpa sinyal di HP, dilanjutkan di laptop, dan menghasilkan
PDF A4 sesuai format kantor. PDF dan foto tersimpan di Google Drive kantor.

Semua komponen gratis: GitHub Pages (tampilan), Firebase paket Spark (login + database), dan
Google Apps Script yang berjalan sebagai akun kantor (Drive + baca surat tugas).

```text
index.html, sw.js, manifest.json   aplikasi (tanpa build step)
js/                                kode aplikasi (js/lib = fungsi murni yang diuji)
css/app.css                        hasil build Tailwind dari css/input.css
apps-script/                       Code.gs + appsscript.json untuk Apps Script
firestore.rules, firestore.indexes.json
tests/                             tes unit, aturan Firestore, dan E2E
```

> File Word contoh, `blueprint.md`, `docs/`, dan folder mockup **tidak** ikut ke GitHub (lihat `.gitignore`)
> karena memuat data pribadi.

---

## Panduan setup (sekali saja)

Siapkan tiga akun: **akun Google pribadi** (admin pertama), **akun Google kantor** (pemilik Drive dan
Apps Script), dan **akun GitHub**. Di komputer: Node.js 20+ dan Firebase CLI (`npm install -g firebase-tools`).

### 1. Proyek Firebase

1. Buka <https://console.firebase.google.com> → **Add project** (paket Spark, Google Analytics boleh dimatikan).
2. **Build → Authentication → Get started → Sign-in method → Google → Enable**.
3. **Build → Firestore Database → Create database** → mode *production*, lokasi `asia-southeast2 (Jakarta)`.
4. **Project settings → General → Your apps → Web (`</>`)** → daftarkan aplikasi, lalu salin nilai
   `apiKey`, `projectId`, dan `appId` ke [js/config.js](js/config.js):

   ```js
   export const firebaseConfig = {
     apiKey: 'AIza…',
     authDomain: 'nama-proyek.firebaseapp.com',
     projectId: 'nama-proyek',
     appId: '1:…:web:…',
   };
   ```

   Nilai ini memang publik; keamanan dijaga oleh `firestore.rules` dan Apps Script.
5. Pasang aturan keamanan dan indeks dari folder proyek:

   ```bash
   firebase login
   firebase deploy --only firestore:rules,firestore:indexes --project nama-proyek
   ```

   (`.firebaserc` berisi proyek `demo-lapor-jejak` khusus emulator; selalu sebut `--project` untuk proyek asli.)

### 2. Drive kantor dan Apps Script (login sebagai akun kantor)

1. Di Google Drive kantor buat folder **Lapor Jejak**. Buka foldernya; ID folder adalah bagian URL setelah
   `/folders/`. Subfolder dibuat otomatis:
   - `PDF/<tahun>/<bulan>/<nama laporan>.pdf`
   - `Foto/<tahun>/<bulan>/<nama laporan>/01 - <judul grup foto>.jpg` (folder dan nama foto dirapikan saat
     petugas menekan *Unduh & Simpan PDF*; sebelum itu nama foto masih kode).

   Keterangan (*description*) folder foto dan file PDF berisi `lj:<id laporan>`: itu tanda kepemilikan yang
   diperiksa Apps Script. Jangan diubah. Foto laporan dari sebelum v1.2.0 tetap di `Foto/<uid>/<laporan>`
   sampai PDF-nya disimpan ulang.
2. Buka <https://script.google.com> → **New project**, beri nama *Lapor Jejak Gateway*.
3. **Project Settings** → centang **Show "appsscript.json" manifest file in editor**.
4. Salin isi [apps-script/Code.gs](apps-script/Code.gs) ke `Code.gs`, dan isi
   [apps-script/appsscript.json](apps-script/appsscript.json) ke `appsscript.json` (sudah memuat Drive API v3).
5. **Project Settings → Script Properties** → tambahkan:

   | Property | Nilai |
   |---|---|
   | `FIREBASE_API_KEY` | `apiKey` dari langkah 1.4 |
   | `FIREBASE_PROJECT_ID` | `projectId` dari langkah 1.4 |
   | `ROOT_FOLDER_ID` | ID folder **Lapor Jejak** |

6. **Deploy → New deployment → Web app**: *Execute as* **Me (akun kantor)**, *Who has access* **Anyone**.
   Izinkan akses yang diminta (Drive, Docs untuk baca surat tugas, koneksi keluar, kirim notifikasi Firebase).
   Notifikasi push ke admin dikirim dengan akun kantor, jadi akun kantor harus **Owner** project Firebase.
7. Salin **Web app URL** (berakhiran `/exec`) ke `GATEWAY_URL` di [js/config.js](js/config.js).

Bila `Code.gs` diubah kemudian: **Deploy → Manage deployments → Edit → Version: New version**, agar URL tetap sama.
Bila `appsscript.json` mendapat izin baru (mis. `firebase.messaging`), salin juga isinya, jalankan fungsi apa saja
sekali di editor (mis. `doGet`) dan izinkan akses barunya, baru buat versi baru.

### 3. GitHub Pages

1. Buat repository baru di GitHub (Pages gratis memerlukan repository **public**; isinya hanya kode).
2. Pastikan tidak ada file pribadi yang ikut: `git status` tidak boleh menampilkan `.docx`, `blueprint.md`, atau `docs/`.
3. Kirim kode:

   ```bash
   git remote add origin https://github.com/<akun>/<repo>.git
   git push -u origin main
   ```

4. Repository → **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)`**.
   Alamat aplikasi: `https://<akun>.github.io/<repo>/`.
5. Firebase Console → **Authentication → Settings → Authorized domains → Add domain** → `<akun>.github.io`.

**Setiap memperbarui aplikasi (deploy):** naikkan nomor versi di tiga tempat dengan nilai yang sama,
lalu commit dan push: `js/version.js` (`APP_VERSION`), `version.json`, dan `sw.js` (`CACHE_VERSION`).
Versi baru diunduh di latar; setelah lengkap, pop up **Perbarui** / **Nanti** muncul di Beranda (tidak di editor laporan).
Sesudah **Nanti**, tombol panah melingkar diberi tanda seru merah. Tanpa menaikkan nomor versi, perubahan tidak sampai ke petugas.
`npm test` gagal bila ketiganya tidak sama. Bila `apps-script/Code.gs` ikut berubah, tempel ulang isinya di
editor Apps Script lalu **Deploy → Manage deployments → Edit → Version: New version → Deploy** (URL tetap sama).

### 4. Admin pertama dan data awal

1. Buka aplikasi, **Masuk dengan Google** memakai akun pribadi, isi nama lengkap. Tanda tangan opsional: bila kosong, PDF menyisakan ruang untuk tanda tangan manual.
2. Firebase Console → **Authentication → Users** → salin **User UID** akun tersebut.
3. **Firestore Database → Start collection** `config` → Document ID `admins` → field `uids` bertipe
   **array** berisi UID tadi (string).
4. Muat ulang aplikasi; menu **Admin** muncul. Lalu isi data awal:
   - **Desa & Kecamatan → Isi data awal** (81 desa, 6 kecamatan). Perubahan berikutnya bisa lewat
     **Impor Daftar Desa** (tempel dari Excel master wilayah BPS; desa yang sudah ada dilewati).
   - **Template Kegiatan → Isi data awal** (8 template). Template perjalanan memakai `{desaBerikut}`
     (desa hari berikutnya); kalau template sudah terisi sebelum versi 1.1.0, ubah teksnya menjadi
     `Perjalanan dari Desa {desa} ke Desa {desaBerikut}`. Semua kode {…} dijelaskan di halaman
     **Panduan Kode** di aplikasi (tautan di Profil, langkah Kegiatan, dan halaman Template/Kategori admin).
   - **Kategori Foto → Isi data awal** (5 kategori).
5. Petugas yang mendaftar muncul di **Persetujuan Petugas**; centang lalu **Setujui terpilih**.

### 5. Memindahkan admin ke email kantor

1. Login dengan akun kantor, isi profil. Dari akun admin pribadi: **Persetujuan Petugas** → setujui akun kantor.
2. **Kelola Admin → Tambah admin** → pilih akun kantor → **Jadikan admin**.
3. Login dengan akun kantor → **Kelola Admin** → **Cabut** akun pribadi. Admin terakhir tidak bisa dicabut.

---

## Pemakaian singkat

- **Buat Laporan Baru** → *Foto Surat Tugas* (atau isi manual) → pilih desa dan tanggal → kartu per hari
  terbentuk otomatis → isi kegiatan (bisa dari template) → foto per desa → **Unduh & Simpan PDF**.
- Tanpa sinyal: semua tetap tersimpan di perangkat. Foto, PDF, dan foto surat tugas dikirim otomatis saat
  ada sinyal (lihat tanda *Menunggu sinyal* / *Tersimpan di Drive*). Tombol panah melingkar di atas
  mengirim data sekarang juga dan mengecek versi aplikasi baru.
- Foto surat tugas dan foto kegiatan bisa diambil dari kamera, galeri, tombol **Tempel** (papan klip),
  Ctrl+V di komputer selama menu foto terbuka, atau link Google Drive / Google Photos. Link diambil lewat
  Apps Script tanpa akses akun kantor, jadi file harus dibagikan ke "Siapa saja yang memiliki link".
  Link folder Drive menampilkan foto di folder itu untuk dipilih (subfolder tidak dibaca).
  Link dari "Salin alamat gambar" di Drive juga diterima.
  WhatsApp tidak punya link foto: simpan fotonya ke galeri, atau salin lalu tempel.
- Pasang ke layar utama HP: menu Chrome → **Tambahkan ke layar utama**.
- Mengedit laporan yang sudah *Selesai* mengembalikannya ke *Draft* dengan tanda *PDF perlu diperbarui*. Tekan **Perbarui PDF** (di kartu laporan atau langkah terakhir editor) untuk menimpa PDF di Drive; status kembali *Selesai*.
- Membuatkan laporan untuk petugas lain: ganti **Laporan atas nama** di langkah Identitas (pilih dari daftar atau ketik nama), lalu setujui konfirmasinya. PDF memakai nama itu tanpa tanda tangan (ditandatangani manual). Laporan tetap milik pembuat; di Pantau Laporan tampil di bawah nama di laporan, dengan kolom *Dibuat oleh*.
- Admin: **Pantau Laporan → Folder PDF** membuka folder `Lapor Jejak/PDF` di Drive. Hanya akun Google yang punya akses ke folder itu yang bisa membukanya.
- Admin: **Persetujuan Petugas → Aktifkan Notifikasi** di tiap HP admin, agar diberi tahu saat ada petugas baru
  mendaftar. Android: Chrome. iPhone/iPad (iOS 16.4+): pasang dulu lewat Safari → Bagikan →
  **Tambahkan ke Layar Utama**, buka dari ikon itu, baru aktifkan.

---

## Pengembangan

```bash
npm install
npm test             # tes unit (node --test)
npm run test:rules   # aturan Firestore di emulator (perlu Java)
npm run test:e2e     # E2E dengan Edge/Chrome terpasang + emulator auth & firestore
```

Menjalankan lokal dengan emulator:

```bash
firebase emulators:start --only auth,firestore
npm run serve        # lalu buka http://127.0.0.1:5050/?emulator
```

CSS dibangun dengan Tailwind CLI standalone v3.4.17 (unduh `tailwindcss-windows-x64.exe` dari rilis GitHub
Tailwind ke `tools/tailwindcss.exe`; folder `tools/` tidak di-commit):

```bash
tools/tailwindcss.exe -i css/input.css -o css/app.css --minify
```

**Setiap menambah/menghapus file** di `js/`, `fonts/`, atau `icons/`, perbarui daftar `FILES` di
[sw.js](sw.js) (`npm test` memeriksanya). Setiap mengubah file aplikasi,
naikkan nomor versi: file disajikan dari cache versi itu saja, tidak diperbarui satu per satu.

Versi Firebase JS SDK dipin di `js/config.js` (`FIREBASE_VERSION`), di semua impor `gstatic.com`, dan di `sw.js`.

## Mengatasi masalah

| Gejala | Penyebab / solusi |
|---|---|
| Tombol login tidak membuka jendela Google | Izinkan *pop-up* untuk situs ini; login pertama butuh internet. |
| `auth/unauthorized-domain` | Tambahkan domain GitHub Pages di Authorized domains (langkah 3.5). |
| "URL Apps Script belum diisi" | Isi `GATEWAY_URL` di `js/config.js` (langkah 2.7). |
| Foto lama berstatus *Antre* | Perangkat belum online, atau laporan belum tersinkron; antrean mencoba ulang otomatis. Biarkan aplikasi terbuka: unggahan berhenti bila aplikasi ditutup atau layar mati. |
| Beranda/Laporan Saya: "Daftar laporan belum termuat" | Firestore belum menjawab dalam 8 detik (sinyal lemah, atau penyimpanan HP macet setelah kamera dipakai). Tekan **Muat ulang**; foto di antrean tetap aman. |
| Foto dari link: "tidak bisa dibuka atau bukan foto" | File Drive belum dibagikan ke "Siapa saja yang memiliki link", atau link Google Photos sudah tidak aktif. Untuk album Google Photos, yang terambil hanya foto sampulnya: bagikan satu foto saja. |
| Notifikasi petugas baru tidak masuk | Pastikan **Aktifkan Notifikasi** sudah ditekan di HP itu dan izin notifikasi HP tidak diblokir. Di Apps Script → *Executions*, cari galat `FCM 403` (akun kantor bukan Owner project, atau *Firebase Cloud Messaging API* belum aktif di Google Cloud Console) atau `FCM 401` (izin `firebase.messaging` belum diizinkan). Tiap petugas hanya memicu satu notifikasi. |
| Kartu laporan "Gagal unggah: …" | Apps Script menolak file (mis. akun belum disetujui). Perbaiki penyebabnya; antrean mencoba lagi tiap 10 menit. |
| Pantau Laporan "Gagal memuat" dengan tautan indeks | Jalankan ulang `firebase deploy --only firestore:indexes`, atau buka tautan itu untuk membuat indeks. |
