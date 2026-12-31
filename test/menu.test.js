import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
const page = read('index.html'), hud = read('hud.js'), look = read('ui.css');
const symbols = vm.runInNewContext(`${read('symbols.js')}; SYMBOLS`);

test('every symbol the page asks for by name is drawn', () => {
  const asked = [...page.matchAll(/data-sym="(\w+)"/g), ...page.matchAll(/\bsym\('(\w+)'/g), ...page.matchAll(/tellNews\('(\w+)'/g)].map((m) => m[1]);
  const lists = [...page.matchAll(/const (?:TIPS|PANES) = [\s\S]*?;\n/g)].flatMap(([block]) => [...block.matchAll(/\['(\w+)', '/g)].map((m) => m[1]));
  assert.ok(asked.length > 8 && lists.length > 15);
  for (const name of [...asked, ...lists]) assert.ok(symbols[name], `no symbol called ${name}`);
});

test('every moving poster draws, at any moment, and has its slogan', () => {
  const g = new Proxy({}, { get: (t, k) => t[k] ?? (/^create/.test(k) ? () => ({ addColorStop() {}, data: [] }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const document = { createElement: () => ({ getContext: () => g }) };
  const Film = vm.runInNewContext(`${read('film.js')}; Film`, { document, Path2D: class {} });
  assert.equal(Film.names.length, 3);
  for (const name of Film.names) {
    assert.ok(Film.slogans[name]);
    for (const t of [0, 0.7, 3, 29.9, 4000]) Film.draw(g, name, t);
  }
});

test('the server hands out the files the page loads', () => {
  const server = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
  const files = [...page.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(files, ['/public/symbols.js', '/public/film.js', '/public/hud.js', '/public/build.js']); // (in this order: each uses the one before)
  assert.ok(page.includes('href="/public/ui.css"'));
  for (const f of [...files, '/public/ui.css']) assert.ok(server.includes(`'${f}'`), f);
});

test('every page of the menu has its sheet, its tab and a symbol', () => {
  const pages = [...hud.match(/const PAGES = \{.*\};/)[0].matchAll(/(\w+): \['(\w+)', '/g)];
  assert.ok(pages.length >= 9);
  for (const [, name, icon] of pages) {
    assert.ok(page.includes(`id="page-${name}"`), `no sheet for ${name}`);
    assert.ok(symbols[icon], `no symbol called ${icon}`);
  }
});

test('every emoji in the panels turns into a symbol that is drawn', () => {
  const { EMOJI, symHTML } = vm.runInNewContext(`${read('symbols.js')}; ({ EMOJI, symHTML })`);
  for (const [emoji, name] of EMOJI) assert.ok(symbols[name], `${emoji} → ${name}`);
  const html = symHTML('💵 12 ₽ <b title="🏦">🏦</b>');
  assert.ok(html.includes('<svg') && !html.includes('💵') && html.includes('12 ₽'));
});

test('everything the look and the script name is on the page', () => {
  const ids = new Set([...page.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]));
  for (const [, id] of (hud + read('build.js')).matchAll(/el\$\('([\w-]+)'\)/g)) assert.ok(ids.has(id), `hud.js wants #${id}`);
  assert.equal(look.split('{').length, look.split('}').length); // (a lost bracket kills everything after it)
});
