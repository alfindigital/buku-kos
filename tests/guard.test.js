// Aturan keras proyek, diperiksa otomatis: tanpa innerHTML, tanpa em dash, tanpa permintaan keluar, CSP ketat.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const list = (dir) => readdirSync(new URL(dir + '/', root)).map((f) => `${dir}/${f}`);
const js = list('js');
const all = [...js, ...list('css'), ...list('tests'), ...list('tools'), 'index.html', 'sw.js', 'manifest.webmanifest', '_headers', 'README.md', 'package.json'];

test('tidak ada innerHTML, eval, atau penulisan HTML mentah', () => {
  for (const f of js) assert.doesNotMatch(read(f), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/, f);
});

test('tidak ada em dash di berkas mana pun', () => {
  for (const f of all) assert.ok(!read(f).includes('\u2014'), f);
});

test('tidak ada permintaan keluar: satu-satunya alamat luar adalah wa.me', () => {
  for (const f of [...js, ...list('css'), 'index.html', 'manifest.webmanifest']) {
    const urls = (read(f).match(/https?:\/\/[^\s'"`)]+/g) || []).filter((u) => !u.startsWith('https://wa.me/'));
    assert.deepEqual(urls, [], f);
    assert.doesNotMatch(read(f), /XMLHttpRequest|sendBeacon|WebSocket|EventSource|\bfetch\(|@import/, f);
  }
});

test('CSP ketat di halaman dan header', () => {
  for (const f of ['index.html', '_headers']) {
    const s = read(f);
    for (const part of ["default-src 'none'", "script-src 'self'", "style-src 'self'", "base-uri 'none'", "form-action 'none'"]) assert.ok(s.includes(part), `${f}: ${part}`);
    assert.doesNotMatch(s, /unsafe-inline|unsafe-eval/);
  }
  assert.doesNotMatch(read('index.html'), /<script(?![^>]*src=)|\son\w+=|\sstyle=/);
});

test('service worker menyimpan semua berkas aplikasi', () => {
  const sw = read('sw.js');
  for (const f of [...js, 'css/style.css', 'index.html', 'manifest.webmanifest']) assert.ok(sw.includes(`'${f}'`), f);
});
