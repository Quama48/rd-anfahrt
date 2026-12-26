// node --test v4/tests/graph.test.mjs – Rechenkern an einem kleinen künstlichen Netz
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { parse, times, route, nearestRoad } from '../js/route/core.js';
import { parseStreets, searchStreets } from '../js/route/streets.js';
import { fmtCoords, utm } from '../js/core/geo.js';
import { catalog } from '../js/data/catalog.js';

const T = { i32: Int32Array, u32: Uint32Array, u16: Uint16Array, i16: Int16Array, u8: Uint8Array };
const LAT = 51, LON = 13, KY = 1105.7, KX = 1113.2 * Math.cos(LAT * Math.PI / 180);
/** Meter nach Nord/Ost → Punkt */
const at = (x, y, o) => ({ lat: LAT + y / KY / 100, lon: LON + x / KX / 100, ...o });
const i5 = v => Math.round(v * 1e5);

/** Mini-Encoder: nodes [[x,y] m], edges [{f,t,kmh,cls,one,h,w,name,ref,via:[[x,y]]}] */
function encode(nodes, edges) {
  const names = [''], refs = [''], idx = (l, s) => !s ? 0 : l.includes(s) ? l.indexOf(s) : l.push(s) - 1;
  const P = nodes.map(([x, y]) => at(x, y)), geom = [], geomOff = [0];
  const len = edges.map(e => {
    let p = [i5(P[e.f].lat), i5(P[e.f].lon)], l = 0, q = nodes[e.f];
    for (const v of e.via || []) { const c = [i5(at(...v).lat), i5(at(...v).lon)]; geom.push(c[0] - p[0], c[1] - p[1]); p = c; }
    for (const v of [...(e.via || []), nodes[e.t]]) { l += Math.hypot(v[0] - q[0], v[1] - q[1]); q = v; }
    geomOff.push(geom.length / 2); return Math.round(l);
  });
  const col = (type, f) => [type, edges.map(f)];
  const arrays = {
    nodeLat: ['i32', P.map(p => i5(p.lat))], nodeLon: ['i32', P.map(p => i5(p.lon))],
    from: col('u32', e => e.f), to: col('u32', e => e.t), len: ['u16', len], speed: col('u8', e => e.kmh || 50), cls: col('u8', e => e.cls ?? 4),
    flags: col('u8', e => +!!e.one), name: col('u16', e => idx(names, e.name)), ref: col('u16', e => idx(refs, e.ref)),
    maxh: col('u8', e => (e.h || 0) * 10), maxw: col('u8', e => (e.w || 0) * 10), geomOff: ['u32', geomOff], geom: ['i16', geom],
  };
  let off = 0; const spec = {};
  for (const [k, [type, v]] of Object.entries(arrays)) { spec[k] = { type, off, len: v.length }; off += Math.ceil(v.length * T[type].BYTES_PER_ELEMENT / 4) * 4; }
  let json = JSON.stringify({ v: 1, date: 'test', n: nodes.length, m: edges.length, names, refs, arrays: spec });
  while (Buffer.byteLength(json) % 4) json += ' ';
  const hl = Buffer.byteLength(json), buf = new ArrayBuffer(4 + hl + off);
  new DataView(buf).setUint32(0, hl, true); new Uint8Array(buf, 4).set(new TextEncoder().encode(json));
  for (const [k, [type, v]] of Object.entries(arrays)) new T[type](buf, 4 + hl + spec[k].off, v.length).set(v);
  return buf;
}
const near = (a, b, tol = 0.02) => assert.ok(Math.abs(a - b) <= tol, `${a} statt ${b}`);
const through = (r, x, y) => { const p = at(x, y); return r.coords.some(c => Math.hypot((c[0] - p.lat) * KY, (c[1] - p.lon) * KX) * 100 < 5); };

// 3──────2        0→1 Einbahn B 1, 1–2 niedrige Brücke K 7,
// │      │        0–3–2 langsamer Umweg S 2; 4–5 ist eine Insel ohne Verbindung
// 0─────→1   4─5  Seiten 2 km
const nodes = [[0, 0], [2000, 0], [2000, 2000], [0, 2000], [9000, 0], [9500, 0]];
const net = parse(encode(nodes, [
  { f: 0, t: 1, kmh: 60, cls: 2, one: true, ref: 'B 1' },
  { f: 1, t: 2, kmh: 60, cls: 3, h: 3, ref: 'K 7', name: 'Brückenweg' },
  { f: 0, t: 3, kmh: 40, ref: 'S 2' },
  { f: 3, t: 2, kmh: 40, ref: 'S 2', via: [[500, 2300], [1500, 2300]] },
  { f: 4, t: 5 },
]));

test('Einrasten auf Teilkanten: Weg und Zeit anteilig', () => {
  const r = route(net, at(500, 0), at(1500, 0));
  near(r.km, 1); near(r.min, 1); assert.deepEqual(r.refs, ['B 1']);
  assert.equal(r.coords.length, 2); assert.ok(through(r, 500, 0) && through(r, 1500, 0));
});
test('Restweg abseits der Straße kostet zusätzlich', () => {
  const a = route(net, at(500, 0), at(1500, 0)), b = route(net, at(500, 0), at(1500, -100));
  near((b.min - a.min) * 60, 46.8, 6); near(b.km - a.km, 0.13);
});
test('Einbahn: gegen die Richtung nur außen herum', () => {
  const r = route(net, at(1500, 0), at(500, 0));
  near(r.km, 7.17); assert.ok(through(r, 2000, 2000) && through(r, 0, 2000) && through(r, 0, 0));
  assert.deepEqual(r.refs, ['B 1', 'K 7', 'S 2']);
});
test('Einbahn mit Fahrtrichtung: Gegenfahrbahn wird beim Start gemieden', () => {
  const dual = parse(encode([[0, 0], [2000, 0], [2000, 15], [0, 15]], [{ f: 0, t: 1, one: true }, { f: 1, t: 2 }, { f: 2, t: 3, one: true }, { f: 3, t: 0 }]));
  near(route(dual, at(1000, 5), at(1800, 0)).km, 0.8);
  assert.ok(route(dual, at(1000, 5, { heading: 270 }), at(1800, 0)).km > 2.5);
});
test('Engstelle wird umfahren, knappe gemeldet', () => {
  const from = at(0, 0), to = at(2000, 1999.9);
  const small = route(net, from, to, { vh: 2.5, vw: 2 });
  assert.ok(through(small, 2000, 0)); assert.equal(small.avoided, false); assert.deepEqual(small.limits, []);
  const tight = route(net, from, to, { vh: 2.9, vw: 2 });
  assert.equal(tight.limits.length, 1); assert.equal(tight.limits[0].bad, false); assert.equal(tight.limits[0].name, 'Brückenweg'); assert.equal(tight.limits[0].h, 3);
  const high = route(net, from, at(1999, 2000), { vh: 3.05, vw: 2 });
  assert.equal(high.avoided, true); assert.ok(through(high, 0, 2000) && through(high, 500, 2300) && !through(high, 2000, 0)); assert.deepEqual(high.limits, []);
  near(times(net, from, [{ id: 1, ...at(1999, 2000) }], { vh: 3.05 }).get(1).min, high.min, 1e-6);
});
test('Geht es nur durch die Engstelle, kommt die Route trotzdem mit bad', () => {
  const r = route(net, at(0, 0), at(2000, 1000), { vh: 3.05 });
  assert.ok(r); assert.equal(r.limits.length, 1); assert.equal(r.limits[0].bad, true); assert.equal(r.avoided, false); assert.ok(r.min < 10);
});
test('Unlösbar: andere Insel, außerhalb, kaputte Koordinate', () => {
  assert.equal(route(net, at(0, 0), at(9200, 0)), null);
  assert.equal(route(net, at(0, 0), at(0, 60000)), null);
  assert.equal(route(net, at(0, 60000), at(0, 0)), null);
  assert.equal(route(net, at(0, 0), { lat: NaN, lon: 13 }), null);
  const t = times(net, at(0, 0), [{ id: 'a', ...at(1000, 0) }, { id: 'b', ...at(9200, 0) }, { id: 'c', ...at(0, 60000) }, { id: 'cz', outside: true, ...at(0, -1000) }]);
  assert.deepEqual([...t.keys()], ['a']);
});
test('Start gleich Ziel', () => {
  const r = route(net, at(700, 10), at(700, 10));
  assert.equal(r.km, 0); assert.equal(r.min, 0); assert.ok(r.coords.length >= 2);
  assert.deepEqual(times(net, at(700, 10), [{ id: 1, ...at(700, 10) }]).get(1), { km: 0, min: 0 });
});
test('Zufallsnetz: Zeiten wie Bellman-Ford, route() = times()', () => {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, N = 12;
  const ns = [], es = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    ns.push([x * 700 + rnd() * 300, y * 700 + rnd() * 300]); const i = y * N + x;
    if (x) es.push({ f: i - 1, t: i, kmh: 30 + Math.floor(rnd() * 70), one: rnd() < 0.2 });
    if (y) es.push({ f: i, t: i - N, kmh: 30 + Math.floor(rnd() * 70), one: rnd() < 0.2 });
  }
  const g = parse(encode(ns, es)), d = new Float64Array(N * N).fill(Infinity); d[40] = 0;
  for (let k = 0; k < N * N; k++) for (let e = 0; e < es.length; e++) {
    const { f, t, one } = es[e], c = g.len[e] * 3.6 / g.speed[e];
    d[t] = Math.min(d[t], d[f] + c); if (!one) d[f] = Math.min(d[f], d[t] + c);
  }
  const P = ns.map((p, id) => ({ id, ...at(...p) })), t = times(g, P[40], P);
  for (const p of P) {
    if (d[p.id] === Infinity) continue;
    near(t.get(p.id).min, d[p.id] / 60, 0.1); near(route(g, P[40], p).min, t.get(p.id).min, 1e-9);
  }
});

// ---------- v4: Standort ----------
test('nächste Straße: Name, Nummer, Abstand; benannte vor namenloser', () => {
  assert.deepEqual(nearestRoad(net, at(2040, 1000)), { name: 'Brückenweg', ref: 'K 7', m: 40 });
  assert.deepEqual(nearestRoad(net, at(1000, -25)), { name: '', ref: 'B 1', m: 25 });
  assert.equal(nearestRoad(net, at(1000, -1500)), null, 'weiter als 1 km');
  assert.equal(nearestRoad(net, { lat: NaN, lon: 13 }), null);
  // namenlose Zufahrt direkt daneben, benannte Straße 100 m weiter: die benannte wird genannt, mit ihrem Abstand
  const g = parse(encode([[0, 0], [1000, 0], [0, 100], [1000, 100], [0, 400], [1000, 400]],
    [{ f: 0, t: 1 }, { f: 2, t: 3, name: 'Lindenallee', ref: 'S 5;K 9' }, { f: 4, t: 5, name: 'Fernweg' }]));
  assert.deepEqual(nearestRoad(g, at(500, 5)), { name: 'Lindenallee', ref: 'S 5 / K 9', m: 95 });
  assert.deepEqual(nearestRoad(g, at(500, -200)), { name: 'Lindenallee', ref: 'S 5 / K 9', m: 300 }, 'bis 150 m Umweg zählt der Name');
  const lone = parse(encode([[0, 0], [1000, 0], [0, 600], [1000, 600]], [{ f: 0, t: 1 }, { f: 2, t: 3, name: 'Fernweg' }]));
  assert.deepEqual(nearestRoad(lone, at(500, 5)), { name: '', ref: '', m: 5 });
});

test('Koordinaten: Dezimalgrad, Grad und Dezimalminuten, UTM gegen Referenzwerte', () => {
  assert.deepEqual(fmtCoords(51.10440, 13.64280), { dd: '51.10440, 13.64280', dmm: 'N 51° 06,264′ E 013° 38,568′', utm: '33U 404982 5662311' });
  // Referenz: PROJ 9 (pyproj, EPSG:326xx/327xx), 26.12.2026. [lat, lon, Zone, Ost, Nord]
  const ref = [[51.0504, 13.7373, 33, 411494.368, 5656188.094], [51.3397, 12.3731, 33, 317034.750, 5690878.117], [50.8323, 12.9253, 33, 353901.399, 5633227.468],
    [51.1538, 14.9884, 33, 499188.727, 5666928.320], [50.495, 12.135, 33, 296805.790, 5597590.657], [50.4, 11.95, 32, 709641.280, 5587266.145],
    [51.5, 11.999999, 32, 708216.803, 5709696.981], [51.5, 12.0, 33, 291783.128, 5709696.984], [50.3215, 11.8765, 32, 704756.507, 5578334.874],
    [51.68, 15.04, 33, 502765.558, 5725448.632], [43.642567, -79.387139, 17, 630084.301, 4833438.586], [-33.8568, 151.2153, 56, 334900.570, 6252288.753]];
  for (const [lat, lon, zone, e, n] of ref) {
    const u = utm(lat, lon);
    assert.equal(u.zone, zone, `${lat}, ${lon}`); assert.ok(Math.abs(u.e - e) < 0.002 && Math.abs(u.n - n) < 0.002, `${lat}, ${lon}: ${u.e} ${u.n}`);
  }
  // Sachsen liegt in zwei Zonen: westlich von 12° Ost ist es 32U
  assert.match(fmtCoords(50.4, 11.95).utm, /^32U 709641 5587266$/); assert.match(fmtCoords(50.495, 12.135).utm, /^33U 296806 5597591$/);
  assert.equal(fmtCoords(43.642567, -79.387139).utm, '17T 630084 4833439'); assert.equal(fmtCoords(-33.8568, 151.2153).utm, '56H 334901 6252289');
  // Minuten laufen nie auf 60,000 auf; Süd/West und führende Nullen
  assert.equal(fmtCoords(50.9999999, 12.9999999).dmm, 'N 51° 00,000′ E 013° 00,000′');
  assert.equal(fmtCoords(51.0166, 9.05).dmm, 'N 51° 00,996′ E 009° 03,000′');
  assert.equal(fmtCoords(-33.8568, -70.5).dmm, 'S 33° 51,408′ W 070° 30,000′');
  assert.equal(fmtCoords(51.123456789, 13.1).dd, '51.12346, 13.10000');
});

// ---------- v4: Straßensuche ----------
/** Kleine streets.bin: [[name, [[x, y, ort, ortsteil, art]…]]…], Meter ab LAT/LON */
function encodeStreets(list) {
  const towns = [''], t = n => !n ? 0 : towns.includes(n) ? towns.indexOf(n) : towns.push(n) - 1;
  list = [...list].sort((a, b) => a[0] < b[0] ? -1 : 1);
  const rows = list.flatMap(([, s]) => s), q = 5e-5, lat0 = LAT - 0.5, lon0 = LON - 0.5;
  const arrays = { count: ['u16', list.map(([, s]) => s.length)], lat: ['u16', rows.map(r => Math.round((at(r[0], r[1]).lat - lat0) / q))], lon: ['u16', rows.map(r => Math.round((at(r[0], r[1]).lon - lon0) / q))],
    town: ['u16', rows.map(r => t(r[2]))], sub: ['u16', rows.map(r => t(r[3]))], kind: ['u8', rows.map(r => r[4] || 0)] };
  let off = 0; const spec = {};
  for (const [k, [type, v]] of Object.entries(arrays)) { spec[k] = { type, off, len: v.length }; off += Math.ceil(v.length * T[type].BYTES_PER_ELEMENT / 4) * 4; }
  let json = JSON.stringify({ v: 1, date: 'test', n: rows.length, lat0, lon0, qlat: q, qlon: q, names: list.map(l => l[0]), towns, arrays: spec });
  while (Buffer.byteLength(json) % 4) json += ' ';
  const hl = Buffer.byteLength(json), buf = new ArrayBuffer(4 + hl + off);
  new DataView(buf).setUint32(0, hl, true); new Uint8Array(buf, 4).set(new TextEncoder().encode(json));
  for (const [k, [type, v]] of Object.entries(arrays)) new T[type](buf, 4 + hl + spec[k].off, v.length).set(v);
  return buf;
}
const SX = parseStreets(encodeStreets([
  ['Hauptstraße', [[1000, 0, 'Adorf'], [30000, 0, 'Bestadt', 'Nord'], [9000, 0, 'Cedorf']]],
  ['Alte Hauptstraße', [[500, 0, 'Adorf']]], ['Gerhart-Hauptmann-Straße', [[200, 0, 'Bestadt']]],
  ['Bahnhofstraße', [[4000, 0, 'Adorf'], [6000, 0, 'Bestadt']]], ['Güterbahnhofstraße', [[100, 0, 'Adorf']]],
  ['Dr.-Külz-Ring', [[2000, 0, 'Adorf']]], ['Görlitzer Straße', [[3000, 0, 'Adorf']]], ['Straße des 17. Juni', [[7000, 0, 'Cedorf']]],
  ['Am Berg', [[20000, 0, 'Cedorf']]], ['Am Bergblick', [[300, 0, 'Adorf']]], ['Forstweg A', [[800, 0, 'Adorf', '', 2]]], ['Markt', [[900, 0, 'Bestadt', '', 1]]],
]));
const found = (q, near = at(0, 0), n = 20) => searchStreets(SX, q, near, n).map(r => r.name + (r.town ? ', ' + r.town : ''));

test('Straßensuche: gleichnamige Straßen sind getrennte Treffer, das Nächste zuerst', () => {
  assert.deepEqual(found('Hauptstraße'), ['Hauptstraße, Adorf', 'Hauptstraße, Cedorf', 'Hauptstraße, Bestadt-Nord', 'Alte Hauptstraße, Adorf']);
  assert.deepEqual(found('Hauptstraße', at(29000, 0)).slice(0, 2), ['Hauptstraße, Bestadt-Nord', 'Hauptstraße, Cedorf']);
  const r = searchStreets(SX, 'hauptstraße', at(0, 0), 1)[0];
  near(r.km, 1, 0.02); near(r.lat, at(1000, 0).lat, 1e-4); near(r.lon, at(1000, 0).lon, 1e-4); assert.equal(r.kind, 0);
  assert.equal(searchStreets(SX, 'hauptstraße')[0].km, undefined, 'ohne Standort keine Entfernung');
  assert.equal(searchStreets(SX, 'haupt', at(0, 0), 2).length, 2);
  assert.deepEqual(searchStreets(SX, 'forstweg', at(0, 0))[0].kind, 2);
});
test('Straßensuche: „str.“ = „straße“, Schreibweisen, Hausnummern', () => {
  for (const q of ['Hauptstr.', 'hauptstr', 'HAUPTSTRASSE', 'Haupt Str', 'haupt straße', 'Hauptstraße 12', 'hauptstr. 12a'])
    assert.deepEqual(found(q).slice(0, 3), ['Hauptstraße, Adorf', 'Hauptstraße, Cedorf', 'Hauptstraße, Bestadt-Nord'], q);
  // genauer Name vor „beginnt so“ vor Wortanfang vor Wortmitte – auch wenn das Entferntere genauer passt
  assert.deepEqual(found('am berg'), ['Am Berg, Cedorf', 'Am Bergblick, Adorf']);
  // „Am …“ zählt nicht zum Namen: „berg“ meint zuerst „Am Berg“, auch wenn „Am Bergblick“ näher liegt
  assert.deepEqual(found('berg').slice(0, 2), ['Am Berg, Cedorf', 'Am Bergblick, Adorf']);
  assert.deepEqual(found('haupt'), ['Hauptstraße, Adorf', 'Hauptstraße, Cedorf', 'Hauptstraße, Bestadt-Nord', 'Gerhart-Hauptmann-Straße, Bestadt', 'Alte Hauptstraße, Adorf']);
  assert.deepEqual(found('bahnhofstr'), ['Bahnhofstraße, Adorf', 'Bahnhofstraße, Bestadt', 'Güterbahnhofstraße, Adorf']);
  for (const q of ['dr külz ring', 'Dr.-Külz-Ring', 'dr. kuelz', 'külzring', 'drkülzring']) assert.deepEqual(found(q), ['Dr.-Külz-Ring, Adorf'], q);
  for (const q of ['goerlitzer', 'görlitzer str', 'Görlitzer Straße']) assert.deepEqual(found(q), ['Görlitzer Straße, Adorf'], q);
  assert.deepEqual(found('straße des 17. juni'), ['Straße des 17. Juni, Cedorf']); assert.deepEqual(found('17 juni'), ['Straße des 17. Juni, Cedorf']);
});
test('Straßensuche: Ort grenzt ein', () => {
  assert.deepEqual(found('hauptstr bestadt'), ['Hauptstraße, Bestadt-Nord']);
  assert.deepEqual(found('Bestadt Bahnhofstraße'), ['Bahnhofstraße, Bestadt']);
  assert.deepEqual(found('hauptstraße nord'), ['Hauptstraße, Bestadt-Nord'], 'Ortsteil zählt auch');
  assert.deepEqual(found('haupt str bestadt'), ['Hauptstraße, Bestadt-Nord', 'Gerhart-Hauptmann-Straße, Bestadt']);
  assert.deepEqual(found('hauptstraße dedorf'), []);
  assert.deepEqual(found('markt bestadt'), ['Markt, Bestadt']);
});
test('Straßensuche: Tippfehler nur, wenn das Wort nirgends vorkommt', () => {
  assert.deepEqual(found('Banhofstraße'), ['Bahnhofstraße, Adorf', 'Bahnhofstraße, Bestadt', 'Güterbahnhofstraße, Adorf'], 'Wortanfang vor Wortmitte');
  assert.deepEqual(found('bahnhofstarße adorf'), ['Bahnhofstraße, Adorf', 'Güterbahnhofstraße, Adorf']);
  assert.deepEqual(found('hauptstrase').slice(0, 1), ['Hauptstraße, Adorf']);
  assert.deepEqual(found('xqzvw'), []); assert.deepEqual(found(''), []); assert.deepEqual(found('a'), []); assert.deepEqual(found('12'), []);
});

const REAL = new URL('../data/streets.bin', import.meta.url);
test('Straßensuche in Sachsen: Daten, Orte wie „Mein Standort“, Antwortzeit', { skip: !existsSync(REAL) }, async () => {
  const b = readFileSync(REAL); let t = performance.now();
  const ix = parseStreets(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), load = performance.now() - t;
  assert.ok(b.length <= 2e6, 'Ziel ≤ 2 MB: ' + b.length); assert.ok(ix.n > 80000 && ix.names.length > 35000);
  const DD = { lat: 51.0504, lon: 13.7373 }, first = (q, o = DD) => { const r = searchStreets(ix, q, o, 1)[0]; return r && `${r.name}, ${r.town}`; };
  assert.equal(first('Fetscherstr'), 'Fetscherstraße, Dresden-Johannstadt');
  assert.equal(first('prager straße'), 'Prager Straße, Dresden-Seevorstadt', 'Fußgängerzone, fehlt im Routing-Netz');
  assert.equal(first('bahnhofstr pirna'), 'Bahnhofstraße, Pirna');
  assert.match(first('kurze reihe leipzig'), /^Kurze Reihe, Leipzig/, 'kurze Sackgasse, fehlt im Routing-Netz');
  assert.match(first('hauptstraße cossebaude'), /^Hauptstraße, Dresden-Cossebaude$/);
  assert.match(first('Banhofstraße'), /^Ba(hn|u)hofstraße, /);
  assert.match(first('karl marx str', { lat: 51.34, lon: 12.37 }), /^Karl-Marx-Straße, /);
  // Der Punkt liegt in Sachsen bzw. am Rand und trägt denselben Ort, den „Mein Standort“ dort nennt
  await catalog.load();
  let same = 0, n = 0;
  for (let s = 0; s < ix.n; s += 23) {
    const lat = ix.lat0 + ix.lat[s] * ix.qlat, lon = ix.lon0 + ix.lon[s] * ix.qlon, t = ix.towns[ix.town[s]], u = ix.towns[ix.sub[s]];
    assert.ok(lat > 49.9 && lat < 51.9 && lon > 11.5 && lon < 15.2);
    n++; same += catalog.areaLabel(lat, lon) === ((!u ? t : u.startsWith(t) ? u : t + '-' + u) || 'unbekannter Ort');
  }
  assert.ok(same / n > 0.995, `Ort wie areaLabel: ${(100 * same / n).toFixed(2)} %`);
  // Antwort unter 100 ms, auch bei Allerweltswörtern und Tippfehlern (Richtwert im Test großzügig für langsame Rechner)
  let worst = 0;
  for (const q of ['st', 'str', 'straße', 'am', 'weg', 'hauptstraße', 'bahnhofstarße', 'dorfstr freital', 'an der', 'xqzvwk']) {
    t = performance.now(); searchStreets(ix, q, DD); worst = Math.max(worst, performance.now() - t);
  }
  assert.ok(worst < 100, `langsamste Suche ${worst.toFixed(0)} ms`); assert.ok(load < 1000, `Laden ${load.toFixed(0)} ms`);
});

test('nächste Straße im echten Netz', { skip: !existsSync(new URL('../data/roads.bin', import.meta.url)) }, () => {
  const b = readFileSync(new URL('../data/roads.bin', import.meta.url)), real = parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  assert.deepEqual(nearestRoad(real, { lat: 51.0504, lon: 13.7373 }), { name: 'Wilsdruffer Straße', ref: '', m: 9 });
  const a4 = nearestRoad(real, { lat: 51.1005, lon: 13.6200 });
  assert.ok(a4 && a4.m < 1000);
  assert.equal(nearestRoad(real, { lat: 49, lon: 13 }), null);
  const t = performance.now(); for (let i = 0; i < 200; i++) nearestRoad(real, { lat: 50.5 + i * 0.005, lon: 12.5 + i * 0.01 });
  assert.ok((performance.now() - t) / 200 < 5);
});
