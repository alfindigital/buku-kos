// Data contoh (fiktif), dibuat lewat aturan yang sama dengan data asli. Tanggal relatif ke hari ini.
import * as F from './format.js';
import * as C from './core.js';

export function sampleState(today) {
  const s = C.emptyState();
  Object.assign(s.settings, { name: 'Kos Contoh', payInfo: 'Bank Contoh 000-000-0000 a.n. Pemilik Contoh' });
  const since = F.addMonths(today, -8);
  const room = (code, type, rent, elec, water = 'tidak', waterFlat = 0) => C.addRoom(s, { code, type, rent, elec, water, waterFlat, since });
  const a1 = room('A1', 'Kamar mandi dalam', 800000, 'meter');
  const a2 = room('A2', 'Kamar mandi dalam', 750000, 'meter', 'flat', 30000);
  const b1 = room('B1', 'Kamar mandi luar', 550000, 'token');
  room('B2', 'Kamar mandi luar', 550000, 'termasuk');

  const lastMonth = F.addDays(today, -32);
  const tenant = (r, name, n, back, extra = {}) => C.addTenancy(s, {
    roomId: r.id, name, phone: `0812-0000-000${n}`, start: F.addDays(today, -back), rent: r.rent, period: 1, deposit: 0, ...extra,
  }, today);
  const p1 = tenant(a1, 'Rani (contoh)', 1, 33, { deposit: 500000, elecStart: 125000, meterDate: lastMonth });
  const p2 = tenant(a2, 'Dimas (contoh)', 2, 68, { elecStart: 40000, meterDate: lastMonth });
  const p3 = tenant(b1, 'Sari (contoh)', 3, 20, { moveOut: F.addDays(today, 12) });

  // Harga di bawah hanya contoh, bukan tarif PLN.
  C.recordReading(s, { roomId: a1.id, kind: 'listrik', date: F.addDays(today, -1), value: 134250, price: 170000, fixed: 0 }, today);
  C.addPayment(s, { tenancyId: p1.id, date: F.addDays(today, -30), amount: 800000, note: 'Transfer' }, today);
  C.addPayment(s, { tenancyId: p1.id, date: today, amount: 500000, note: 'Tunai' }, today);
  C.addPayment(s, { tenancyId: p2.id, date: F.addDays(today, -60), amount: 780000, note: '' }, today);
  C.addPayment(s, { tenancyId: p3.id, date: F.addDays(today, -19), amount: 550000, note: '' }, today);
  C.addToken(s, { roomId: b1.id, date: F.addDays(today, -6), amount: 50000, kwh: null, paidBy: 'pemilik', billIt: true }, today);
  C.saveComplaint(s, null, { roomId: a2.id, category: 'Atap atau bocor', desc: 'Plafon dekat jendela rembes kalau hujan deras.', reported: F.addDays(today, -3), status: 'baru', cost: null, finished: '' });
  return s;
}
