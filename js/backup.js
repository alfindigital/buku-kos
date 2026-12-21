// Membaca data dari penyimpanan atau berkas cadangan. Bentuk apa pun tidak dipercaya:
// hanya field yang dikenal yang disalin, dan setiap baris yang tidak sah dilaporkan.
import * as F from './format.js';
import * as C from './core.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const bad = () => { throw new Error('tidak sah'); };
const str = (max) => (v) => (typeof v === 'string' && v.length <= max ? v : bad());
const id = (v) => (typeof v === 'string' && /^[a-z]\d{1,12}$/.test(v) ? v : bad());
const idOr = (empty) => (v) => (v === empty ? v : id(v));
const int = (lo, hi) => (v) => (Number.isSafeInteger(v) && v >= lo && v <= hi ? v : bad());
const money = int(0, F.MAX_RUPIAH);
const signed = int(-F.MAX_RUPIAH, F.MAX_RUPIAH);
const meter = int(0, F.MAX_METER);
const price = int(0, F.MAX_RUPIAH);
const date = (v) => (F.isDate(v) ? v : bad());
const dateOrEmpty = (v) => (v === '' ? v : date(v));
const month = (v) => (F.isMonth(v) ? v : bad());
const oneOf = (...list) => (v) => (list.includes(v) ? v : bad());
const bool = (v) => (typeof v === 'boolean' ? v : bad());
const nullable = (check) => (v) => (v === null ? null : check(v));
const shape = (spec) => (v) => {
  if (!isObj(v)) bad();
  const out = {};
  for (const [key, check] of Object.entries(spec)) out[key] = check(v[key]);
  return out;
};
const list = (check, max = 50000) => (v) => (Array.isArray(v) && v.length <= max ? v.map(check) : bad());

const stamp = nullable((v) => {
  const out = shape({ date, reason: str(200) })(v);
  if (v.auto === true) out.auto = true;
  return out;
});
const replaced = nullable(shape({ oldFinal: meter, newStart: meter }));
const detail = nullable((v) => {
  if (isObj(v) && 'readingId' in v) return shape({ prev: meter, value: meter, usage: meter, price, fixed: money, replaced, readingId: id })(v);
  return shape({ tokenId: id })(v);
});

const RECORDS = {
  rooms: shape({
    id, seq: int(1, 1e12), code: str(20), type: str(60), rent: money, elec: oneOf(...Object.keys(C.ELEC_MODES)),
    water: oneOf(...Object.keys(C.WATER_MODES)), waterFlat: money, waterFrom: dateOrEmpty, since: date, archived: dateOrEmpty,
    renovations: list(shape({ id, seq: int(1, 1e12), start: date, end: date, note: str(200) }), 500),
  }),
  tenancies: shape({
    id, seq: int(1, 1e12), roomId: id, name: str(80), phone: str(30), rent: money, deposit: money, start: date, moveOut: dateOrEmpty,
    period: oneOf(...C.PERIODS), billFrom: date,
    depositLog: list(shape({ id, seq: int(1, 1e12), date, type: oneOf('kembali', 'potong'), amount: money, reason: str(200) }), 500),
    void: stamp,
  }),
  readings: shape({
    id, seq: int(1, 1e12), roomId: id, kind: oneOf('listrik', 'air'), date, value: meter, tenancyId: nullable(id), replaced,
    usage: meter, price, fixed: money, amount: money, prev: nullable(meter), billId: idOr(''), lineId: idOr(''), void: stamp,
  }),
  bills: shape({
    id, seq: int(1, 1e12), tenancyId: id, due: date,
    lines: list(shape({
      id, seq: int(1, 1e12), type: oneOf(...C.LINE_TYPES), amount: signed, periodStart: dateOrEmpty, periodEnd: dateOrEmpty,
      reason: str(200), detail, date, void: stamp,
    }), 500),
    void: stamp,
  }),
  payments: shape({ id, seq: int(1, 1e12), tenancyId: id, date, amount: int(1, F.MAX_RUPIAH), note: str(200), void: stamp }),
  tokens: shape({ id, seq: int(1, 1e12), roomId: id, tenancyId: nullable(id), date, amount: money, kwh: nullable(meter), paidBy: oneOf('pemilik', 'penyewa'), billed: bool, void: stamp }),
  mainMeter: shape({ month, rupiah: money, kwh: nullable(meter) }),
  complaints: shape({
    id, seq: int(1, 1e12), roomId: id, category: oneOf(...C.COMPLAINT_CATEGORIES), desc: str(1000), reported: date,
    status: oneOf(...Object.keys(C.COMPLAINT_STATUS)), cost: nullable(money), finished: dateOrEmpty,
  }),
};

const SETTINGS = { name: [str(80), ''], payInfo: [str(500), ''], kwhPrice: [price, 0], kwhFixed: [money, 0], waterPrice: [price, 0], waterFixed: [money, 0], lastBackup: [dateOrEmpty, ''] };

const NAMES = { rooms: 'kamar', tenancies: 'penyewa', readings: 'catatan meter', bills: 'tagihan', payments: 'pembayaran', tokens: 'token', mainMeter: 'meter induk', complaints: 'keluhan' };

// Mengembalikan { state, problems }. problems kosong berarti semua data terbaca utuh.
export function readState(raw) {
  const state = C.emptyState();
  const problems = [];
  if (!isObj(raw)) return { state, problems: ['Isi data tidak dikenali.'] };
  const settings = isObj(raw.settings) ? raw.settings : {};
  for (const [key, [check, dflt]] of Object.entries(SETTINGS)) {
    try { state.settings[key] = check(settings[key] ?? dflt); } catch { problems.push(`Pengaturan "${key}" tidak sah.`); }
  }
  const seen = new Set();
  let top = 0;
  const claim = (rec) => {
    if (!rec.id) return;
    if (seen.has(rec.id)) bad();
    seen.add(rec.id);
    top = Math.max(top, rec.seq, Number(rec.id.slice(1)));
  };
  const have = { rooms: new Set(), tenancies: new Set() };
  for (const [key, check] of Object.entries(RECORDS)) {
    if (!Array.isArray(raw[key])) { problems.push(`Bagian ${NAMES[key]} tidak ada.`); continue; }
    raw[key].forEach((item, i) => {
      try {
        const rec = check(item);
        if ('roomId' in rec && !have.rooms.has(rec.roomId)) bad();
        if (key === 'bills' && !have.tenancies.has(rec.tenancyId)) bad();
        if (key === 'payments' && !have.tenancies.has(rec.tenancyId)) bad();
        if ('tenancyId' in rec && rec.tenancyId !== null && !have.tenancies.has(rec.tenancyId)) bad();
        if (key === 'bills') {
          for (const l of rec.lines) {
            if (l.type !== 'penyesuaian' && l.amount < 0) bad();
            if ((l.type === 'listrik') && !l.detail?.readingId) bad();
          }
        }
        if (key === 'tenancies' && rec.moveOut && rec.moveOut <= rec.start) bad();
        if (key === 'rooms' && rec.renovations.some((x) => x.end < x.start)) bad();
        if (key === 'bills' && rec.lines.some((l) => l.type === 'sewa' && !(l.periodStart && l.periodEnd))) bad();
        claim(rec);
        for (const child of rec.lines || rec.renovations || rec.depositLog || []) claim(child);
        have[key]?.add(rec.id);
        state[key].push(rec);
      } catch {
        problems.push(`Data ${NAMES[key]} ke-${i + 1} tidak sah.`);
      }
    });
  }
  state.seq = Math.max(top, Number.isSafeInteger(raw.seq) && raw.seq > 0 ? raw.seq : 0);
  return { state, problems };
}

export function makeBackup(state, now = new Date()) {
  return JSON.stringify({ app: 'buku-kos', version: 1, exportedAt: now.toISOString(), data: state }, null, 2);
}

// Pemulihan bersifat semua atau tidak sama sekali: berkas yang sebagian rusak ditolak.
export function parseBackup(text) {
  let obj;
  try { obj = JSON.parse(text); } catch { throw new Error('Berkas ini bukan JSON yang valid.'); }
  if (!isObj(obj) || obj.app !== 'buku-kos' || !isObj(obj.data)) throw new Error('Berkas ini bukan cadangan Buku Kos.');
  if (obj.version !== 1) throw new Error('Versi cadangan ini belum dikenali.');
  const { state, problems } = readState(obj.data);
  if (problems.length) throw new Error(`Cadangan tidak dipulihkan karena ada ${problems.length} data rusak. ${problems[0]}`);
  return state;
}
