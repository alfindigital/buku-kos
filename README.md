# Buku Kos

Catatan untuk pemilik kos, kontrakan, dan ruko kecil (sekitar 2 sampai 40 kamar) yang sekarang masih memakai buku tulis. Hitung listrik per kamar dengan rumus yang kelihatan, pantau sewa dan cicilan, lihat kamar kosong, dan catat keluhan. Jalan di browser, tanpa akun.

**Coba langsung:** https://buku-kos.pages.dev

## Yang bisa dilakukan

- **Kamar:** kode, tipe, sewa, cara bayar listrik (meteran, token, termasuk sewa) dan air (tidak ditagih, meteran, tetap per bulan), jadwal renovasi, arsip.
- **Penyewa:** nama, nomor WhatsApp (opsional), tanggal masuk dan keluar, periode 1, 3, 6, atau 12 bulan, deposit yang dicatat terpisah. KTP tidak dikumpulkan.
- **Hari catat meter:** semua kamar bermeter dalam satu layar, rumus dan nominalnya langsung tampil, simpan sekali. Meter diganti bisa ditangani.
- **Tagihan dan cicilan:** tagihan sewa dibuat sendiri 7 hari sebelum jatuh tempo. Pembayaran dipakai untuk tagihan paling lama dulu, lebihnya jadi saldo. Koreksi lewat penyesuaian atau pembatalan beralasan, jejaknya tetap ada.
- **Kirim:** pesan WhatsApp berisi rincian (kamu yang menekan kirim), salin teks, cetak atau simpan PDF tagihan dan kuitansi.
- **Hunian:** persentase hari kamar terisi per bulan, kalender kamar per hari, kamar kosong atau akan kosong.
- **Keluhan:** kategori, status, biaya perbaikan, balasan WhatsApp siap pakai.
- **Meter induk:** bandingkan tagihan PLN dengan listrik yang ditagih ke kamar.
- **Data:** cadangan dan pemulihan JSON, ekspor CSV, data contoh fiktif yang terpisah dari data asli, mode terang dan gelap, bisa dipasang sebagai aplikasi (PWA).

## Cara hitungnya

- Listrik: (angka sekarang - angka sebelumnya) x harga per kWh, dibulatkan ke rupiah penuh (setengah ke atas), ditambah biaya tetap kalau ada. Harga selalu kamu ketik sendiri. Aplikasi ini tidak menyimpan tarif PLN.
- Penyewa baru mulai dari angka meter saat ia masuk. Catatan pertama tanpa angka awal tidak ditagih.
- Sewa jatuh tempo di awal periode, pada tanggal yang sama dengan tanggal masuk. Masuk 31 Jan: 28 Feb, 31 Mar, 30 Apr.
- Listrik, air meter, dan token digabung ke tagihan sewa yang jatuh tempo dalam 7 hari ke depan. Kalau tidak ada, jadi tagihan sendiri yang jatuh tempo 7 hari setelah tanggal catat.
- Tanggal keluar tidak dihitung ditempati. Sewa untuk periode yang mulai pada atau setelah tanggal itu tidak ditagih. Periode terakhir yang sebagian ditagih penuh, bisa kamu sesuaikan.
- Hunian: hari kamar terisi dibagi hari kamar tersedia. Hari renovasi dan hari sebelum kamar ada atau sesudah diarsipkan tidak dihitung.

## Privasi

- Data tersimpan di `localStorage` browser perangkatmu. Tidak ada server, akun, iklan, atau pelacak.
- Aplikasi tidak melakukan permintaan jaringan selain memuat berkasnya sendiri. WhatsApp hanya dibuka saat kamu menekan tombolnya.

## Batasan yang perlu kamu tahu

- **Satu perangkat, satu browser.** Tidak ada sinkron. Kalau data browser dihapus atau HP hilang, datamu hilang kecuali kamu punya cadangan JSON.
- **Tidak ada pengingat otomatis.** Kamu yang membuka aplikasi dan mengirim pesan.
- **Tidak memproses pembayaran.** Semua pembayaran kamu catat sendiri.
- **Bukan nasihat pajak atau hukum.** Kuitansinya catatan biasa, tanpa meterai dan bukan dokumen pajak.
- Data tidak dienkripsi di perangkat. Siapa pun yang bisa membuka browsermu bisa membacanya, begitu juga berkas cadangan.
- Tanggal masuk dan periode sewa tidak bisa diubah. Kalau salah, batalkan penyewaan (hanya bisa kalau belum ada pembayaran) lalu buat lagi.
- WhatsApp tidak bisa menerima lampiran dari tautan. Simpan PDF dulu, lalu lampirkan sendiri.
- Diuji di browser berbasis Chromium. Safari, Firefox, dan berbagai HP belum diuji.

## Jalankan di komputer sendiri

Butuh Node.js 22 atau lebih baru. Aplikasinya (`js/`) tanpa dependensi. Halamannya dirakit dengan Astro jadi HTML biasa di `dist/`.

```
git clone https://github.com/alfindigital/buku-kos.git
cd buku-kos
npm ci
npm start        # rakit, lalu buka http://localhost:8080
npm run build    # rakit ke dist/ dan periksa hasilnya
npm test         # rakit, lalu semua tes di zona waktu Jakarta dan Los Angeles
```

Service worker hanya aktif lewat `http://localhost` atau HTTPS.

Logika ada di `js/core.js`, `js/format.js`, `js/backup.js`; antarmuka di `js/app.js`, `js/ui.js`, dan `js/view-*.js`.

## Mengubah isi

- Judul, penjelasan, dan tanya jawab halaman depan serta panduan ada di `src/data/halaman.mjs`. Angka contohnya dihitung `js/` saat dirakit.
- Teks pembuka aplikasi ada di `js/beranda.js`, dipakai aplikasi dan halaman HTML sekaligus.
- Kalau berkas aplikasi atau daftar halaman berubah, naikkan `VERSI` di `sw.js`.
- `tools/check-dist.mjs` menggagalkan `npm run build` kalau ada tautan putus, halaman tanpa isi, atau daftar offline yang basi.
- Yang dipasang ke Cloudflare Pages adalah `dist/`, bukan folder utama.

## Lisensi

MIT. Lihat berkas `LICENSE`. Data contoh di aplikasi fiktif.
