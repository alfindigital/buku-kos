// Data di localStorage. Data asli dan data contoh disimpan di kunci terpisah, tidak pernah dicampur.
import * as C from './core.js';
import * as F from './format.js';
import { readState } from './backup.js';
import { sampleState } from './sample.js';

export const KEY = 'bukukos:v1';
const SAMPLE_KEY = 'bukukos:contoh';
const MODE_KEY = 'bukukos:mode';
export const BEFORE_RESTORE_KEY = 'bukukos:v1:sebelum-pulihkan';
export const DAMAGED_PREFIX = 'bukukos:rusak:';

export const store = {
  state: C.emptyState(),
  sample: false,
  unsaved: false, // perubahan ada di layar tapi belum tersimpan
  locked: false, // data lama rusak dan tidak bisa disisihkan: jangan menimpanya
  warning: '',
};

const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const remove = (k) => { try { localStorage.removeItem(k); } catch { /* abaikan */ } };
const currentKey = () => (store.sample ? SAMPLE_KEY : KEY);

export function load() {
  store.sample = get(MODE_KEY) === 'contoh' && get(SAMPLE_KEY) !== null;
  store.locked = false;
  store.warning = '';
  store.unsaved = false;
  let raw = null;
  try {
    raw = localStorage.getItem(currentKey());
  } catch {
    store.warning = 'Browser memblokir penyimpanan. Datamu tidak akan tersimpan.';
  }
  if (raw === null) { store.state = C.emptyState(); return; }
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch { /* ditangani di bawah */ }
  const { state, problems } = readState(parsed);
  store.state = state;
  if (!problems.length) return;
  const copyKey = DAMAGED_PREFIX + F.todayISO();
  const kept = get(copyKey) === raw || (get(copyKey) === null ? set(copyKey, raw) : set(`${copyKey}:${Date.now()}`, raw));
  store.locked = !kept;
  store.warning = kept
    ? `Sebagian data tersimpan tidak terbaca (${problems.length} masalah). Salinan aslinya disisihkan, bisa diunduh di menu Data.`
    : 'Data tersimpan rusak dan penyimpanan penuh, jadi tidak ditimpa. Unduh data aslinya di menu Data sebelum mengubah apa pun.';
}

export function save() {
  const ok = !store.locked && set(currentKey(), JSON.stringify(store.state));
  store.unsaved = !ok;
  return ok;
}

// Jalankan operasi core pada salinan, lalu simpan. Error dari operasi membuat data tidak berubah.
export function mutate(fn) {
  const { state, result } = C.apply(store.state, fn);
  store.state = state;
  save();
  return result;
}

export function refreshBills() {
  const { state, result } = C.apply(store.state, (s) => C.ensureBills(s, F.todayISO()));
  if (result) { store.state = state; save(); }
}

export function startSample() {
  if (!set(SAMPLE_KEY, JSON.stringify(sampleState(F.todayISO()))) || !set(MODE_KEY, 'contoh')) return false;
  load();
  return true;
}

export function endSample() {
  remove(SAMPLE_KEY);
  remove(MODE_KEY);
  load();
}

// Pemulihan hanya untuk data asli. Data sekarang disalin dulu.
export function replaceAll(next) {
  if (store.sample) endSample();
  const old = get(KEY);
  // data rusak yang tidak bisa disalin tidak boleh ditimpa
  if (old !== null && !set(BEFORE_RESTORE_KEY, old) && store.locked) return false;
  store.state = next;
  store.locked = false;
  store.warning = '';
  return save();
}

export function wipe() {
  remove(KEY);
  remove(BEFORE_RESTORE_KEY);
  for (const k of damagedKeys()) remove(k);
  endSample();
}

export function damagedKeys() {
  try { return Object.keys(localStorage).filter((k) => k.startsWith(DAMAGED_PREFIX)); } catch { return []; }
}

export const readRaw = get;

export const theme = {
  get: () => get('bukukos:tema') || '',
  set(value) {
    if (value) set('bukukos:tema', value); else remove('bukukos:tema');
    this.apply();
  },
  apply() {
    const v = this.get();
    if (v === 'terang' || v === 'gelap') document.documentElement.dataset.theme = v;
    else delete document.documentElement.dataset.theme;
  },
};
