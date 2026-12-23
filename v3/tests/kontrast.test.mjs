// Prüft Kontraste direkt aus css/tokens.css: node --test v3/tests/kontrast.test.mjs   (ZEIG=1 druckt alle Werte)
import test from 'node:test'; import assert from 'node:assert'; import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../css/tokens.css', import.meta.url), 'utf8').replace(/\/\*.*?\*\//gs, '');
const block = sel => Object.fromEntries([...css.slice(css.indexOf(sel)).split('}')[0].matchAll(/--([\w-]+):\s*(#[0-9a-f]{3,6})\b/g)]
  .map(m => [m[1], m[2].length === 4 ? '#' + [...m[2].slice(1)].map(c => c + c).join('') : m[2]]));
const schilder = block(':root {'), dark = block('\n:root, [data-theme="dark"] {'), light = block('\n[data-theme="light"] {'), auto = block(':root:not([data-theme="dark"]) {');
const lum = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4).reduce((a, c, i) => a + c * [.2126, .7152, .0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const T = 4.5, G = 3;
const paare = [
  ...['bg', 'surface', 'raised', 'press'].map(b => ['ink', b, T]), ...['bg', 'surface', 'raised'].map(b => ['muted', b, T]),
  ['rot-text', 'surface', T], ['rot-text', 'press', T], ['ok', 'surface', T], ['ok', 'raised', T],
  ['control', 'surface', G], ['control', 'raised', G], ['control', 'bg', G], ['rot', 'surface', G], ['rot', 'gelb', G],
  ['auf-gelb', 'gelb', T], ['auf-gelb', 'gelb-druck', T], ['auf-rot', 'rot', T], ['auf-blau', 'blau', T],
];
for (const [name, th] of [['dunkel', dark], ['hell', light]]) test('Kontrast ' + name, () => {
  const c = { ...schilder, ...th }, schlecht = [];
  for (const [f, b, min] of paare) { const r = ratio(c[f], c[b]); if (process.env.ZEIG) console.log(name, f, b, r.toFixed(2)); if (!(r >= min)) schlecht.push(`${f} auf ${b}: ${r.toFixed(2)} < ${min}`); }
  assert.deepEqual(schlecht, []);
});
test('Hell steht zweimal gleich da', () => assert.deepEqual(auto, light));
