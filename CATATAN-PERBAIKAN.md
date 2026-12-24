# Catatan Perbaikan Proyek

Perbaikan dilakukan dengan mempertahankan susunan halaman dan identitas visual prototipe.

## Perubahan

- Admin dapat membuka bukti pembayaran melalui endpoint yang memeriksa sesi dan hak akses.
- Pelanggan dan admin dapat membuka file pesanan sesuai hak akses.
- Halaman Data Pelanggan sekarang membaca data pelanggan dari database, termasuk jumlah pesanan dan total pembayaran yang telah diverifikasi.
- Status pembayaran pesanan menggunakan transaksi terbaru, sehingga pelanggan dapat mengajukan pembayaran ulang setelah pembayaran sebelumnya ditolak.
- Server memeriksa ekstensi, tipe MIME, dan ukuran file unggahan (maksimal 7 MB).
- Respons API tidak lagi mengirimkan nama/path penyimpanan internal file.
- Penanganan path file statis diperketat.
- Formulir pesanan mendukung seret dan lepas file.
- Server mendengarkan pada `0.0.0.0` secara default agar dapat dijalankan di lingkungan lokal maupun container. Variabel `HOST` dapat digunakan untuk menggantinya.

## Menjalankan

1. Gunakan Node.js versi 18 atau lebih baru.
2. Jalankan `npm start` dari direktori proyek.
3. Buka `http://127.0.0.1:3000`.
4. Jalankan pemeriksaan sintaks dengan `npm run check`.

Akun awal dibuat otomatis saat `data/db.json` belum ada. Kata sandinya diambil dari environment variable `ADMIN_PASSWORD` dan `CUSTOMER_PASSWORD` (lihat `README.md`).

## Batasan yang masih perlu diputuskan

- Sesi login masih disimpan di memori server dan akan berakhir saat server dimulai ulang.
- Data masih disimpan dalam `data/db.json`; untuk penggunaan beberapa operator secara bersamaan atau produksi, gunakan database server.
- Harga pesanan saat ini dihitung dari tarif layanan × jumlah halaman × jumlah salinan. Ukuran kertas, gramasi, warna, dan sisi cetak tersimpan sebagai spesifikasi, tetapi belum menjadi faktor tambahan harga karena aturan tarifnya belum ditentukan.
- Pada hosting gratis, penyimpanan file tidak permanen: data dan file unggahan kembali ke awal saat server dimulai ulang. Untuk penggunaan nyata gunakan penyimpanan permanen (disk/database) dan backup berkala.

## Perbaikan tampilan (20 Desember 2026, versi 1.2.1)

- Nama file panjang di Dashboard tidak lagi menimpa kolom harga; nama dipotong dengan "..." dan nama lengkap tampil saat kursor diarahkan.
- Judul halaman tidak lagi tertutup bilah atas saat berpindah menu (fokus konten tanpa menggulir halaman).
- Tabel lebar dapat digeser di dalam kartu pada layar laptop kecil; nama file/bukti di tabel dipotong rapi.
- Sidebar tetap rapi pada layar pendek atau zoom browser besar; scrollbar menu dibuat tipis.
- Teks pada nota tidak bertumpuk.
- File yang diubah: dist/styles.css dan dist/app-real.js.

## Fitur akun (versi 1.3.0)

- Pelanggan dapat mendaftar akun sendiri dari halaman login (nama, email, telepon, kata sandi minimal 8 karakter; email tidak boleh ganda).
- Admin dapat menambah akun pelanggan dari halaman Data Pelanggan.
- Admin dan pelanggan dapat mengganti kata sandi melalui menu Ganti kata sandi; sesi lain milik akun tersebut otomatis berakhir.

## Perbaikan keamanan sebelum publikasi (24 Desember 2026, versi 1.3.1)

- Kolom email dan kata sandi di halaman login tidak lagi terisi otomatis; tombol peran Admin/Pelanggan tidak lagi mengisi kata sandi akun bawaan (sebelumnya kata sandi admin tertulis di kode JavaScript yang dapat dibaca pengunjung).
- Login diblokir 15 menit setelah 5 kali salah untuk email dan alamat IP yang sama; ganti kata sandi dengan kata sandi lama yang salah dibatasi dengan aturan yang sama.
- Pendaftaran akun dibatasi 5 akun per jam per alamat IP untuk mencegah akun palsu massal.
- Server mengirim header keamanan (Content-Security-Policy, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy).
- Tombol cetak nota tidak lagi memakai skrip inline (agar sesuai Content-Security-Policy).
- Tombol "Lupa kata sandi?" menampilkan petunjuk menghubungi admin; kotak "Ingat saya" kini berfungsi (jika tidak dicentang, sesi hanya berlaku sampai browser ditutup).
- Sesi dan data pembatasan yang kedaluwarsa dibersihkan otomatis setiap 10 menit.
- File `.openai/hosting.json` dihapus karena mengatur proyek sebagai situs statis (API tidak akan berjalan).
- Ditambahkan `.gitignore` agar database, file unggahan, dan dokumen laporan tidak ikut terunggah ke GitHub.
- Kata sandi akun awal tidak lagi ditulis di `server.js`; diambil dari environment variable `ADMIN_PASSWORD` dan `CUSTOMER_PASSWORD`, atau dibuat acak dan ditampilkan sekali di terminal jika tidak diisi. Database lama tidak terpengaruh.
- File prototipe lama `dist/app.js` (tidak dipakai, tetapi berisi kata sandi akun bawaan dan dapat dibuka di alamat /app.js) dihapus.
- File yang diubah: server.js, dist/app-real.js, dist/index.html, package.json, README.md.

## Persiapan publikasi Docker (24 Desember 2026)

- Ditambahkan `Dockerfile` (Node.js 20) dan `.dockerignore` agar website dapat dipublikasikan di Back4app Containers tanpa kartu kredit. Folder `data/` tidak ikut ke dalam image.
