// node --test v3/tests/graph.test.mjs – Rechenkern an einem kleinen künstlichen Netz
import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, times, route } from '../js/route/core.js';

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
