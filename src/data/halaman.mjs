// Isi halaman depan dan panduan. Contohnya dihitung js/ saat build dari data contoh aplikasi,
// jadi angka di panduan tidak bisa berbeda dari hasil di aplikasi.
import * as C from '../../js/core.js';
import * as F from '../../js/format.js';
import { sampleState } from '../../js/sample.js';
import { billMessage } from '../../js/messages.js';

export const NAMA = 'Buku Kos';
export const IKON_TEKS = 'Buku Kos';
export const SITUS = 'https://buku-kos.pages.dev';
export const WARNA = '#1c3177';
export const TEMA = 'light dark';
export const KATEGORI = 'BusinessApplication';

const HARI = '2026-12-22';
const buku = sampleState(HARI);
const rani = buku.tenancies[0];
const kamarRani = C.roomById(buku, rani.roomId);
const catat = C.readingsOf(buku, kamarRani.id, 'listrik').at(-1);
const listrik = { prev: catat.prev, value: catat.value, usage: catat.usage, price: catat.price, fixed: catat.fixed, replaced: null };
const ganti = { prev: 125000, value: 1200, usage: 126000 - 125000 + 1200, price: catat.price, fixed: 0, replaced: { oldFinal: 126000, newStart: 0 } };
const tetap = { ...listrik, fixed: 10000 };
const kasRani = C.ledger(buku, rani.id, HARI);
const bulan = HARI.slice(0, 7);
const huni = C.occupancy(buku, bulan);
const hitung = (cells, s) => cells.filter((c) => c === s).length;
const kosong = C.vacancy(buku, HARI);

export const BERANDA = {
  judul: 'Buku Kos: Hitung Listrik, Sewa, dan Tagihan Kos',
  deskripsi: 'Catatan kos gratis untuk pemilik kos, kontrakan, dan ruko: hitung listrik per kamar, pantau sewa dan cicilan, kirim tagihan WhatsApp. Tanpa akun.',
  bagian: [
    {
      h2: 'Pengganti buku tulis untuk pemilik kos',
      p: [
        'Buku Kos dibuat untuk pemilik kos, kontrakan, dan ruko kecil, sekitar 2 sampai 40 kamar. Kamu mencatat sekali, lalu tagihan, sisa cicilan, dan kamar kosong dihitung sendiri.',
        'Rumus listriknya selalu kelihatan di tagihan. Penyewa bisa mengecek sendiri angkanya.',
      ],
    },
    {
      h2: 'Cara mulai',
      ol: [
        'Tambah kamar: kode, sewa, dan cara bayar listrik serta airnya.',
        'Masukkan penyewa, tanggal masuk, dan angka meter awalnya.',
        'Catat meter tiap bulan di satu layar.',
        'Kirim tagihan lewat WhatsApp, atau cetak kuitansinya.',
      ],
      akhir: ['Belum mau mengisi? Tekan "Coba data contoh". Isinya fiktif dan terpisah dari datamu.'],
    },
    {
      h2: 'Batas yang perlu kamu tahu',
      ul: [
        'Data ada di satu browser di satu perangkat. Tidak ada sinkron ke HP lain.',
        'Unduh cadangan secara berkala. Kalau data browser terhapus, catatanmu ikut hilang.',
        'Tidak ada pengingat otomatis, dan tidak memproses pembayaran.',
      ],
    },
  ],
  tanyaJawab: [
    ['Apakah Buku Kos gratis?', 'Ya. Tidak ada akun, iklan, atau biaya. Kodenya terbuka dengan lisensi MIT.'],
    ['Apakah data penyewa dikirim ke server?', 'Tidak. Semua tersimpan di browser perangkatmu. Isi pesan baru sampai ke WhatsApp kalau kamu menekan tombol WhatsApp.'],
    ['Bagaimana kalau ganti HP?', 'Unduh berkas cadangan dari menu Data, lalu pulihkan di HP baru.'],
  ],
};

export const HALAMAN = [
  {
    jalur: '/hitung-listrik-kos/',
    h1: 'Cara menghitung listrik kos per kamar',
    tanya: 'Berapa yang harus dibayar tiap kamar dari angka meterannya?',
    judul: 'Cara Hitung Listrik Kos per Kamar | Buku Kos',
    deskripsi: 'Rumus listrik kos per kamar dari angka meteran, lengkap dengan contoh, biaya tetap, dan cara menghitung saat meter diganti. Bisa langsung dihitung.',
    buka: ['Catat meter di Buku Kos', '#/meteran'],
    bagian: [
      {
        h2: 'Rumusnya',
        rumus: 'Tagihan listrik = (angka sekarang - angka sebelumnya) x harga per kWh + biaya tetap',
        p: ['Hasilnya dibulatkan ke rupiah penuh. Biaya tetap boleh kosong. Harga per kWh kamu isi sendiri, karena aplikasi ini tidak menyimpan tarif PLN.'],
      },
      {
        h2: 'Contoh hitungan',
        p: [`Harga ${F.formatPrice(catat.price)} per kWh di bawah ini hanya contoh, bukan tarif PLN.`],
        ul: [
          `Tanpa biaya tetap: ${C.formula('listrik', listrik)}.`,
          `Dengan biaya tetap ${F.formatRupiah(tetap.fixed)}: ${C.formula('listrik', tetap)}.`,
          `Meter diganti di tengah bulan: ${C.formula('listrik', ganti)}.`,
        ],
      },
      {
        h2: 'Langkah di aplikasi',
        ol: [
          'Buka menu Meteran. Semua kamar bermeter tampil dalam satu layar.',
          'Isi harga per kWh dan tanggal catat. Harga terakhir diingat.',
          'Ketik angka meter tiap kamar. Rumus dan nominalnya langsung tampil.',
          'Simpan sekali untuk semua kamar. Tagihan dibuat untuk kamar yang ada penyewanya dan sudah punya angka awal.',
        ],
      },
    ],
    tanyaJawab: [
      ['Penyewa baru masuk di tengah bulan, mulai dari angka berapa?', 'Dari angka meter saat ia masuk. Catat angkanya di hari itu, supaya ia tidak membayar pemakaian penyewa lama.'],
      ['Kapan tagihan listriknya jatuh tempo?', 'Digabung ke tagihan sewa yang jatuh tempo dalam 7 hari ke depan. Kalau tidak ada, jatuh temponya 7 hari sesudah tanggal catat.'],
      ['Bagaimana kalau kamarnya pakai token?', 'Pilih cara bayar token di data kamar. Token yang kamu belikan bisa dimasukkan ke tagihan penyewa.'],
      ['Kenapa total tagihan kamar beda dengan tagihan PLN?', 'Bisa karena listrik lorong, pompa air, atau kamar yang listriknya termasuk sewa. Di aplikasi ada cek meter induk untuk melihat selisihnya.'],
    ],
  },
  {
    jalur: '/tagihan-sewa-kos/',
    h1: 'Cara mencatat sewa dan cicilan kos',
    tanya: 'Siapa yang belum bayar, dan sisanya berapa?',
    judul: 'Catat Sewa, Cicilan, dan Tagihan Kos | Buku Kos',
    deskripsi: 'Catat sewa kos bulanan sampai tahunan, cicilan, dan tunggakan. Lengkap dengan contoh pesan tagihan WhatsApp yang rinciannya terisi sendiri.',
    buka: ['Buka tagihan', '#/tagihan'],
    bagian: [
      {
        h2: 'Cara kerjanya',
        ul: [
          'Tagihan sewa dibuat sendiri 7 hari sebelum jatuh tempo, untuk periode 1, 3, 6, atau 12 bulan.',
          'Pembayaran dipakai untuk tagihan yang paling lama dulu. Lebihnya jadi saldo.',
          'Salah catat bisa dibatalkan dengan alasan. Jejaknya tetap ada.',
          'Deposit dicatat terpisah, jadi tidak tercampur dengan uang sewa.',
        ],
      },
      {
        h2: 'Contoh pesan tagihan',
        p: [
          `Penyewa contoh di kamar ${kamarRani.code} baru membayar ${F.formatRupiah(kasRani.rows.at(-2).paid)} dari sewa bulan ini. Sisa sewa dan listriknya langsung terhitung ${F.formatRupiah(kasRani.remaining)}.`,
          'Pesan di bawah ini terisi sendiri. Kamu yang menekan kirim di WhatsApp.',
        ],
        pre: billMessage(buku, rani.id, HARI),
      },
      {
        h2: 'Tanggal jatuh tempo',
        p: [
          'Jatuh tempo mengikuti tanggal masuk. Penyewa yang masuk tanggal 31 jatuh tempo di hari terakhir pada bulan yang lebih pendek.',
          `Contoh masuk ${F.formatDate('2027-01-31')}: ${[1, 2, 3].map((n) => F.formatDate(F.addMonths('2027-01-31', n))).join(', lalu ')}.`,
        ],
      },
    ],
    tanyaJawab: [
      ['Apakah aplikasi menagih penyewa secara otomatis?', 'Tidak. Aplikasi menyiapkan pesannya, dan kamu yang mengirim. Tidak ada pengingat otomatis.'],
      ['Penyewa keluar di tengah periode, sewanya dihitung bagaimana?', 'Periode terakhir ditagih penuh. Kalau kamu mau memberi potongan, tambahkan penyesuaian beserta alasannya.'],
      ['Bisa mencetak kuitansi?', 'Bisa. Tagihan dan kuitansi bisa dicetak atau disimpan sebagai PDF. Kuitansinya catatan biasa, bukan dokumen pajak.'],
    ],
  },
  {
    jalur: '/tingkat-hunian-kos/',
    h1: 'Cara menghitung tingkat hunian kos',
    tanya: 'Berapa persen kamarmu benar-benar terisi bulan ini?',
    judul: 'Cara Hitung Tingkat Hunian Kos | Buku Kos',
    deskripsi: 'Rumus tingkat hunian kos per bulan dari jumlah hari kamar terisi, dengan contoh empat kamar. Hari renovasi tidak ikut dihitung sebagai kosong.',
    buka: ['Lihat hunian kosmu', '#/hunian'],
    bagian: [
      {
        h2: 'Rumusnya',
        rumus: 'Tingkat hunian = hari kamar terisi dibagi hari kamar tersedia',
        p: ['Dihitung per hari, bukan per kamar. Dengan begitu, kamar yang baru terisi di pertengahan bulan tidak dianggap terisi sebulan penuh.'],
      },
      {
        h2: 'Contoh hitungan',
        p: [`Kos contoh dengan ${huni.rows.length} kamar, bulan ${F.formatMonth(bulan)}. Datanya fiktif.`],
        tabel: {
          nama: 'Contoh hunian per kamar', kepala: ['Kamar', 'Hari terisi', 'Hari kosong'],
          baris: huni.rows.map((r) => [r.room.code, String(hitung(r.cells, 'terisi')), String(hitung(r.cells, 'kosong'))]),
        },
        akhir: [
          `Totalnya ${huni.occupied} dari ${huni.available} hari kamar, jadi tingkat huniannya ${C.formatPercent(huni.permille)}.`,
          `Per ${F.formatDate(HARI)}, kamar ${kosong.now.map((x) => x.room.code).join(', ')} kosong. Kamar ${kosong.soon.map((x) => `${x.room.code} akan kosong ${F.formatDate(x.date)}`).join(', ')}.`,
        ],
      },
      {
        h2: 'Yang tidak ikut dihitung',
        ul: [
          'Hari renovasi, karena kamarnya memang tidak bisa disewakan.',
          'Hari sebelum kamar itu ada, dan sesudah kamar diarsipkan.',
          'Tanggal keluar penyewa. Hari itu dihitung kosong.',
        ],
      },
    ],
    tanyaJawab: [
      ['Kapan sebaiknya mulai mencari penyewa baru?', 'Begitu tahu penyewa akan keluar. Aplikasi menampilkan kamar yang kosong sekarang dan yang akan kosong dalam 30 hari.'],
      ['Apakah kamar yang dipakai sendiri dihitung kosong?', 'Ya, kalau kamarnya kamu masukkan tanpa penyewa. Jangan masukkan kamar yang memang tidak disewakan.'],
      ['Bisa melihat bulan sebelumnya?', 'Bisa. Pindah bulan di menu Hunian, lalu lihat kalender tiap kamar per hari.'],
    ],
  },
];
