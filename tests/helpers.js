import * as C from '../js/core.js';

export function room(s, code = 'A1', extra = {}) {
  return C.addRoom(s, { code, type: '', rent: 800000, elec: 'meter', water: 'tidak', waterFlat: 0, since: '2026-01-01', ...extra });
}

export function tenant(s, r, extra = {}, today = '2027-04-01') {
  return C.addTenancy(s, { roomId: r.id, name: 'Rani', phone: '0812-0000-0001', start: today, rent: 800000, period: 1, deposit: 0, elecStart: 125000, waterStart: 0, ...extra }, today);
}

export const liveLines = (s, tenancyId, type) => s.bills
  .filter((b) => b.tenancyId === tenancyId)
  .flatMap((b) => C.liveLines(b))
  .filter((l) => !type || l.type === type);
