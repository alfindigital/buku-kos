// Kerangka aplikasi: rute, spanduk status, mulai.
import * as F from './format.js';
import { h, button, empty, link, toast, watchSaves, download } from './ui.js';
import * as S from './store.js';
import * as rooms from './view-rooms.js';
import * as meter from './view-meter.js';
import * as money from './view-money.js';
import * as other from './view-other.js';

const main = document.getElementById('main');
const banners = document.getElementById('banners');
let currentHash = null;

const ROUTES = {
  '': [other.viewHome, ''],
  kamar: [rooms.viewRooms, 'kamar'],
  penyewa: [money.viewTenant, 'tagihan'],
  meteran: [meter.viewMeter, 'meteran'],
  tagihan: [money.viewBilling, 'tagihan'],
  cetak: [money.viewPrint, 'tagihan'],
  hunian: [other.viewOccupancy, 'hunian'],
  keluhan: [other.viewComplaints, 'keluhan'],
  data: [other.viewData, 'data'],
};

export function render() {
  S.refreshBills();
  const [name, ...args] = location.hash.replace(/^#\/?/, '').split('/');
  const [view, tab] = ROUTES[name] || [null, ''];
  for (const a of document.querySelectorAll('[data-tab]')) {
    if (a.dataset.tab === tab && view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  const moved = currentHash !== location.hash;
  currentHash = location.hash;
  const y = window.scrollY;
  let content;
  try {
    content = view ? view(...args) : empty('Halaman tidak ada', 'Alamat ini tidak dikenal.', link('Ke beranda', '#/', 'btn--primary'));
  } catch (err) {
    content = empty('Tidak ditemukan', err.message, link('Ke beranda', '#/', 'btn--primary'));
  }
  main.replaceChildren(...[content].flat(9).filter(Boolean));
  renderBanners();
  document.getElementById('terang').hidden = name !== '' || S.store.state.rooms.length > 0;
  window.scrollTo(0, moved ? 0 : y);
  if (moved) main.focus({ preventScroll: true });
}

function renderBanners() {
  const list = [];
  const backupNow = () => download(`buku-kos-cadangan-${F.todayISO()}.json`, other.backupText(), 'application/json');
  if (S.store.sample) {
    list.push(h('div', { class: 'banner' }, h('span', {}, 'Ini data contoh, semuanya fiktif. Data aslimu tidak tersentuh.'),
      button('Hapus data contoh', () => { S.endSample(); location.hash = '#/'; render(); toast('Data contoh dihapus.'); }, 'btn--small')));
  }
  if (S.store.unsaved) {
    list.push(h('div', { class: 'banner banner--bad', role: 'alert' },
      h('span', {}, 'Perubahan terakhir BELUM tersimpan. Penyimpanan browser penuh atau diblokir. Unduh cadangan sekarang sebelum menutup halaman.'),
      button('Unduh cadangan', backupNow, 'btn--small')));
  }
  if (S.store.warning) list.push(h('div', { class: 'banner banner--bad', role: 'alert' }, h('span', {}, S.store.warning), link('Buka menu Data', '#/data', 'btn--small')));
  banners.replaceChildren(...list);
}

document.getElementById('skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
watchSaves(() => S.store.unsaved);
S.theme.apply();
S.load();
window.addEventListener('hashchange', () => { const d = document.getElementById('dlg'); if (d.open) d.close(); render(); });
window.addEventListener('storage', (e) => {
  if (e.key && !e.key.startsWith('bukukos:')) return;
  if (S.store.unsaved || document.getElementById('dlg').open) return;
  S.theme.apply();
  S.load();
  render();
});
window.addEventListener('beforeunload', (e) => { if (S.store.unsaved) e.preventDefault(); });
document.addEventListener('visibilitychange', () => {
  // Tanggal bisa sudah berganti sejak halaman dibuka. Halaman meteran tidak digambar ulang supaya ketikan tidak hilang.
  if (!document.hidden && !document.getElementById('dlg').open && !location.hash.startsWith('#/meteran')) render();
});
render();
try { navigator.storage?.persist?.(); } catch { /* abaikan */ }
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* mode offline itu bonus */ });
}
