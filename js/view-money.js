// Penyewa, tagihan, pembayaran, dan halaman cetak.
import * as C from './core.js';
import * as F from './format.js';
import * as M from './messages.js';
import { h, button, link, plate, chip, hint, actions, pageHead, section, empty, rows, formDialog, toast, download, copyText } from './ui.js';
import { store, mutate } from './store.js';
import { render } from './app.js';
import { reasonDialog } from './view-rooms.js';

const today = () => F.todayISO();
const done = (msg) => { render(); toast(msg); };
const money = F.formatRupiah;
const statusChip = (status) => chip(C.BILL_STATUS[status], status);

export function waButton(tenancyId, label = 'Kirim WhatsApp', cls = '') {
  const st = store.state;
  const t = C.tenancyById(st, tenancyId);
  return h('a', { class: 'btn ' + cls, href: F.waLink(t.phone, M.billMessage(st, tenancyId, today())), target: '_blank', rel: 'noopener' }, label);
}

export async function copyMessage(text) {
  toast(await copyText(text) ? 'Pesan disalin. Tempel di chat.' : 'Tidak bisa menyalin otomatis. Pakai tombol WhatsApp.');
}

export function payDialog(tenancyId) {
  const st = store.state;
  const t = C.tenancyById(st, tenancyId);
  const led = C.ledger(st, tenancyId, today());
  formDialog({
    title: `Catat pembayaran ${t.name}`,
    intro: `Belum dibayar: ${money(led.remaining)}. Uangnya dipakai untuk tagihan paling lama dulu, lebihnya disimpan sebagai saldo.`,
    fields: [
      { name: 'amount', label: 'Nominal diterima (Rp)', type: 'rupiah', value: led.remaining || '' },
      { name: 'date', label: 'Tanggal bayar', type: 'date', value: today() },
      { name: 'note', label: 'Catatan', optional: true, placeholder: 'Tunai, transfer' },
    ],
    onSubmit(v) {
      const input = { tenancyId, ...v, amount: v.amount ?? 0 };
      const save = () => { mutate((s) => C.addPayment(s, input, today())); done(`Pembayaran ${money(input.amount)} tercatat.`); };
      if (!C.findDuplicatePayment(store.state, input)) return save();
      return () => formDialog({
        title: 'Sepertinya sudah pernah dicatat',
        intro: `Sudah ada pembayaran ${money(input.amount)} dari ${t.name} tanggal ${F.formatDate(input.date)}. Simpan lagi hanya kalau memang bayar dua kali.`,
        submit: 'Tetap simpan',
        onSubmit: () => { save(); },
      });
    },
  });
}

function editTenantDialog(t) {
  formDialog({
    title: 'Ubah data penyewa',
    intro: 'Sewa baru dipakai untuk tagihan yang belum dibuat. Tagihan yang sudah ada tidak berubah. Tanggal masuk salah? Batalkan penyewaan lalu buat baru.',
    fields: [
      { name: 'name', label: 'Nama atau panggilan', value: t.name },
      { name: 'phone', label: 'Nomor WhatsApp', type: 'tel', optional: true, value: t.phone },
      { name: 'rent', label: 'Sewa per periode (Rp)', type: 'rupiah', value: t.rent },
      { name: 'deposit', label: 'Deposit (Rp)', type: 'rupiah', value: t.deposit || '', optional: true },
    ],
    onSubmit(v) {
      mutate((s) => C.updateTenancy(s, t.id, { ...v, rent: v.rent ?? 0, deposit: v.deposit ?? 0 }, today()));
      done('Data penyewa tersimpan.');
    },
  });
}

function moveOutDialog(t) {
  const st = store.state;
  const room = C.roomById(st, t.roomId);
  const now = today();
  const kinds = C.needsMeter(room);
  const ended = (v) => F.isDate(v.moveOut) && v.moveOut <= now;
  const set = st.settings;
  const meterFields = kinds.flatMap((kind) => {
    const el = kind === 'listrik';
    const last = C.lastReading(st, room.id, kind);
    const swapped = (v) => ended(v) && v[kind + 'Swap'] === true;
    return [
      { name: el ? 'elecEnd' : 'waterEnd', label: `Angka meter ${kind} terakhir (${C.UNIT[kind]})`, type: 'meter', optional: true,
        hint: last ? `Sebelumnya ${F.formatHundredths(last.value)} (${F.formatDate(last.date)}). Kosong berarti pemakaian sejak itu tidak ditagih.` : null, show: ended },
      { name: el ? 'kwhPrice' : 'waterPrice', label: `Harga per ${C.UNIT[kind]} (Rp)`, type: 'price', value: priceText(el ? set.kwhPrice : set.waterPrice), show: ended },
      { name: el ? 'kwhFixed' : 'waterFixed', label: `Biaya tetap ${kind} (Rp)`, type: 'rupiah', optional: true, value: (el ? set.kwhFixed : set.waterFixed) || '', show: ended },
      { name: kind + 'Swap', label: `Meter ${kind} diganti`, type: 'checkbox', show: ended },
      { name: kind + 'Old', label: 'Angka terakhir meter lama', type: 'meter', show: swapped },
      { name: kind + 'New', label: 'Angka awal meter baru', type: 'meter', show: swapped },
    ];
  });
  formDialog({
    title: `${t.name} keluar dari ${room.code}`,
    intro: 'Tanggal keluar tidak dihitung ditempati, jadi penyewa baru boleh masuk di hari yang sama. Kosongkan tanggalnya kalau batal keluar.',
    fields: [{ name: 'moveOut', label: 'Tanggal keluar', type: 'date', value: t.moveOut || now }, ...meterFields],
    onSubmit(v) {
      const input = { moveOut: v.moveOut };
      for (const kind of kinds) {
        const el = kind === 'listrik';
        input[el ? 'elecEnd' : 'waterEnd'] = v[el ? 'elecEnd' : 'waterEnd'];
        input[el ? 'kwhPrice' : 'waterPrice'] = v[el ? 'kwhPrice' : 'waterPrice'] ?? 0;
        input[el ? 'kwhFixed' : 'waterFixed'] = v[el ? 'kwhFixed' : 'waterFixed'] ?? 0;
        if (v[kind + 'Swap']) input[kind + 'Replaced'] = { oldFinal: v[kind + 'Old'], newStart: v[kind + 'New'] };
      }
      mutate((s) => C.setMoveOut(s, t.id, input, now));
      done(v.moveOut ? `Tanggal keluar ${F.formatDate(v.moveOut)} tersimpan.` : 'Tanggal keluar dikosongkan.');
    },
  });
}

export const priceText = (sen) => (sen ? F.formatPrice(sen).slice(3) : '');

function depositDialog(t) {
  formDialog({
    title: 'Deposit keluar',
    intro: `Masih dipegang ${money(C.depositHeld(t))}. Potongan deposit tidak otomatis melunasi tagihan.`,
    fields: [
      { name: 'type', label: 'Jenis', type: 'select', options: [['kembali', 'Dikembalikan ke penyewa'], ['potong', 'Dipotong']], value: 'kembali' },
      { name: 'amount', label: 'Nominal (Rp)', type: 'rupiah', value: C.depositHeld(t) },
      { name: 'date', label: 'Tanggal', type: 'date', value: today() },
      { name: 'reason', label: 'Alasan potongan atau keterangan' },
    ],
    onSubmit(v) {
      mutate((s) => C.addDepositEntry(s, t.id, { ...v, amount: v.amount ?? 0 }));
      done('Deposit diperbarui.');
    },
  });
}

function adjustDialog(billId) {
  formDialog({
    title: 'Penyesuaian tagihan',
    intro: 'Untuk diskon, denda, atau koreksi. Baris aslinya tetap ada.',
    fields: [
      { name: 'sign', label: 'Jenis', type: 'select', options: [['-', 'Kurangi tagihan'], ['+', 'Tambah tagihan']], value: '-' },
      { name: 'amount', label: 'Nominal (Rp)', type: 'rupiah' },
      { name: 'reason', label: 'Alasan' },
    ],
    onSubmit(v) {
      mutate((s) => C.addAdjustment(s, billId, { amount: (v.sign === '-' ? -1 : 1) * (v.amount ?? 0), reason: v.reason }, today()));
      done('Penyesuaian ditambahkan.');
    },
  });
}

function lineRows(bill, onVoid) {
  return h('ul', { class: 'lines' }, bill.lines.map((l) => {
    const gone = l.void || bill.void;
    return h('li', { class: gone ? 'line line--void' : 'line' },
      h('span', { class: 'line__label' }, C.lineLabel(l)),
      h('span', { class: 'line__amount' }, money(l.amount)),
      l.detail?.readingId ? h('span', { class: 'line__calc' }, C.formula(l.type, l.detail)) : null,
      gone ? h('span', { class: 'line__calc' }, `Dibatalkan: ${gone.reason}`) : null,
      !gone && onVoid ? button('Batalkan baris', () => onVoid(l), 'btn--text') : null);
  }));
}

function billCard(tenancy, r) {
  const { bill } = r;
  const now = today();
  const several = C.liveLines(bill).length > 1;
  return h('li', { class: `bill bill--${r.status}` },
    h('div', { class: 'item__row' }, h('strong', {}, `Jatuh tempo ${F.formatDate(bill.due)}`), statusChip(r.status)),
    lineRows(bill, several ? (l) => reasonDialog('Batalkan baris ini?', `${C.lineLabel(l)}, ${money(l.amount)}.`, (s, why) => C.voidLine(s, bill.id, l.id, why, now), 'Baris dibatalkan.') : null),
    h('dl', { class: 'totals' },
      h('div', {}, h('dt', {}, 'Total'), h('dd', {}, money(r.total))),
      h('div', {}, h('dt', {}, 'Sudah dibayar'), h('dd', {}, money(r.paid))),
      h('div', { class: 'totals__rest' }, h('dt', {}, 'Sisa'), h('dd', {}, money(r.remaining)))),
    actions(
      link('Cetak', `#/cetak/tagihan/${tenancy.id}/${bill.id}`, 'btn--small'),
      button('Penyesuaian', () => adjustDialog(bill.id), 'btn--small'),
      button('Batalkan tagihan', () => reasonDialog('Batalkan seluruh tagihan?', `Total ${money(r.total)}. Pembayaran yang sudah masuk pindah ke tagihan lain atau jadi saldo.`, (s, why) => C.voidBill(s, bill.id, why, now), 'Tagihan dibatalkan.'), 'btn--small')));
}

export function viewTenant(id) {
  const st = store.state;
  const t = C.tenancyById(st, id);
  const room = C.roomById(st, t.roomId);
  const now = today();
  const led = C.ledger(st, id, now);
  const paidRows = led.rows.filter((r) => r.remaining === 0).reverse();
  const voided = st.bills.filter((b) => b.tenancyId === id && (b.void || b.lines.some((l) => l.void)));
  const payments = st.payments.filter((p) => p.tenancyId === id).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.seq - a.seq));
  const unread = C.tenancyOn(st, room.id, now)?.id === id
    && C.needsMeter(room).filter((k) => !st.readings.some((r) => r.tenancyId === id && r.kind === k && !r.void));
  const head = [
    pageHead(t.name, link(`Kamar ${room.code}`, `#/kamar/${room.id}`)),
    h('p', {}, plate(room.code), ` ${F.formatDate(t.start)} sampai ${t.moveOut ? F.formatDate(t.moveOut) : 'sekarang'}, ${money(t.rent)} per ${t.period} bulan`),
  ];
  if (t.void) return [...head, empty('Penyewaan dibatalkan', `${F.formatDate(t.void.date)}: ${t.void.reason}`)];
  return [
    ...head,
    unread && unread.length ? h('p', { class: 'note' }, `Angka meter ${unread.join(' dan ')} saat masuk belum dicatat. `, h('a', { href: '#/meteran' }, 'Catat di menu Meteran'), '.') : null,
    h('div', { class: 'summary' },
      h('div', {}, h('span', {}, 'Belum dibayar'), h('strong', {}, money(led.remaining))),
      h('div', {}, h('span', {}, 'Saldo lebih'), h('strong', {}, money(led.credit)))),
    actions(
      button('Catat pembayaran', () => payDialog(id), 'btn--primary'),
      waButton(id),
      button('Salin pesan', () => copyMessage(M.billMessage(store.state, id, today()))),
      led.open.length ? link('Cetak tagihan', `#/cetak/tagihan/${id}`) : null),
    t.phone ? null : hint('Nomor WhatsApp belum diisi: nanti kamu pilih sendiri kontaknya di WhatsApp.'),
    section('Tagihan belum lunas', led.open.length ? h('ul', { class: 'bills' }, led.open.map((r) => billCard(t, r))) : hint('Tidak ada. Semua lunas.')),
    paidRows.length ? h('details', { class: 'block' }, h('summary', {}, `Tagihan lunas (${paidRows.length})`), h('ul', { class: 'bills' }, paidRows.map((r) => billCard(t, r)))) : null,
    section('Pembayaran', payments.length ? rows(payments.map((p) => h('li', { class: 'item' + (p.void ? ' item--void' : '') },
      h('div', { class: 'item__row' }, h('span', {}, F.formatDate(p.date) + (p.note ? `, ${p.note}` : '')), h('strong', {}, money(p.amount))),
      p.void ? hint(`Dibatalkan: ${p.void.reason}`) : actions(
        link('Kuitansi', `#/cetak/kuitansi/${p.id}`, 'btn--small'),
        button('Batalkan', () => reasonDialog('Batalkan pembayaran?', `${money(p.amount)} tanggal ${F.formatDate(p.date)}. Catatannya tetap tersimpan sebagai dibatalkan.`, (s, why) => C.voidPayment(s, p.id, why, today()), 'Pembayaran dibatalkan.'), 'btn--small'))))) : hint('Belum ada pembayaran.')),
    voided.length ? h('details', { class: 'block' }, h('summary', {}, 'Tagihan atau baris yang dibatalkan'),
      h('ul', { class: 'bills' }, voided.map((b) => h('li', { class: 'bill' }, h('strong', {}, `Jatuh tempo ${F.formatDate(b.due)}`), lineRows({ ...b, lines: b.lines.filter((l) => l.void || b.void) }))))) : null,
    t.deposit ? section('Deposit',
      h('p', {}, `Diterima ${money(t.deposit)}, masih dipegang ${money(C.depositHeld(t))}. Deposit bukan pemasukan.`),
      t.depositLog.length ? rows(t.depositLog.map((e) => h('li', { class: 'item' }, hint(`${F.formatDate(e.date)}: ${e.type === 'potong' ? 'dipotong' : 'dikembalikan'} ${money(e.amount)}${e.reason ? ', ' + e.reason : ''}`)))) : null,
      C.depositHeld(t) ? actions(button('Kembalikan atau potong', () => depositDialog(t))) : null) : null,
    section('Penyewaan', actions(
      button('Ubah data', () => editTenantDialog(t)),
      button(t.moveOut ? 'Ubah tanggal keluar' : 'Penyewa keluar', () => moveOutDialog(t)),
      button('Batalkan penyewaan', () => reasonDialog('Batalkan penyewaan?', 'Hanya untuk salah input. Tagihannya ikut batal. Kalau penyewa pindah, pakai tombol Penyewa keluar.', (s, why) => C.cancelTenancy(s, id, why, today()), 'Penyewaan dibatalkan.'), 'btn--danger'))),
  ];
}

export function viewBilling() {
  const st = store.state;
  const now = today();
  const list = st.tenancies.filter((t) => !t.void).map((t) => ({ t, led: C.ledger(st, t.id, now), room: C.roomById(st, t.roomId) }));
  const relevant = list.filter((x) => x.led.remaining > 0 || x.led.credit > 0 || !x.t.moveOut || x.t.moveOut > now);
  relevant.sort((a, b) => (a.led.open[0]?.bill.due || '9999') < (b.led.open[0]?.bill.due || '9999') ? -1 : 1);
  const settled = list.filter((x) => !relevant.includes(x));
  const item = ({ t, led, room }) => h('li', { class: 'item' },
    h('a', { class: 'item__row', href: `#/penyewa/${t.id}` },
      h('span', {}, plate(room.code), ' ', h('strong', {}, t.name)),
      h('span', { class: 'item__side' }, h('strong', {}, money(led.remaining)), statusChip(led.open[0]?.status || 'lunas'))),
    led.open.length ? hint(`${led.late && led.late < led.remaining ? `Yang sudah telat ${money(led.late)}. ` : ''}Jatuh tempo tertua ${F.formatDate(led.open[0].bill.due)}.`) : led.credit ? hint(`Saldo lebih ${money(led.credit)}.`) : null,
    led.open.length ? actions(button('Catat pembayaran', () => payDialog(t.id), 'btn--small btn--primary'), waButton(t.id, 'WhatsApp', 'btn--small')) : null);
  if (!list.length) return [pageHead('Tagihan'), empty('Belum ada tagihan', 'Tagihan sewa muncul sendiri setelah ada penyewa di kamar.', link('Ke daftar kamar', '#/kamar', 'btn--primary'))];
  return [
    pageHead('Tagihan'),
    h('div', { class: 'summary' }, h('div', {}, h('span', {}, 'Total belum dibayar'), h('strong', {}, money(list.reduce((n, x) => n + x.led.remaining, 0))))),
    rows(relevant.map(item)),
    settled.length ? h('details', { class: 'block' }, h('summary', {}, `Sudah keluar dan lunas (${settled.length})`), rows(settled.map(item))) : null,
    actions(
      button('Unduh tagihan (CSV)', () => download(`buku-kos-tagihan-${today()}.csv`, M.billsCsv(store.state, today()), 'text/csv;charset=utf-8')),
      button('Unduh pembayaran (CSV)', () => download(`buku-kos-pembayaran-${today()}.csv`, M.paymentsCsv(store.state), 'text/csv;charset=utf-8'))),
  ];
}

// ---------- cetak ----------

const notaHead = (st, title, t, room) => [
  h('header', { class: 'nota__head' }, h('div', {}, h('strong', { class: 'nota__biz' }, st.settings.name || 'Buku Kos')), h('h1', {}, title)),
  h('p', {}, `Kamar ${room.code}, ${t.name}`),
];

export function viewPrint(kind, id, billId) {
  const st = store.state;
  const now = today();
  let body;
  let tenancyId;
  if (kind === 'kuitansi') {
    const rc = C.receiptFor(st, id, now);
    tenancyId = rc.payment.tenancyId;
    const t = C.tenancyById(st, tenancyId);
    body = [
      notaHead(st, 'Kuitansi', t, C.roomById(st, t.roomId)),
      rc.payment.void ? h('p', { class: 'stamp' }, `Dibatalkan: ${rc.payment.void.reason}`) : null,
      h('dl', { class: 'totals' },
        h('div', {}, h('dt', {}, 'Tanggal bayar'), h('dd', {}, F.formatDate(rc.payment.date))),
        h('div', { class: 'totals__rest' }, h('dt', {}, 'Diterima'), h('dd', {}, money(rc.payment.amount))),
        rc.payment.note ? h('div', {}, h('dt', {}, 'Catatan'), h('dd', {}, rc.payment.note)) : null),
      rc.payment.void ? null : [
        h('h2', {}, 'Dipakai untuk'),
        h('ul', { class: 'lines' },
          rc.parts.map((p) => h('li', { class: 'line' }, h('span', { class: 'line__label' }, `Tagihan jatuh tempo ${F.formatDate(p.bill.due)}`), h('span', { class: 'line__amount' }, money(p.amount)))),
          rc.toCredit ? h('li', { class: 'line' }, h('span', { class: 'line__label' }, 'Saldo lebih untuk tagihan berikutnya'), h('span', { class: 'line__amount' }, money(rc.toCredit))) : null),
        h('p', {}, `Sisa tagihan setelah pembayaran ini: ${money(rc.remaining)}`),
      ],
      h('p', { class: 'sign' }, 'Penerima,'),
    ];
  } else {
    tenancyId = id;
    const t = C.tenancyById(st, id);
    const led = C.ledger(st, id, now);
    const list = billId ? led.rows.filter((r) => r.bill.id === billId) : led.open;
    body = [
      notaHead(st, 'Tagihan', t, C.roomById(st, t.roomId)),
      h('p', {}, `Dibuat ${F.formatDate(now)}`),
      list.length ? list.map((r) => h('section', { class: 'nota__bill' },
        h('h2', {}, `Jatuh tempo ${F.formatDate(r.bill.due)}`),
        lineRows(r.bill),
        h('dl', { class: 'totals' },
          h('div', {}, h('dt', {}, 'Total'), h('dd', {}, money(r.total))),
          h('div', {}, h('dt', {}, 'Sudah dibayar'), h('dd', {}, money(r.paid))),
          h('div', { class: 'totals__rest' }, h('dt', {}, 'Sisa'), h('dd', {}, money(r.remaining)))))) : h('p', {}, 'Tidak ada tagihan yang belum lunas.'),
      !billId && list.length > 1 ? h('p', { class: 'nota__grand' }, `Yang perlu dibayar: ${money(led.remaining)}`) : null,
      st.settings.payInfo ? h('p', { class: 'pre' }, `Pembayaran ke:\n${st.settings.payInfo}`) : null,
    ];
  }
  return [
    h('div', { class: 'actions no-print' },
      button('Cetak atau simpan PDF', () => window.print(), 'btn--primary'),
      link('Kembali', `#/penyewa/${tenancyId}`)),
    h('article', { class: 'nota' }, body),
  ];
}
