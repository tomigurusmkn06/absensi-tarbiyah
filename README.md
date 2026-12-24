# ABSENSI TARBIYAH
**DPC Wahdah Islamiyah Kabaena Barat**

Versi 0.1.0 — fondasi/MVP aplikasi web satu organisasi, banyak kelompok. Data awal kosong; tidak ada peserta atau PIN bawaan.

## Fitur yang tersedia
- Panel administrator dan portal pengajar/ketua dengan PIN unik 6 digit per kelompok.
- Data pengajar, kelompok, jadwal mingguan, ketua, dan reset PIN.
- Pendataan peserta dengan nama lengkap, jenis kelamin, WhatsApp (opsional) dan tanggal bergabung.
- Satu keanggotaan aktif per peserta. Perpindahan menyimpan riwayat.
- Absensi H/S/I/A tanpa default, satu laporan per kelompok per minggu, koreksi dan log perubahan.
- Laporan kegiatan batal/libur beserta alasan; tidak dihitung sebagai absensi.
- Tilawah: pilihan 114 surah dan validasi ayat; materi, catatan, dan nama pelapor.
- Resume per kelompok, keaktifan per peserta, monitoring mingguan, filter laporan pertemuan.
- Ekspor CSV kompatibel dengan aplikasi spreadsheet; cetak/PDF menggunakan browser.
- Antarmuka responsif dan manifest aplikasi web. Pemasangan PWA belum diuji lintas perangkat; penggunaan offline belum tersedia.

## Teknologi
React + TypeScript + Vite, CSS responsif, Lucide, Hono di Cloudflare Workers, D1 SQL.
Tidak ada layanan ChatGPT yang diperlukan agar aplikasi berjalan setelah deployment.

## Menjalankan di komputer sendiri (Windows/macOS/Linux)
Persyaratan: Node.js 24 LTS, npm, koneksi internet untuk instalasi.
1. Ekstrak ZIP dan buka terminal dalam folder `absensi-tarbiyah`.
2. Jalankan:
   ```sh
   npm ci
   ```
3. Salin `.dev.vars.example` sebagai `.dev.vars` (Windows PowerShell: `Copy-Item .dev.vars.example .dev.vars`; Linux/macOS: `cp .dev.vars.example .dev.vars`).
4. Ubah isinya: `ADMIN_USERNAME`, `ADMIN_PASSWORD` (minimal 16 karakter, unik, bukan contoh), `APP_SECRET` (acak, setidaknya 32 karakter). Buat secret acak dengan:
   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```
   Jangan menyebarkan secret atau file `.dev.vars`.
5. Buat skema D1 lokal dan jalankan server:
   ```sh
   npm run db:local
   npm run dev
   ```
6. Buka `http://localhost:8787/admin`. Masuk dengan akun dari `.dev.vars`.
7. Tambahkan pengajar, buat kelompok, catat PIN dan bagikan secara pribadi. Portal: `http://localhost:8787/portal`.

Tujuan pengembangan lokal adalah untuk mencoba fitur dengan data uji. Data lokal berbeda dari data produksi.

## Deploy ke Cloudflare milik administrator
1. Daftar akun Cloudflare dan pilih Workers Free. Buat repository GitHub **private** bila ingin menyimpan kode dan menghubungkan build otomatis. Jangan commit konfigurasi rahasia, cadangan database, atau data anggota.
2. Dari folder proyek, autentikasi Wrangler:
   ```sh
   npx wrangler login
   npx wrangler d1 create absensi-tarbiyah
   ```
3. Temukan database ID hasil pembuatan, kemudian ganti ID nol di `wrangler.jsonc` dengan ID tersebut. Pastikan nama database benar, binding tetap `DB`. Nama Worker dapat diubah untuk menghindari bentrok dengan proyek lain.
4. Migrasikan database remote:
   ```sh
   npm run db:remote
   ```
5. Siapkan Worker dan rahasia produksi. Jalankan `npm run deploy`, lalu masukkan nilai rahasia menggunakan perintah di bawah ini **secara interaktif**. Jangan menggunakan password contoh atau PIN uji:
   ```sh
   npx wrangler secret put ADMIN_USERNAME
   npx wrangler secret put ADMIN_PASSWORD
   npx wrangler secret put APP_SECRET
   ```
   Alternatif: set rahasia melalui Workers Settings di dashboard Cloudflare. Selama rahasia belum diatur, login ditolak.
6. Buka URL `workers.dev` yang dilaporkan Wrangler (bukan URL contoh di percakapan). Tambahkan `/admin` atau `/portal` sesuai peran.
7. Uji login, group isolation, pendataan, koreksi dan backup di deployment dengan data sintetis sebelum memasukkan data asli.
8. Jika ingin deploy otomatis dari GitHub, hubungkan repository private ke Workers Builds. Build command: `npm ci && npm run build`; deploy command: `npx wrangler deploy`. Perubahan skema harus dimigrasikan secara terencana.

## Operasional dan keamanan
- Administrator diinisialisasi melalui secret Cloudflare, bukan akun ChatGPT. Ganti password administrator melalui pengaturan secret. Untuk membatalkan semua sesi aktif ia perlu mengatur ulang APP_SECRET; **penggantian APP_SECRET juga membutuhkan reset PIN semua kelompok**, sehingga rencanakan terlebih dahulu.
- PIN di-hash menggunakan HMAC-SHA-256 dengan secret server (bukan PIN plaintext di database). PIN sangat pendek sehingga pembatasan percobaan juga diterapkan per kelompok dan IP. Password administrator disimpan sebagai secret Cloudflare, bukan kolom password pada database. Jalankan uji beban autentikasi nyata pada paket Free sebelum produksi.
- Cookie HttpOnly, SameSite Strict, Secure pada HTTPS, masa sesi 8 jam. Reset PIN membatalkan sesi portal lama. Peran admin dan portal divalidasi server.
- Pada data awal hanya nama kelompok dan nama pengajar yang ditampilkan publik; nama peserta tidak ditampilkan sebelum autentikasi.
- Nama pelapor merupakan pernyataan pengirim, bukan bukti identitas individual karena PIN dibagikan dalam satu kelompok. Jangan berbagi PIN di saluran publik.
- Waktu pertemuan menggunakan WITA. Minggu Senin–Ahad. Tanggal pindah berlaku mulai tanggal efektif; perpindahan tidak boleh bertabrakan dengan riwayat absensi.
- Backup data lengkap:
  ```sh
  npx wrangler d1 export absensi-tarbiyah --remote --output=backup.sql
  ```
  Simpan file di penyimpanan terenkripsi yang terbatas aksesnya. Jangan unggah backup ke repository. Uji pemulihan pada database terpisah dengan owner yang berwenang; jangan menimpa database produksi tanpa verifikasi.
- Cloudflare Free memiliki kuota, bukan jaminan uptime; jika kuota habis aplikasi mungkin sementara tidak tersedia.

## Batasan versi pondasi
- Belum dipublikasikan ke Cloudflare dan belum diuji pada akun produksi pengguna. Belum ada data organisasi yang sesungguhnya.
- Admin memakai satu kredensial dari secret, belum mendukung manajemen akun dari UI. PIN reset dari UI tersedia.
- Fitur edit/nonaktifkan data master, pendataan massal, filter periode kehadiran individu, penambahan anggota ganda dengan verifikasi duplikasi, pengaturan identitas, backup/restore dari UI, notifikasi dan file XLSX/PDF khusus adalah tahap lanjutan.
- Ringkasan admin menampilkan hingga 500 laporan terbaru dan detail kelompok hingga 200 laporan terbaru; rekap individu diambil dari seluruh catatan absensi yang tersedia bagi peran pengguna. Perlu pagination dan agregasi tambahan sebelum data tumbuh besar.
- Belum ada pengujian keamanan independen atau evaluasi performa Cloudflare Free. Gunakan data sintetis selama tahap pengujian.
- React, Hono, CSS biasa dipilih untuk mengecilkan ketergantungan; chart ringkas dibuat dengan CSS, bukan Recharts, pada versi fondasi.

## Pengujian pengembangan
```sh
npm run check
npm run build
npm test
```
Tes integrasi menggunakan Hono dan SQLite in-memory dengan adapter D1. Mencakup login, PIN unik, pendataan, validasi kehadiran dan ayat, duplikasi per minggu, edit, libur, transfer, pembatasan akses dan audit. Ketika dibuat, build frontend dan migrasi Wrangler D1 lokal berhasil. Server Wrangler lokal tidak dapat dimulai di lingkungan pembuatan ini karena kegagalan enumerasi antarmuka jaringan OS; karenanya pengujian API dijalankan in-process, bukan melalui server live. Uji UI dan deployment live tetap perlu dilakukan.

## Dokumentasi
- https://developers.cloudflare.com/workers/
- https://developers.cloudflare.com/d1/
- https://developers.cloudflare.com/workers/wrangler/
