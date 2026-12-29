# ABSENSI TARBIYAH v0.5 — Marhalah kelompok

DPC Wahdah Islamiyah Kabaena Barat

## Yang baru
- Kolom Marhalah (tingkatan) dapat diisi saat membuat kelompok dan diubah pada detail kelompok oleh administrator.
- Nama tingkatan bebas: ketik sesuai acuan organisasi; tingkatan yang sudah digunakan ditawarkan sebagai saran.
- Marhalah tampil pada kartu Data Kelompok/Pendataan, detail kelompok, portal pengajar/ketua, konteks formulir laporan, serta Monitoring Kegiatan.
- Monitoring memiliki filter marhalah dan tampilan kartu pada HP.
- Data lama yang belum ditentukan tingkatannya ditampilkan sebagai "Belum diatur" dan dapat dilengkapi kapan saja. Pengarsipan/pemulihan serta riwayat absensi tidak berubah. Marhalah adalah identitas kelompok saat ini, bukan data tingkatan historis pada tiap pertemuan.

## Update aplikasi web (Cloudflare)
Paket ini adalah patch kumulatif v0.3–v0.5. Bukan proyek baru. Jangan menghapus proyek, database, maupun repository lama.

1. Ekstrak ZIP pembaruan, lalu salin seluruh isinya ke folder proyek lama (absensi-tarbiyah); Replace file yang namanya sama. Jaga wrangler.jsonc, .dev.vars, secret Cloudflare, dan konfigurasi database yang sudah aktif.
2. Buka CMD di folder proyek lama, cadangkan database online di luar repo:

   npx wrangler d1 export absensi-tarbiyah --remote --output="../backup-sebelum-v05.sql"

   Jika backup gagal, jangan lanjut dulu. Jangan upload file backup ke GitHub karena berisi data sensitif.
3. Jalankan migrasi:

   npm run db:remote

   Untuk versi v0.3/v0.4 yang sudah berjalan, hanya 0005_group_marhalah.sql yang baru. Migrasi yang sudah diterapkan tidak diulang. Pastikan status sukses.
4. Upload isi patch melalui GitHub (folder src, worker, migrations, public, tests, index.html dan panduan) ke repository WEB absensi-tarbiyah, commit, tunggu deployment sukses. Jangan upload backup atau file konfigurasi pribadi. Jika ingin deploy langsung dari CMD setelah memastikan patch tersalin, jalankan npm run deploy.
5. Login admin → Data Kelompok → Detail → Ubah → isi Marhalah (tingkatan) → Simpan perubahan. Buka Monitoring Kegiatan: Marhalah muncul dan bisa difilter.

## Android dan PWA
APK Android tidak perlu dibangun ulang karena menggunakan website yang sama. Buka ulang aplikasinya setelah deployment. Tidak ada perubahan ikon/identitas APK. PWA juga membaca data website terbaru.

## Uji
TypeScript, Vite build dan 5 pengujian API/SQL lulus. Migrasi dari struktur lama dengan data contoh memastikan kelompok, PIN, keanggotaan, laporan, dan absensi tetap utuh. Pengujian di produksi/HP fisik belum dilakukan.
