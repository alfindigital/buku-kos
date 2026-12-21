// Aturan buku kos: kamar, penyewa, tagihan, meter, pembayaran, hunian, keluhan.
// Semua fungsi murni terhadap objek state (mengubah state yang diberikan). Kesalahan dilempar sebagai Error berbahasa Indonesia.
// Saldo tidak pernah disimpan: selalu dihitung dari tagihan dan pembayaran.
import * as F from './format.js';

export const PERIODS = [1, 3, 6, 12];
export const ELEC_MODES = { meter: 'Meteran (ditagih per kWh)', token: 'Token (prabayar)', termasuk: 'Termasuk sewa' };
export const WATER_MODES = { tidak: 'Tidak ditagih', meter: 'Meteran (per m3)', flat: 'Tetap per bulan' };
export const LINE_TYPES = ['sewa', 'listrik', 'air', 'token', 'penyesuaian'];
export const COMPLAINT_CATEGORIES = ['Air', 'Listrik', 'Atap atau bocor', 'Pintu atau kunci', 'Perabot', 'Kebersihan', 'Internet', 'Lainnya'];
export const COMPLAINT_STATUS = { baru: 'Baru', dikerjakan: 'Dikerjakan', selesai: 'Selesai' };
export const BILL_STATUS = { belum: 'Belum dibayar', dicicil: 'Dicicil', lunas: 'Lunas', lewat: 'Lewat jatuh tempo' };
export const UNIT = { listrik: 'kWh', air: 'm3' };

export function emptyState() {
  return {
    seq: 0,
    settings: { name: '', payInfo: '', kwhPrice: 0, kwhFixed: 0, waterPrice: 0, waterFixed: 0, lastBackup: '' },
    rooms: [], tenancies: [], readings: [], bills: [], payments: [], tokens: [], mainMeter: [], complaints: [],
  };
}

// Operasi di bawah bisa gagal di tengah jalan. Jalankan lewat apply() supaya semua atau tidak sama sekali.
export function apply(state, fn) {
  const next = structuredClone(state);
  const result = fn(next);
  return { state: next, result };
}

const fail = (msg) => { throw new Error(msg); };
const nextId = (s, prefix) => { s.seq += 1; return { id: prefix + s.seq, seq: s.seq }; };
const text = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const needDate = (v, label) => (F.isDate(v) ? v : fail(`${label} belum diisi dengan benar.`));
const needMoney = (v, label, min = 0) => (Number.isSafeInteger(v) && v >= min && v <= F.MAX_RUPIAH
  ? v : fail(`${label} harus angka rupiah${min > 0 ? ' lebih dari nol' : ''}, contoh 800.000.`));
const needMeter = (v, label) => (Number.isSafeInteger(v) && v >= 0 && v <= F.MAX_METER
  ? v : fail(`${label} harus angka, paling banyak 2 angka di belakang koma. Contoh 1.342,5.`));
const needReason = (v) => text(v) || fail('Isi alasannya supaya ada jejaknya.');

export const roomById = (s, id) => s.rooms.find((r) => r.id === id) || fail('Kamar tidak ditemukan.');
export const tenancyById = (s, id) => s.tenancies.find((t) => t.id === id) || fail('Penyewa tidak ditemukan.');
const billById = (s, id) => s.bills.find((b) => b.id === id) || fail('Tagihan tidak ditemukan.');
const bySeq = (a, b) => a.seq - b.seq;
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.seq - b.seq);
export const sortRooms = (rooms) => [...rooms].sort((a, b) => a.code.localeCompare(b.code, 'id', { numeric: true }));
export const activeRooms = (s) => sortRooms(s.rooms.filter((r) => !r.archived));
export const needsMeter = (room) => [room.elec === 'meter' && 'listrik', room.water === 'meter' && 'air'].filter(Boolean);

// ---------- rentang tanggal [awal, akhir) ----------

const FOREVER = '9999-12-31';
const overlaps = (a1, a2, b1, b2) => a1 < b2 && b1 < a2;
const endOf = (t) => t.moveOut || FOREVER;
const liveTenancies = (s, roomId) => s.tenancies.filter((t) => t.roomId === roomId && !t.void);

export const tenancyOn = (s, roomId, date) => liveTenancies(s, roomId).find((t) => t.start <= date && date < endOf(t)) || null;
export const renovationOn = (room, date) => room.renovations.find((x) => x.start <= date && date <= x.end) || null;

function checkRoomFree(s, roomId, start, end, exceptId) {
  const room = roomById(s, roomId);
  const other = liveTenancies(s, roomId).find((t) => t.id !== exceptId && overlaps(start, end, t.start, endOf(t)));
  if (other) {
    fail(`Kamar ${room.code} masih ditempati ${other.name} (${F.formatDate(other.start)} sampai ${other.moveOut ? F.formatDate(other.moveOut) : 'sekarang'}). Isi tanggal keluarnya dulu atau pilih tanggal lain.`);
  }
  const reno = room.renovations.find((x) => overlaps(start, end, x.start, F.addDays(x.end, 1)));
  if (reno) fail(`Bentrok dengan renovasi kamar ${room.code} (${F.formatDate(reno.start)} sampai ${F.formatDate(reno.end)}).`);
}

// ---------- kamar ----------

function roomFields(s, input, exceptId) {
  const code = text(input.code, 20) || fail('Kode kamar belum diisi, contoh A1.');
  if (s.rooms.some((r) => r.id !== exceptId && !r.archived && r.code.toLowerCase() === code.toLowerCase())) fail(`Kode ${code} sudah dipakai kamar lain.`);
  const elec = ELEC_MODES[input.elec] ? input.elec : fail('Pilih cara bayar listrik.');
  const water = WATER_MODES[input.water] ? input.water : fail('Pilih cara bayar air.');
  return {
    code,
    type: text(input.type, 60),
    rent: needMoney(input.rent, 'Sewa', 0),
    elec,
    water,
    waterFlat: water === 'flat' ? needMoney(input.waterFlat, 'Air per bulan', 1) : 0,
    since: needDate(input.since, 'Tanggal kamar ada sejak'),
  };
}

export function addRoom(s, input) {
  const fields = roomFields(s, input);
  const room = { ...nextId(s, 'k'), ...fields, waterFrom: '', archived: '', renovations: [] };
  s.rooms.push(room);
  return room;
}

export function updateRoom(s, id, input, today) {
  const room = roomById(s, id);
  const fields = roomFields(s, input, id);
  ensureBills(s, today); // tagihan yang sudah waktunya dibuat memakai tarif lama
  if (fields.water === 'flat' && room.water !== 'flat') room.waterFrom = today; // tidak menagih mundur
  Object.assign(room, fields);
  return room;
}

export const roomHasHistory = (s, id) => roomById(s, id).renovations.length > 0
  || ['tenancies', 'readings', 'tokens', 'complaints'].some((k) => s[k].some((x) => x.roomId === id));

export function removeRoom(s, id) {
  if (roomHasHistory(s, id)) fail('Kamar ini sudah punya riwayat. Arsipkan saja.');
  s.rooms = s.rooms.filter((r) => r.id !== id);
}

export function archiveRoom(s, id, today) {
  const room = roomById(s, id);
  if (liveTenancies(s, id).some((t) => endOf(t) > today)) fail('Kamar masih ada penyewanya. Isi tanggal keluar dulu.');
  room.archived = today;
}

export function addRenovation(s, roomId, { start, end, note }) {
  const room = roomById(s, roomId);
  needDate(start, 'Tanggal mulai renovasi');
  needDate(end, 'Tanggal selesai renovasi');
  if (end < start) fail('Tanggal selesai tidak boleh sebelum tanggal mulai.');
  const stop = F.addDays(end, 1);
  const tenant = liveTenancies(s, roomId).find((t) => overlaps(start, stop, t.start, endOf(t)));
  if (tenant) fail(`Kamar ${room.code} ditempati ${tenant.name} di tanggal itu. Renovasi tidak boleh bentrok.`);
  if (room.renovations.some((x) => overlaps(start, stop, x.start, F.addDays(x.end, 1)))) fail('Sudah ada renovasi di tanggal itu.');
  room.renovations.push({ ...nextId(s, 'r'), start, end, note: text(note) });
}

export function removeRenovation(s, roomId, renoId) {
  const room = roomById(s, roomId);
  room.renovations = room.renovations.filter((x) => x.id !== renoId);
}

// ---------- tagihan: baris ----------

export const liveLines = (bill) => (bill.void ? [] : bill.lines.filter((l) => !l.void));
export const billTotal = (bill) => Math.max(0, liveLines(bill).reduce((sum, l) => sum + l.amount, 0));

function newBill(s, tenancyId, due) {
  const bill = { ...nextId(s, 't'), tenancyId, due, lines: [], void: null };
  s.bills.push(bill);
  return bill;
}

function addLine(s, bill, line) {
  const full = { ...nextId(s, 'b'), periodStart: '', periodEnd: '', reason: '', detail: null, date: bill.due, void: null, ...line };
  bill.lines.push(full);
  return full;
}

// Listrik, air meter, dan token digabung ke tagihan sewa yang jatuh tempo dalam 7 hari ke depan.
// Kalau tidak ada, jadi tagihan sendiri dengan jatuh tempo 7 hari setelah tanggal catat.
export function chargeBill(s, tenancyId, date) {
  const mine = s.bills.filter((b) => b.tenancyId === tenancyId && !b.void);
  const horizon = F.addDays(date, 7);
  const rent = mine
    .filter((b) => b.due >= date && b.due <= horizon && liveLines(b).some((l) => l.type === 'sewa'))
    .sort((a, b) => (a.due < b.due ? -1 : 1))[0];
  return rent || mine.find((b) => b.due === horizon) || null;
}

function addCharge(s, tenancyId, date, line) {
  const bill = chargeBill(s, tenancyId, date) || newBill(s, tenancyId, F.addDays(date, 7));
  return { bill, line: addLine(s, bill, { ...line, date }) };
}

// ---------- tagihan sewa dan air tetap ----------

export const periodStart = (t, k) => F.addMonths(t.start, k * t.period);

// Membuat tagihan yang jatuh temponya sampai 7 hari lagi. Aman dipanggil berkali-kali.
export function ensureBills(s, today) {
  const horizon = F.addDays(today, 7);
  let made = 0;
  for (const t of s.tenancies) {
    if (t.void) continue;
    const room = roomById(s, t.roomId);
    const done = new Set();
    for (const b of s.bills) {
      if (b.tenancyId !== t.id) continue;
      for (const l of b.lines) {
        // baris yang batal otomatis karena penyewa keluar boleh dibuat lagi kalau tanggal keluarnya diubah
        if (l.periodStart && !(l.void || b.void)?.auto) done.add(l.type + l.periodStart);
      }
    }
    const create = (type, step, amount, notBefore = '') => {
      for (let k = 0; k < 1200; k += 1) {
        const from = F.addMonths(t.start, k * step);
        if (from > horizon || (t.moveOut && from >= t.moveOut)) break;
        if (from < t.billFrom || from < notBefore || done.has(type + from)) continue;
        const bill = s.bills.find((b) => b.tenancyId === t.id && b.due === from && !b.void) || newBill(s, t.id, from);
        const periodEnd = F.addDays(F.addMonths(t.start, (k + 1) * step), -1);
        addLine(s, bill, { type, amount, periodStart: from, periodEnd });
        made += 1;
      }
    };
    create('sewa', t.period, t.rent);
    if (room.water === 'flat') create('air', 1, room.waterFlat, room.waterFrom);
  }
  return made;
}

// ---------- penyewa ----------

function tenantFields(input) {
  const name = text(input.name, 80) || fail('Nama penyewa belum diisi.');
  const phone = text(input.phone, 30);
  if (phone && !F.normalizeWaNumber(phone)) fail('Nomor WhatsApp tidak dikenali. Contoh 0812-0000-0001, atau kosongkan.');
  return { name, phone, rent: needMoney(input.rent, 'Sewa', 1), deposit: needMoney(input.deposit ?? 0, 'Deposit') };
}

// Periode sewa yang sudah berjalan sampai hari ini, untuk memilih mulai dicatat dari mana.
export function pastPeriods(start, period, today) {
  const out = [];
  for (let k = 0; k < 1200; k += 1) {
    const from = F.addMonths(start, k * period);
    if (from > today) break;
    out.push(from);
  }
  return out;
}

export function addTenancy(s, input, today) {
  const room = roomById(s, input.roomId);
  if (room.archived) fail('Kamar ini sudah diarsipkan.');
  const fields = tenantFields(input);
  const start = needDate(input.start, 'Tanggal masuk');
  const period = PERIODS.includes(input.period) ? input.period : fail('Pilih lama periode sewa.');
  const moveOut = input.moveOut ? needDate(input.moveOut, 'Tanggal keluar') : '';
  if (moveOut && moveOut <= start) fail('Tanggal keluar harus setelah tanggal masuk.');
  checkRoomFree(s, room.id, start, moveOut || FOREVER);
  const billFrom = input.billFrom ? needDate(input.billFrom, 'Mulai dicatat') : start;
  ensureBills(s, today);
  const t = { ...nextId(s, 'p'), roomId: room.id, ...fields, start, moveOut, period, billFrom, depositLog: [], void: null };
  s.tenancies.push(t);
  const meterDate = input.meterDate ? needDate(input.meterDate, 'Tanggal angka meter') : start;
  // Penyewa yang baru masuk nanti: angka awalnya dicatat pada hari masuk, bukan sekarang.
  for (const kind of start > today ? [] : needsMeter(room)) {
    const value = input[kind === 'listrik' ? 'elecStart' : 'waterStart'];
    if (value === null || value === undefined) fail(`Isi angka meter ${kind} saat penyewa masuk. Ini titik awal tagihannya.`);
    if (meterDate < start) fail('Tanggal angka meter awal tidak boleh sebelum tanggal masuk.');
    if (meterDate > today) fail('Tanggal angka meter tidak boleh di masa depan.');
    addBaseline(s, room.id, kind, meterDate, value, t.id, input.meterReplaced);
  }
  ensureBills(s, today);
  return t;
}

export function updateTenancy(s, id, input, today) {
  const t = tenancyById(s, id);
  const fields = tenantFields(input);
  ensureBills(s, today); // tagihan yang sudah waktunya tetap memakai sewa lama
  if (t.depositLog.reduce((sum, e) => sum + e.amount, 0) > fields.deposit) fail('Deposit lebih kecil dari yang sudah dikembalikan atau dipotong.');
  Object.assign(t, fields);
  return t;
}

function voidAuto(lines, today, reason) {
  for (const l of lines) l.void = { date: today, reason, auto: true };
}

// moveOut '' berarti batal keluar. elecEnd / waterEnd: angka meter terakhir (opsional).
export function setMoveOut(s, id, input, today) {
  const t = tenancyById(s, id);
  if (t.void) fail('Penyewaan ini sudah dibatalkan.');
  const moveOut = input.moveOut ? needDate(input.moveOut, 'Tanggal keluar') : '';
  if (moveOut && moveOut <= t.start) fail('Tanggal keluar harus setelah tanggal masuk. Kalau salah input, pakai Batalkan penyewaan.');
  checkRoomFree(s, t.roomId, t.start, moveOut || FOREVER, t.id);
  const late = moveOut && s.readings.find((r) => r.tenancyId === t.id && !r.void && r.date > moveOut);
  if (late) fail(`Ada catatan meter ${F.formatDate(late.date)} atas nama penyewa ini. Batalkan dulu atau pakai tanggal keluar yang lebih akhir.`);
  t.moveOut = moveOut;
  const results = [];
  const room = roomById(s, t.roomId);
  for (const kind of needsMeter(room)) {
    const value = input[kind === 'listrik' ? 'elecEnd' : 'waterEnd'];
    if (value === null || value === undefined) continue;
    if (!moveOut || moveOut > today) fail('Angka meter terakhir baru bisa diisi pada atau setelah hari keluarnya.');
    const last = lastReading(s, t.roomId, kind);
    if (last && last.tenancyId && last.tenancyId !== t.id) fail('Sudah ada angka meter penyewa lain sesudahnya, jadi angka terakhir tidak bisa dicatat lagi.');
    const rates = ratesFor(s, kind, input);
    results.push(recordReading(s, { roomId: t.roomId, kind, date: moveOut, value, ...rates, replaced: input[kind + 'Replaced'] }, today));
  }
  if (moveOut) {
    for (const b of s.bills.filter((x) => x.tenancyId === t.id && !x.void)) {
      const gone = liveLines(b).filter((l) => l.periodStart && l.periodStart >= moveOut);
      if (!gone.length) continue;
      voidAuto(gone, today, 'Penyewa keluar sebelum periode ini mulai');
      if (liveLines(b).reduce((sum, l) => sum + l.amount, 0) < 0) voidAuto(liveLines(b).filter((l) => l.type === 'penyesuaian'), today, 'Tagihan dasarnya batal');
    }
  }
  ensureBills(s, today);
  return results;
}

const ratesFor = (s, kind, input) => (kind === 'listrik'
  ? { price: input.kwhPrice ?? s.settings.kwhPrice, fixed: input.kwhFixed ?? s.settings.kwhFixed }
  : { price: input.waterPrice ?? s.settings.waterPrice, fixed: input.waterFixed ?? s.settings.waterFixed });

// Untuk salah input: penyewaan dibatalkan (bukan dihapus), tagihannya ikut batal.
export function cancelTenancy(s, id, reason, today) {
  const t = tenancyById(s, id);
  const why = needReason(reason);
  if (s.payments.some((p) => p.tenancyId === id && !p.void)) fail('Sudah ada pembayaran. Batalkan pembayarannya dulu.');
  t.void = { date: today, reason: why };
  for (const b of s.bills) if (b.tenancyId === id && !b.void) b.void = { date: today, reason: why };
  for (const r of s.readings) if (r.tenancyId === id && !r.void) r.void = { date: today, reason: why };
}

export function addDepositEntry(s, tenancyId, { date, type, amount, reason }) {
  const t = tenancyById(s, tenancyId);
  needDate(date, 'Tanggal');
  if (type !== 'kembali' && type !== 'potong') fail('Pilih dikembalikan atau dipotong.');
  needMoney(amount, 'Nominal', 1);
  const why = type === 'potong' ? needReason(reason) : text(reason);
  const left = depositHeld(t);
  if (amount > left) fail(`Deposit yang masih dipegang hanya ${F.formatRupiah(left)}.`);
  t.depositLog.push({ ...nextId(s, 'd'), date, type, amount, reason: why });
}

export const depositHeld = (t) => t.deposit - t.depositLog.reduce((sum, e) => sum + e.amount, 0);

// ---------- meter ----------

export function readingsOf(s, roomId, kind) {
  return s.readings.filter((r) => r.roomId === roomId && r.kind === kind && !r.void).sort(byDate);
}

export const lastReading = (s, roomId, kind) => readingsOf(s, roomId, kind).at(-1) || null;

function addBaseline(s, roomId, kind, date, value, tenancyId, replaced) {
  needMeter(value, 'Angka meter');
  const last = lastReading(s, roomId, kind);
  if (last && date < last.date) fail(`Sudah ada catatan meter tanggal ${F.formatDate(last.date)}. Tanggal angka awal tidak boleh sebelumnya.`);
  if (last && value < last.value && !replaced) {
    fail(`Angka awal ${F.formatHundredths(value)} lebih kecil dari catatan terakhir ${F.formatHundredths(last.value)}. Cek lagi, atau tandai meter diganti.`);
  }
  s.readings.push({ ...nextId(s, 'm'), roomId, kind, date, value, tenancyId, replaced: null, usage: 0, price: 0, fixed: 0, amount: 0, prev: null, billId: '', lineId: '', void: null });
}

// Hitung tanpa mengubah apa pun. replaced: true atau { oldFinal, newStart }.
export function previewReading(s, { roomId, kind, date, value, price, fixed = 0, replaced }, today) {
  const room = roomById(s, roomId);
  if (!needsMeter(room).includes(kind)) fail(`Kamar ${room.code} tidak memakai meter ${kind}.`);
  needDate(date, 'Tanggal catat');
  if (date > today) fail('Tanggal catat tidak boleh di masa depan.');
  needMeter(value, 'Angka meter');
  const prev = lastReading(s, roomId, kind);
  if (prev && date < prev.date) fail(`Catatan terakhir tanggal ${F.formatDate(prev.date)}. Tanggal catat tidak boleh sebelumnya.`);
  const before = prev?.tenancyId && s.tenancies.find((t) => t.id === prev.tenancyId);
  const tenancy = before && !before.void && before.start <= date && date <= endOf(before) ? before : tenancyOn(s, roomId, date);
  const charged = Boolean(prev && tenancy && prev.tenancyId === tenancy.id);
  const out = {
    roomId, kind, date, value, prev: prev ? prev.value : null, prevDate: prev ? prev.date : '', tenancyId: tenancy ? tenancy.id : null,
    charged, replaced: null, usage: 0, price: 0, fixed: 0, amount: 0,
  };
  if (prev && value < prev.value && !replaced) {
    fail(`Angka ${F.formatHundredths(value)} lebih kecil dari sebelumnya (${F.formatHundredths(prev.value)}). Cek lagi. Kalau meternya diganti, tandai "Meter diganti".`);
  }
  if (!charged) return out;
  if (replaced) {
    const oldFinal = needMeter(replaced.oldFinal, 'Angka terakhir meter lama');
    const newStart = needMeter(replaced.newStart, 'Angka awal meter baru');
    if (oldFinal < prev.value) fail(`Angka terakhir meter lama tidak boleh di bawah ${F.formatHundredths(prev.value)}.`);
    if (value < newStart) fail('Angka sekarang tidak boleh di bawah angka awal meter baru.');
    out.replaced = { oldFinal, newStart };
    out.usage = oldFinal - prev.value + (value - newStart);
  } else {
    out.usage = value - prev.value;
  }
  if (out.usage > F.MAX_METER) fail('Pemakaian terlalu besar. Cek angkanya.');
  if (out.usage > 0 && !(Number.isSafeInteger(price) && price > 0)) fail(`Isi harga per ${UNIT[kind]}.`);
  out.price = Number.isSafeInteger(price) && price > 0 ? price : 0;
  out.fixed = needMoney(fixed, 'Biaya tetap');
  out.amount = F.usageCost(out.usage, out.price) + out.fixed;
  needMoney(out.amount, 'Total');
  return out;
}

export function recordReading(s, input, today) {
  const p = previewReading(s, input, today);
  const reading = {
    ...nextId(s, 'm'), roomId: p.roomId, kind: p.kind, date: p.date, value: p.value, tenancyId: p.tenancyId,
    replaced: p.replaced, usage: p.usage, price: p.price, fixed: p.fixed, amount: p.amount, prev: p.charged ? p.prev : null,
    billId: '', lineId: '', void: null,
  };
  s.readings.push(reading);
  if (p.charged && p.amount > 0) {
    const detail = { prev: p.prev, value: p.value, usage: p.usage, price: p.price, fixed: p.fixed, replaced: p.replaced, readingId: reading.id };
    const { bill, line } = addCharge(s, p.tenancyId, p.date, { type: p.kind, amount: p.amount, detail });
    reading.billId = bill.id;
    reading.lineId = line.id;
  }
  const key = p.kind === 'listrik' ? ['kwhPrice', 'kwhFixed'] : ['waterPrice', 'waterFixed'];
  if (p.price) s.settings[key[0]] = p.price;
  if (p.charged) s.settings[key[1]] = p.fixed;
  return { ...p, id: reading.id, billId: reading.billId };
}

// Rumus tagihan meter, dengan angkanya.
export function formula(kind, d) {
  const n = F.formatHundredths;
  const unit = UNIT[kind];
  const use = d.replaced
    ? `meter lama ${n(d.replaced.oldFinal)} - ${n(d.prev)}, meter baru ${n(d.value)} - ${n(d.replaced.newStart)}, total ${n(d.usage)} ${unit}`
    : `${n(d.value)} - ${n(d.prev)} = ${n(d.usage)} ${unit}`;
  const cost = F.usageCost(d.usage, d.price);
  const rounded = (BigInt(d.usage) * BigInt(d.price)) % 10000n !== 0n;
  let out = `${use}; ${n(d.usage)} ${unit} x ${F.formatPrice(d.price)} = ${F.formatRupiah(cost)}${rounded ? ' (dibulatkan)' : ''}`;
  if (d.fixed) out += `; + biaya tetap ${F.formatRupiah(d.fixed)} = ${F.formatRupiah(cost + d.fixed)}`;
  return out;
}

export function lineLabel(line) {
  if (line.type === 'sewa') return `Sewa ${F.formatDate(line.periodStart)} sampai ${F.formatDate(line.periodEnd)}`;
  if (line.type === 'listrik') return `Listrik, dicatat ${F.formatDate(line.date)}`;
  if (line.type === 'token') return `Token listrik ${F.formatDate(line.date)}`;
  if (line.type === 'penyesuaian') return `Penyesuaian: ${line.reason}`;
  if (line.periodStart) return `Air ${F.formatDate(line.periodStart)} sampai ${F.formatDate(line.periodEnd)}`;
  return `Air, dicatat ${F.formatDate(line.date)}`;
}

// ---------- koreksi ----------

function releaseReading(s, line, stamp) {
  const id = line.detail?.readingId;
  const r = id && s.readings.find((x) => x.id === id);
  if (!r || r.void) return;
  // Hanya catatan terakhir yang boleh dibatalkan, supaya rantai angka tidak putus dan bisa dicatat ulang.
  if (lastReading(s, r.roomId, r.kind)?.id === r.id) r.void = stamp;
}

export function addAdjustment(s, billId, { amount, reason }, today) {
  const bill = billById(s, billId);
  if (!liveLines(bill).length) fail('Tagihan ini sudah dibatalkan.');
  if (!Number.isSafeInteger(amount) || amount === 0 || Math.abs(amount) > F.MAX_RUPIAH) fail('Isi nominal penyesuaian, tidak boleh nol.');
  const why = needReason(reason);
  if (liveLines(bill).reduce((sum, l) => sum + l.amount, 0) + amount < 0) fail('Pengurangan lebih besar dari total tagihan.');
  addLine(s, bill, { type: 'penyesuaian', amount, reason: why, date: today });
}

export function voidLine(s, billId, lineId, reason, today) {
  const bill = billById(s, billId);
  const line = liveLines(bill).find((l) => l.id === lineId) || fail('Baris sudah dibatalkan.');
  const stamp = { date: today, reason: needReason(reason) };
  if (liveLines(bill).reduce((sum, l) => sum + (l.id === lineId ? 0 : l.amount), 0) < 0) fail('Batalkan dulu penyesuaian minusnya.');
  line.void = stamp;
  releaseReading(s, line, stamp);
}

export function voidBill(s, billId, reason, today) {
  const bill = billById(s, billId);
  if (bill.void) fail('Tagihan sudah dibatalkan.');
  const stamp = { date: today, reason: needReason(reason) };
  for (const line of liveLines(bill)) releaseReading(s, line, stamp);
  bill.void = stamp;
}

// Catatan meter yang tidak jadi tagihan (angka awal, kamar kosong) juga bisa dibatalkan kalau yang terakhir.
export function voidReading(s, id, reason, today) {
  const r = s.readings.find((x) => x.id === id && !x.void) || fail('Catatan meter tidak ditemukan.');
  if (lastReading(s, r.roomId, r.kind).id !== id) fail('Hanya catatan meter terakhir yang bisa dibatalkan.');
  const why = needReason(reason);
  const bill = r.billId && s.bills.find((b) => b.id === r.billId);
  if (bill && liveLines(bill).some((l) => l.id === r.lineId)) voidLine(s, bill.id, r.lineId, why, today);
  r.void = { date: today, reason: why };
}

// ---------- pembayaran dan saldo ----------

export function findDuplicatePayment(s, { tenancyId, date, amount }) {
  return s.payments.find((p) => !p.void && p.tenancyId === tenancyId && p.date === date && p.amount === amount) || null;
}

export function addPayment(s, { tenancyId, date, amount, note }, today) {
  const t = tenancyById(s, tenancyId);
  if (t.void) fail('Penyewaan ini sudah dibatalkan.');
  needDate(date, 'Tanggal bayar');
  if (date > today) fail('Tanggal bayar tidak boleh di masa depan.');
  const p = { ...nextId(s, 'u'), tenancyId, date, amount: needMoney(amount, 'Nominal', 1), note: text(note), void: null };
  s.payments.push(p);
  return p;
}

export function voidPayment(s, id, reason, today) {
  const p = s.payments.find((x) => x.id === id && !x.void) || fail('Pembayaran tidak ditemukan.');
  p.void = { date: today, reason: needReason(reason) };
}

export function billStatus(total, paid, due, today) {
  if (paid >= total) return 'lunas';
  if (due < today) return 'lewat';
  return paid > 0 ? 'dicicil' : 'belum';
}

// Pembayaran dipakai untuk tagihan tertua dulu; sisanya jadi saldo lebih (credit).
export function ledger(s, tenancyId, today) {
  const bills = s.bills
    .filter((b) => b.tenancyId === tenancyId && liveLines(b).length)
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : bySeq(a, b)));
  const payments = s.payments.filter((p) => p.tenancyId === tenancyId && !p.void).sort(byDate);
  const received = payments.reduce((sum, p) => sum + p.amount, 0);
  let pool = received;
  const rows = bills.map((bill) => {
    const total = billTotal(bill);
    const paid = Math.min(pool, total);
    pool -= paid;
    return { bill, total, paid, remaining: total - paid, status: billStatus(total, paid, bill.due, today) };
  });
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  // late: hanya sisa yang jatuh temponya sudah lewat, bukan semua yang belum dibayar.
  const late = rows.reduce((n, r) => n + (r.status === 'lewat' ? r.remaining : 0), 0);
  return { rows, open: rows.filter((r) => r.remaining > 0), late, received, credit: pool, total: sum('total'), paid: sum('paid'), remaining: sum('remaining') };
}

// Pembayaran ini menutup tagihan yang mana saja, dan sisa setelahnya.
export function receiptFor(s, paymentId, today) {
  const p = s.payments.find((x) => x.id === paymentId) || fail('Pembayaran tidak ditemukan.');
  const led = ledger(s, p.tenancyId, today);
  const before = s.payments
    .filter((x) => x.tenancyId === p.tenancyId && !x.void && byDate(x, p) < 0)
    .reduce((sum, x) => sum + x.amount, 0);
  const end = before + (p.void ? 0 : p.amount);
  const parts = [];
  let offset = 0;
  for (const r of led.rows) {
    const used = Math.max(0, Math.min(end, offset + r.total) - Math.max(before, offset));
    if (used) parts.push({ bill: r.bill, amount: used });
    offset += r.total;
  }
  return { payment: p, parts, toCredit: Math.max(0, end - Math.max(before, offset)), remaining: Math.max(0, led.total - end) };
}

// ---------- token ----------

export function addToken(s, { roomId, date, amount, kwh, paidBy, billIt }, today) {
  roomById(s, roomId);
  needDate(date, 'Tanggal');
  if (date > today) fail('Tanggal tidak boleh di masa depan.');
  needMoney(amount, 'Nominal token', 1);
  if (paidBy !== 'pemilik' && paidBy !== 'penyewa') fail('Pilih siapa yang membayar.');
  const tenancy = tenancyOn(s, roomId, date);
  if (billIt && paidBy !== 'pemilik') fail('Hanya token yang kamu bayar yang bisa ditagihkan.');
  if (billIt && !tenancy) fail('Tidak ada penyewa di tanggal itu untuk ditagih.');
  const token = { ...nextId(s, 'n'), roomId, tenancyId: tenancy ? tenancy.id : null, date, amount, kwh: kwh === null || kwh === undefined ? null : needMeter(kwh, 'kWh'), paidBy, billed: Boolean(billIt), void: null };
  s.tokens.push(token);
  if (billIt) addCharge(s, tenancy.id, date, { type: 'token', amount, detail: { tokenId: token.id } });
  return token;
}

export function voidToken(s, id, reason, today) {
  const token = s.tokens.find((x) => x.id === id && !x.void) || fail('Catatan token tidak ditemukan.');
  token.void = { date: today, reason: needReason(reason) };
  for (const b of s.bills) {
    for (const l of liveLines(b)) if (l.detail?.tokenId === id) voidLine(s, b.id, l.id, reason, today);
  }
}

// ---------- meter induk ----------

export function setMainMeter(s, { month, rupiah, kwh }) {
  if (!F.isMonth(month)) fail('Pilih bulannya.');
  needMoney(rupiah, 'Tagihan PLN', 1);
  const value = kwh === null || kwh === undefined ? null : needMeter(kwh, 'kWh');
  s.mainMeter = s.mainMeter.filter((m) => m.month !== month);
  s.mainMeter.push({ month, rupiah, kwh: value });
}

export function mainMeterCheck(s, month) {
  let billed = 0;
  let usage = 0;
  for (const b of s.bills) {
    for (const l of liveLines(b)) {
      if (l.type === 'listrik' && l.date.startsWith(month)) { billed += l.amount; usage += l.detail.usage; }
    }
  }
  const main = s.mainMeter.find((m) => m.month === month) || null;
  return {
    month, main, billed, usage,
    diff: main ? main.rupiah - billed : null,
    diffKwh: main && main.kwh !== null ? main.kwh - usage : null,
  };
}

// ---------- hunian ----------

// Kamar dianggap ada sejak tanggal yang diisi, atau sejak penyewa pertama kalau itu lebih awal.
export const roomSince = (s, room) => liveTenancies(s, room.id).reduce((min, t) => (t.start < min ? t.start : min), room.since);

export function dayState(s, room, date) {
  if (date < roomSince(s, room) || (room.archived && date >= room.archived)) return 'tidak-ada';
  if (renovationOn(room, date)) return 'renovasi';
  return tenancyOn(s, room.id, date) ? 'terisi' : 'kosong';
}

export function occupancy(s, month) {
  const days = Array.from({ length: F.daysInMonth(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  let occupied = 0;
  let available = 0;
  const rows = sortRooms(s.rooms).map((room) => {
    const cells = days.map((d) => dayState(s, room, d));
    occupied += cells.filter((c) => c === 'terisi').length;
    available += cells.filter((c) => c === 'terisi' || c === 'kosong').length;
    return { room, cells };
  }).filter((r) => r.cells.some((c) => c !== 'tidak-ada'));
  return { month, days, rows, occupied, available, permille: available ? Math.floor((occupied * 2000 + available) / (available * 2)) : null };
}

export const formatPercent = (permille) => (permille === null ? 'belum bisa dihitung' : `${Math.floor(permille / 10)},${permille % 10}%`);

export function vacancy(s, today, within = 30) {
  const now = [];
  const soon = [];
  const limit = F.addDays(today, within);
  for (const room of activeRooms(s)) {
    const t = tenancyOn(s, room.id, today);
    if (!t) {
      const next = liveTenancies(s, room.id).filter((x) => x.start > today).sort((a, b) => (a.start < b.start ? -1 : 1))[0];
      now.push({ room, renovation: renovationOn(room, today), next: next || null });
    } else if (t.moveOut && t.moveOut <= limit && !tenancyOn(s, room.id, t.moveOut)) {
      soon.push({ room, tenancy: t, date: t.moveOut });
    }
  }
  return { now, soon };
}

// ---------- beranda ----------

export function todo(s, today) {
  const late = [];
  const upcoming = [];
  const limit = F.addDays(today, 7);
  for (const t of s.tenancies) {
    if (t.void) continue;
    const led = ledger(s, t.id, today);
    const past = led.open.filter((r) => r.bill.due < today);
    const near = led.open.filter((r) => r.bill.due >= today && r.bill.due <= limit);
    const total = (list) => list.reduce((n, r) => n + r.remaining, 0);
    if (past.length) late.push({ tenancy: t, amount: total(past), due: past[0].bill.due });
    if (near.length) upcoming.push({ tenancy: t, amount: total(near), due: near[0].bill.due });
  }
  const byDue = (a, b) => (a.due < b.due ? -1 : 1);
  const month = today.slice(0, 7);
  const unread = [];
  for (const room of activeRooms(s)) {
    if (!tenancyOn(s, room.id, today)) continue;
    const kinds = needsMeter(room).filter((k) => !readingsOf(s, room.id, k).some((r) => r.date.startsWith(month)));
    if (kinds.length) unread.push({ room, kinds });
  }
  return {
    late: late.sort(byDue), upcoming: upcoming.sort(byDue), unread, ...vacancy(s, today),
    complaints: s.complaints.filter((c) => c.status !== 'selesai').sort((a, b) => (a.reported < b.reported ? -1 : 1)),
  };
}

// ---------- keluhan ----------

export function saveComplaint(s, id, input) {
  roomById(s, input.roomId);
  const fields = {
    roomId: input.roomId,
    category: COMPLAINT_CATEGORIES.includes(input.category) ? input.category : fail('Pilih kategori.'),
    desc: text(input.desc, 1000) || fail('Tulis keluhannya.'),
    reported: needDate(input.reported, 'Tanggal lapor'),
    status: COMPLAINT_STATUS[input.status] ? input.status : fail('Pilih status.'),
    cost: input.cost === null || input.cost === undefined ? null : needMoney(input.cost, 'Biaya perbaikan'),
    finished: input.finished ? needDate(input.finished, 'Tanggal selesai') : '',
  };
  if (fields.finished && fields.finished < fields.reported) fail('Tanggal selesai tidak boleh sebelum tanggal lapor.');
  if (fields.status === 'selesai' && !fields.finished) fail('Isi tanggal selesainya.');
  if (fields.status !== 'selesai') fields.finished = '';
  if (!id) {
    const c = { ...nextId(s, 'h'), ...fields };
    s.complaints.push(c);
    return c;
  }
  const c = s.complaints.find((x) => x.id === id) || fail('Keluhan tidak ditemukan.');
  return Object.assign(c, fields);
}

export const removeComplaint = (s, id) => { s.complaints = s.complaints.filter((c) => c.id !== id); };

// Penyewa yang tinggal di kamar itu saat keluhan dilaporkan, atau yang sekarang.
export const complaintTenant = (s, c, today) => tenancyOn(s, c.roomId, c.reported) || tenancyOn(s, c.roomId, today);
