# Sistem Informasi Jasa Fotokopy

Aplikasi web untuk pengelolaan jasa fotokopi dengan dua peran pengguna: **pelanggan** dan **admin**.
Dibangun dengan Node.js tanpa paket tambahan; data disimpan di `data/db.json` dan file unggahan di `data/uploads/`.

Proyek mata kuliah Analisis dan Perancangan Sistem Informasi – Kelompok 4,
Program Studi Sistem dan Teknologi Informasi, Universitas Muhammadiyah Mataram.

## Fitur

**Pelanggan**
- Daftar akun sendiri, login/logout, dan ganti kata sandi.
- Membuat pesanan dengan unggah file (PDF, DOC/DOCX, PPT/PPTX, JPG, PNG; maks. 7 MB) dan estimasi biaya otomatis.
- Melihat status dan riwayat pesanan, membayar (Transfer Bank, QRIS, Tunai di Toko), mengunggah bukti, dan melihat nota.

**Admin**
- Dashboard ringkasan pesanan dan keuangan.
- Mengelola status pesanan dan membuka file pesanan.
- Mengelola tarif layanan (tambah, ubah, hapus).
- Memverifikasi atau menolak pembayaran beserta buktinya.
- Mencatat pengeluaran, melihat laporan, melihat dan menambah data pelanggan.

**Keamanan**
- Kata sandi disimpan sebagai hash (scrypt + salt).
- Setiap API memeriksa sesi dan hak akses peran.
- Login diblokir sementara setelah 5 kali salah; pendaftaran dibatasi per alamat IP.
- Validasi tipe dan ukuran file di server; header keamanan (CSP, X-Frame-Options, dll.).

## Menjalankan di komputer

1. Pasang Node.js versi 18 atau lebih baru.
2. Buka terminal di folder proyek.
3. Jalankan:
   ```
   npm start
   ```
4. Buka `http://localhost:3000`.

Port dapat diubah dengan variabel lingkungan `PORT` (misalnya `PORT=4000`).
Pemeriksaan sintaks: `npm run check`.

## Akun awal

Kata sandi akun awal **tidak disimpan di kode**. Saat pertama kali dijalankan (ketika `data/db.json` belum ada), sistem membuat akun:

- Admin: `admin@sisteminformasijasafotokopi.id`
- Pelanggan contoh: `pelanggan@sisteminformasijasafotokopi.id`

Kata sandinya diambil dari environment variable:

| Variabel | Isi |
|---|---|
| `ADMIN_PASSWORD` | Kata sandi akun admin awal |
| `CUSTOMER_PASSWORD` | Kata sandi akun pelanggan contoh |

Jika variabel tersebut tidak diisi, sistem membuat kata sandi acak dan menampilkannya **satu kali** di terminal. Contoh menjalankan dengan kata sandi sendiri di PowerShell:

```powershell
$env:ADMIN_PASSWORD="kata-sandi-admin"; $env:CUSTOMER_PASSWORD="kata-sandi-pelanggan"; npm start
```

Setelah login, ganti kata sandi melalui menu **Ganti kata sandi**.

## Struktur folder

| File/Folder | Keterangan |
|---|---|
| `server.js` | Server Node.js dan seluruh endpoint API |
| `dist/` | Tampilan website (HTML, CSS, JavaScript) |
| `data/` | Basis data dan file unggahan (dibuat otomatis, tidak disimpan di Git) |
| `CATATAN-PERBAIKAN.md` | Riwayat perbaikan |

## Catatan publikasi

- Hosting harus menjalankan Node.js (bukan hosting statis).
- Untuk hosting berbasis Docker (misalnya Back4app Containers) sudah tersedia `Dockerfile`; aplikasi berjalan di port `3000`.
- Isi environment variable `ADMIN_PASSWORD` dan `CUSTOMER_PASSWORD` di pengaturan hosting.
- Pada hosting gratis yang penyimpanannya tidak permanen, pesanan dan file unggahan akan kembali ke data awal setiap kali server dimulai ulang.
- Lakukan backup `data/db.json` dan `data/uploads/` secara berkala jika digunakan sungguhan.
