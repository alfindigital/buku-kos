// Delapan tes penerimaan dari brief, angka persis.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/core.js';
import * as F from '../js/format.js';
import { room, tenant, liveLines } from './helpers.js';

test('1. meter 1.250 ke 1.342,5 kWh pada Rp 1.700', () => {
  const s = C.emptyState();
  const r = room(s);
  const t = tenant(s, r, { elecStart: F.parseHundredths('1.250') });
  const out = C.recordReading(s, { roomId: r.id, kind: 'listrik', date: '2027-04-01', value: F.parseHundredths('1.342,5'), price: F.parseHundredths('1.700'), fixed: 0 }, '2027-04-01');
  assert.equal(F.formatHundredths(out.usage), '92,5');
  assert.equal(out.amount, 157250);
  assert.equal(liveLines(s, t.id, 'listrik')[0].amount, 157250);
  assert.equal(C.formula('listrik', liveLines(s, t.id, 'listrik')[0].detail), '1.342,5 - 1.250 = 92,5 kWh; 92,5 kWh x Rp 1.700 = Rp 157.250');
});

test('2. meter diganti: 980 ke 1.000, meter baru 0 ke 35 = 55 kWh', () => {
  const s = C.emptyState();
  const r = room(s);
  tenant(s, r, { elecStart: F.parseHundredths('980') });
  const base = { roomId: r.id, kind: 'listrik', date: '2027-04-01', value: F.parseHundredths('35'), price: 170000, fixed: 0 };
  assert.throws(() => C.recordReading(s, base, '2027-04-01'), /lebih kecil/);
  const out = C.recordReading(s, { ...base, replaced: { oldFinal: F.parseHundredths('1.000'), newStart: 0 } }, '2027-04-01');
  assert.equal(out.usage, 5500);
  assert.equal(out.amount, 93500);
});

test('3. sewa 800.000 + listrik 157.250, dibayar 500.000 lalu 300.000', () => {
  const s = C.emptyState();
  const r = room(s);
  const t = tenant(s, r);
  C.recordReading(s, { roomId: r.id, kind: 'listrik', date: '2027-04-01', value: 134250, price: 170000, fixed: 0 }, '2027-04-01');
  assert.equal(C.ledger(s, t.id, '2027-04-01').rows.length, 1, 'listrik menyatu dengan tagihan sewa');
  assert.equal(C.ledger(s, t.id, '2027-04-01').total, 957250);
  C.addPayment(s, { tenancyId: t.id, date: '2027-04-01', amount: 500000 }, '2027-04-01');
  C.addPayment(s, { tenancyId: t.id, date: '2027-04-01', amount: 300000 }, '2027-04-01');
  const [row] = C.ledger(s, t.id, '2027-04-01').rows;
  assert.deepEqual([row.total, row.paid, row.remaining, row.status], [957250, 800000, 157250, 'dicicil']);
});

test('4. sewa dari 31 Jan 2027: 31 Jan, 28 Feb, 31 Mar, 30 Apr', () => {
  const s = C.emptyState();
  const r = room(s, 'A1', { elec: 'termasuk' });
  const t = tenant(s, r, { start: '2027-01-31' }, '2027-01-31');
  C.ensureBills(s, '2027-04-30');
  assert.deepEqual(liveLines(s, t.id, 'sewa').map((l) => l.periodStart), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
});

test('5. hunian April 2027: 45 dari 55 hari kamar = 81,8%', () => {
  const s = C.emptyState();
  const a1 = room(s, 'A1', { elec: 'termasuk' });
  const a2 = room(s, 'A2', { elec: 'termasuk' });
  C.addRenovation(s, a2.id, { start: '2027-04-01', end: '2027-04-05', note: '' });
  tenant(s, a1, { start: '2027-04-01' });
  tenant(s, a2, { start: '2027-04-16' }, '2027-04-16');
  const o = C.occupancy(s, '2027-04');
  assert.deepEqual([o.occupied, o.available], [45, 55]);
  assert.equal(C.formatPercent(o.permille), '81,8%');
});

test('6. keluar tanggal 10, penyewa baru tanggal 10 boleh, tanggal 9 ditolak', () => {
  const s = C.emptyState();
  const r = room(s, 'A1', { elec: 'termasuk' });
  tenant(s, r, { moveOut: '2027-04-10' });
  assert.throws(() => tenant(s, r, { name: 'Dimas', start: '2027-04-09' }), /masih ditempati/);
  assert.ok(tenant(s, r, { name: 'Dimas', start: '2027-04-10' }));
});

test('7. bayar 1.000.000 untuk tagihan 800.000 menyisakan saldo 200.000 yang dipakai berikutnya', () => {
  const s = C.emptyState();
  const r = room(s, 'A1', { elec: 'termasuk' });
  const t = tenant(s, r);
  C.addPayment(s, { tenancyId: t.id, date: '2027-04-01', amount: 1000000 }, '2027-04-01');
  assert.equal(C.ledger(s, t.id, '2027-04-01').credit, 200000);
  C.ensureBills(s, '2027-05-01');
  const led = C.ledger(s, t.id, '2027-05-01');
  assert.equal(led.credit, 0);
  assert.deepEqual([led.rows[1].paid, led.rows[1].remaining, led.rows[1].status], [200000, 600000, 'dicicil']);
});

test('8. ditinggal tiga bulan: tepat tiga tagihan sewa yang hilang, sekali saja', () => {
  const s = C.emptyState();
  const r = room(s, 'A1', { elec: 'termasuk' });
  const t = tenant(s, r, { start: '2027-01-05' }, '2027-01-05');
  assert.equal(liveLines(s, t.id, 'sewa').length, 1);
  assert.equal(C.ensureBills(s, '2027-04-05'), 3);
  assert.equal(C.ensureBills(s, '2027-04-05'), 0);
  assert.deepEqual(liveLines(s, t.id, 'sewa').map((l) => l.periodStart), ['2027-01-05', '2027-02-05', '2027-03-05', '2027-04-05']);
});
