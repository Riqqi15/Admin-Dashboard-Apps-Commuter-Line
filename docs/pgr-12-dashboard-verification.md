# Verifikasi Dashboard Admin PGR-12

## Hak akses

| Fitur | Super Admin | Petugas Stasiun |
| --- | --- | --- |
| Ringkasan, daftar, dan detail alert | Semua stasiun, dengan filter stasiun opsional pada daftar dan ringkasan | Stasiun penugasan dari sesi |
| Ambil alert berstatus `NEW` | Semua stasiun | Stasiun penugasan |
| Selesaikan alert berstatus `ACKNOWLEDGED` | Semua stasiun, termasuk alert yang diambil akun lain | Alert yang diambil sendiri di stasiun penugasan |
| Log aktivitas | Tersedia | Akses ditolak |

Setiap penyelesaian memerlukan catatan berisi 1–1.000 karakter sesudah spasi awal dan akhir dibuang. Saat dashboard terhubung ke API, pembatasan akses mengikuti sesi dan otorisasi backend. Pemilih akun di pratinjau hanya menerapkan aturan tersebut pada data contoh di browser.

## Cek pratinjau di browser

1. Buka [halaman login](../web/login.html) dari folder lokal dan pilih **Buka pratinjau dashboard**.
2. Pilih **Petugas Manggarai** dan pastikan ringkasan serta daftar hanya menampilkan Manggarai. Buka alert **Baru**, pilih **Ambil alert**, lalu selesaikan dengan catatan. Periksa label status dan jumlah alert belum selesai. Catatan kosong atau berisi spasi harus ditolak.
3. Pilih **Petugas Tanah Abang** dan buka alert **Ditangani** yang diambil akun lain. Tombol penyelesaian tidak tersedia. Pilih **Super Admin**, filter ke Tanah Abang, dan buka alert yang sama. Super Admin dapat menyelesaikannya dengan catatan.
4. Muat ulang halaman untuk mengembalikan data contoh.

## Skenario simulator saat terhubung ke API

Siapkan API lokal, database, akun demo, dan ingest key sesuai [README](../README.md#database-lokal). Gunakan UUID stasiun demo aktif. Ganti kata sandi sementara sebelum mengakses dashboard. Jalankan skenario terhadap lingkungan lokal.

```powershell
npm run simulate -- camera-init-failed --station <uuid-manggarai>
npm run simulate -- three-consecutive-failures --station <uuid-tanah-abang>
npm run simulate -- two-failures-then-recovered --station <uuid-manggarai>
```

| Skenario | Hasil yang diharapkan |
| --- | --- |
| Kamera gagal dibuka di Manggarai | Satu alert `NEW` muncul untuk Super Admin dan Petugas Manggarai. Daftar Petugas Tanah Abang tidak menampilkan alert itu. |
| Tiga kegagalan analisis berturut-turut di Tanah Abang | Satu alert `NEW` muncul setelah kegagalan ketiga. Petugas Tanah Abang dapat mengambilnya dan menyelesaikannya dengan catatan. Detail, status pada daftar, dan jumlah alert belum selesai ikut berubah. |
| Dua kegagalan analisis lalu pulih di Manggarai | Simulator mencatat sesi, dengan hasil `alert=none`. Tidak ada alert baru dari sesi tersebut. |

Gunakan ID alert dari keluaran simulator untuk mencocokkan baris yang diuji. Verifikasi REST API secara terpisah memakai `npm run postman:camera` sesuai [panduan Postman](../postman/README.md). Pengujian dashboard dengan simulator dijalankan setelah integrasi API tersedia.
