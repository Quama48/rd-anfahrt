// node --test v3/tests/catalog.test.mjs
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalog } from '../js/data/catalog.js';

const DD = { lat: 51.0504, lon: 13.7373 };
const names = o => catalog.query({ origin: DD, ...o }).map(r => r.point.name);
const UKD = 'r6205279';
before(() => catalog.load());

test('Laden und Punkte', () => {
  assert.ok(catalog.points.length > 5000);
  const p = catalog.get(UKD);
  assert.equal(p.plan, true); assert.equal(p.er, true); assert.equal(p.own, false);
});

test('alte IDs werden aufgelöst', () => {
  assert.equal(catalog.get('n10312085617').id, UKD);
  // jede ID aus v2 muss auflösbar oder ausdrücklich gestrichen sein
  const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url)));
  const gone = new Set(read('../data/meta.json').gone || []);
  const v2 = read('../../v2/data/points.json').map(p => p[0]).concat(Object.keys(read('../../v2/data/kliniken.json')._alias));
  assert.deepEqual(v2.filter(id => !catalog.get(id) && !gone.has(id)), []);
});

test('Suche: Abkürzungen, Tippfehler, Schreibweisen', () => {
  for (const q of ['uniklinik dresden', 'UKD', 'Universitätsklinikum Carl', 'uniklink dresden'])
    assert.equal(catalog.query({ q, origin: DD })[0].point.id, UKD, q);
  assert.equal(catalog.query({ q: 'friedrichstadt', origin: DD })[0].point.id, 'w23411134');
  assert.equal(catalog.query({ q: 'friedrichstat klinikum', origin: DD })[0].point.id, 'w23411134');
  assert.ok(names({ q: '1132' }).some(n => n.includes('1132')), 'Rettungspunkt 1132');
  assert.deepEqual(names({ q: 'fetscherstraße' }), names({ q: 'fetscherstrasse' }));
  assert.ok(catalog.query({ q: 'goerlitz klinikum' })[0].point.town.startsWith('Görlitz'));
  assert.equal(names({ q: 'xqzvw' }).length, 0);
});

test('Gattungsbegriff listet nach Nähe', () => {
  for (const q of ['kh', 'zna']) {
    const r = catalog.query({ q, origin: DD, limit: 10 });
    assert.ok(r.every(x => ['kh', 'zna'].includes(x.point.cat)), q);
    assert.deepEqual(r.map(x => x.km), r.map(x => x.km).sort((a, b) => a - b));
  }
});

test('Kindernotaufnahme findet den Eingang', () => {
  const r = catalog.query({ q: 'kindernotaufnahme', origin: DD }).find(x => x.point.id === UKD);
  assert.equal(r.entrance.label, 'Kindernotaufnahme');
  assert.equal(catalog.target(UKD, 'kindernotaufnahme').label, 'Kindernotaufnahme');
  assert.notEqual(catalog.target(UKD).label, 'Kindernotaufnahme');
  assert.equal(catalog.query({ q: 'uniklinik', origin: DD })[0].entrance, undefined);
});

test('Fahrzeit sortiert vor Luftlinie', () => {
  const times = new Map([[UKD, { km: 9, min: 2 }]]);
  const r = catalog.query({ cats: ['kh'], origin: DD, times });
  assert.equal(r[0].point.id, UKD); assert.equal(r[0].est, false); assert.equal(r[1].est, true); assert.equal(r[1].min, null);
});

test('nächste Notaufnahme: nie Fachklinik ohne Notaufnahme', () => {
  for (let lat = 50.3; lat < 51.6; lat += 0.1) for (let lon = 12.1; lon < 15; lon += 0.15) {
    const r = catalog.nextEr({ lat, lon });
    assert.ok(r && !r.unsure && r.point.er === true && !r.point.cc, r?.point.name);
    assert.doesNotMatch(r.point.name, /psychiatr|reha|augen|tagesklinik|kinder|selbsthilfe/i);
  }
});

test('eigene Orte', () => {
  catalog.setOwn([{ id: 'u1', name: 'Wohnheim Testweg', lat: 51.05, lon: 13.73, ort: 'Dresden', cat: 'pfl' }]);
  assert.equal(catalog.get('u1').own, true);
  assert.equal(catalog.query({ q: 'testweg' })[0].point.id, 'u1');
  catalog.setOwn([]);
  assert.equal(catalog.get('u1'), undefined);
});

test('Ortsangaben entlang der Route', () => {
  assert.match(catalog.areaLabel(DD.lat, DD.lon), /^Dresden/);
  const t = catalog.townsAlong([[51.0504, 13.7373], [50.9119, 13.3428]]);
  assert.ok(t.length > 2 && t.length <= 15, t.join());
  assert.match(t[0], /^Dresden/); assert.match(t.at(-1), /Freiberg/);
});

test('schnell genug je Tastendruck', () => {
  const q = 'uniklinik dresden';
  const t = performance.now();
  for (let i = 1; i <= q.length; i++) catalog.query({ q: q.slice(0, i), origin: DD });
  const ms = (performance.now() - t) / q.length;
  assert.ok(ms < 40, ms.toFixed(1) + ' ms');
});

test('nächste Notaufnahme ab Marktplatz', () => {
  const at = [[51.5600, 13.0033, /Torgau/], [50.8234, 12.5444, /Glauchau/], [51.2680, 14.0933, /Johannes/],
    [50.7087, 12.7784, /Stollberg/], [51.1813, 14.4244, /Oberlausitz-Kliniken|Bautzen/], [50.8961, 14.8071, /Oberlausitzer Bergland/]];
  for (const [lat, lon, name] of at) assert.match(catalog.nextEr({ lat, lon }).point.name, name);
});

test('in Sachsen keine Notaufnahme ohne Beleg', () => {
  const proof = JSON.parse(readFileSync(new URL('../tools/er.json', import.meta.url)));
  const yes = new Set(proof.filter(e => e.er === true).map(e => e.id));
  const bad = catalog.points.filter(p => p.cat === 'kh' && !p.outside && p.er === true && !yes.has(p.id));
  assert.deepEqual(bad.map(p => p.name), []);
  // auch kein Eingang an geschlossenen oder unklaren Häusern (Zwickau Werdauer Str., Grünau, Rabenstein)
  for (const id of ['n3826163670', 'n11610224390', 'n367050929']) assert.notEqual(catalog.get(id)?.er, true, id);
});

test('keine Notaufnahme ohne Beleg auf Karte, in Suche oder als Ziel', () => {
  for (const id of ['n3826163670', 'n11610224390', 'n367050929']) assert.equal(catalog.get(id)?.cat, 'kh', id);
  for (const p of catalog.points.filter(p => p.cat === 'kh' && p.er === false && catalog.target(p.id)))
    assert.doesNotMatch(catalog.target(p.id).label, /^(?!.*\(nur ).*(notaufnahme|notfall)/i, p.name);
});

test('Uniklinikum Leipzig: Ziel ist die Zentrale Notfallaufnahme, nicht Kopfklinik oder Riebeckstraße', () => {
  assert.equal(catalog.target('w402967441').street, 'Paul-List-Straße');
  assert.equal(catalog.nextErs({ lat: 51.32451, lon: 12.40209 }, null, 1)[0].point.id, 'w402967441');
  assert.match(catalog.target('w402967441', 'Kindernotaufnahme').label, /Kinder/);
});
