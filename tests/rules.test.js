import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/core.js';
import * as F from '../js/format.js';
import * as M from '../js/messages.js';
import { parseBackup, makeBackup, readState } from '../js/backup.js';
import { sampleState } from '../js/sample.js';
import { room, tenant, liveLines } from './helpers.js';

const NOW = '2027-04-01';
const meterDay = (s, r, value, date = NOW, extra = {}) => C.recordReading(s, { roomId: r.id, kind: 'listrik', date, value, price: 170000, fixed: 0, ...extra }, date);
const plain = (extra) => { const s = C.emptyState(); const r = room(s, 'A1', { elec: 'termasuk', ...extra }); return { s, r }; };

test('zona waktu tes sesuai yang diminta dan tanggal tidak bergeser', () => {
  if (process.env.TZ === 'Asia/Jakarta') assert.equal(new Date(2027, 0, 1).getTimezoneOffset(), -420);
  if (process.env.TZ === 'America/Los_Angeles') assert.equal(new Date(2027, 0, 1).getTimezoneOffset(), 480);
  assert.equal(F.todayISO(new Date(2027, 2, 14, 0, 5)), '2027-03-14');
  assert.equal(F.todayISO(new Date(2027, 2, 14, 23, 55)), '2027-03-14');
  assert.equal(F.addDays('2027-03-13', 1), '2027-03-14');
  assert.equal(F.addMonths('2028-01-31', 1), '2028-02-29');
});

test('baca angka: titik ribuan, koma desimal, yang tidak jelas ditolak', () => {
  assert.equal(F.parseHundredths('1.250'), 125000);
  assert.equal(F.parseHundredths('1342,5'), 134250);
  assert.equal(F.parseHundredths('92.5'), 9250);
  assert.equal(F.parseHundredths('1.444,70'), 144470);
  for (const v of ['', '1,234', '12a', '-5', '1.25.0']) assert.equal(F.parseHundredths(v), null, v);
  assert.equal(F.parseRupiah('Rp 1.250.000'), 1250000);
  for (const v of ['1,5jt', '1.5', '-1', '']) assert.equal(F.parseRupiah(v), null, v);
});

test('pembulatan setengah ke atas dan ditandai di rumus', () => {
  assert.equal(F.usageCost(1, 5000), 1); // 0,01 x Rp 50 = 0,5
  assert.equal(F.usageCost(1, 4999), 0);
  assert.match(C.formula('listrik', { prev: 0, value: 1, usage: 1, price: 5000, fixed: 2000, replaced: null }), /= Rp 1 \(dibulatkan\); \+ biaya tetap Rp 2\.000 = Rp 2\.001$/);
});

test('penyewa baru tidak membayar pemakaian penyewa lama atau kamar kosong', () => {
  const s = C.emptyState();
  const r = room(s);
  const a = tenant(s, r, { start: '2027-01-01', elecStart: 10000 }, '2027-01-01');
  C.setMoveOut(s, a.id, { moveOut: '2027-02-01', elecEnd: 15000, kwhPrice: 170000, kwhFixed: 0 }, '2027-02-01');
  assert.equal(liveLines(s, a.id, 'listrik')[0].amount, 85000);
  const empty = meterDay(s, r, 16000, '2027-03-01');
  assert.equal(empty.charged, false);
  const b = tenant(s, r, { name: 'Dimas', start: '2027-03-10', elecStart: 17000 }, '2027-03-10');
  const out = meterDay(s, r, 19000, '2027-04-01');
  assert.equal(out.usage, 2000);
  assert.equal(liveLines(s, b.id, 'listrik')[0].amount, 34000);
  assert.equal(liveLines(s, a.id, 'listrik').length, 1);
});

test('catatan pertama tanpa angka awal tidak ditagih; angka awal wajib saat penyewa masuk', () => {
  const s = C.emptyState();
  const r = room(s);
  assert.throws(() => C.apply(s, (d) => tenant(d, r, { elecStart: null })), /angka meter listrik/);
  assert.equal(s.tenancies.length, 0);
  assert.equal(meterDay(s, r, 500).charged, false);
});

test('air meter dan air tetap', () => {
  const s = C.emptyState();
  const r = room(s, 'A1', { elec: 'termasuk', water: 'meter' });
  const t = tenant(s, r, { waterStart: 1000 });
  C.recordReading(s, { roomId: r.id, kind: 'air', date: NOW, value: 1550, price: 500000, fixed: 10000 }, NOW);
  assert.equal(liveLines(s, t.id, 'air')[0].amount, 37500);
  const r2 = room(s, 'A2', { elec: 'termasuk', water: 'flat', waterFlat: 30000 });
  const t2 = tenant(s, r2, { period: 3 });
  C.ensureBills(s, '2027-06-01');
  assert.equal(liveLines(s, t2.id, 'air').length, 3);
  assert.equal(liveLines(s, t2.id, 'sewa').length, 1);
});

test('tagihan dibuat 7 hari sebelum jatuh tempo, tidak lebih awal', () => {
  const { s, r } = plain();
  const t = tenant(s, r, { start: '2027-04-15' });
  assert.equal(liveLines(s, t.id).length, 0);
  C.ensureBills(s, '2027-04-07');
  assert.equal(liveLines(s, t.id).length, 0);
  C.ensureBills(s, '2027-04-08');
  C.ensureBills(s, '2027-04-08');
  assert.equal(liveLines(s, t.id).length, 1);
});

test('ubah sewa hanya berlaku untuk tagihan yang belum dibuat', () => {
  const { s, r } = plain();
  const t = tenant(s, r);
  C.updateTenancy(s, t.id, { name: 'Rani', phone: '', rent: 900000, deposit: 0 }, '2027-05-01');
  C.ensureBills(s, '2027-06-01');
  assert.deepEqual(liveLines(s, t.id, 'sewa').map((l) => l.amount), [800000, 800000, 900000]);
});

test('pindah ke air tetap tidak menagih mundur bulan yang sudah lewat', () => {
  const { s, r } = plain();
  const t = tenant(s, r, { start: '2027-01-10' });
  C.updateRoom(s, r.id, { ...r, water: 'flat', waterFlat: 30000 }, NOW);
  C.ensureBills(s, '2027-05-05');
  assert.deepEqual(liveLines(s, t.id, 'air').map((l) => l.periodStart), ['2027-04-10', '2027-05-10']);
});

test('mulai dicatat dari periode tertentu untuk penyewa lama', () => {
  const { s, r } = plain();
  assert.deepEqual(C.pastPeriods('2027-01-10', 1, NOW), ['2027-01-10', '2027-02-10', '2027-03-10']);
  const t = tenant(s, r, { start: '2027-01-10', billFrom: '2027-03-10' });
  assert.deepEqual(liveLines(s, t.id).map((l) => l.periodStart), ['2027-03-10']);
});

test('tanggal keluar: periode yang mulai pada atau setelahnya tidak ditagih, bisa dipulihkan', () => {
  const { s, r } = plain();
  const t = tenant(s, r, { start: '2027-03-05' }, '2027-03-05');
  C.ensureBills(s, '2027-04-01'); // 5 Apr sudah dibuat karena dalam 7 hari
  assert.equal(liveLines(s, t.id).length, 2);
  C.setMoveOut(s, t.id, { moveOut: '2027-04-05' }, '2027-04-01');
  assert.equal(liveLines(s, t.id).length, 1);
  C.ensureBills(s, '2027-09-01');
  assert.equal(liveLines(s, t.id).length, 1);
  C.setMoveOut(s, t.id, { moveOut: '' }, '2027-04-05');
  C.ensureBills(s, '2027-04-05');
  C.ensureBills(s, '2027-04-05');
  assert.equal(liveLines(s, t.id).length, 2);
  assert.equal(s.bills.flatMap((b) => b.lines).filter((l) => l.void).length, 1, 'jejak pembatalan tetap ada');
});

test('periode terakhir yang sebagian ditagih penuh dan bisa disesuaikan', () => {
  const { s, r } = plain();
  const t = tenant(s, r);
  C.setMoveOut(s, t.id, { moveOut: '2027-04-11' }, NOW);
  const [bill] = s.bills;
  assert.equal(C.billTotal(bill), 800000);
  C.addAdjustment(s, bill.id, { amount: -500000, reason: 'Hanya 10 hari' }, NOW);
  assert.equal(C.billTotal(bill), 300000);
});

test('penyesuaian dan pembatalan menyimpan jejak; saldo mengikuti', () => {
  const { s, r } = plain();
  const t = tenant(s, r);
  const [bill] = s.bills;
  assert.throws(() => C.addAdjustment(s, bill.id, { amount: -900000, reason: 'x' }, NOW), /lebih besar/);
  assert.throws(() => C.addAdjustment(s, bill.id, { amount: 1000, reason: ' ' }, NOW), /alasan/);
  C.addAdjustment(s, bill.id, { amount: 50000, reason: 'Denda' }, NOW);
  const p = C.addPayment(s, { tenancyId: t.id, date: NOW, amount: 850000 }, NOW);
  assert.equal(C.ledger(s, t.id, NOW).remaining, 0);
  assert.throws(() => C.voidPayment(s, p.id, '', NOW), /alasan/);
  C.voidPayment(s, p.id, 'Salah catat', NOW);
  assert.equal(s.payments.length, 1);
  assert.equal(C.ledger(s, t.id, NOW).remaining, 850000);
  C.voidBill(s, bill.id, 'Gratis bulan ini', NOW);
  assert.equal(C.ledger(s, t.id, NOW).total, 0);
  C.ensureBills(s, NOW);
  assert.equal(C.ledger(s, t.id, NOW).total, 0, 'tagihan yang sengaja dibatalkan tidak dibuat lagi');
  assert.match(M.billsCsv(s, NOW), /Dibatalkan: Gratis bulan ini/);
});

test('membatalkan listrik terakhir membuat meternya bisa dicatat ulang', () => {
  const s = C.emptyState();
  const r = room(s);
  const t = tenant(s, r);
  const out = meterDay(s, r, 934250); // salah ketik
  const line = liveLines(s, t.id, 'listrik')[0];
  C.voidLine(s, out.billId, line.id, 'Salah ketik', NOW);
  assert.equal(C.lastReading(s, r.id, 'listrik').value, 125000);
  assert.equal(meterDay(s, r, 134250).amount, 157250);
  assert.equal(C.ledger(s, t.id, NOW).total, 957250);
});

test('jatuh tempo: hari ini belum telat, besoknya telat', () => {
  assert.equal(C.billStatus(100, 0, NOW, NOW), 'belum');
  assert.equal(C.billStatus(100, 50, NOW, '2027-04-02'), 'lewat');
  assert.equal(C.billStatus(100, 100, NOW, '2027-05-02'), 'lunas');
});

test('pembayaran mirip terdeteksi tapi tetap boleh', () => {
  const { s, r } = plain();
  const t = tenant(s, r);
  const p = { tenancyId: t.id, date: NOW, amount: 100000 };
  C.addPayment(s, p, NOW);
  assert.ok(C.findDuplicatePayment(s, p));
  C.addPayment(s, p, NOW);
  assert.equal(C.ledger(s, t.id, NOW).received, 200000);
});

test('deposit terpisah dari pembayaran dan tidak bisa melebihi yang dipegang', () => {
  const { s, r } = plain();
  const t = tenant(s, r, { deposit: 500000 });
  C.addDepositEntry(s, t.id, { date: NOW, type: 'potong', amount: 100000, reason: 'Kunci hilang' });
  assert.equal(C.depositHeld(t), 400000);
  assert.throws(() => C.addDepositEntry(s, t.id, { date: NOW, type: 'kembali', amount: 500000 }), /masih dipegang/);
  assert.equal(C.ledger(s, t.id, NOW).received, 0);
  assert.equal(C.ledger(s, t.id, NOW).remaining, 800000);
  assert.doesNotMatch(M.paymentsCsv(s), /500000|100000/);
});

test('renovasi dan penyewaan tidak boleh bentrok; kamar berriwayat tidak bisa dihapus', () => {
  const { s, r } = plain();
  C.addRenovation(s, r.id, { start: '2027-04-01', end: '2027-04-05' });
  assert.throws(() => tenant(s, r, { start: '2027-04-05' }), /renovasi/);
  tenant(s, r, { start: '2027-04-06' }, '2027-04-06');
  assert.throws(() => C.addRenovation(s, r.id, { start: '2027-05-01', end: '2027-05-02' }), /ditempati/);
  assert.throws(() => C.removeRoom(s, r.id), /riwayat/);
  assert.throws(() => C.archiveRoom(s, r.id, '2027-05-01'), /penyewanya/);
});

test('hunian tanpa hari tersedia: belum bisa dihitung; arsip dan belum ada tidak dihitung', () => {
  const { s, r } = plain({ since: '2027-04-11' });
  assert.equal(C.formatPercent(C.occupancy(C.emptyState(), '2027-04').permille), 'belum bisa dihitung');
  assert.equal(C.occupancy(s, '2027-04').available, 20);
  C.archiveRoom(s, r.id, '2027-04-21');
  assert.equal(C.occupancy(s, '2027-04').available, 10);
  assert.equal(C.occupancy(s, '2027-05').permille, null);
});

test('token: hanya yang dibayar pemilik bisa ditagihkan; pembatalan ikut menghapus tagihannya', () => {
  const s = C.emptyState();
  const r = room(s, 'B1', { elec: 'token' });
  const t = tenant(s, r);
  assert.throws(() => C.addToken(s, { roomId: r.id, date: NOW, amount: 50000, paidBy: 'penyewa', billIt: true }, NOW), /kamu bayar/);
  const tok = C.addToken(s, { roomId: r.id, date: NOW, amount: 50000, paidBy: 'pemilik', billIt: true }, NOW);
  assert.equal(C.ledger(s, t.id, NOW).total, 850000);
  C.voidToken(s, tok.id, 'Salah kamar', NOW);
  assert.equal(C.ledger(s, t.id, NOW).total, 800000);
});

test('cek meter induk: selisih antara tagihan PLN dan yang ditagih ke kamar', () => {
  const s = C.emptyState();
  const r = room(s);
  tenant(s, r);
  meterDay(s, r, 134250);
  C.setMainMeter(s, { month: '2027-04', rupiah: 200000, kwh: 11000 });
  const c = C.mainMeterCheck(s, '2027-04');
  assert.deepEqual([c.billed, c.diff, c.diffKwh], [157250, 42750, 1750]);
});

// ---------- invarian pembayaran pada riwayat acak ----------

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('invarian: pembayaran - terpakai = saldo lebih, tidak ada tagihan kelebihan bayar (200 riwayat)', () => {
  for (let seed = 1; seed <= 200; seed += 1) {
    const rand = rng(seed);
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    const n = (hi) => Math.floor(rand() * hi);
    const s = C.emptyState();
    const r = room(s, 'A1', { water: pick(['tidak', 'flat']), waterFlat: 25000 });
    let today = '2027-01-01';
    const t = tenant(s, r, { start: today, period: pick([1, 1, 3]) }, today);
    let value = 125000;
    for (let step = 0; step < 40; step += 1) {
      today = F.addDays(today, n(20));
      C.ensureBills(s, today);
      const live = s.bills.filter((b) => C.liveLines(b).length);
      const act = pick(['bayar', 'bayar', 'meter', 'sesuai', 'batalTagihan', 'batalBayar', 'batalBaris']);
      try {
        if (act === 'bayar') C.addPayment(s, { tenancyId: t.id, date: today, amount: 1 + n(2000000) }, today);
        if (act === 'meter') { value += n(20000); meterDay(s, r, value, today); }
        if (act === 'sesuai' && live.length) C.addAdjustment(s, pick(live).id, { amount: n(400000) - 200000, reason: 'uji' }, today);
        if (act === 'batalTagihan' && live.length) C.voidBill(s, pick(live).id, 'uji', today);
        if (act === 'batalBayar' && s.payments.some((p) => !p.void)) C.voidPayment(s, pick(s.payments.filter((p) => !p.void)).id, 'uji', today);
        if (act === 'batalBaris' && live.length) { const b = pick(live); C.voidLine(s, b.id, pick(C.liveLines(b)).id, 'uji', today); }
      } catch (err) {
        assert.match(err.message, /penyesuaian|Pengurangan|nol/i, `seed ${seed}: ${err.message}`);
      }
      const led = C.ledger(s, t.id, today);
      const paid = s.payments.filter((p) => !p.void).reduce((sum, p) => sum + p.amount, 0);
      assert.equal(paid - led.paid, led.credit, `seed ${seed}`);
      assert.ok(led.credit >= 0);
      for (const row of led.rows) assert.ok(row.paid >= 0 && row.paid <= row.total && row.total >= 0, `seed ${seed}`);
      assert.ok(led.credit === 0 || led.remaining === 0, 'saldo lebih hanya ada kalau semua lunas');
    }
    const periods = s.bills.flatMap((b) => b.lines).filter((l) => l.periodStart).map((l) => l.type + l.periodStart);
    assert.equal(new Set(periods).size, periods.length, `periode ganda, seed ${seed}`);
    const before = JSON.stringify(s);
    C.ensureBills(s, today);
    assert.equal(JSON.stringify(s), before, 'idempoten');
    const restored = parseBackup(makeBackup(s));
    assert.deepEqual(C.ledger(restored, t.id, today).remaining, C.ledger(s, t.id, today).remaining);
  }
});

test('kuitansi menunjukkan tagihan mana yang ditutup', () => {
  const { s, r } = plain();
  const t = tenant(s, r);
  C.ensureBills(s, '2027-05-01');
  C.addPayment(s, { tenancyId: t.id, date: NOW, amount: 500000 }, '2027-05-01');
  const p = C.addPayment(s, { tenancyId: t.id, date: '2027-05-01', amount: 1200000 }, '2027-05-01');
  const rc = C.receiptFor(s, p.id, '2027-05-01');
  assert.deepEqual(rc.parts.map((x) => x.amount), [300000, 800000]);
  assert.deepEqual([rc.toCredit, rc.remaining], [100000, 0]);
});

// ---------- cadangan ----------

test('cadangan bolak-balik utuh, termasuk data contoh', () => {
  const s = sampleState('2027-04-20');
  assert.deepEqual(readState(JSON.parse(JSON.stringify(s))).problems, []);
  assert.deepEqual(parseBackup(makeBackup(s)), s);
});

test('pulihkan menolak berkas rusak, asing, atau berbahaya', () => {
  const good = JSON.parse(makeBackup(sampleState('2027-04-20')));
  const tamper = (fn) => { const copy = structuredClone(good); fn(copy.data, copy); return JSON.stringify(copy); };
  assert.throws(() => parseBackup('bukan json'), /JSON/);
  assert.throws(() => parseBackup('{"app":"tagihin","data":{}}'), /Buku Kos/);
  const cases = [
    (d) => { d.payments[0].amount = -5; },
    (d) => { d.payments[0].amount = '100'; },
    (d) => { d.payments[0].tenancyId = 'p999'; },
    (d) => { d.rooms[0].id = '"><img src=x>'; },
    (d) => { d.rooms[0].elec = '__proto__'; },
    (d) => { d.rooms[0].since = '2027-02-30'; },
    (d) => { d.rooms.push(d.rooms[0]); },
    (d) => { d.bills[0].lines[0].type = 'bonus'; },
    (d) => { d.settings.name = 'x'.repeat(1000); },
    (d) => { delete d.complaints; },
    (d) => { d.tenancies[0] = null; },
  ];
  cases.forEach((fn, i) => assert.throws(() => parseBackup(tamper(fn)), /rusak/, `kasus ${i}`));
  const extra = parseBackup(tamper((d) => { d.evil = 1; d.rooms[0].evil = '<script>'; }));
  assert.equal(extra.evil, undefined);
  assert.equal(extra.rooms[0].evil, undefined);
});

test('CSV: isian yang mirip rumus diberi apostrof', () => {
  for (const v of ['=1+1', '+62812', '@SUM(A1)', '-2+3', '\t=x', ' =x']) assert.ok(F.safeCell(v).startsWith("'"), v);
  assert.equal(F.safeCell('-5000'), '-5000');
  const { s, r } = plain();
  const t = tenant(s, r, { name: '=HYPERLINK("http://x")' });
  C.addPayment(s, { tenancyId: t.id, date: NOW, amount: 1000, note: '@cmd' }, NOW);
  assert.match(M.paymentsCsv(s), /"'=HYPERLINK\(""http:\/\/x""\)"/);
  assert.match(M.paymentsCsv(s), /'@cmd/);
});

test('pesan WhatsApp berisi rincian, rumus, sisa, dan tautan 62', () => {
  const s = C.emptyState();
  const r = room(s);
  const t = tenant(s, r);
  meterDay(s, r, 134250);
  C.addPayment(s, { tenancyId: t.id, date: NOW, amount: 500000 }, NOW);
  const msg = M.billMessage(s, t.id, NOW);
  for (const part of ['Rp 800.000', '1.342,5 - 1.250 = 92,5 kWh', 'Total: Rp 957.250', 'Sisa: Rp 457.250']) assert.ok(msg.includes(part), part);
  assert.match(F.waLink(t.phone, msg), /^https:\/\/wa\.me\/6281200000001\?text=/);
});

test('data contoh sehat dan selalu relatif ke hari ini', () => {
  for (const day of ['2027-01-01', '2027-03-01', '2027-12-31', '2028-02-29']) {
    const s = sampleState(day);
    assert.equal(s.rooms.length, 4);
    assert.ok(C.todo(s, day).late.length >= 1, day);
    assert.ok(s.tenancies.every((t) => /contoh/.test(t.name) && /^0812-0000-00\d\d$/.test(t.phone)));
  }
});

test('yang disebut telat hanya tagihan yang jatuh temponya sudah lewat', () => {
  const s = C.emptyState();
  const r = room(s);
  const t = tenant(s, r, {}, '2027-04-01');
  C.recordReading(s, { roomId: r.id, kind: 'listrik', date: '2027-04-20', value: 134250, price: 170000 }, '2027-04-20');
  const led = C.ledger(s, t.id, '2027-04-20');
  assert.equal(led.remaining, 957250);
  assert.equal(led.late, 800000);
  assert.equal(C.ledger(s, t.id, '2027-04-01').late, 0);
});
