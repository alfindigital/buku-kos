// Angka, tanggal, telepon, dan CSV. Murni, tanpa DOM.
// Uang: bilangan bulat rupiah. Meter: perseratus kWh atau m3. Harga satuan: perseratus rupiah (sen).

export const MAX_RUPIAH = 999999999999; // hampir 1 triliun
export const MAX_METER = 999999999; // 9.999.999,99
export const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

const GROUPED = /^\d{1,3}(\.\d{3})+$/;

// "800.000", "Rp 800.000", "800000", "800.000,00" -> 800000. Selain itu -> null.
export function parseRupiah(str) {
  let s = String(str ?? '').trim().replace(/^rp\.?\s*/i, '').replace(/,(00?|-)$/, '');
  if (GROUPED.test(s)) s = s.replace(/\./g, '');
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n <= MAX_RUPIAH ? n : null;
}

// Angka dengan paling banyak 2 desimal, hasilnya dikali 100.
// "1.342,5" -> 134250, "1.250" -> 125000 (titik ribuan), "92.5" -> 9250 (titik desimal). Tidak jelas -> null.
export function parseHundredths(str) {
  const s = String(str ?? '').trim().replace(/^rp\.?\s*/i, '');
  let whole;
  let frac = '';
  let m;
  if ((m = s.match(/^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/))) [, whole, frac = ''] = m;
  else if ((m = s.match(/^(\d+)\.(\d{1,2})$/))) [, whole, frac] = m;
  else return null;
  const n = Number(whole.replace(/\./g, '')) * 100 + Number((frac + '00').slice(0, 2));
  return n <= MAX_METER ? n : null;
}

const group = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function formatRupiah(n) {
  const v = Math.round(Number(n) || 0);
  return (v < 0 ? '-Rp ' : 'Rp ') + group(Math.abs(v));
}

export function formatHundredths(n) {
  const v = Math.abs(Math.round(Number(n) || 0));
  const frac = String(v % 100).padStart(2, '0').replace(/0+$/, '');
  return (n < 0 ? '-' : '') + group(Math.floor(v / 100)) + (frac ? ',' + frac : '');
}

// Harga satuan (sen) -> "Rp 1.700" atau "Rp 1.444,70"
export function formatPrice(sen) {
  const frac = sen % 100;
  return 'Rp ' + group(Math.floor(sen / 100)) + (frac ? ',' + String(frac).padStart(2, '0') : '');
}

// pemakaian (perseratus) x harga (sen), dibulatkan ke rupiah penuh, setengah ke atas.
export function usageCost(usage, priceSen) {
  return Number((BigInt(usage) * BigInt(priceSen) + 5000n) / 10000n);
}

// ---------- tanggal: string YYYY-MM-DD, dihitung di UTC supaya zona waktu tidak menggeser ----------

export function todayISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s) || s < '1990' || s > '2101') return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const isMonth = (s) => typeof s === 'string' && isDate(s + '-01');

export function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

export function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

// Selalu dihitung dari tanggal awal, jadi 31 Jan -> 28 Feb -> 31 Mar, tidak melorot.
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const month = `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
  return `${month}-${String(Math.min(d, daysInMonth(month))).padStart(2, '0')}`;
}

export function formatDate(iso) {
  if (!isDate(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${BULAN[m - 1]} ${y}`;
}

export function formatMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return `${BULAN_PANJANG[m - 1]} ${y}`;
}

// ---------- telepon dan WhatsApp ----------

// "0812-0000-0001" / "+62 812..." / "812..." -> "62812...". Tidak masuk akal -> "".
export function normalizeWaNumber(phone) {
  const s = String(phone ?? '').replace(/[\s\-.()]/g, '');
  if (!/^\+?\d+$/.test(s)) return '';
  let d = s.replace(/^\+/, '');
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8')) d = '62' + d;
  if (d.startsWith('620')) d = '62' + d.slice(3);
  return d.length >= 9 && d.length <= 15 ? d : '';
}

export const waLink = (phone, text) => `https://wa.me/${normalizeWaNumber(phone)}?text=${encodeURIComponent(text)}`;

// ---------- CSV ----------

// Cegah sel dijalankan sebagai rumus di Excel atau Sheets. Angka negatif biasa dibiarkan.
export function safeCell(v) {
  const s = String(v ?? '');
  if (!/^\s*[=+\-@]|^[\t\r\n]/.test(s)) return s;
  if (/^-(Rp ?)?\d+([.,]\d+)*$/i.test(s)) return s;
  return "'" + s;
}

export function csvEscape(v) {
  const s = safeCell(v);
  return /[",;\r\n\t]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export const toCsv = (rows) => '\uFEFF' + rows.map((r) => r.map(csvEscape).join(',')).join('\r\n') + '\r\n';
