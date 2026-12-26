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
// Strafen in s je Kante, nur wenn es gar nicht anders geht. Maske je Kante: Bit 0 = amtlich voll gesperrt, Bit 1 = zu eng.
// Eine Engstelle wiegt zehn Sperrungen: Durch die Baustelle kommt man im Notfall vielleicht, unter der Brücke nie.
const PEN = 1e5, W = Float64Array.of(0, PEN, 10 * PEN, 11 * PEN);
const SHUT_R = 15, SHUT_EXACT = 6, SHUT_STEP = 5, SHUT_MIN = 25;   // m: Sperrlinie höchstens so weit neben der Kante / ohne Namensprobe / Abtastung / Mindestlänge auf der Kante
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
  net.none = new Uint8Array(m); net.masks = new Map();
  net.shut = new Map(); net.closures = []; net.shutVer = 0;   // Kante → {i: Index in closures, mid: Mitte der Sperrung 0…1 ab from}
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

/** Kanten, die gemieden werden: zu eng für dieses Fahrzeug und (mit shut) amtlich voll gesperrt */
function maskFor(net, veh, shut = true) {
  const vh = veh?.vh || 0, vw = veh?.vw || 0, on = shut && net.shut.size > 0;
  if (!vh && !vw && !on) return net.none;
  const key = vh + '/' + vw + (on ? '/' + net.shutVer : '');
  let k = net.masks.get(key);
  if (!k) {
    k = new Uint8Array(net.m);
    if (vh || vw) for (const e of net.limited) if (tight(net, e, vh, vw, RESERVE)) k[e] = 2;
    if (on) for (const e of net.shut.keys()) k[e] |= 1;
    if (net.masks.size > 3) net.masks.clear();
    net.masks.set(key, k);
  }
  return k;
}

/**
 * Strafe für das Teilstück ta…tb (Anteile ab from) der Start-/Zielkante. Wer am Ende der Kante steht, muss nicht durch die Engstelle;
 * wer vor der Mitte einer Sperrung steht, muss nicht durch die Sperrung.
 */
function barred(net, mask, e, ta, tb) {
  const k = mask[e]; if (!k) return 0;
  const mid = k & 1 ? net.shut.get(e).mid : -1;
  return (k & 2 && (tb - ta) * net.len[e] > 5 ? W[2] : 0) + (ta < mid && mid < tb ? W[1] : 0);
}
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
  const seed = (a, v, ta, tb) => {
    const part = tb - ta, d = cost[2 * s.e] * part + barred(net, mask, s.e, ta, tb);
    if (allowed(net, a, part) && d < dist[v]) { dist[v] = d; par[v] = ~a; metres[v] = len[s.e] * part; up(v, pos[v] < 0 ? size++ : pos[v]); }
  };
  seed(2 * s.e, to[s.e], s.t, 1);
  seed(2 * s.e + 1, from[s.e], 0, s.t);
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
      const a = arc[p], v = adj[p], nd = d + cost[a] + W[mask[a >> 1]];
      if (nd < dist[v]) { const q = pos[v]; dist[v] = nd; par[v] = a; metres[v] = metres[u] + len[a >> 1]; up(v, q < 0 ? size++ : q); }
    }
  }
}

/** Beste Ankunft an Einrastpunkt g: {s, m, a: letzter Bogen, v: Knoten davor | -1 = Start auf derselben Kante} | null */
function arrive(net, s, g, mask) {
  const { cost, dist, metres, len, from, to } = net, e = g.e, c = cost[2 * e]; let best = null;
  for (let r = 0; r < 2; r++) {
    const a = 2 * e + r, v = r ? to[e] : from[e], part = r ? 1 - g.t : g.t;
    const x = dist[v] + c * part + (r ? barred(net, mask, e, g.t, 1) : barred(net, mask, e, 0, g.t));
    if (allowed(net, a, part) && x < (best ? best.s : Infinity)) best = { s: x, m: metres[v] + len[e] * part, a, v };
    const direct = r ? s.t - g.t : g.t - s.t;
    if (e !== s.e || direct < 0 || !allowed(net, a, direct)) continue;
    const y = c * direct + (r ? barred(net, mask, e, g.t, s.t) : barred(net, mask, e, s.t, g.t));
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
    r.g = g; r.score = r.s + off(g.d); r.min = (r.s % PEN + offS(s.d) + off(g.d)) / 60; r.km = (r.m + offM(s.d) + offM(g.d)) / 1000;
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
 * Engstellen und gesetzte Vollsperrungen (setClosures) werden gemieden wie in route(): Beide liefern für dasselbe Ziel dieselbe Zeit.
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
 * Schnellste Route. Engstellen (Fahrzeug + 5 cm) und amtliche Vollsperrungen (setClosures) werden umfahren;
 * geht es nur durch sie, kommt die Route trotzdem: Engstellen mit limits[].bad, Sperrungen meldet der Abgleich in check/land.js.
 * @param {{vh?:number,vw?:number}} [veh] Meter
 * @returns {{km:number,min:number,coords:number[][],refs:string[],limits:{h:number,w:number,name:string,lat:number,lon:number,bad:boolean}[],avoided:boolean,
 *   around:{id:string,str:string,ort:string,bis:string}[],extraMin:number,clear:string[]}|null}
 *   around = Sperrungen, durch die der schnellste Weg geführt hätte und die diese Route umfährt; extraMin = so viel länger dauert sie dadurch;
 *   clear = Kennungen aller bekannten Vollsperrungen, durch die diese Route sicher nicht führt (auch wenn sie dicht daneben verläuft)
 */
export function route(net, from, to, veh) {
  const s = snapStart(net, from), list = snapTarget(net, to), c = close(net, from, to);
  const stub = c && { ...rounded(c), coords: [[from.lat, from.lon], [to.lat, to.lon]], refs: [], limits: [], avoided: false, around: [], extraMin: 0, clear: [] };
  if (!s || !list.length) return stub;
  const tightOnly = maskFor(net, veh, false), mask = maskFor(net, veh);
  // Je Bogen der befahrene Anteil in Fahrtrichtung; nur am Anfang und Ende nicht 0…1
  const legsOf = r => trace(net, r).map((a, i, all) => {
    const along = t => a & 1 ? 1 - t : t;
    return { a, e: a >> 1, t0: i ? 0 : along(s.t), t1: i < all.length - 1 ? 1 : along(r.g.t) };
  });
  const span = g => g.a & 1 ? [1 - g.t1, 1 - g.t0] : [g.t0, g.t1];   // Anteile ab from
  // Genau wie die Suche zählen: unterwegs jede gemiedene Kante ganz, nur auf Start- und Zielkante das befahrene Stück
  const inner = (legs, i) => i > 0 && i < legs.length - 1;
  const jams = legs => legs.reduce((k, g, i) => k + !!(inner(legs, i) ? tightOnly[g.e] : barred(net, tightOnly, g.e, ...span(g))), 0);
  const shutOn = legs => {
    const out = new Set();
    legs.forEach((g, i) => { const x = net.shut.get(g.e), [ta, tb] = span(g); if (x && (inner(legs, i) || ta < x.mid && x.mid < tb)) out.add(x.i); });
    return out;
  };
  const run = k => { search(net, s, k, list); return reach(net, s, to, list, k); };
  // Erst ohne Rücksicht rechnen: Nur so ist bekannt, was der schnellste Weg gewesen wäre
  let r = run(net.none);
  if (!r || c && c.min < r.min) return stub;
  let legs = legsOf(r), around = [], extraMin = 0; const bad = jams(legs);
  if (bad) { r = run(tightOnly); legs = legsOf(r); }
  let still = shutOn(legs);
  if (still.size) {
    const was = still, before = r.min;
    r = run(mask); legs = legsOf(r); still = shutOn(legs);
    around = [...was].filter(i => !still.has(i)).map(i => ({ ...net.closures[i] }));
    if (around.length) extraMin = Math.max(0, Math.round((r.min - before) * 10) / 10);
  }
  const through = new Set([...still].map(i => net.closures[i].id)), clear = net.closures.map(x => x.id).filter(id => !through.has(id));
  return { ...rounded(r), coords: line(net, legs), refs: refsOf(net, legs), limits: limitsOf(net, legs, veh), avoided: bad > 0 && jams(legs) < bad, around, extraMin, clear };
}

/** „2026-05-04T06“ → ms; reine Tage gelten ab 0 Uhr bzw. bis Tagesende. Unbekannt = gilt. Gleiche Regel wie check/land.js. */
function when(s, end) {
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d))?$/.exec(s || '');
  return m ? new Date(+m[1], m[2] - 1, +m[3], m[4] ? +m[4] : end ? 24 : 0).getTime() : end ? Infinity : 0;
}

/** Straßennamen vergleichbar machen: „Siehdichfuerer Strasse“ = „Siehdichfürer Straße“, „Hauptstr.“ = „Hauptstraße“ */
const plain = s => String(s ?? '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/str\./g, 'strasse').replace(/[^a-z0-9]/g, '');
/** Nennt die Meldung diese Kante? Name als Teil des Textes, Nummer („B 95“) als ganzes Wort */
function namedIn(net, e, text, refs) {
  const name = plain(net.names[net.name[e]]);
  return name.length > 3 && text.includes(name) || (net.refs[net.ref[e]] || '').split(';').some(r => refs.has(plain(r)) && !!plain(r));
}

/**
 * Kanten, auf denen eine Sperrlinie liegt → Map Kante → [t0, t1] (Anteile ab from).
 * Nähe allein reicht nicht: Jeder Abtastpunkt zählt nur für die eine nächste Kante, die dort gleich verläuft. So bleiben
 * Querstraßen, Brücken darüber und die Gegenfahrbahn frei. Liegt die Linie nicht genau auf der Kante (über 6 m daneben),
 * muss die Meldung die Straße beim Namen nennen. Eine Kante gilt erst, wenn ein echtes Stück der Linie auf ihr liegt.
 * @param {(e:number)=>boolean} named
 */
function edgesOn(net, line, named) {
  const hit = new Map(); let total = 0;
  // Gleich verlaufen heißt: höchstens rund 25° Abweichung, und der Punkt liegt neben der Kante, nicht in ihrer Verlängerung
  const pick = (lat, lon, dir, m) => {
    let best = null;
    for (const x of snap(net, { lat, lon }, SHUT_R, () => 0, SHUT_R))
      if (!(best?.d <= x.d) && (dir == null || Math.abs(Math.cos((x.dir - dir) * RAD)) >= 0.9 && x.t > 0 && x.t < 1) && (x.d <= SHUT_EXACT || named(x.e))) best = x;
    if (!best) return;
    const h = hit.get(best.e) || hit.set(best.e, { m: 0, t0: 1, t1: 0 }).get(best.e);
    h.m += m; h.t0 = Math.min(h.t0, best.t); h.t1 = Math.max(h.t1, best.t);
  };
  for (let i = 1; i < line.length; i++) {
    const [a0, o0] = line[i - 1], [a1, o1] = line[i], dy = (a1 - a0) / U * MY, dx = (o1 - o0) / U * net.kx, L = Math.hypot(dx, dy);
    if (!(L > 0)) continue;
    const n = Math.ceil(L / SHUT_STEP), dir = Math.atan2(dx, dy) / RAD; total += L;
    for (let j = 0; j < n; j++) { const f = (j + 0.5) / n; pick(a0 + f * (a1 - a0), o0 + f * (o1 - o0), dir, L / n); }
  }
  // Punktmeldung („Brücke gesperrt“): hat keine Richtung, die nächste Kante zählt
  if (total < SHUT_STEP && line.length) { hit.clear(); pick(line[0][0], line[0][1], null, total); }
  const out = new Map();
  for (const [e, h] of hit) if (h.m >= Math.min(SHUT_MIN, net.len[e] / 2, total / 2)) out.set(e, [h.t0, h.t1]);
  return out;
}

/**
 * Amtliche Sperrungen setzen, die times() und route() ab jetzt umfahren. Gilt nur für Vollsperrungen (art „D“), die jetzt gelten
 * oder in den nächsten zwei Stunden beginnen. Eine Fahrtrichtung, halbseitig, Beschränkungen: werden nur gemeldet, nicht umfahren.
 * Leere Liste = nichts umfahren (Daten fehlen oder sind zu alt).
 * @param {{id:string,art:string,str?:string,ort?:string,lage?:string,von?:string,bis?:string,lines:number[][][]}[]} items wie data/sperrungen.json
 * @returns {{active:number, mapped:number, edges:number, key:string}} geltende Vollsperrungen, davon auf Kanten abgebildet, betroffene Kanten; key ändert sich mit der Maske
 */
export function setClosures(net, items, now = Date.now()) {
  net.shut = new Map(); net.closures = []; net.shutVer++; net.masks.clear();
  let active = 0;
  for (const w of items || []) {
    if (w?.art !== 'D' || !Array.isArray(w.lines) || !(when(w.von) <= now + 2 * 3600e3 && when(w.bis, true) > now)) continue;
    active++;
    const said = [w.str, w.lage, w.ort].join(' '), text = plain(said), refs = new Set([...said.matchAll(/\b([ABSKL]) ?(\d+)\b/g)].map(m => plain(m[0])));
    const on = new Map();
    for (const l of w.lines) for (const [e, [t0, t1]] of edgesOn(net, l, e => namedIn(net, e, text, refs))) {
      const x = on.get(e); on.set(e, x ? [Math.min(x[0], t0), Math.max(x[1], t1)] : [t0, t1]);
    }
    if (!on.size) continue;
    const i = net.closures.push({ id: String(w.id ?? ''), str: w.str || '', ort: w.ort || '', bis: w.bis || '' }) - 1;
    for (const [e, [t0, t1]] of on) if (!net.shut.has(e)) net.shut.set(e, { i, mid: (t0 + t1) / 2 });
  }
  return { active, mapped: net.closures.length, edges: net.shut.size, key: [...net.shut].map(([e, x]) => e + ':' + x.i).join(',') };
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
