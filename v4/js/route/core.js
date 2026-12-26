// Rechenkern für Fahrzeiten und Routen: rein, synchron, ohne DOM/Worker (läuft auch in Node).
//
// Begriffe: Kante e = 0…m-1, Bogen a = e*2 (from→to) bzw. e*2+1 (to→from).
// Suche: ein Dijkstra über Knoten, Kosten in Sekunden. times() und route() benutzen dieselbe Suche,
// damit Liste und Zielansicht nie zwei verschiedene Fahrzeiten zeigen.
// Keine Abbiegestrafen: Wartezeiten an Kreuzungen stecken schon in `speed`.
const RAD = Math.PI / 180, U = 1e-5;
const CY = 0.005, CX = 0.008;               // Rasterzelle, in Sachsen rund 550 × 560 m
const MAX_SNAP = 2500;                      // m: weiter weg von jeder Straße gilt als „außerhalb“
const MAX_OUTSIDE = 400;                    // m: Ziele außerhalb Sachsens. In CZ/PL gibt es keine Straßen, dort nicht über die Grenze einrasten
const BAD = 1e6;                            // s: Strafe je zu enger Kante – nur wenn es gar nicht anders geht
const RESERVE = 0.05, KNAPP = 0.30;         // m: gesperrt / als knapp melden
const MY = 110570 * U;                      // Meter je 1e-5° Breite

/**
 * roads.bin lesen (Views, keine Kopien) und Suchstrukturen aufbauen.
 * @param {ArrayBuffer} buf
 */
export function parse(buf) {
  const hl = new DataView(buf).getUint32(0, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  if (h.v !== 1) throw new Error('roads.bin: unbekannte Version ' + h.v);
  const T = { i32: Int32Array, u32: Uint32Array, u16: Uint16Array, i16: Int16Array, u8: Uint8Array };
  const net = { n: h.n, m: h.m, date: h.date, names: h.names, refs: h.refs };
  for (const [k, a] of Object.entries(h.arrays)) net[k] = new T[a.type](buf, 4 + hl + a.off, a.len);
  const { n, m, from, to, len, speed, flags, maxh, maxw } = net;

  // Adjazenz (CSR). Bei Einbahnen fehlt die Gegenrichtung.
  const head = net.head = new Uint32Array(n + 1);
  for (let e = 0; e < m; e++) { head[from[e] + 1]++; if (!(flags[e] & 1)) head[to[e] + 1]++; }
  for (let i = 0; i < n; i++) head[i + 1] += head[i];
  const fill = head.slice(), arc = net.arc = new Uint32Array(head[n]), adj = net.adj = new Uint32Array(head[n]);
  const cost = net.cost = new Float32Array(2 * m);   // je Bogen, -1 = verboten
  const limited = net.limited = [];
  for (let e = 0; e < m; e++) {
    const s = len[e] * 3.6 / (speed[e] || 5);
    cost[2 * e] = s; cost[2 * e + 1] = flags[e] & 1 ? -1 : s;
    let p = fill[from[e]]++; arc[p] = 2 * e; adj[p] = to[e];
    if (!(flags[e] & 1)) { p = fill[to[e]]++; arc[p] = 2 * e + 1; adj[p] = from[e]; }
    if (maxh[e] || maxw[e]) limited.push(e);
  }
  buildGrid(net);

  net.dist = new Float64Array(n); net.par = new Int32Array(n); net.metres = new Float64Array(n);
  net.heap = new Uint32Array(n + 1); net.pos = new Int32Array(n); net.want = new Uint8Array(n);
  net.none = net.mask = new Uint8Array(m); net.maskKey = '';
  net.snaps = new Map();
  return net;
}

/** Raster: welche Kanten berühren welche Zelle */
function buildGrid(net) {
  const { n, m, nodeLat, nodeLon, from, to, geomOff, geom } = net;
  let a0 = Infinity, a1 = -Infinity, o0 = Infinity, o1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const a = nodeLat[i], o = nodeLon[i];
    if (a < a0) a0 = a; if (a > a1) a1 = a; if (o < o0) o0 = o; if (o > o1) o1 = o;
  }
  // Rand, weil Bögen über die äußersten Knoten hinausragen können; was noch weiter ragt, landet in der Randzelle
  const cy = CY / U, cx = CX / U; a0 -= cy; o0 -= cx;
  const rows = Math.ceil((a1 - a0) / cy) + 2, cols = Math.ceil((o1 - o0) / cx) + 2;
  net.kx = 111320 * U * Math.cos((a0 + a1) / 2 * U * RAD);   // Meter je 1e-5° Länge, Gebietsmitte
  const row = v => Math.min(rows - 1, Math.max(0, Math.floor((v - a0) / cy))), col = v => Math.min(cols - 1, Math.max(0, Math.floor((v - o0) / cx)));
  const start = new Uint32Array(rows * cols + 1);
  let items = null, next = null;
  for (let pass = 0; pass < 2; pass++) {
    for (let e = 0; e < m; e++) {
      const g1 = 2 * geomOff[e + 1];
      let la = nodeLat[from[e]], lo = nodeLon[from[e]], r = row(la), c = col(lo), last = -1;
      for (let g = 2 * geomOff[e]; ; g += 2) {
        const end = g >= g1;
        if (end) { la = nodeLat[to[e]]; lo = nodeLon[to[e]]; } else { la += geom[g]; lo += geom[g + 1]; }
        const r2 = row(la), c2 = col(lo);
        for (let y = Math.min(r, r2), y2 = Math.max(r, r2); y <= y2; y++) for (let x = Math.min(c, c2), x2 = Math.max(c, c2); x <= x2; x++) {
          const cell = y * cols + x;
          if (cell === last) continue;
          last = cell;
          if (pass) items[next[cell]++] = e; else start[cell + 1]++;
        }
        r = r2; c = c2;
        if (end) break;
      }
    }
    if (!pass) { for (let i = 0; i < rows * cols; i++) start[i + 1] += start[i]; items = new Uint32Array(start[rows * cols]); next = start.slice(); }
  }
  net.grid = { a0, o0, rows, cols, start, items };
}

/** Lotfußpunkt auf Kante e: {d: Meter, t: Anteil ab from 0…1, dir: Richtung des Teilstücks in Grad} */
function project(net, e, lat, lon) {
  const { nodeLat, nodeLon, from, to, geomOff, geom, kx } = net, g1 = 2 * geomOff[e + 1];
  // Meter relativ zum from-Knoten
  const la = nodeLat[from[e]], lo = nodeLon[from[e]], px = (lon - lo) * kx, py = (lat - la) * MY;
  let gx = 0, gy = 0, ax = 0, ay = 0, sum = 0, best = Infinity, at = 0, vX = 0, vY = 0;
  for (let g = 2 * geomOff[e]; ; g += 2) {
    const end = g >= g1;
    if (end) { gy = nodeLat[to[e]] - la; gx = nodeLon[to[e]] - lo; } else { gy += geom[g]; gx += geom[g + 1]; }
    const bx = gx * kx, by = gy * MY;
    const vx = bx - ax, vy = by - ay, q = vx * vx + vy * vy;
    let t = q ? ((px - ax) * vx + (py - ay) * vy) / q : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - ax - t * vx, ey = py - ay - t * vy, d = ex * ex + ey * ey, l = Math.sqrt(q);
    if (d < best) { best = d; at = sum + t * l; vX = vx; vY = vy; }
    sum += l; ax = bx; ay = by;
    if (end) return { e, d: Math.sqrt(best), t: sum ? at / sum : 0, dir: Math.atan2(vX, vY) / RAD };
  }
}

/**
 * Nächste Kanten zu einem Punkt (höchstens max Meter). extra(e, s) = Zusatzmeter, um ungeeignete Kanten nach hinten zu schieben.
 * Mit `all` (Meter) kommen sämtliche Kanten in diesem Umkreis zurück, gibt es dort keine, nur die beste.
 */
function snap(net, P, max, extra, all = 0) {
  const { grid: { a0, o0, rows, cols, start, items }, kx } = net;
  const lat = P.lat / U, lon = P.lon / U, fy = (lat - a0) * U / CY, fx = (lon - o0) * U / CX;
  if (!(Number.isFinite(fy) && Number.isFinite(fx))) return [];
  const r0 = Math.floor(fy), c0 = Math.floor(fx), hy = CY / U * MY, hx = CX / U * kx;
  const edge = Math.min((fy - r0) * hy, (r0 + 1 - fy) * hy, (fx - c0) * hx, (c0 + 1 - fx) * hx);
  const cell = Math.min(hy, hx), found = new Map();
  let best = null, score = Infinity;
  for (let k = 0; ; k++) {
    // Außerhalb des schon durchsuchten Quadrats kann nichts Näheres mehr liegen
    if (k && edge + (k - 1) * cell > Math.max(all, Math.min(score, max))) break;
    for (let r = Math.max(0, r0 - k); r <= Math.min(rows - 1, r0 + k); r++) {
      const step = r === r0 - k || r === r0 + k || !k ? 1 : 2 * k;
      for (let c = c0 - k; c <= c0 + k; c += step) {
        if (c < 0 || c >= cols) continue;
        for (let i = start[r * cols + c], ie = start[r * cols + c + 1]; i < ie; i++) {
          const e = items[i], s = project(net, e, lat, lon); if (s.d > max) continue;
          if (s.d <= all) found.set(e, s);
          const w = s.d + extra(e, s);
          if (w < score) { score = w; best = s; }
        }
      }
    }
  }
  return found.size ? [...found.values()] : best ? [best] : [];
}

function snapStart(net, P) {
  const { flags } = net, h = Number.isFinite(P.heading) ? P.heading : null;
  // Fahrtrichtung bekannt: auf getrennten Fahrbahnen die richtige Seite nehmen
  return snap(net, P, MAX_SNAP, (e, s) => h != null && flags[e] & 1 && Math.cos((h - s.dir) * RAD) < 0 ? 40 : 0)[0];
}
/** Ziele ändern sich fast nie: einmal einrasten, dann merken */
function snapTarget(net, P) {
  const az = P.cat === 'az', out = !!P.outside, key = (Math.round(P.lat * 1e5) * 1e8 + Math.round(P.lon * 1e5)) * 4 + az * 2 + out;
  let s = net.snaps.get(key);
  if (!s) {
    const max = out ? MAX_OUTSIDE : MAX_SNAP;
    // Anschlussstelle: jede Rampe/Fahrbahn im Umkreis zählt. Alle anderen Ziele liegen nie an der Autobahn, auch wenn sie nebenan rauscht.
    s = az ? snap(net, P, max, () => 0, 300) : snap(net, P, max, e => net.cls[e] ? 0 : 400);
    if (net.snaps.size > 20000) net.snaps.clear();
    net.snaps.set(key, s);
  }
  return s;
}

/** Abseits des Netzes: Hof, Zufahrt, Waldweg. Erst Schritttempo, ab 200 m eher Feldweg. Mit Umwegfaktor. */
const offM = d => d * 1.3;
const offS = d => { d = offM(d); return Math.min(d, 200) * 0.36 + Math.max(0, d - 200) * 0.18; };   // 10 bzw. 20 km/h

const tight = ({ maxh, maxw }, e, vh, vw, r) =>
  !!(vh && maxh[e] && maxh[e] / 10 < vh + r - 1e-6 || vw && maxw[e] && maxw[e] / 10 < vw + r - 1e-6);

/** Kanten, durch die dieses Fahrzeug nicht passt */
function maskFor(net, veh) {
  const vh = veh?.vh || 0, vw = veh?.vw || 0, key = vh + '/' + vw;
  if (!vh && !vw) return net.none;
  if (net.maskKey !== key) {
    const k = net.mask = new Uint8Array(net.m);
    for (const e of net.limited) k[e] = +tight(net, e, vh, vw, RESERVE);
    net.maskKey = key;
  }
  return net.mask;
}

/** Strafe für ein Teilstück der Start-/Zielkante; wer an deren Ende steht, muss nicht durch die Engstelle */
const barred = (net, mask, e, part) => mask[e] && part * net.len[e] > 5 ? BAD : 0;
/** Darf das Teilstück so befahren werden? Direkt an der Kreuzung (≤ 5 m) stört eine Einbahn nicht */
const allowed = (net, a, part) => net.cost[a] >= 0 || part * net.len[a >> 1] <= 5;

/** Dijkstra ab Einrastpunkt s, bis alle goals (Einrastpunkte) feststehen */
function search(net, s, mask, goals) {
  const { head, arc, adj, cost, len, from, to, dist, par, metres, heap, pos, want } = net;
  let size = 0, open = 0;
  dist.fill(Infinity); pos.fill(-1); want.fill(0);
  for (const g of goals) for (const v of [from[g.e], to[g.e]]) if (!want[v]) { want[v] = 1; open++; }
  // Vierfach-Heap mit Decrease-Key
  const up = (v, i) => {
    const d = dist[v];
    while (i) { const p = (i - 1) >> 2, u = heap[p]; if (dist[u] <= d) break; heap[i] = u; pos[u] = i; i = p; }
    heap[i] = v; pos[v] = i;
  };
  const seed = (a, v, part) => {
    const d = cost[2 * s.e] * part + barred(net, mask, s.e, part);
    if (allowed(net, a, part) && d < dist[v]) { dist[v] = d; par[v] = ~a; metres[v] = len[s.e] * part; up(v, pos[v] < 0 ? size++ : pos[v]); }
  };
  seed(2 * s.e, to[s.e], 1 - s.t);
  seed(2 * s.e + 1, from[s.e], s.t);
  while (size) {
    const u = heap[0], d = dist[u], x = heap[--size];
    if (size) {
      const dx = dist[x]; let i = 0;
      for (;;) {
        let c = 4 * i + 1; if (c >= size) break;
        let b = c, bd = dist[heap[c]];
        for (const ce = Math.min(c + 4, size); ++c < ce;) { const q = dist[heap[c]]; if (q < bd) { bd = q; b = c; } }
        if (bd >= dx) break;
        const y = heap[b]; heap[i] = y; pos[y] = i; i = b;
      }
      heap[i] = x; pos[x] = i;
    }
    if (want[u] && !--open) break;
    for (let p = head[u], pe = head[u + 1]; p < pe; p++) {
      const a = arc[p], v = adj[p], nd = d + cost[a] + mask[a >> 1] * BAD;
      if (nd < dist[v]) { const q = pos[v]; dist[v] = nd; par[v] = a; metres[v] = metres[u] + len[a >> 1]; up(v, q < 0 ? size++ : q); }
    }
  }
}

/** Beste Ankunft an Einrastpunkt g: {s, m, a: letzter Bogen, v: Knoten davor | -1 = Start auf derselben Kante} | null */
function arrive(net, s, g, mask) {
  const { cost, dist, metres, len, from, to } = net, e = g.e, c = cost[2 * e]; let best = null;
  for (let r = 0; r < 2; r++) {
    const a = 2 * e + r, v = r ? to[e] : from[e], part = r ? 1 - g.t : g.t;
    const x = dist[v] + c * part + barred(net, mask, e, part);
    if (allowed(net, a, part) && x < (best ? best.s : Infinity)) best = { s: x, m: metres[v] + len[e] * part, a, v };
    const direct = r ? s.t - g.t : g.t - s.t;
    if (e !== s.e || direct < 0 || !allowed(net, a, direct)) continue;
    const y = c * direct + barred(net, mask, e, direct);
    if (!(best?.s <= y)) best = { s: y, m: len[e] * direct, a, v: -1 };
  }
  return best;
}

/** Beste Kombination aus Straße + Restweg über alle Einrastpunkte eines Ziels */
function reach(net, s, P, list, mask) {
  const off = P.cat === 'az' ? d => d * 0.072 : offS;   // Anschlussstelle: „hier irgendwo“, 50 km/h
  let best = null;
  for (const g of list) {
    const r = arrive(net, s, g, mask); if (!r) continue;
    r.g = g; r.score = r.s + off(g.d); r.min = (r.s % BAD + offS(s.d) + off(g.d)) / 60; r.km = (r.m + offM(s.d) + offM(g.d)) / 1000;
    if (!best || r.score < best.score) best = r;
  }
  return best;
}

/** Ausgabe: km auf 10 m, min auf 0,1 – mehr gibt eine Schätzung nicht her */
const rounded = r => ({ km: Math.round(r.km * 100) / 100, min: Math.round(r.min * 10) / 10 });

/** Praktisch schon da (< 100 m): nicht erst zur Straße und zurück rechnen */
function close(net, a, b) {
  const d = Math.hypot((a.lat - b.lat) / U * MY, (a.lon - b.lon) / U * net.kx);
  return d < 100 ? { km: offM(d) / 1000, min: offS(d) / 60 } : null;
}

/**
 * Fahrzeiten ab `from` zu allen Punkten mit einem einzigen Dijkstra. Nicht erreichbare/außerhalb liegende fehlen in der Map.
 * @param {{lat:number,lon:number,heading?:number}} from
 * @param {{id:any,cat?:string,lat:number,lon:number,outside?:boolean}[]} points
 * @param {{vh?:number,vw?:number}} [veh] Fahrzeugmaße in Metern: Engstellen meiden wie route()
 * @returns {Map<any,{km:number,min:number}>}
 */
export function times(net, from, points, veh) {
  const out = new Map(), s = snapStart(net, from); if (!s) return out;
  const lists = points.map(p => snapTarget(net, p));
  const mask = maskFor(net, veh);
  search(net, s, mask, lists.flat());
  points.forEach((p, i) => {
    const r = reach(net, s, p, lists[i], mask), c = close(net, from, p), b = c && !(r?.min <= c.min) ? c : r;
    if (b) out.set(p.id, rounded(b));
  });
  return out;
}

/** Bögen vom Start zum Ziel, inkl. Start- und Zielkante */
function trace(net, r) {
  const arcs = [r.a];
  for (let v = r.v; v >= 0;) {
    const a = net.par[v]; arcs.push(a < 0 ? ~a : a);
    v = a < 0 ? -1 : a & 1 ? net.to[a >> 1] : net.from[a >> 1];
  }
  return arcs.reverse();
}

/**
 * Schnellste Route. Engstellen (Fahrzeug + 5 cm) werden umfahren; geht es nur durch sie, kommt die Route trotzdem, mit limits[].bad.
 * @param {{vh?:number,vw?:number}} [veh] Meter
 * @returns {{km:number,min:number,coords:number[][],refs:string[],limits:{h:number,w:number,name:string,lat:number,lon:number,bad:boolean}[],avoided:boolean}|null}
 */
export function route(net, from, to, veh) {
  const s = snapStart(net, from), list = snapTarget(net, to), c = close(net, from, to);
  const stub = c && { ...rounded(c), coords: [[from.lat, from.lon], [to.lat, to.lon]], refs: [], limits: [], avoided: false };
  if (!s || !list.length) return stub;
  const mask = maskFor(net, veh);
  // Je Bogen der befahrene Anteil in Fahrtrichtung; nur am Anfang und Ende nicht 0…1
  const legsOf = r => trace(net, r).map((a, i, all) => {
    const along = t => a & 1 ? 1 - t : t;
    return { a, e: a >> 1, t0: i ? 0 : along(s.t), t1: i < all.length - 1 ? 1 : along(r.g.t) };
  });
  const jams = legs => legs.reduce((k, g) => k + !!barred(net, mask, g.e, g.t1 - g.t0), 0);
  search(net, s, net.none, list);
  let r = reach(net, s, to, list, net.none);
  if (!r || c && c.min < r.min) return stub;
  let legs = legsOf(r), avoided = false; const bad = jams(legs);
  if (bad) {
    search(net, s, mask, list);
    r = reach(net, s, to, list, mask); legs = legsOf(r); avoided = jams(legs) < bad;
  }
  return { ...rounded(r), coords: line(net, legs), refs: refsOf(net, legs), limits: limitsOf(net, legs, veh), avoided };
}

/** Teilstück eines Bogens als Punkte in 1e-5° */
function cut(net, { a, e, t0, t1 }) {
  const { nodeLat, nodeLon, from, to, geomOff, geom, kx } = net; let la = nodeLat[from[e]], lo = nodeLon[from[e]]; const pts = [[la, lo]];
  for (let g = 2 * geomOff[e]; g < 2 * geomOff[e + 1]; g += 2) pts.push([la += geom[g], lo += geom[g + 1]]);
  pts.push([nodeLat[to[e]], nodeLon[to[e]]]);
  if (a & 1) pts.reverse();
  if (t0 === 0 && t1 === 1) return pts;
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot((pts[i][0] - pts[i - 1][0]) * MY, (pts[i][1] - pts[i - 1][1]) * kx));
  const sum = L.at(-1), at = d => {
    let i = 1; while (i < pts.length - 1 && L[i] < d) i++;
    const f = L[i] > L[i - 1] ? (d - L[i - 1]) / (L[i] - L[i - 1]) : 0, p = pts[i - 1], q = pts[i];
    return [p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])];
  };
  return [at(t0 * sum), ...pts.filter((_, i) => L[i] > t0 * sum && L[i] < t1 * sum), at(t1 * sum)];
}
const deg = p => [Math.round(p[0]) / 1e5, Math.round(p[1]) / 1e5];
function line(net, legs) {
  const out = [];
  for (const g of legs) for (const p of cut(net, g)) {
    const q = deg(p), l = out.at(-1);
    if (!l || l[0] !== q[0] || l[1] !== q[1]) out.push(q);
  }
  if (out.length === 1) out.push(out[0]);
  return out;
}

/** Straßennummern in Fahrtreihenfolge; kurze Stücke (Kreuzungen, Rampen) fallen weg */
function refsOf(net, legs) {
  const sums = new Map(); let sum = 0;
  for (const { e, t0, t1 } of legs) {
    const l = net.len[e] * (t1 - t0), ref = net.refs[net.ref[e]]?.split(';')[0].trim(); sum += l;
    if (ref) sums.set(ref, (sums.get(ref) || 0) + l);
  }
  const min = Math.min(1500, Math.max(300, sum * 0.03));
  return [...sums].filter(([, l]) => l >= min).map(([ref]) => ref);
}

function limitsOf(net, legs, veh) {
  const vh = veh?.vh || 0, vw = veh?.vw || 0, out = []; let prev = null;
  for (const g of legs) {
    const { e } = g, h = net.maxh[e] / 10, w = net.maxw[e] / 10;
    if (!tight(net, e, vh, vw, KNAPP) || (g.t1 - g.t0) * net.len[e] < 5 && net.len[e] >= 5) { prev = null; continue; }
    if (prev && prev.h === h && prev.w === w) continue;   // dieselbe Engstelle, nur in Stücke geteilt
    const [lat, lon] = deg(cut(net, { ...g, t0: (g.t0 + g.t1) / 2 })[0]);
    out.push(prev = { h, w, name: net.names[net.name[e]] || net.refs[net.ref[e]] || '', lat, lon, bad: tight(net, e, vh, vw, RESERVE) });
  }
  return out;
}

/**
 * Nächste Straße zu einem Standort, für die Durchsage „ich stehe an der …“.
 * Eine benannte Straße geht einer namenlosen Zufahrt vor, wenn sie höchstens 150 m weiter weg ist.
 * @returns {{name:string, ref:string, m:number}|null} m = Abstand in Metern; null = weiter als 1 km von jeder Straße
 */
export function nearestRoad(net, P) {
  const s = snap(net, P, 1000, e => net.name[e] || net.ref[e] ? 0 : 150)[0];
  if (!s) return null;
  return { name: net.names[net.name[s.e]] || '', ref: (net.refs[net.ref[s.e]] || '').split(';').map(r => r.trim()).filter(Boolean).join(' / '), m: Math.round(s.d) };
}
