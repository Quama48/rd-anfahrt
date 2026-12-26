// Plausibilitätstest für data/roads.bin + js/route/core.js.
// Verglichen wird mit Fahrzeiten ohne Sperrungen (OSRM): Darum setzt dieser Test nie setClosures(), die Sperrmaske bleibt leer.
//   node v4/tests/router_check.mjs            alles
//   node v4/tests/router_check.mjs --synth    nur Mini-Netz (braucht kein roads.bin)
//   ROADS=/pfad/roads.bin node …              anderes Netz
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse, times, route } from '../js/route/core.js';

const ROADS = process.env.ROADS || fileURLToPath(new URL('../data/roads.bin', import.meta.url));
let fails = 0;
const ok = (cond, text) => { if (!cond) fails++; console.log(`${cond ? 'ok    ' : 'FEHLER'} ${text}`); };
const rad = Math.PI / 180;
const dist = (a, b) => Math.hypot((a[0] - b[0]) * 111195, (a[1] - b[1]) * 111195 * Math.cos(a[0] * rad));

// ---------- Mini-Netz: prüft Format, Einbahn, Engstelle unabhängig von der Pipeline ----------
const T = { i32: Int32Array, u32: Uint32Array, u16: Uint16Array, i16: Int16Array, u8: Uint8Array };
function pack(head, arrays) {
  let off = 0; const spec = {};
  for (const [k, [type, vals]] of Object.entries(arrays)) {
    spec[k] = { type, off, len: vals.length };
    off += Math.ceil(vals.length * T[type].BYTES_PER_ELEMENT / 4) * 4;
  }
  const json = new TextEncoder().encode(JSON.stringify({ v: 1, date: '2026-01-01', ...head, arrays: spec }));
  const padded = new Uint8Array(Math.ceil(json.length / 4) * 4).fill(32); padded.set(json);
  const buf = new ArrayBuffer(4 + padded.length + off);
  new DataView(buf).setUint32(0, padded.length, true);
  new Uint8Array(buf, 4).set(padded);
  for (const [k, [type, vals]] of Object.entries(arrays)) new T[type](buf, 4 + padded.length + spec[k].off, vals.length).set(vals);
  return buf;
}
// Quadrat A(0) B(1) C(2) D(3), Seiten ~1,1 km. A->B Einbahn; B-C Brücke 3,0 m; A-D, D-C frei.
function synth() {
  const e = [ // from,to,len,speed,cls,flags,name,ref,maxh,maxw
    [0, 1, 1112, 50, 2, 1, 1, 1, 0, 0],
    [1, 2, 1112, 50, 2, 0, 2, 0, 30, 0],
    [0, 3, 1112, 30, 4, 0, 3, 0, 0, 0],
    [3, 2, 1112, 30, 4, 0, 3, 0, 0, 0],
  ];
  const c = (i) => e.map((r) => r[i]);
  return pack({ n: 4, m: 4, names: ['', 'Einbahnstraße', 'Brückenweg', 'Umweg'], refs: ['', 'B 1'] }, {
    nodeLat: ['i32', [5100000, 5101000, 5101000, 5100000]], nodeLon: ['i32', [1300000, 1300000, 1301589, 1301589]],
    from: ['u32', c(0)], to: ['u32', c(1)], len: ['u16', c(2)], speed: ['u8', c(3)], cls: ['u8', c(4)], flags: ['u8', c(5)],
    name: ['u16', c(6)], ref: ['u16', c(7)], maxh: ['u8', c(8)], maxw: ['u8', c(9)],
    geomOff: ['u32', [0, 2, 2, 2, 2]], geom: ['i16', [400, 20, 300, -10]], // Deltas sind verkettet
  });
}
{
  console.log('— Mini-Netz');
  const net = parse(synth());
  const P = { A: { lat: 51, lon: 13 }, B: { lat: 51.01, lon: 13 }, C: { lat: 51.01, lon: 13.01589 }, D: { lat: 51, lon: 13.01589 } };
  const r = (a, b, o = {}) => route(net, P[a], P[b], o);
  const near = (x, y, t = 0.12) => x != null && Math.abs(x - y) <= t;
  const ab = r('A', 'B'), ba = r('B', 'A'), ac = r('A', 'C'), hi = r('A', 'C', { vh: 3.5, vw: 2.5 });
  ok(near(ab?.km, 1.11), `A→B entlang der Einbahn: ${ab?.km} km`);
  ok(ab?.refs?.includes('B 1'), `Straßennummer: ${ab?.refs}`);
  ok([[51.004, 13.0002], [51.007, 13.0001]].every((q) => ab?.coords?.some((p) => dist(p, q) < 5)), 'beide Zwischenpunkte der Geometrie stimmen (verkettete Deltas)');
  ok(near(ba?.km, 3.34, 0.2), `B→A gegen die Einbahn fährt außen herum: ${ba?.km} km`);
  ok(ac?.coords?.some((p) => dist(p, [51.01, 13]) < 20), 'A→C ohne Fahrzeugmaß über die schnelle Straße');
  ok(hi?.coords?.some((p) => dist(p, [51, 13.01589]) < 20) && !hi.coords.some((p) => dist(p, [51.01, 13]) < 20), 'A→C mit 3,5 m Höhe umfährt die 3,0-m-Brücke');
  ok(hi?.avoided === true, `avoided gesetzt: ${hi?.avoided}`);
  const t = times(net, P.B, [{ id: 'a', ...P.A }, { id: 'c', ...P.C }]);
  ok(near(t.get('a')?.km, 3.34, 0.2) && near(t.get('c')?.km, 1.11), `times() beachtet Fahrtrichtung: ${t.get('a')?.km} / ${t.get('c')?.km} km`);
}

// ---------- Echtes Netz gegen OSRM ----------
// Referenz: router.project-osrm.org, table-Dienst, Profil driving, einmalig abgefragt am 23.12.2026 (ohne Verkehr).
const O = {
  radebeul: [51.1033, 13.67], ukd: [51.0555, 13.7815], dresden: [51.0504, 13.7373], leipzig: [51.3397, 12.3731],
  pirna: [50.9622, 13.9405], zwickau: [50.7189, 12.4964], chemnitz: [50.8323, 12.9253], goerlitz: [51.1528, 14.9872],
  bautzen: [51.1814, 14.4242], plauen: [50.4973, 12.1378], annaberg: [50.5803, 13.0022], riesa: [51.308, 13.2939],
  torgau: [51.5603, 12.9967], zittau: [50.896, 14.8072], hoyerswerda: [51.4378, 14.235], freiberg: [50.9119, 13.3428],
};
const REF = [ // von, nach, km, min
  ['radebeul', 'ukd', 11.3, 19.3],
  ['dresden', 'leipzig', 112.7, 79.5],
  ['pirna', 'dresden', 26.7, 30.0],
  ['zwickau', 'chemnitz', 42.8, 39.6],
  ['goerlitz', 'bautzen', 51.8, 40.5],
  ['plauen', 'zwickau', 42.9, 38.3],
  ['annaberg', 'chemnitz', 34.5, 42.8],
  ['riesa', 'dresden', 46.8, 62.1],
  ['torgau', 'leipzig', 53.7, 57.0],
  ['zittau', 'bautzen', 51.6, 49.4],
  ['hoyerswerda', 'dresden', 80.0, 75.2],
  ['freiberg', 'dresden', 38.1, 46.8],
  ['dresden', 'ukd', 4.6, 10.6],
  ['chemnitz', 'leipzig', 82.8, 62.0],
  ['goerlitz', 'zittau', 35.2, 43.9],
  ['freiberg', 'annaberg', 58.0, 63.3],
];
if (!process.argv.includes('--synth')) {
  if (!existsSync(ROADS)) { console.log(`\nroads.bin fehlt (${ROADS})`); process.exit(1); }
  console.log('— Echtes Netz');
  const file = readFileSync(ROADS);
  const buf = file.buffer.slice(file.byteOffset, file.byteOffset + file.length);
  let t0 = performance.now();
  const net = parse(buf.slice(0));
  console.log(`       ${(file.length / 1e6).toFixed(1)} MB, geladen in ${(performance.now() - t0).toFixed(0)} ms`);
  const pt = (k) => ({ id: k, lat: O[k][0], lon: O[k][1] });

  let sum = 0, sumAbs = 0; const ms = [];
  for (const [a, b, km, min] of REF) {
    t0 = performance.now();
    const r = route(net, pt(a), pt(b), {});
    ms.push(performance.now() - t0);
    if (!r) { ok(false, `${a}→${b}: keine Route`); sum += 1; sumAbs += 1; continue; }
    const dk = r.km / km - 1, dm = r.min / min - 1; sum += dm; sumAbs += Math.abs(dm);
    // Einzelne Strecke: ±25 % Zeit, ±15 % Weg. Der Mittelwert unten ist strenger.
    // Längerer Weg ist nur in Ordnung, wenn er nicht mehr Zeit kostet als bei OSRM (Riesa→Dresden: B 98/A 13 und B 6 fast gleich schnell).
    ok((Math.abs(dk) <= 0.15 || (dk > 0 && dk < 0.4 && dm <= 0)) && Math.abs(dm) <= 0.25,
      `${(a + '→' + b).padEnd(22)} ${r.km.toFixed(1)} km / ${r.min.toFixed(0)} min   OSRM ${km} / ${min}   ${(dk * 100).toFixed(0)} % / ${(dm * 100).toFixed(0)} %   ${[...new Set(r.refs)].slice(0, 5).join(', ')}`);
    if (dist(r.coords[0], O[a]) > 400 || dist(r.coords.at(-1), O[b]) > 400) ok(false, '       Linie beginnt oder endet am falschen Ort');
    let line = 0; for (let i = 1; i < r.coords.length; i++) line += dist(r.coords[i - 1], r.coords[i]);
    if (Math.abs(line / 1000 / r.km - 1) > 0.03) ok(false, `       Linienlänge ${(line / 1000).toFixed(1)} passt nicht zu km`);
    const t = times(net, pt(a), [pt(b)]).get(b);
    if (!t || Math.abs(t.min - r.min) > Math.max(1, r.min * 0.02)) ok(false, `       times() ${t?.min} weicht von route() ab`);
  }
  ok(Math.abs(sum / REF.length) <= 0.10, `mittlere Abweichung ${(sum / REF.length * 100).toFixed(1)} % (Soll ±10)`);
  ok(sumAbs / REF.length <= 0.15, `mittlere absolute Abweichung ${(sumAbs / REF.length * 100).toFixed(1)} % (Soll ≤ 15)`);
  console.log(`       route(): Median ${ms.sort((a, b) => a - b)[ms.length >> 1].toFixed(0)} ms, Maximum ${ms.at(-1).toFixed(0)} ms`);

  const all = fileURLToPath(new URL('../data/points.json', import.meta.url));
  if (existsSync(all)) {
    let list = JSON.parse(readFileSync(all));
    list = list.map((p) => ({ id: p[0], lat: p[3], lon: p[4], out: !!p[8] || /außerhalb Sachsens/.test(p[7]) })).filter((p) => p.lat && !p.out); // Aufbau wie in catalog.js
    t0 = performance.now(); const t = times(net, pt('dresden'), list); const d = performance.now() - t0;
    ok(list.length > 0 && d < 300, `times() für ${list.length} Ziele: ${d.toFixed(0)} ms, erreichbar ${t.size}`);
    ok(t.size >= list.length * 0.98, 'mindestens 98 % der sächsischen Ziele erreichbar');
  } else console.log('       (data/points.json fehlt, Massentest übersprungen)');

  // Echte Engstellen: eine Route für ein 3,5-m-Fahrzeug muss sie melden oder umfahren.
  const hl = new DataView(buf).getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const A = (k) => new T[H.arrays[k].type](buf, 4 + hl + H.arrays[k].off, H.arrays[k].len);
  const [la, lo, fr, to, ln, mh, fl] = ['nodeLat', 'nodeLon', 'from', 'to', 'len', 'maxh', 'flags'].map(A);
  const node = (i) => ({ lat: la[i] / 1e5, lon: lo[i] / 1e5 });
  const low = []; for (let i = 0; i < H.m; i++) if (mh[i] && mh[i] < 32 && ln[i] > 15) low.push(i);
  let checked = 0, bad = 0, avoided = 0;
  for (let k = 0; k < low.length; k += Math.max(1, Math.floor(low.length / 25))) {
    const i = low[k], r = route(net, node(fr[i]), node(to[i]), { vh: 3.5, vw: 2.5 });
    if (!r) continue;
    checked++; if (r.avoided) avoided++;
    if (!r.avoided && !r.limits.some((l) => l.bad) && Math.abs(r.km * 1000 - ln[i]) < 5) {
      bad++; console.log(`       still durchgefahren: ${JSON.stringify(node(fr[i]))} ${mh[i] / 10} m`);
    }
  }
  ok(checked >= 10 && bad === 0, `Engstellen: ${low.length} Kanten < 3,2 m, ${checked} geprüft, ${avoided} umfahren, ${bad} stillschweigend durchfahren`);

  // Echte Einbahnen: gegen die Richtung darf die Strecke nie kürzer als die Einbahn selbst sein.
  let one = 0, wrong = 0;
  for (let i = 7; i < H.m && one < 25; i += Math.max(1, Math.floor(H.m / 1000))) {
    if (!(fl[i] & 1) || ln[i] < 150) continue;
    const r = route(net, node(to[i]), node(fr[i]), {});
    if (!r) continue;
    one++; if (Math.abs(r.km * 1000 - ln[i]) < 3) wrong++;
  }
  ok(one >= 10 && wrong === 0, `Einbahnen: ${one} geprüft, ${wrong} gegen die Richtung befahren`);
}
console.log(fails ? `\n${fails} Fehler` : '\nalles ok');
process.exit(fails ? 1 : 0);
