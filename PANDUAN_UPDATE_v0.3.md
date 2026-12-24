# ABSENSI TARBIYAH — Pembaruan v0.3
DPC Wahdah Islamiyah Kabaena Barat

Paket ini adalah patch kumulatif untuk v0.1 atau v0.2, bukan proyek baru. Semua pengaturan warna, logo, dan tampilan HP v0.2 ikut dibawa. Tidak perlu membuat repository, Worker atau database baru.

## Yang baru
- Pengajar: tambah, ubah nama/WhatsApp, hapus (arsip), aktifkan kembali.
- Kelompok: tambah, ubah nama/pengajar/ketua/jadwal, reset PIN, hapus (arsip), aktifkan kembali.
- Peserta: tambah melalui admin atau ketua/pengajar, ubah identitas, arsipkan, pulihkan. Administrator dapat memindahkan anggota dengan riwayat tetap tersimpan.
- Laporan: ubah, hapus (arsip dengan alasan) dan pulihkan; laporan arsip tidak dihitung di statistik.
- Riwayat perubahan otomatis, dengan waktu WITA dan label Indonesia.
- PWA: ikon aplikasi, instalasi di layar utama, tampilan mandiri, halaman saat internet putus. Form absensi tetap membutuhkan internet. Tidak ada sinkronisasi offline dan data API pribadi tidak disimpan pada cache PWA.
- Nama pelapor otomatis dari nama ketua; identitas warna dan logo dapat diatur melalui Pengaturan.

## Cara menghapus dan memulihkan
- Peserta: Data Peserta (admin), atau Anggota (portal) → Kelola → Hapus anggota → konfirmasi. Untuk mengembalikan pilih Arsip → Kelola → Aktifkan kembali.
- Pengajar: Data Pengajar → Hapus atau Ubah; pilih Arsip untuk pemulihan. Pengajar yang masih memiliki kelompok aktif harus dialihkan dahulu.
- Kelompok: Data Kelompok → buka detail → Hapus kelompok. Pindahkan atau arsipkan seluruh anggota aktif terlebih dahulu. Pilih Arsip untuk mengaktifkan kembali. Kelompok yang diarsipkan tidak menerima login PIN; PIN yang sama berlaku lagi setelah pemulihan.
- Laporan: buka kelompok → Riwayat kegiatan → Hapus → isi alasan. Pada tab Arsip pilih Pulihkan. Laporan yang diarsipkan harus dipulihkan jika ingin mengoreksi laporan pada minggu yang sama.

Penghapusan bersifat arsip, bukan hapus permanen. Data lama tetap ada untuk audit, termasuk riwayat keanggotaan dan kehadiran. Pemulihan anggota lintas kelompok tunduk pada tanggal keanggotaan untuk mencegah riwayat tumpang tindih.

## Pembaruan di komputer Windows
1. Unduh dan ekstrak ZIP.
2. Salin seluruh isi patch ke folder proyek lama:
   D:\SMKN 06 BBOMBANA\projek\absensi tarbiyah\absensi-tarbiyah
   Pilih Replace file pada nama yang sama. Jangan menghapus folder proyek lama, dan jangan mengganti wrangler.jsonc, .dev.vars, atau pengaturan Secrets Cloudflare.
3. Buka CMD di folder proyek lama, lalu cadangkan database online terlebih dahulu:

   npx wrangler d1 export absensi-tarbiyah --remote --output="../backup-sebelum-v03.sql"

   Simpan backup di luar repository karena berisi data sensitif. Jangan unggah backup ke GitHub. Jika backup gagal, berhenti dan periksa pesan kesalahannya sebelum migrasi.

4. Jalankan:

   npm run db:remote

   Jika v0.2 sudah dipasang, hanya 0004_master_lifecycle.sql yang akan muncul. Jika belum, 0003_branding.sql dan 0004_master_lifecycle.sql akan muncul. Jawab yes saat diminta, dan pastikan semua migrasi yang tertunda sukses. Jika keterangan muncul bahwa migrasi awal 0001 dan 0002 belum diterapkan, periksa dulu apakah database/config yang dipakai benar. Jangan reset database.
5. Opsional, uji build lokal dengan npm run check dan npm run build.
6. Buka repository GitHub lama. Unggah folder src, worker, migrations, public, tests serta file index.html dan file panduan ini dari hasil ekstraksi patch (bukan isi folder node_modules, dist, .wrangler, .dev.vars atau backup). Pertahankan file konfigurasi lama. Commit perubahan. Jika integrasi GitHub–Cloudflare aktif dan branch yang benar dipakai, deployment berjalan otomatis; lihat status build dan deployment di Cloudflare.
7. Buka aplikasi yang sama setelah build/deploy sukses. Bila perlu muat ulang halaman.

## Uji PWA pada HP
- Buka website produksi di Chrome Android. Ketuk Pasang aplikasi dari halaman login, pengaturan admin, atau portal. Jika dialog instalasi tidak tampil, buka menu tiga titik dan pilih Instal aplikasi atau Tambahkan ke layar utama.
- iPhone: gunakan Safari, Bagikan → Tambah ke Layar Utama.
- Buka ikon Tarbiyah dari layar utama. Form dan data tetap memerlukan internet. Logo organisasi dapat diubah pada antarmuka aplikasi, sedangkan ikon launcher PWA tetap menggunakan ikon buku bawaan.
- Pengujian lokal: TypeScript, build, migrasi D1 lokal, tes API CRUD/arsip/pemulihan, uji interaksi UI mobile 320/390 px, serta pemeriksaan kelayakan instalasi Chromium dan halaman offline. Instalasi di HP fisik dan deployment produksi belum diuji.

