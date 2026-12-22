// Aturan keras proyek, diperiksa otomatis: tanpa innerHTML, tanpa em dash, tanpa permintaan keluar, CSP ketat.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const list = (dir) => readdirSync(new URL(dir + '/', root)).map((f) => `${dir}/${f}`);
const js = list('js');
const src = readdirSync(new URL('src/', root), { recursive: true }).filter((f) => /\.\w+$/.test(f)).map((f) => `src/${f.replaceAll('\\', '/')}`);
// Halaman jadi. Alamat situs sendiri dan schema.org di dalamnya cuma keterangan, bukan permintaan keluar.
const HALAMAN = 'dist/index.html';
const tanpaAlamatSendiri = (f) => read(f).replaceAll(/https:\/\/buku-kos\.pages\.dev|https:\/\/schema\.org/g, '');
const all = [...js, ...src, 'astro.config.mjs', HALAMAN, ...list('css'), ...list('tests'), ...list('tools'), 'sw.js', 'manifest.webmanifest', '_headers', 'README.md', 'package.json'];

test('tidak ada innerHTML, eval, atau penulisan HTML mentah', () => {
  for (const f of js) assert.doesNotMatch(read(f), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/, f);
});

test('tidak ada em dash di berkas mana pun', () => {
  for (const f of all) assert.ok(!read(f).includes('\u2014'), f);
});

test('tidak ada permintaan keluar: satu-satunya alamat luar adalah wa.me', () => {
  for (const f of [...js, ...list('css'), HALAMAN, 'manifest.webmanifest']) {
    const urls = (tanpaAlamatSendiri(f).match(/https?:\/\/[^\s'"`)]+/g) || []).filter((u) => !u.startsWith('https://wa.me/'));
    assert.deepEqual(urls, [], f);
    assert.doesNotMatch(read(f), /XMLHttpRequest|sendBeacon|WebSocket|EventSource|\bfetch\(|@import/, f);
  }
});

test('CSP ketat di halaman dan header', () => {
  for (const f of [HALAMAN, '_headers']) {
    const s = read(f);
    for (const part of ["default-src 'none'", "script-src 'self'", "style-src 'self'", "base-uri 'none'", "form-action 'none'"]) assert.ok(s.includes(part), `${f}: ${part}`);
    assert.doesNotMatch(s, /unsafe-inline|unsafe-eval/);
  }
  assert.doesNotMatch(read(HALAMAN), /<script(?![^>]*(?:src=|ld\+json))|\son\w+=|\sstyle=/);
});

test('service worker menyimpan semua berkas aplikasi', () => {
  const sw = read('sw.js');
  for (const f of [...js, 'css/style.css', 'manifest.webmanifest']) assert.ok(sw.includes(`'/${f}'`), f);
});
