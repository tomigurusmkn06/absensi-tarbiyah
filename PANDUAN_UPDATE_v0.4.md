# ABSENSI TARBIYAH v0.4 — Ikon PWA mengikuti logo administrator

Pembaruan ini dipasang di atas v0.3.

- Manifest PWA membaca logo dan warna yang sudah tersimpan di Pengaturan admin.
- Ikon PNG launcher 192×192, 512×512, serta maskable dibuat dari logo tersebut, tanpa memotong logo. Area transparan diberi latar putih, dan logo nonpersegi dipusatkan.
- Dukungan ikon layar utama iPhone melalui apple-touch-icon.
- URL ikon berubah ketika logo atau warna disimpan ulang dengan isi berbeda, sehingga pemasangan baru menggunakan branding terkini.
- Logo buku bawaan hanya menjadi fallback apabila belum ada logo organisasi atau file logo yang disimpan rusak/tidak didukung.
- Data peserta, kelompok, jadwal dan riwayat kegiatan tetap seperti sebelumnya.

## Cara update

1. Ekstrak paket ZIP. Salin seluruh isinya ke folder proyek lama dan pilih Replace.
2. Buka repository GitHub absensi-tarbiyah. Pilih Add file > Upload files.
3. Dari folder hasil ekstrak (bukan seluruh proyek lama), unggah folder public, src, tests, worker, index.html dan panduan ini. Commit dengan pesan: Update v0.4 - logo PWA dinamis.
4. Tunggu deployment Cloudflare berhasil.

Tidak ada perubahan struktur database; tidak perlu npm run db:remote. Jangan mengganti wrangler.jsonc, secret, atau file backup.

## Uji setelah deployment

1. Buka /admin pada website dan periksa logo di Pengaturan > Warna & logo aplikasi. Jika logo sudah tersimpan, tidak perlu mengunggah ulang.
2. Buka website melalui Chrome/Safari HP. Untuk pemasangan yang sudah ada, hapus/uninstall aplikasi web yang lama dari perangkat (bukan data peserta dari server). Buka situs langsung dari browser lalu muat ulang halaman.
3. Android: tekan Pasang aplikasi atau menu Chrome > Instal aplikasi. iOS: Safari > Bagikan > Tambah ke Layar Utama.
4. Periksa ikon pada layar utama.

Untuk pengecekan teknis, alamat /api/pwa/manifest.webmanifest menampilkan manifest saat ini. Alamat /api/pwa/icon-192.png menampilkan ikon aktual.
Perubahan ikon pada aplikasi yang sudah dipasang dikendalikan browser dan sistem operasi; pasang ulang jika masih memakai ikon lama.

## Pengujian

TypeScript, Vite build, regresi fungsi v0.3, dan tes API logo (ukuran PNG, warna asli, logo nonpersegi, latar transparan, perubahan logo, dan fallback) lulus. Pengujian instalasi langsung di HP/Cloudflare produksi belum dilakukan; emulator Worker dan browser lokal tidak dapat berjalan penuh pada lingkungan ini.
