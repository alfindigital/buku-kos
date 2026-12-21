// Hari catat meter: semua kamar bermeter dalam satu layar, simpan sekali. Plus cek meter induk.
import * as C from './core.js';
import * as F from './format.js';
import { h, button, link, plate, hint, actions, pageHead, section, empty, rows, dial, field, readFields, syncFields, toast } from './ui.js';
import { store, mutate } from './store.js';
import { render } from './app.js';
import { priceText } from './view-money.js';

const today = () => F.todayISO();
const money = F.formatRupiah;
let lastSaved = [];
let checkMonth = '';

function meterForm(st, list) {
  const now = today();
  const kinds = [...new Set(list.map((x) => x.kind))];
  const set = st.settings;
  const common = [field({ name: 'date', label: 'Tanggal catat', type: 'date', value: now, max: now })];
  for (const kind of kinds) {
    const el = kind === 'listrik';
    common.push(
      field({ name: kind + 'Price', label: `Harga ${kind} per ${C.UNIT[kind]} (Rp)`, type: 'price', value: priceText(el ? set.kwhPrice : set.waterPrice), hint: 'Ketik tarifmu sendiri. Harga terakhir diingat.' }),
      field({ name: kind + 'Fixed', label: `Biaya tetap ${kind} per kamar (Rp)`, type: 'rupiah', optional: true, value: (el ? set.kwhFixed : set.waterFixed) || '' }));
  }
  const entries = list.map(({ room, kind }) => {
    const prev = C.lastReading(st, room.id, kind);
    const tenancy = C.tenancyOn(st, room.id, now);
    const fields = [
      field({ name: 'value', label: `Angka ${kind} sekarang, kamar ${room.code}`, type: 'meter' }),
      field({ name: 'swap', label: 'Meter diganti', type: 'checkbox' }),
      field({ name: 'oldFinal', label: 'Angka terakhir meter lama', type: 'meter', show: (v) => v.swap }),
      field({ name: 'newStart', label: 'Angka awal meter baru', type: 'meter', show: (v) => v.swap }),
    ];
    const result = h('p', { class: 'result', 'aria-live': 'polite' });
    const el = h('li', { class: 'meter' },
      h('div', { class: 'item__row' },
        h('span', {}, plate(room.code), ' ', h('strong', {}, tenancy ? tenancy.name : 'Kosong'), ` (${kind})`),
        prev ? h('span', { class: 'meter__prev' }, `${F.formatDate(prev.date)} `, dial(prev.value)) : h('span', { class: 'meter__prev' }, 'Belum ada catatan')),
      prev && prev.prev !== null && prev.date.startsWith(now.slice(0, 7)) ? hint('Bulan ini sudah dicatat. Isi lagi hanya kalau memang mau menambah catatan.') : null,
      fields.map((f) => f.wrap), result);
    return { room, kind, fields, result, el };
  });

  const inputOf = (entry, c) => {
    const v = readFields(entry.fields);
    if (v.value === null) {
      if (entry.fields[0].input.value.trim()) throw new Error('Angka meter tidak terbaca.');
      return null;
    }
    return {
      roomId: entry.room.id, kind: entry.kind, date: c.date, value: v.value,
      price: c[entry.kind + 'Price'] ?? 0, fixed: c[entry.kind + 'Fixed'] ?? 0,
      replaced: v.swap ? { oldFinal: v.oldFinal, newStart: v.newStart } : null,
    };
  };

  const describe = (p) => {
    if (p.charged) {
      return p.amount
        ? [C.formula(p.kind, p), h('strong', { class: 'result__sum' }, money(p.amount))]
        : ['Tidak ada pemakaian, tidak ada tagihan.'];
    }
    return [p.tenancyId ? 'Dicatat sebagai angka awal penyewa ini, belum ditagih.' : 'Kamar kosong: dicatat saja, tidak ditagih.'];
  };

  const save = button('Simpan catatan', () => {
    try {
      const c = readFields(common);
      const inputs = [];
      for (const entry of entries) {
        let input;
        try {
          input = inputOf(entry, c);
          if (input) C.previewReading(store.state, input, today());
        } catch (err) { throw new Error(`Kamar ${entry.room.code} (${entry.kind}): ${err.message}`); }
        if (input) inputs.push(input);
      }
      if (!inputs.length) throw new Error('Belum ada angka yang diisi.');
      lastSaved = mutate((s) => inputs.map((i) => C.recordReading(s, i, today())));
      render();
      toast(`${lastSaved.length} catatan meter tersimpan.`);
    } catch (err) {
      message.textContent = err.message;
    }
  }, 'btn--primary btn--wide');
  const message = h('p', { class: 'field-msg', role: 'alert' });

  const update = () => {
    message.textContent = '';
    const c = readFields(common, false);
    let count = 0;
    let total = 0;
    for (const entry of entries) {
      syncFields(entry.fields);
      entry.result.classList.remove('result--bad');
      try {
        const input = inputOf(entry, c);
        if (!input) { entry.result.replaceChildren(); continue; }
        const p = C.previewReading(store.state, input, today());
        entry.result.replaceChildren(...describe(p));
        count += 1;
        total += p.amount;
      } catch (err) {
        entry.result.classList.add('result--bad');
        entry.result.replaceChildren(err.message);
      }
    }
    save.textContent = count ? `Simpan ${count} catatan (${money(total)})` : 'Simpan catatan';
  };

  const form = h('form', { novalidate: true, onsubmit: (e) => { e.preventDefault(); save.click(); } },
    h('div', { class: 'card grid' }, common.map((f) => f.wrap)),
    h('ul', { class: 'meters' }, entries.map((e) => e.el)),
    message, save,
    h('button', { type: 'submit', class: 'offscreen', tabindex: '-1', 'aria-hidden': 'true' }, 'Simpan'));
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  update();
  return form;
}

function savedSummary(st) {
  const saved = lastSaved.filter((p) => st.readings.some((r) => r.id === p.id && r.roomId === p.roomId && r.date === p.date && r.value === p.value && !r.void));
  if (!saved.length) return null;
  return section('Barusan disimpan', rows(saved.map((p) => {
    const room = C.roomById(st, p.roomId);
    return h('li', { class: 'item' },
      h('div', { class: 'item__row' }, h('span', {}, plate(room.code), ` ${p.kind}`), h('strong', {}, p.charged ? money(p.amount) : 'tidak ditagih')),
      p.charged && p.amount ? actions(link('Lihat tagihan dan kirim', `#/penyewa/${p.tenancyId}`, 'btn--small')) : null);
  })));
}

function mainMeter(st) {
  if (!checkMonth) checkMonth = today().slice(0, 7);
  const c = C.mainMeterCheck(st, checkMonth);
  let box;
  const redraw = () => box.replaceWith(mainMeter(store.state));
  const month = field({ name: 'month', label: 'Bulan', type: 'month', value: checkMonth });
  month.input.addEventListener('change', () => { if (F.isMonth(month.input.value)) { checkMonth = month.input.value; redraw(); } });
  const rupiah = field({ name: 'rupiah', label: 'Total tagihan PLN bulan itu (Rp)', type: 'rupiah', value: c.main?.rupiah ?? '' });
  const kwh = field({ name: 'kwh', label: 'kWh di tagihan PLN', type: 'meter', optional: true, value: c.main && c.main.kwh !== null ? F.formatHundredths(c.main.kwh) : '' });
  const message = h('p', { class: 'field-msg', role: 'alert' });
  const form = h('form', {
    novalidate: true, class: 'card grid',
    onsubmit: (e) => {
      e.preventDefault();
      try {
        const v = readFields([rupiah, kwh]);
        mutate((s) => C.setMainMeter(s, { month: checkMonth, rupiah: v.rupiah ?? 0, kwh: v.kwh }));
        redraw();
        toast('Meter induk disimpan.');
      } catch (err) { message.textContent = err.message; }
    },
  }, month.wrap, rupiah.wrap, kwh.wrap, message, h('button', { type: 'submit', class: 'btn' }, 'Simpan dan bandingkan'));
  box = section('Cek meter induk',
    form,
    h('dl', { class: 'totals' },
      h('div', {}, h('dt', {}, `Listrik ditagih ke kamar, ${F.formatMonth(checkMonth)}`), h('dd', {}, `${money(c.billed)} (${F.formatHundredths(c.usage)} kWh)`)),
      c.main ? h('div', {}, h('dt', {}, 'Tagihan PLN'), h('dd', {}, money(c.main.rupiah) + (c.main.kwh === null ? '' : ` (${F.formatHundredths(c.main.kwh)} kWh)`))) : null,
      c.main ? h('div', { class: 'totals__rest' }, h('dt', {}, 'Selisih (PLN dikurangi ditagih)'), h('dd', {}, money(c.diff) + (c.diffKwh === null ? '' : ` (${F.formatHundredths(c.diffKwh)} kWh)`))) : null),
    hint('Selisih bisa berasal dari pemakaian bersama seperti pompa air dan lampu lorong, biaya beban, atau tanggal catat yang berbeda dengan PLN. Yang dihitung: baris listrik yang dicatat di bulan itu.'));
  return box;
}

export function viewMeter() {
  const st = store.state;
  const list = C.activeRooms(st).flatMap((room) => C.needsMeter(room).map((kind) => ({ room, kind })));
  return [
    pageHead('Catat meter'),
    savedSummary(st),
    list.length
      ? meterForm(st, list)
      : empty('Belum ada kamar bermeter', 'Atur listrik atau air sebuah kamar ke "Meteran" supaya muncul di sini.', link('Ke daftar kamar', '#/kamar', 'btn--primary')),
    mainMeter(st),
  ];
}
