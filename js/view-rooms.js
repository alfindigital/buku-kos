// Kamar: daftar, rincian, penyewa masuk, token, renovasi.
import * as C from './core.js';
import * as F from './format.js';
import { h, button, link, plate, chip, hint, actions, pageHead, section, empty, rows, dial, formDialog, confirmDialog, toast } from './ui.js';
import { store, mutate } from './store.js';
import { render } from './app.js';
import { complaintDialog, complaintItem } from './view-other.js';

const today = () => F.todayISO();
const done = (msg) => { render(); toast(msg); };

export function roomDialog(room) {
  const st = store.state;
  formDialog({
    title: room ? `Ubah kamar ${room.code}` : 'Tambah kamar',
    intro: room ? 'Tarif baru dipakai untuk tagihan yang belum dibuat. Sewa penyewa yang sedang tinggal diubah di halaman penyewanya.' : null,
    fields: [
      { name: 'code', label: 'Kode kamar', value: room?.code, placeholder: 'A1' },
      { name: 'type', label: 'Tipe', value: room?.type, placeholder: 'Kamar mandi dalam', optional: true },
      { name: 'rent', label: 'Sewa per bulan (Rp)', type: 'rupiah', value: room ? String(room.rent) : st.rooms.at(-1)?.rent ?? '' },
      { name: 'elec', label: 'Listrik', type: 'select', options: Object.entries(C.ELEC_MODES), value: room?.elec || st.rooms.at(-1)?.elec || 'meter' },
      { name: 'water', label: 'Air', type: 'select', options: Object.entries(C.WATER_MODES), value: room?.water || st.rooms.at(-1)?.water || 'tidak' },
      { name: 'waterFlat', label: 'Air per bulan (Rp)', type: 'rupiah', value: room?.waterFlat || '', show: (v) => v.water === 'flat' },
      { name: 'since', label: 'Kamar ada sejak', type: 'date', value: room?.since || today().slice(0, 8) + '01', hint: 'Dipakai untuk menghitung tingkat hunian.' },
    ],
    onSubmit(v) {
      const input = { ...v, rent: v.rent ?? 0 };
      mutate((s) => (room ? C.updateRoom(s, room.id, input, today()) : C.addRoom(s, input)));
      done(`Kamar ${input.code} tersimpan.`);
    },
  });
}

export function tenancyDialog(room) {
  const st = store.state;
  const now = today();
  const kinds = C.needsMeter(room);
  const meterFields = kinds.flatMap((kind) => {
    const last = C.lastReading(st, room.id, kind);
    return [{
      name: kind === 'listrik' ? 'elecStart' : 'waterStart',
      label: `Angka meter ${kind} saat masuk (${C.UNIT[kind]})`,
      type: 'meter',
      hint: last ? `Catatan terakhir ${F.formatHundredths(last.value)} pada ${F.formatDate(last.date)}.` : 'Titik awal. Penyewa hanya membayar pemakaian setelah angka ini.',
      show: (v) => v.start <= now,
    }];
  });
  const hasLast = kinds.some((k) => C.lastReading(st, room.id, k));
  const periodOf = (v) => Number(v.period);
  formDialog({
    title: `Penyewa masuk kamar ${room.code}`,
    fields: [
      { name: 'name', label: 'Nama atau panggilan' },
      { name: 'phone', label: 'Nomor WhatsApp', type: 'tel', optional: true, placeholder: '0812-0000-0001' },
      { name: 'start', label: 'Tanggal masuk', type: 'date', value: now },
      { name: 'rent', label: 'Sewa per periode (Rp)', type: 'rupiah', value: room.rent || '', hint: 'Kalau bayar per 3, 6, atau 12 bulan, isi total untuk satu periode.' },
      { name: 'period', label: 'Bayar setiap', type: 'select', options: C.PERIODS.map((p) => [p, p === 12 ? '1 tahun' : `${p} bulan`]), value: 1 },
      { name: 'deposit', label: 'Deposit (Rp)', type: 'rupiah', optional: true },
      { name: 'billing', label: 'Sewa dicatat mulai', type: 'select', value: 'sekarang',
        options: [['sekarang', 'Periode yang sedang berjalan'], ['masuk', 'Tanggal masuk (semua periode lama)']],
        show: (v) => F.isDate(v.start) && C.pastPeriods(v.start, periodOf(v), now).length > 1 },
      ...meterFields,
      ...(kinds.length ? [{ name: 'meterDate', label: 'Tanggal angka meter', type: 'date', optional: true, hint: 'Kosongkan: tanggal masuk, atau hari ini kalau sudah lama tinggal.', show: (v) => v.start <= now }] : []),
      ...(hasLast ? [{ name: 'meterReplaced', label: 'Meter sudah diganti sejak catatan terakhir', type: 'checkbox', show: (v) => v.start <= now }] : []),
    ],
    preview(v) {
      if (!v.start || !v.period) return null;
      const past = C.pastPeriods(v.start, Number(v.period), now);
      if (v.start > now) return hint(kinds.length ? 'Belum masuk. Angka meter awal dicatat di menu Meteran pada hari masuknya.' : 'Belum masuk.');
      if (past.length < 2) return null;
      const from = v.billing === 'masuk' ? past : past.slice(-1);
      return hint(`Tagihan sewa yang langsung muncul: ${from.length}, mulai ${F.formatDate(from[0])}.`);
    },
    onSubmit(v) {
      const past = F.isDate(v.start) ? C.pastPeriods(v.start, Number(v.period), now) : [];
      const billFrom = v.billing === 'sekarang' && past.length > 1 ? past.at(-1) : '';
      const old = F.isDate(v.start) && F.daysBetween(v.start, now) > 31;
      const t = mutate((s) => C.addTenancy(s, {
        ...v, roomId: room.id, period: Number(v.period), rent: v.rent ?? 0, deposit: v.deposit ?? 0, billFrom,
        meterDate: v.meterDate || (old ? now : v.start),
      }, now));
      location.hash = `#/penyewa/${t.id}`;
      toast(`${t.name} tercatat di kamar ${room.code}.`);
    },
  });
}

function tokenDialog(room) {
  formDialog({
    title: `Token listrik kamar ${room.code}`,
    intro: 'Nomor token 20 digit tidak perlu dicatat.',
    fields: [
      { name: 'date', label: 'Tanggal beli', type: 'date', value: today() },
      { name: 'amount', label: 'Nominal (Rp)', type: 'rupiah' },
      { name: 'kwh', label: 'Jumlah kWh', type: 'meter', optional: true },
      { name: 'paidBy', label: 'Yang membayar', type: 'select', options: [['penyewa', 'Penyewa'], ['pemilik', 'Aku (pemilik)']], value: 'penyewa' },
      { name: 'billIt', label: 'Masukkan ke tagihan penyewa', type: 'checkbox', show: (v) => v.paidBy === 'pemilik' },
    ],
    onSubmit(v) {
      mutate((s) => C.addToken(s, { ...v, roomId: room.id, amount: v.amount ?? 0 }, today()));
      done('Token dicatat.');
    },
  });
}

export function reasonDialog(title, text, op, msg) {
  formDialog({
    title, intro: text, danger: true, submit: 'Batalkan catatan ini',
    fields: [{ name: 'reason', label: 'Alasan' }],
    onSubmit(v) {
      mutate((s) => op(s, v.reason));
      done(msg);
    },
  });
}

function renovationDialog(room) {
  formDialog({
    title: `Renovasi kamar ${room.code}`,
    fields: [
      { name: 'start', label: 'Mulai', type: 'date', value: today() },
      { name: 'end', label: 'Selesai', type: 'date' },
      { name: 'note', label: 'Keterangan', optional: true },
    ],
    onSubmit(v) {
      mutate((s) => C.addRenovation(s, room.id, v));
      done('Renovasi dicatat.');
    },
  });
}

function roomCard(st, room, now) {
  const t = C.tenancyOn(st, room.id, now);
  const reno = C.renovationOn(room, now);
  let status;
  if (t) {
    const led = C.ledger(st, t.id, now);
    const late = led.open.some((r) => r.status === 'lewat');
    status = [h('strong', {}, t.name), led.remaining ? chip(`${late ? 'Telat' : 'Belum lunas'} ${F.formatRupiah(led.remaining)}`, late ? 'lewat' : 'belum') : chip('Lunas', 'lunas')];
  } else status = [h('strong', {}, reno ? 'Direnovasi' : 'Kosong'), chip(reno ? `sampai ${F.formatDate(reno.end)}` : 'Siap diisi', 'netral')];
  return h('li', {}, h('a', { class: 'door', href: `#/kamar/${room.id}` }, plate(room.code), h('span', { class: 'door__info' }, status)));
}

export function viewRooms(id) {
  if (id) return viewRoom(id);
  const st = store.state;
  const now = today();
  const list = C.activeRooms(st);
  const archived = C.sortRooms(st.rooms.filter((r) => r.archived));
  return [
    pageHead('Kamar', button('Tambah kamar', () => roomDialog(), 'btn--primary')),
    list.length
      ? h('ul', { class: 'doors' }, list.map((r) => roomCard(st, r, now)))
      : empty('Belum ada kamar', 'Mulai dari satu kamar. Isi kode, sewa, dan cara bayar listriknya.', button('Tambah kamar', () => roomDialog(), 'btn--primary')),
    archived.length ? h('details', { class: 'block' }, h('summary', {}, `Kamar diarsipkan (${archived.length})`),
      rows(archived.map((r) => h('li', { class: 'item' }, link(`${r.code}, diarsipkan ${F.formatDate(r.archived)}`, `#/kamar/${r.id}`))))) : null,
  ];
}

function readingItem(st, r, isLast) {
  const d = st.bills.find((b) => b.id === r.billId)?.lines.find((l) => l.id === r.lineId);
  let info = 'Angka awal atau kamar kosong, tidak ditagih.';
  if (r.prev !== null) info = d?.detail ? C.formula(r.kind, d.detail) : `Pemakaian ${F.formatHundredths(r.usage)} ${C.UNIT[r.kind]}, ${F.formatRupiah(r.amount)}.`;
  return h('li', { class: 'item' },
    h('div', { class: 'item__row' }, h('span', {}, `${r.kind === 'air' ? 'Air' : 'Listrik'}, ${F.formatDate(r.date)}`), dial(r.value)),
    hint(info),
    isLast ? actions(button('Batalkan catatan', () => reasonDialog('Batalkan catatan meter?', 'Baris tagihannya ikut batal. Setelah itu angkanya bisa dicatat ulang.', (s, why) => C.voidReading(s, r.id, why, today()), 'Catatan meter dibatalkan.'), 'btn--small')) : null);
}

function viewRoom(id) {
  const st = store.state;
  const room = C.roomById(st, id);
  const now = today();
  const tenancies = st.tenancies.filter((t) => t.roomId === id && !t.void).sort((a, b) => (a.start < b.start ? 1 : -1));
  const staying = tenancies.filter((t) => !t.moveOut || t.moveOut > now);
  const past = tenancies.filter((t) => t.moveOut && t.moveOut <= now);
  const cancelled = st.tenancies.filter((t) => t.roomId === id && t.void);
  const readings = st.readings.filter((r) => r.roomId === id && !r.void).sort((a, b) => b.seq - a.seq);
  const lastIds = new Set(['listrik', 'air'].map((k) => C.lastReading(st, id, k)?.id));
  const tokens = st.tokens.filter((x) => x.roomId === id).sort((a, b) => (a.date < b.date ? 1 : -1));
  const complaints = st.complaints.filter((c) => c.roomId === id).sort((a, b) => (a.reported < b.reported ? 1 : -1));
  const tenantRow = (t) => h('li', { class: 'item' },
    h('div', { class: 'item__row' }, h('a', { href: `#/penyewa/${t.id}` }, h('strong', {}, t.name)), h('span', {}, F.formatRupiah(C.ledger(st, t.id, now).remaining) + ' belum dibayar')),
    hint(`${F.formatDate(t.start)} sampai ${t.moveOut ? F.formatDate(t.moveOut) : 'sekarang'}`));
  return [
    pageHead(`Kamar ${room.code}`, link('Semua kamar', '#/kamar')),
    h('div', { class: 'roomhead' }, plate(room.code), h('div', {},
      h('p', {}, [room.type, `Sewa ${F.formatRupiah(room.rent)}`].filter(Boolean).join(', ')),
      hint(`Listrik: ${C.ELEC_MODES[room.elec]}. Air: ${C.WATER_MODES[room.water]}${room.waterFlat ? ' ' + F.formatRupiah(room.waterFlat) : ''}.`),
      room.archived ? chip('Diarsipkan', 'netral') : null)),
    actions(
      room.archived ? null : button('Penyewa masuk', () => tenancyDialog(room), 'btn--primary'),
      room.archived ? null : button('Ubah kamar', () => roomDialog(room)),
      C.roomHasHistory(st, id)
        ? (room.archived ? null : button('Arsipkan', () => confirmDialog('Arsipkan kamar?', 'Riwayatnya tetap ada. Kamar tidak dihitung lagi di hunian mulai hari ini.', 'Arsipkan', () => { mutate((s) => C.archiveRoom(s, id, now)); done('Kamar diarsipkan.'); })))
        : button('Hapus kamar', () => confirmDialog('Hapus kamar?', 'Kamar ini belum punya riwayat apa pun.', 'Hapus', () => { mutate((s) => C.removeRoom(s, id)); location.hash = '#/kamar'; }, true), 'btn--danger')),
    section('Penyewa', staying.length ? rows(staying.map(tenantRow)) : hint('Belum ada penyewa.'),
      past.length ? h('details', {}, h('summary', {}, `Penyewa sebelumnya (${past.length})`), rows(past.map(tenantRow))) : null,
      cancelled.length ? h('details', {}, h('summary', {}, `Penyewaan yang dibatalkan (${cancelled.length})`), rows(cancelled.map((t) => h('li', { class: 'item' }, hint(`${t.name}, ${F.formatDate(t.start)}: ${t.void.reason}`))))) : null),
    C.needsMeter(room).length || readings.length ? section('Catatan meter',
      readings.length ? rows(readings.slice(0, 6).map((r) => readingItem(st, r, lastIds.has(r.id)))) : hint('Belum ada catatan.'),
      readings.length > 6 ? h('details', {}, h('summary', {}, `Lebih lama (${readings.length - 6})`), rows(readings.slice(6).map((r) => readingItem(st, r, false)))) : null,
      C.needsMeter(room).length && !room.archived ? actions(link('Catat meter', '#/meteran')) : null) : null,
    room.elec === 'token' || tokens.length ? section('Token listrik',
      tokens.length ? rows(tokens.map((x) => h('li', { class: 'item' + (x.void ? ' item--void' : '') },
        h('div', { class: 'item__row' }, h('span', {}, F.formatDate(x.date) + (x.kwh === null ? '' : `, ${F.formatHundredths(x.kwh)} kWh`)), h('strong', {}, F.formatRupiah(x.amount))),
        hint(x.void ? `Dibatalkan: ${x.void.reason}` : `Dibayar ${x.paidBy === 'pemilik' ? 'pemilik' : 'penyewa'}${x.billed ? ', masuk tagihan' : ''}.`),
        x.void ? null : actions(button('Batalkan', () => reasonDialog('Batalkan catatan token?', 'Kalau sudah masuk tagihan, barisnya ikut batal.', (s, why) => C.voidToken(s, x.id, why, now), 'Token dibatalkan.'), 'btn--small'))))) : hint('Belum ada catatan token.'),
      room.archived ? null : actions(button('Catat token', () => tokenDialog(room)))) : null,
    section('Renovasi',
      room.renovations.length ? rows(room.renovations.map((x) => h('li', { class: 'item' },
        h('div', { class: 'item__row' }, h('span', {}, `${F.formatDate(x.start)} sampai ${F.formatDate(x.end)}${x.note ? ', ' + x.note : ''}`),
          button('Hapus', () => confirmDialog('Hapus jadwal renovasi?', 'Hari-hari itu akan dihitung sebagai kamar tersedia lagi.', 'Hapus', () => { mutate((s) => C.removeRenovation(s, id, x.id)); done('Renovasi dihapus.'); }, true), 'btn--small'))))) : hint('Tidak ada.'),
      room.archived ? null : actions(button('Tambah renovasi', () => renovationDialog(room)))),
    section('Keluhan',
      complaints.length ? rows(complaints.map((c) => complaintItem(st, c))) : hint('Tidak ada keluhan.'),
      room.archived ? null : actions(button('Catat keluhan', () => complaintDialog(null, room.id)))),
  ];
}
