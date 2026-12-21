// Pembantu DOM. Semua teks masuk lewat textContent / text node, tidak pernah lewat HTML.
import * as F from './format.js';

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(9).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  if (tag === 'select' && attrs && attrs.value !== undefined) el.value = attrs.value;
  return el;
}

export const button = (label, onclick, cls = '') => h('button', { type: 'button', class: 'btn ' + cls, onclick }, label);
export const link = (label, href, cls = '') => h('a', { href, class: 'btn ' + cls }, label);
export const plate = (code) => h('span', { class: 'plate' }, code);
export const chip = (label, kind) => h('span', { class: `chip chip--${kind}` }, label);
export const hint = (...c) => h('p', { class: 'hint' }, ...c);
export const actions = (...c) => h('div', { class: 'actions' }, ...c);
export const pageHead = (title, ...extra) => h('div', { class: 'pagehead' }, h('h1', {}, title), ...extra);
export const section = (title, ...c) => h('section', { class: 'block' }, title ? h('h2', {}, title) : null, ...c);
export const empty = (title, text, ...act) => h('div', { class: 'empty' }, title ? h('h2', {}, title) : null, hint(text), act.length ? actions(...act) : null);
export const rows = (items) => h('ul', { class: 'list' }, items);

// Angka meter seperti di dial kWh: kotak gelap, desimal merah.
export function dial(value) {
  const [whole, frac] = F.formatHundredths(value).split(',');
  return h('span', { class: 'dial', role: 'img', 'aria-label': F.formatHundredths(value) },
    [...whole].map((c) => h('span', { class: c === '.' ? 'dial__sep' : 'dial__d' }, c)),
    frac ? [h('span', { class: 'dial__sep' }, ','), [...frac].map((c) => h('span', { class: 'dial__d dial__d--frac' }, c))] : null);
}

let toastTimer;
let saveFailed = () => false;
export const watchSaves = (fn) => { saveFailed = fn; };

export function toast(message) {
  // jangan bilang berhasil kalau penyimpanan gagal
  if (saveFailed() && /simpan|catat|tambah|perbarui|batal|hapus/i.test(message)) message = 'Belum tersimpan. Lihat peringatan di atas.';
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4500);
}

export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = h('textarea', { readonly: true, class: 'offscreen', value: text });
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

// ---------- formulir ----------

const PARSERS = {
  rupiah: [F.parseRupiah, 'harus angka rupiah, contoh 800.000.'],
  meter: [F.parseHundredths, 'harus angka, contoh 1.342,5.'],
  price: [F.parseHundredths, 'harus angka, contoh 1.700 atau 1.444,70.'],
};
const MODE = { rupiah: 'numeric', meter: 'decimal', price: 'decimal' };

let fieldNo = 0;

// spec: { name, label, type, value, options, hint, optional, show(values) }
export function field(spec) {
  const id = `f${(fieldNo += 1)}`;
  const { type = 'text' } = spec;
  let input;
  if (type === 'select') {
    input = h('select', { id, name: spec.name }, spec.options.map(([v, label]) => h('option', { value: v }, label)));
    if (spec.value !== undefined) input.value = String(spec.value);
  } else if (type === 'textarea') input = h('textarea', { id, name: spec.name, value: spec.value ?? '' });
  else if (type === 'checkbox') input = h('input', { id, name: spec.name, type, checked: Boolean(spec.value) });
  else {
    input = h('input', {
      id, name: spec.name, type: type === 'date' || type === 'tel' || type === 'month' ? type : 'text',
      inputmode: MODE[type], autocomplete: 'off', value: spec.value ?? '', placeholder: spec.placeholder, max: spec.max,
    });
  }
  if (type === 'rupiah') {
    const tidy = () => { const n = F.parseRupiah(input.value); if (n !== null) input.value = F.formatRupiah(n).slice(3); };
    tidy();
    input.addEventListener('blur', tidy);
  }
  const label = h('label', { for: id }, spec.label, spec.optional ? h('span', { class: 'opt' }, ' (opsional)') : null);
  const note = spec.hint ? h('p', { class: 'hint', id: id + 'h' }, spec.hint) : null;
  if (note) input.setAttribute('aria-describedby', id + 'h');
  const wrap = type === 'checkbox'
    ? h('div', { class: 'field field--check' }, input, label, note)
    : h('div', { class: 'field' }, label, input, note);
  return { wrap, input, spec };
}

function readField({ input, spec }, strict) {
  const { type = 'text', label } = spec;
  if (type === 'checkbox') return input.checked;
  const raw = input.value.trim();
  const parser = PARSERS[type];
  if (!parser) return raw;
  if (!raw) return null;
  const value = parser[0](raw);
  if (value === null && strict) throw new Error(`${label} ${parser[1]}`);
  return value;
}

export function readFields(fields, strict = true) {
  const out = {};
  for (const f of fields) out[f.spec.name] = f.wrap.hidden ? (f.spec.type === 'checkbox' ? false : null) : readField(f, strict);
  return out;
}

export function syncFields(fields) {
  const values = {};
  for (const f of fields) values[f.spec.name] = f.spec.type === 'checkbox' ? f.input.checked : f.input.value;
  for (const f of fields) if (f.spec.show) f.wrap.hidden = !f.spec.show(values);
}

// onSubmit(values) boleh melempar Error: pesannya tampil dan dialog tetap terbuka.
export function formDialog({ title, intro, fields = [], submit = 'Simpan', danger = false, onSubmit, preview }) {
  const dlg = document.getElementById('dlg');
  if (dlg.open) dlg.close();
  const built = fields.map(field);
  const msg = h('p', { class: 'field-msg', role: 'alert' });
  const out = preview ? h('div', { class: 'preview', 'aria-live': 'polite' }) : null;
  const update = () => {
    syncFields(built);
    if (preview) out.replaceChildren(...[preview(readFields(built, false))].flat().filter(Boolean));
  };
  const form = h('form', { novalidate: true },
    h('h2', {}, title),
    intro ? [intro].flat().map((t) => (typeof t === 'string' ? h('p', {}, t) : t)) : null,
    h('div', { class: 'stack' }, built.map((f) => f.wrap), out, msg),
    actions(button('Batal', () => dlg.close()), h('button', { type: 'submit', class: 'btn ' + (danger ? 'btn--danger' : 'btn--primary') }, submit)));
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      const next = onSubmit(readFields(built));
      if (next === false) return;
      dlg.close();
      if (typeof next === 'function') next(); // dialog lanjutan, dibuka setelah yang ini tertutup
    } catch (err) {
      msg.textContent = err.message;
    }
  });
  dlg.replaceChildren(form);
  update();
  dlg.showModal();
  (built[0]?.input || form.querySelector('[type=submit]')).focus();
}

export function confirmDialog(title, text, submit, onYes, danger = false) {
  formDialog({ title, intro: text, submit, danger, onSubmit: () => { onYes(); } });
}
