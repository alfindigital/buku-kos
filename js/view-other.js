// Beranda, hunian, keluhan, dan menu data.
import * as C from './core.js';
import * as F from './format.js';
import * as M from './messages.js';
import { h, button, link, plate, chip, hint, actions, pageHead, section, empty, rows, field, formDialog, confirmDialog, toast, download } from './ui.js';
import * as S from './store.js';
import { makeBackup, parseBackup } from './backup.js';
import { render } from './app.js';
import { roomDialog, tenancyDialog } from './view-rooms.js';
import { payDialog, waButton, copyMessage } from './view-money.js';

const today = () => F.todayISO();
const money = F.formatRupiah;
const done = (msg) => { render(); toast(msg); };

export const backupText = () => makeBackup(S.store.state);

// ---------- keluhan ----------

export function complaintDialog(c, roomId) {
  const st = S.store.state;
  const rooms = C.sortRooms(st.rooms.filter((r) => !r.archived || r.id === c?.roomId));
  if (!rooms.length) { toast('Tambah kamar dulu.'); return; }
  formDialog({
    title: c ? 'Ubah keluhan' : 'Catat keluhan',
    fields: [
      { name: 'roomId', label: 'Kamar', type: 'select', options: rooms.map((r) => [r.id, r.code]), value: c?.roomId || roomId || rooms[0].id },
      { name: 'category', label: 'Kategori', type: 'select', options: C.COMPLAINT_CATEGORIES.map((x) => [x, x]), value: c?.category || C.COMPLAINT_CATEGORIES[0] },
      { name: 'desc', label: 'Keluhannya', type: 'textarea', value: c?.desc },
      { name: 'reported', label: 'Tanggal lapor', type: 'date', value: c?.reported || today() },
      { name: 'status', label: 'Status', type: 'select', options: Object.entries(C.COMPLAINT_STATUS), value: c?.status || 'baru' },
      { name: 'finished', label: 'Tanggal selesai', type: 'date', value: c?.finished || today(), show: (v) => v.status === 'selesai' },
      { name: 'cost', label: 'Biaya perbaikan (Rp)', type: 'rupiah', optional: true, value: c?.cost ?? '' },
    ],
    onSubmit(v) {
      S.mutate((s) => C.saveComplaint(s, c?.id, v));
      done('Keluhan tersimpan.');
    },
  });
}

export function complaintItem(st, c) {
  const room = C.roomById(st, c.roomId);
  const t = C.complaintTenant(st, c, today());
  const reply = M.complaintReply(st, c.id, today());
  return h('li', { class: 'item' },
    h('div', { class: 'item__row' }, h('span', {}, plate(room.code), ' ', h('strong', {}, c.category)), chip(C.COMPLAINT_STATUS[c.status], c.status)),
    h('p', { class: 'pre' }, c.desc),
    hint([`Dilaporkan ${F.formatDate(c.reported)}`, c.finished && `selesai ${F.formatDate(c.finished)}`, c.cost !== null && `biaya ${money(c.cost)}`].filter(Boolean).join(', ') + '.'),
    actions(
      button(c.status === 'selesai' ? 'Ubah' : 'Ubah status', () => complaintDialog(c), 'btn--small'),
      h('a', { class: 'btn btn--small', href: F.waLink(t?.phone, reply), target: '_blank', rel: 'noopener' }, 'Balas lewat WhatsApp'),
      button('Salin balasan', () => copyMessage(reply), 'btn--small'),
      button('Hapus', () => confirmDialog('Hapus keluhan?', `${c.category} di kamar ${room.code} dihapus permanen.`, 'Hapus', () => { S.mutate((s) => C.removeComplaint(s, c.id)); done('Keluhan dihapus.'); }, true), 'btn--small')));
}

export function viewComplaints() {
  const st = S.store.state;
  const byDate = (a, b) => (a.reported < b.reported ? 1 : -1);
  const open = st.complaints.filter((c) => c.status !== 'selesai').sort(byDate);
  const closed = st.complaints.filter((c) => c.status === 'selesai').sort(byDate);
  return [
    pageHead('Keluhan', button('Catat keluhan', () => complaintDialog(null), 'btn--primary')),
    hint('Daftar ini hanya ada di aplikasimu. Penyewa tidak bisa melihatnya.'),
    open.length ? rows(open.map((c) => complaintItem(st, c))) : empty('Tidak ada keluhan terbuka', 'Catat di sini kalau ada penyewa yang lapor keran bocor, atap rembes, dan semacamnya.'),
    closed.length ? h('details', { class: 'block' }, h('summary', {}, `Selesai (${closed.length})`), rows(closed.map((c) => complaintItem(st, c)))) : null,
  ];
}

// ---------- hunian ----------

const CELL = { terisi: ['T', 'terisi'], kosong: ['K', 'kosong'], renovasi: ['R', 'renovasi'], 'tidak-ada': ['', 'belum ada atau diarsipkan'] };

function vacancyList(v) {
  return [
    v.now.map(({ room, renovation, next }) => h('li', { class: 'item' },
      h('div', { class: 'item__row' }, h('a', { href: `#/kamar/${room.id}` }, plate(room.code)),
        h('span', {}, renovation ? `Direnovasi sampai ${F.formatDate(renovation.end)}` : next ? `Kosong, ${next.name} masuk ${F.formatDate(next.start)}` : 'Kosong hari ini'),
        renovation || next ? null : button('Isi penyewa', () => tenancyDialog(room), 'btn--small')))),
    v.soon.map(({ room, tenancy, date }) => h('li', { class: 'item' },
      h('div', { class: 'item__row' }, h('a', { href: `#/kamar/${room.id}` }, plate(room.code)),
        h('span', {}, `Akan kosong ${F.formatDate(date)} (${tenancy.name} keluar)`)))),
  ].flat();
}

export function viewOccupancy(param) {
  const st = S.store.state;
  const month = F.isMonth(param) ? param : today().slice(0, 7);
  const o = C.occupancy(st, month);
  const shift = (n) => `#/hunian/${F.addMonths(month + '-01', n).slice(0, 7)}`;
  const v = C.vacancy(st, today());
  return [
    pageHead('Hunian'),
    h('div', { class: 'monthnav' }, link('Sebelumnya', shift(-1), 'btn--small'), h('h2', {}, F.formatMonth(month)), link('Berikutnya', shift(1), 'btn--small')),
    h('div', { class: 'summary' }, h('div', {}, h('span', {}, 'Tingkat hunian'), h('strong', {}, C.formatPercent(o.permille)),
      h('span', {}, `${o.occupied} dari ${o.available} hari kamar tersedia terisi`))),
    o.rows.length ? h('div', { class: 'calwrap', tabindex: '0', role: 'region', 'aria-label': 'Kalender kamar per hari, bisa digeser' },
      h('table', { class: 'cal' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Kamar'), o.days.map((d) => h('th', { scope: 'col' }, String(Number(d.slice(8))))))),
        h('tbody', {}, o.rows.map(({ room, cells }) => h('tr', {}, h('th', { scope: 'row' }, room.code),
          cells.map((c, i) => h('td', { class: `cal--${c}`, title: `${room.code} tanggal ${i + 1}: ${CELL[c][1]}` }, CELL[c][0])))))))
      : empty('Belum ada kamar di bulan ini', 'Tambah kamar, atau pilih bulan lain.'),
    hint('T terisi, K kosong, R renovasi. Hari renovasi dan hari sebelum kamar ada tidak ikut dihitung.'),
    section('Kosong sekarang atau dalam 30 hari', v.now.length || v.soon.length ? rows(vacancyList(v)) : hint('Semua kamar terisi.')),
  ];
}

// ---------- beranda ----------

function firstRun() {
  return h('div', { class: 'welcome' },
    h('h1', {}, 'Buku kos yang menghitung listriknya sendiri'),
    h('p', {}, 'Catat kamar, angka meter, sewa dan cicilan, serta keluhan. Semua tersimpan di browser ini saja.'),
    actions(
      button('Mulai isi kamar', () => { location.hash = '#/kamar'; setTimeout(() => roomDialog(), 0); }, 'btn--primary'),
      button('Coba data contoh', () => { if (S.startSample()) done('Data contoh dibuka. Semuanya fiktif.'); else toast('Penyimpanan browser diblokir atau penuh.'); })),
    hint('Sudah punya cadangan? ', h('a', { href: '#/data' }, 'Pulihkan dari berkas')));
}

export function viewHome() {
  const st = S.store.state;
  if (!st.rooms.length) return firstRun();
  const now = today();
  const d = C.todo(st, now);
  const dueRow = (x, late) => h('li', { class: 'item' + (late ? ' item--late' : '') },
    h('a', { class: 'item__row', href: `#/penyewa/${x.tenancy.id}` },
      h('span', {}, plate(C.roomById(st, x.tenancy.roomId).code), ' ', h('strong', {}, x.tenancy.name)),
      h('strong', {}, money(x.amount))),
    hint(late ? `Telat ${F.daysBetween(x.due, now)} hari, jatuh tempo ${F.formatDate(x.due)}.` : x.due === now ? 'Jatuh tempo hari ini.' : `Jatuh tempo ${F.formatDate(x.due)}.`),
    actions(button('Catat pembayaran', () => payDialog(x.tenancy.id), 'btn--small btn--primary'), waButton(x.tenancy.id, 'Ingatkan lewat WhatsApp', 'btn--small')));
  const block = (title, items, extra) => (items.length ? section(`${title} (${items.length})`, rows(items), extra) : null);
  const last = st.settings.lastBackup;
  const stale = !S.store.sample && (!last || F.daysBetween(last, now) >= 14);
  const quiet = !d.late.length && !d.upcoming.length && !d.unread.length && !d.now.length && !d.soon.length && !d.complaints.length;
  return [
    pageHead('Hari ini', h('span', { class: 'hint' }, F.formatDate(now))),
    quiet ? empty('Tidak ada yang mendesak', 'Tidak ada tagihan telat atau dekat, meter bulan ini sudah dicatat, kamar terisi, dan tidak ada keluhan terbuka.') : null,
    block('Telat bayar', d.late.map((x) => dueRow(x, true))),
    block('Jatuh tempo 7 hari lagi', d.upcoming.map((x) => dueRow(x, false))),
    block('Meter belum dicatat bulan ini', d.unread.map(({ room, kinds }) => h('li', { class: 'item' },
      h('div', { class: 'item__row' }, plate(room.code), h('span', {}, kinds.join(' dan '))))), actions(link('Catat meter sekarang', '#/meteran', 'btn--primary'))),
    d.now.length || d.soon.length ? section('Kamar kosong atau akan kosong', rows(vacancyList(d))) : null,
    block('Keluhan terbuka', d.complaints.map((c) => complaintItem(st, c))),
    stale ? h('p', { class: 'note' }, last ? `Cadangan terakhir ${F.formatDate(last)}. ` : 'Datamu belum pernah dicadangkan. ', h('a', { href: '#/data' }, 'Unduh cadangan'), ' supaya tidak hilang kalau HP rusak atau data browser terhapus.') : null,
  ];
}

// ---------- data ----------

function downloadBackup() {
  if (!S.store.sample) S.mutate((s) => { s.settings.lastBackup = today(); });
  download(`buku-kos-cadangan-${S.store.sample ? 'contoh-' : ''}${today()}.json`, backupText(), 'application/json');
  done('Cadangan diunduh. Simpan di tempat aman, misalnya kirim ke dirimu sendiri.');
}

async function restore(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  let next;
  try {
    if (file.size > 20e6) throw new Error('Berkas terlalu besar untuk cadangan Buku Kos.');
    next = parseBackup(await file.text());
  } catch (err) { toast(err.message); return; }
  if (S.store.sample) { S.endSample(); render(); }
  const cur = S.store.state;
  const has = cur.rooms.length > 0;
  confirmDialog('Pulihkan cadangan?',
    `Isi berkas: ${next.rooms.length} kamar, ${next.tenancies.length} penyewa, ${next.payments.length} pembayaran.`
      + (has ? ` Data sekarang (${cur.rooms.length} kamar, ${cur.payments.length} pembayaran) diganti. Cadangan data sekarang diunduh dulu.` : ''),
    'Ganti dengan cadangan', () => {
      if (has) download(`buku-kos-sebelum-dipulihkan-${today()}.json`, makeBackup(cur), 'application/json');
      const ok = S.replaceAll(next);
      location.hash = '#/';
      done(ok ? 'Cadangan dipulihkan.' : 'Dipulihkan di layar, tapi gagal disimpan. Lihat peringatan di atas.');
    }, true);
}

export function viewData() {
  const st = S.store.state;
  const set = st.settings;
  const name = field({ name: 'name', label: 'Nama kos atau pemilik', value: set.name, optional: true, hint: 'Muncul di pesan WhatsApp, tagihan, dan kuitansi.' });
  const pay = field({ name: 'payInfo', label: 'Cara bayar', type: 'textarea', value: set.payInfo, optional: true, placeholder: 'Bank Contoh 000-000-0000 a.n. Nama Kamu' });
  const theme = field({ name: 'theme', label: 'Tampilan', type: 'select', options: [['', 'Ikuti perangkat'], ['terang', 'Terang'], ['gelap', 'Gelap']], value: S.theme.get() });
  theme.input.addEventListener('change', () => S.theme.set(theme.input.value));
  const file = h('input', { id: 'restore', type: 'file', accept: 'application/json,.json', onchange: (e) => restore(e.target) });
  const old = S.readRaw(S.BEFORE_RESTORE_KEY);
  return [
    pageHead('Data'),
    h('form', {
      class: 'card stack', novalidate: true,
      onsubmit: (e) => {
        e.preventDefault();
        S.mutate((s) => { s.settings.name = name.input.value.trim().slice(0, 80); s.settings.payInfo = pay.input.value.trim().slice(0, 500); });
        done('Tersimpan.');
      },
    }, name.wrap, pay.wrap, actions(h('button', { type: 'submit', class: 'btn' }, 'Simpan'))),
    section('Cadangan',
      hint('Datamu hanya ada di browser ini. Kalau data browser dihapus atau ganti HP, semuanya hilang kecuali kamu punya cadangan.'),
      hint(set.lastBackup ? `Cadangan terakhir: ${F.formatDate(set.lastBackup)}.` : 'Belum pernah dicadangkan.'),
      actions(button('Unduh cadangan (JSON)', downloadBackup, 'btn--primary')),
      h('div', { class: 'field' }, h('label', { for: 'restore' }, 'Pulihkan dari berkas cadangan'), file),
      old ? actions(button('Unduh data sebelum pemulihan terakhir', () => download('buku-kos-sebelum-pemulihan.json', JSON.stringify({ app: 'buku-kos', version: 1, data: JSON.parse(old) }), 'application/json'), 'btn--small')) : null,
      S.damagedKeys().length ? actions(S.damagedKeys().map((k) => button(`Unduh data rusak ${k.slice(S.DAMAGED_PREFIX.length)}`, () => download('buku-kos-data-rusak.txt', S.readRaw(k), 'text/plain'), 'btn--small'))) : null,
      actions(
        button('Unduh tagihan (CSV)', () => download(`buku-kos-tagihan-${today()}.csv`, M.billsCsv(S.store.state, today()), 'text/csv;charset=utf-8')),
        button('Unduh pembayaran (CSV)', () => download(`buku-kos-pembayaran-${today()}.csv`, M.paymentsCsv(S.store.state), 'text/csv;charset=utf-8')))),
    section('Tampilan', theme.wrap),
    section('Hapus',
      S.store.sample
        ? actions(button('Hapus data contoh', () => { S.endSample(); location.hash = '#/'; done('Data contoh dihapus.'); }))
        : actions(button('Hapus semua data', () => formDialog({
          title: 'Hapus semua data?',
          intro: 'Semua kamar, penyewa, tagihan, dan pembayaran di browser ini hilang dan tidak bisa dikembalikan tanpa berkas cadangan.',
          fields: [{ name: 'ok', label: 'Ketik HAPUS untuk melanjutkan' }],
          submit: 'Hapus semua', danger: true,
          onSubmit(v) {
            if (v.ok !== 'HAPUS') throw new Error('Ketik HAPUS dengan huruf besar.');
            S.wipe();
            location.hash = '#/';
            done('Semua data dihapus.');
          },
        }), 'btn--danger'))),
  ];
}
