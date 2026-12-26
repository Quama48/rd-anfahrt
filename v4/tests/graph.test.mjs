// node --test v4/tests/graph.test.mjs – Rechenkern an einem kleinen künstlichen Netz
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { parse, times, route, nearestRoad, setClosures } from '../js/route/core.js';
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

// ---------- Amtliche Vollsperrungen ----------
// 3───────────2     Hauptstraße 0–4–1 (60 km/h), Umweg 0–3–2–1 (30 km/h), Seitenweg 4–5 ist eine Sackgasse.
// │     7     │     Brückenweg 6–7 kreuzt die Hauptstraße ohne Knoten (Brücke).
// 0─────┼──4──1     Ring: zwei Einbahnen 12 m nebeneinander, 8→9 und 10→11, an den Enden verbunden.
//       6  5        8 ══════ 9
const road = parse(encode(
  [[0, 0], [2000, 0], [2000, 1000], [0, 1000], [1000, 0], [1000, -500], [500, -300], [500, 300], [3000, 0], [4000, 0], [4000, 12], [3000, 12]], [
    { f: 0, t: 4, kmh: 60, name: 'Hauptstraße' }, { f: 4, t: 1, kmh: 60, name: 'Hauptstraße' },
    { f: 0, t: 3, kmh: 30 }, { f: 3, t: 2, kmh: 30 }, { f: 2, t: 1, kmh: 30 },
    { f: 4, t: 5, kmh: 30, name: 'Seitenweg' }, { f: 6, t: 7, kmh: 30, name: 'Brückenweg' },
    { f: 8, t: 9, kmh: 60, one: true, name: 'Ring' }, { f: 10, t: 11, kmh: 60, one: true, name: 'Ring' }, { f: 9, t: 10, kmh: 30 }, { f: 11, t: 8, kmh: 30 },
  ]));
const NOW = new Date(2026, 5, 1, 12).getTime();
/** Vollsperrung entlang der Punkte [[x,y] m] */
const shut = (id, pts, o) => ({ id, art: 'D', str: '', ort: 'Testdorf', von: '2026-01-01', bis: '2026-12-31', lines: [pts.map(([x, y]) => { const p = at(x, y); return [p.lat, p.lon]; })], ...o });
const same = (r, from, to) => assert.equal(times(road, from, [{ id: 'z', ...to }]).get('z').min, r.min, 'Liste und Route zeigen dieselbe Zeit');

test('Sperrung wird umfahren: Route sagt, welche und wie viel länger; Liste rechnet genauso', () => {
  assert.deepEqual(route(road, at(0, 0), at(2000, 0)).around, [], 'ohne Sperrdaten wird nichts umfahren');
  const set = setClosures(road, [shut('s1', [[200, 0], [800, 0]], { str: 'Hauptstraße' })], NOW);
  assert.deepEqual({ ...set, key: '' }, { active: 1, mapped: 1, edges: 1, key: '' });
  const r = route(road, at(0, 0), at(2000, 0));
  near(r.min, 8); near(r.km, 4); assert.ok(through(r, 0, 1000) && !through(r, 500, 0));
  assert.deepEqual(r.around, [{ id: 's1', str: 'Hauptstraße', ort: 'Testdorf', bis: '2026-12-31' }]); near(r.extraMin, 6, 0.11);
  assert.deepEqual(r.clear, ['s1'], 'führt nicht hindurch');
  same(r, at(0, 0), at(2000, 0));
  // Gegenrichtung genauso, und mit Fahrzeugmaßen
  const back = route(road, at(2000, 0), at(0, 0), { vh: 3, vw: 2.5 }); near(back.min, 8); assert.equal(back.around.length, 1);
  setClosures(road, [], NOW);
  near(route(road, at(0, 0), at(2000, 0)).min, 2); assert.deepEqual(route(road, at(0, 0), at(2000, 0)).clear, []);
});

test('Geht es nur durch die Sperrung, kommt die Route trotzdem, ohne Strafzeit', () => {
  setClosures(road, [shut('sack', [[1000, -100], [1000, -400]])], NOW);
  const r = route(road, at(0, 0), at(1000, -500));
  near(r.min, 2); near(r.km, 1.5); assert.ok(through(r, 1000, 0) && through(r, 1000, -500));
  assert.deepEqual(r.around, []); assert.equal(r.extraMin, 0); assert.deepEqual(r.clear, [], 'führt hindurch: der Abgleich meldet sie');
  same(r, at(0, 0), at(1000, -500));
  // Ring Richtung Osten: die einzige Fahrbahn dorthin ist gesperrt
  setClosures(road, [shut('ring', [[3200, 0], [3800, 0]])], NOW);
  const east = route(road, at(3100, 0), at(3900, 0)); near(east.km, 0.8); assert.deepEqual(east.clear, []);
});

test('Sperrung trifft nur ihre Straße: nicht Gegenfahrbahn, Querstraße, Brücke', () => {
  const set = setClosures(road, [shut('haupt', [[0, 0], [1000, 0]]), shut('ring', [[3200, 0], [3800, 0]])], NOW);
  assert.equal(set.mapped, 2); assert.equal(set.edges, 2, 'je eine Kante: Hauptstraße 0–4 und Ring 8→9');
  // Gegenfahrbahn (12 m daneben) bleibt frei
  const west = route(road, at(3900, 12), at(3100, 12)); near(west.km, 0.8); near(west.min, 0.8); assert.deepEqual(west.around, []); assert.deepEqual(west.clear, ['haupt', 'ring']);
  // Brücke über die gesperrte Straße
  const over = route(road, at(500, -300), at(500, 300)); near(over.km, 0.6); assert.deepEqual(over.around, []); assert.ok(over.clear.includes('haupt'));
  // Querstraße und Fortsetzung hinter der Kreuzung
  const side = route(road, at(1000, -500), at(2000, 0)); near(side.km, 1.5); near(side.min, 2); assert.deepEqual(side.around, []);
});

test('Start oder Ziel an der gesperrten Straße: nur wer durch die Sperrung müsste, fährt außen herum', () => {
  setClosures(road, [shut('s', [[600, 0], [900, 0]])], NOW);
  const before = route(road, at(0, 0), at(300, 0)); near(before.km, 0.3); assert.deepEqual(before.around, []);
  const behind = route(road, at(0, 0), at(950, 0)); near(behind.km, 5.05); assert.ok(through(behind, 2000, 1000)); assert.equal(behind.around[0].id, 's');
  same(behind, at(0, 0), at(950, 0));
  const out = route(road, at(950, 0), at(2000, 0)); near(out.km, 1.05); assert.deepEqual(out.around, [], 'hinter der Sperrung losfahren');
});

test('Was nicht gilt, wird nicht umfahren: abgelaufen, noch nicht begonnen, andere Art', () => {
  const line = [[200, 0], [800, 0]], count = o => setClosures(road, [shut('x', line, o)], NOW).active;
  assert.equal(count({ bis: '2026-05-31' }), 0, 'gestern abgelaufen');
  assert.equal(count({ bis: '2026-06-01T11' }), 0, 'vor einer Stunde abgelaufen');
  assert.equal(count({ bis: '2026-06-01' }), 1, 'gilt bis Tagesende');
  assert.equal(count({ von: '2026-06-01T13' }), 1, 'beginnt in einer Stunde');
  assert.equal(count({ von: '2026-06-01T15' }), 0, 'beginnt erst in drei Stunden');
  assert.equal(count({ von: '2026-06-02' }), 0, 'beginnt morgen');
  for (const art of ['F', 'C', 'B', 'N', 'A']) assert.equal(count({ art }), 0, 'Art ' + art + ': nur melden');
  near(route(road, at(0, 0), at(2000, 0)).min, 2);
  assert.equal(setClosures(road, null, NOW).edges, 0); assert.equal(setClosures(road, [{ id: 'kaputt', art: 'D' }, null], NOW).active, 0);
});

test('Linie neben der Straße: bis 6 m gilt sie, bis 15 m nur mit passendem Namen, in der Verlängerung nie', () => {
  const mapped = (pts, o) => setClosures(road, [shut('x', pts, o)], NOW).mapped;
  assert.equal(mapped([[200, 5], [800, 5]]), 1);
  assert.equal(mapped([[200, 10], [800, 10]]), 0);
  assert.equal(mapped([[200, 10], [800, 10]], { str: 'Hauptstr. zwischen Nr. 2 und 8' }), 1);
  assert.equal(mapped([[200, 10], [800, 10]], { str: 'Seitenweg' }), 0);
  assert.equal(mapped([[200, 20], [800, 20]], { str: 'Hauptstraße' }), 0);
  assert.equal(mapped([[1000, -520], [1000, -560]]), 0, 'hinter dem Ende der Sackgasse');
  assert.equal(mapped([[300, -200], [700, 200]]), 0, 'quer über Straße und Brücke');
  // Punktmeldung: nächste Kante zählt
  assert.equal(mapped([[500, 2], [500, 3]]), 1);
  setClosures(road, [], NOW);
});

test('Sachsen: Radebeul → Uniklinikum Dresden meidet die gesperrte Kötzschenbrodaer Straße', { skip: !existsSync(new URL('../data/roads.bin', import.meta.url)) || !existsSync(new URL('../data/sperrungen.json', import.meta.url)) }, t => {
  const items = JSON.parse(readFileSync(new URL('../data/sperrungen.json', import.meta.url))).items;
  const w = items.find(w => w.art === 'D' && w.str === 'Kötzschenbrodaer Straße' && w.ort === 'Radebeul');
  const b = readFileSync(new URL('../data/roads.bin', import.meta.url)), real = parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  // Läuft die Sperrung aus oder verschwindet sie aus den Daten, gibt es nichts mehr zu prüfen
  if (!w || !setClosures(real, [w]).mapped) return t.skip('Sperrung steht nicht mehr in den Daten');
  const from = { lat: 51.1044, lon: 13.6428 }, ukd = { lat: 51.05666, lon: 13.78251, cat: 'kh' }, veh = { vh: 3.05, vw: 2.7 };
  const [la, lo] = w.lines[0][0].map((v, i) => (v + w.lines[0].at(-1)[i]) / 2);   // Mitte der Sperrung
  const passes = r => r.coords.some(c => Math.hypot((c[0] - la) * 110570, (c[1] - lo) * 111320 * Math.cos(la * Math.PI / 180)) < 40);
  const all = setClosures(real, items);
  assert.ok(all.mapped >= all.active * 0.7 && all.edges < all.active * 4, `${all.mapped} von ${all.active} Vollsperrungen im Netz gefunden, ${all.edges} Kanten`);
  const r = route(real, from, ukd, veh);
  assert.ok(!passes(r), 'Route führt durch den gesperrten Abschnitt'); assert.ok(r.clear.includes(w.id));
  assert.equal(times(real, from, [{ id: 'ukd', ...ukd }], veh).get('ukd').min, r.min, 'Liste und Route zeigen dieselbe Zeit');
  // Neben jeder Sperrung starten: Liste und Route rechnen dasselbe, auch für ein hohes Fahrzeug (kurze Engstellen-Kanten)
  const pts = JSON.parse(readFileSync(new URL('../data/points.json', import.meta.url))); let n = 0;
  for (const v of [veh, { vh: 3.6, vw: 2.9 }]) for (const x of items.filter(x => x.art === 'D').slice(0, 40)) {
    const [a, o] = x.lines[0][0], at = { lat: a + 0.002, lon: o - 0.003 };
    const near = pts.filter(q => Math.abs(q[3] - a) < 0.05 && Math.abs(q[4] - o) < 0.08).slice(0, 12).map(q => ({ id: q[0], cat: q[1], lat: q[3], lon: q[4] })), list = times(real, at, near, v);
    for (const q of near) { const got = route(real, at, q, v), want = list.get(q.id); if (got || want) { n++; assert.deepEqual([got?.min, got?.km], [want?.min, want?.km], `${at.lat},${at.lon} → ${q.id}`); } }
  }
  assert.ok(n > 300, 'zu wenige Vergleiche: ' + n);
  setClosures(real, []);
  const free = route(real, from, ukd, veh);
  assert.deepEqual(free.around, []); assert.ok(free.min <= r.min);
  // Führt der schnellste Weg durch die Sperrung, nennt die Route sie und den Zeitverlust
  if (passes(free)) { assert.ok(r.around.some(x => x.id === w.id), 'Umfahrung wird nicht genannt'); near(r.extraMin, r.min - free.min, 0.11); }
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
