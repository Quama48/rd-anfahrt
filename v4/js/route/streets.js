// Straßensuche offline: Namen aus data/streets.bin (tools/streets.py), ohne Hausnummern. Rein und synchron, läuft im Worker und in Node.
// Der Suchtext bleibt hier im Speicher: Er wird weder gespeichert noch gesendet.
import { clean, typoDist } from '../core/geo.js';

const RAD = Math.PI / 180;
/**
 * streets.bin lesen und Suchtexte vorbereiten.
 * @param {ArrayBuffer} buf
 */
export function parseStreets(buf) {
  const hl = new DataView(buf).getUint32(0, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  if (h.v !== 1) throw new Error('streets.bin: unbekannte Version ' + h.v);
  const T = { u32: Uint32Array, u16: Uint16Array, u8: Uint8Array };
  const ix = { n: h.n, date: h.date, names: h.names, towns: h.towns, lat0: h.lat0, lon0: h.lon0, qlat: h.qlat, qlon: h.qlon };
  for (const [k, a] of Object.entries(h.arrays)) ix[k] = new T[a.type](buf, 4 + hl + a.off, a.len);
  const first = ix.first = new Uint32Array(h.names.length + 1);
  for (let i = 0; i < h.names.length; i++) first[i + 1] = first[i] + ix.count[i];
  // Je Name: ' wort wort ' (Wortanfänge finden) und ohne Leerzeichen („Haupt Str“ = „Hauptstraße“)
  ix.key = h.names.map(n => ' ' + clean(n) + ' ');
  ix.flat = ix.key.map(k => k.replace(/ /g, ''));
  ix.townKey = h.towns.map(t => ' ' + clean(t));
  const words = new Set();
  for (const k of ix.key.concat(ix.townKey)) for (const w of k.split(' ')) if (w.length > 3 && !/\d/.test(w)) words.add(w);
  ix.byLetter = new Map(); ix.fuzzy = new Map();
  for (const w of words) { if (!ix.byLetter.has(w[0])) ix.byLetter.set(w[0], []); ix.byLetter.get(w[0]).push(w); }
  return ix;
}

/** Tippfehler wie in der Zielsuche: nur wenn das Wort nirgends vorkommt, die ähnlichsten Wörter aus dem Bestand */
function alike(ix, w) {
  let f = ix.fuzzy.get(w);
  if (!f) {
    let max = w.length >= 8 ? 2 : 1; f = [];
    // Der Anfangsbuchstabe stimmt fast immer (oder ist mit dem zweiten vertauscht bzw. fehlt): spart neun Zehntel der Vergleiche
    for (const c of new Set([w[0], w[1]])) for (const t of ix.byLetter.get(c) || []) {
      if (t.length < w.length - max) continue;
      const d = typoDist(w, t.slice(0, w.length + max));
      if (d < max) { max = d; f = [t]; } else if (d === max) f.push(t);
    }
    if (ix.fuzzy.size > 300) ix.fuzzy.clear();
    ix.fuzzy.set(w, f = f.slice(0, 12));
  }
  return f;
}
/** „Gemeinde“ oder „Gemeinde-Ortsteil“, gleich gebildet wie catalog.areaLabel */
const label = (ix, s) => {
  const t = ix.towns[ix.town[s]], u = ix.towns[ix.sub[s]];
  return !u ? t : u.startsWith(t) ? u : t + '-' + u;
};

/**
 * Straßen suchen. Mehrere Wörter: alle müssen im Namen stehen – oder der Rest nennt den Ort („bahnhofstr pirna“).
 * Reihenfolge: genauer Name, Namensanfang, Wortanfang, Wortmitte, Tippfehler; darin das Nächste zu `near` zuerst.
 * @param {string} q Suchtext; Hausnummern werden überlesen
 * @param {{lat:number,lon:number}} [near]
 * @returns {{name:string, lat:number, lon:number, town:string, kind:number, km?:number}[]} kind: 0 Straße, 1 Zufahrt/Fußgängerzone, 2 Wald-/Feldweg
 */
// „Am Gottesacker“ ist für die Suche „Gottesacker“: führende Verhältnis- und Geschlechtswörter zählen nicht zum Namen
const LEAD = /^(?: (?:am|an|auf|bei|beim|im|in|zu|zum|zur|der|den|dem|die|das|hinter|vor|unter)(?= ))+ /;
export function searchStreets(ix, q, near, limit = 20) {
  let words = clean(q).split(' ').filter(Boolean);
  // „Hauptstraße 12a“: Die Hausnummer gehört nicht zum Namen
  if (words.some(w => !/^\d+[a-z]?$/.test(w))) words = words.filter(w => !/^\d+[a-z]?$/.test(w));
  if (!words.length || words.join('').length < 2) return [];
  words = words.slice(0, 6);
  const { key, flat, first, townKey } = ix, N = key.length, full = (1 << words.length) - 1;
  // „goerlitzer“ = „görlitzer“
  const variants = w => { const f = w.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u'); return f === w ? [w] : [w, f]; };
  let alts = words.map(variants), typo = false, guess = [];
  const inTown = a => townKey.some(t => a.some(x => t.includes(' ' + x)));
  // Je Name: welche Wörter stehen darin (Bitmaske) und ob jedes an einem Wortanfang steht
  const scan = () => {
    const mask = new Uint8Array(N), start = new Uint8Array(N), seen = new Uint8Array(words.length);
    for (let i = 0; i < N; i++) {
      const k = key[i]; let all = 1;
      for (let w = 0; w < alts.length; w++) {
        let l = 0;
        // auch zusammengeschrieben: „karlmarxstr“ steht in „Karl-Marx-Straße“
        for (const a of alts[w]) { if (k.includes(' ' + a)) { l = 2; break; } if (k.includes(a) || flat[i].includes(a)) l = 1; }
        if (l) { mask[i] |= 1 << w; seen[w] = 1; if (l < 2) all = 0; }
      }
      start[i] = all;
    }
    return { mask, start, seen };
  };
  let m = scan();
  const lost = words.map((w, i) => !m.seen[i] && w.length >= 4 && !inTown(alts[i]));
  if (lost.some(Boolean)) {
    alts = alts.map((a, i) => { const f = lost[i] ? alike(ix, words[i]) : []; if (f.length) { typo = true; guess = guess.concat(f); } return f.length ? a.concat(f) : a; });
    if (typo) m = scan();
  }
  // Die Wörter, die im Namen stehen, zusammengeschoben; „…str“ meint „…straße“
  const packs = new Map();
  const pack = got => {
    let p = packs.get(got);
    if (!p) { const t = words.filter((_, w) => got >> w & 1).join(''); packs.set(got, p = [t, t.replace(/str$/, 'strasse')]); }
    return p;
  };
  const hits = [], kx = near ? Math.cos(near.lat * RAD) * 111.32 : 0;
  const townOk = new Map();   // Ort+Ortsteil → passen die übrigen Wörter?
  for (let i = 0; i < N; i++) {
    const got = m.mask[i]; if (!got) continue;
    // 4 genau dieser Name · 3,8 genau, ohne „Am/Zur …“ davor · 3,5 Name beginnt so (auch ohne „Am …“) · 3 jedes Wort an einem Wortanfang · 2 irgendwo; Tippfehler immer darunter
    const [p, px] = pack(got);
    let bare;
    // Tippfehler: gegen die eingesetzten Wörter prüfen („hauptstrase“ meint zuerst die Hauptstraße, dann die Alte Hauptstraße)
    const rank = typo ? (guess.some(g => flat[i] === g) ? 1 : guess.some(g => flat[i].startsWith(g)) ? 0.5 : m.start[i] ? 0 : -1)
      : flat[i] === p || flat[i] === px ? 4 : (bare = key[i].replace(LEAD, ' ').replace(/ /g, '')) === p || bare === px ? 3.8
        : flat[i].startsWith(p) || bare.startsWith(p) ? 3.5 : m.start[i] ? 3 : 2;
    for (let s = first[i]; s < first[i + 1]; s++) {
      if (got !== full) {
        const id = (ix.town[s] * 65536 + ix.sub[s]) * 64 + got; let ok = townOk.get(id);
        if (ok === undefined) {
          const t = townKey[ix.town[s]] + townKey[ix.sub[s]];
          townOk.set(id, ok = alts.every((a, w) => got >> w & 1 || a.some(x => t.includes(' ' + x))));
        }
        if (!ok) continue;
      }
      const lat = ix.lat0 + ix.lat[s] * ix.qlat, lon = ix.lon0 + ix.lon[s] * ix.qlon;
      hits.push({ i, s, rank, lat, lon, d: near ? Math.hypot((lat - near.lat) * 110.57, (lon - near.lon) * kx) : 0 });
    }
  }
  // Der genaue Name steht immer oben. Darunter zählt die Nähe mit: „Heinrich-Zille-Straße“ nebenan schlägt „Zilleplatz“ 50 km weiter,
  // aber nicht die „Zillerstraße“ im selben Ort (bis 50 km macht die Entfernung höchstens 0,6 Rangstufen aus).
  const score = h => h.rank >= 3.8 || h.rank < 2 ? h.rank : h.rank - Math.min(h.d, 50) / 50 * 0.6;
  hits.sort((a, b) => score(b) - score(a) || a.d - b.d || ix.kind[a.s] - ix.kind[b.s] || a.i - b.i || a.s - b.s);
  return hits.slice(0, limit).map(({ i, s, lat, lon, d }) => ({
    name: ix.names[i], lat: +lat.toFixed(5), lon: +lon.toFixed(5), town: label(ix, s), kind: ix.kind[s], ...(near && { km: Math.round(d * 100) / 100 }),
  }));
}
