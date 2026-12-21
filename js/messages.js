// Pesan WhatsApp dan ekspor CSV.
import * as F from './format.js';
import * as C from './core.js';

const greeting = (name) => `Halo ${name},`;
const signature = (s) => (s.settings.name ? `\n\n${s.settings.name}` : '');

export function billLines(bill) {
  const out = [];
  for (const l of C.liveLines(bill)) {
    out.push(`- ${C.lineLabel(l)}: ${F.formatRupiah(l.amount)}`);
    if (l.detail?.readingId) out.push(`  ${C.formula(l.type, l.detail)}`);
  }
  return out;
}

export function billMessage(s, tenancyId, today) {
  const t = C.tenancyById(s, tenancyId);
  const room = C.roomById(s, t.roomId);
  const led = C.ledger(s, tenancyId, today);
  const out = [greeting(t.name)];
  if (!led.open.length) {
    out.push(`tagihan kamar ${room.code} sudah lunas. Terima kasih.`);
    if (led.credit) out.push(`Saldo lebihmu ${F.formatRupiah(led.credit)}, dipakai untuk tagihan berikutnya.`);
    return out.join('\n') + signature(s);
  }
  out.push(`ini tagihan kamar ${room.code}.`);
  for (const r of led.open) {
    out.push('', `Jatuh tempo ${F.formatDate(r.bill.due)}${r.status === 'lewat' ? ' (sudah lewat)' : ''}`);
    out.push(...billLines(r.bill));
    out.push(`Total: ${F.formatRupiah(r.total)}`);
    if (r.paid) out.push(`Sudah dibayar: ${F.formatRupiah(r.paid)}`, `Sisa: ${F.formatRupiah(r.remaining)}`);
  }
  out.push('', `Yang perlu dibayar: ${F.formatRupiah(led.remaining)}`);
  if (s.settings.payInfo) out.push('', 'Pembayaran ke:', s.settings.payInfo);
  out.push('', 'Terima kasih.');
  return out.join('\n') + signature(s);
}

export function complaintReply(s, complaintId, today) {
  const c = s.complaints.find((x) => x.id === complaintId);
  const room = C.roomById(s, c.roomId);
  const t = C.complaintTenant(s, c, today);
  const head = `Halo${t ? ' ' + t.name : ''},\nsoal keluhan ${c.category.toLowerCase()} di kamar ${room.code} (${F.formatDate(c.reported)}): "${c.desc}"`;
  const body = {
    baru: 'Sudah aku terima. Nanti aku kabari kapan dikerjakan.',
    dikerjakan: 'Sedang dikerjakan.',
    selesai: `Sudah selesai diperbaiki${c.finished ? ' tanggal ' + F.formatDate(c.finished) : ''}. Kalau masih bermasalah, kabari aku ya.`,
  }[c.status];
  return `${head}\n\n${body}${signature(s)}`;
}

const tenantCells = (s, id) => {
  const t = C.tenancyById(s, id);
  return [C.roomById(s, t.roomId).code, t.name];
};

export function billsCsv(s, today) {
  const rows = [['Kamar', 'Penyewa', 'Jatuh tempo', 'Rincian', 'Nominal', 'Keterangan', 'Total tagihan', 'Sudah dibayar', 'Sisa', 'Status']];
  const status = new Map();
  for (const t of s.tenancies) for (const r of C.ledger(s, t.id, today).rows) status.set(r.bill.id, r);
  for (const b of s.bills) {
    const r = status.get(b.id);
    for (const l of b.lines) {
      const gone = l.void || b.void;
      rows.push([
        ...tenantCells(s, b.tenancyId), b.due, C.lineLabel(l), l.amount,
        gone ? `Dibatalkan: ${gone.reason}` : l.detail?.readingId ? C.formula(l.type, l.detail) : '',
        ...(gone || !r ? ['', '', '', 'Batal'] : [r.total, r.paid, r.remaining, C.BILL_STATUS[r.status]]),
      ]);
    }
  }
  return F.toCsv(rows);
}

export function paymentsCsv(s) {
  const rows = [['Tanggal', 'Kamar', 'Penyewa', 'Nominal', 'Catatan', 'Status']];
  for (const p of [...s.payments].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    rows.push([p.date, ...tenantCells(s, p.tenancyId), p.amount, p.note, p.void ? `Dibatalkan: ${p.void.reason}` : 'Berlaku']);
  }
  return F.toCsv(rows);
}
