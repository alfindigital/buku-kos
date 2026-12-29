# Cara menguji Buku Kos

## Hitungan listrik

Jalankan dari akar repositori dengan data rekaan.

```sh
node --test --test-concurrency=1 tests/acceptance.test.js
```

Semua kasus harus lulus. Meter bergerak dari 1.250 ke 1.342,5 kWh. Konsumsi 92,5 kWh dengan tarif contoh Rp1.700 menghasilkan tagihan Rp157.250.

## Pemeriksaan situs

Buka [Buku Kos](https://buku-kos.pages.dev/) dan [hitungan listrik](https://buku-kos.pages.dev/hitung-listrik-kos/). Periksa panduan perhitungan listrik per kamar.
Jika hasil berbeda, cocokkan `js/core.js` dan `sw.js` yang dilayani situs dengan hasil rakitan di `dist/`.
Sesudah merakit aplikasi, jalankan `node tools/check-dist.mjs` dan pastikan hasil akhirnya `[check] OK`.
