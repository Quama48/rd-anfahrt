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
  ix.vocab = [...words]; ix.fuzzy = new Map();
  return ix;
}

/** Tippfehler wie in der Zielsuche: nur wenn das Wort nirgends vorkommt, die ähnlichsten Wörter aus dem Bestand */
function alike(ix, w) {
  let f = ix.fuzzy.get(w);
  if (!f) {
    let max = w.length >= 8 ? 2 : 1; f = [];
    for (const t of ix.vocab) {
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
 * Reihenfolge: genauer Name, Wortanfang, Wortmitte, Tippfehler; darin das Nächste zu `near` zuerst.
 * @param {string} q Suchtext; Hausnummern werden überlesen
 * @param {{lat:number,lon:number}} [near]
 * @returns {{name:string, lat:number, lon:number, town:string, kind:number, km?:number}[]} kind: 0 Straße, 1 Zufahrt/Fußgängerzone, 2 Wald-/Feldweg
 */
export function searchStreets(ix, q, near, limit = 20) {
  let words = clean(q).split(' ').filter(Boolean);
  // „Hauptstraße 12a“: Die Hausnummer gehört nicht zum Namen
  if (words.some(w => !/^\d+[a-z]?$/.test(w))) words = words.filter(w => !/^\d+[a-z]?$/.test(w));
  if (!words.length || words.join('').length < 2) return [];
  words = words.slice(0, 6);
  const { key, flat, first, townKey } = ix, N = key.length, full = (1 << words.length) - 1;
  const whole = words.join(' '), packed = words.join('');
  // „goerlitzer“ = „görlitzer“
  const variants = w => { const f = w.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u'); return f === w ? [w] : [w, f]; };
  let alts = words.map(variants), typo = false;
  const inTown = a => townKey.some(t => a.some(x => t.includes(' ' + x)));
  // Je Name: welche Wörter stehen darin (Bitmaske), und wie gut (3 Wortanfang, 2 irgendwo)
  const scan = () => {
    const mask = new Uint8Array(N), lvl = new Uint8Array(N).fill(3), seen = new Uint8Array(words.length);
    for (let i = 0; i < N; i++) {
      const k = key[i];
      for (let w = 0; w < alts.length; w++) {
        let l = 0;
        for (const a of alts[w]) { if (k.includes(' ' + a)) { l = 3; break; } if (k.includes(a)) l = 2; }
        if (l) { mask[i] |= 1 << w; seen[w] = 1; if (l < lvl[i]) lvl[i] = l; }
      }
      // Zusammen- oder auseinandergeschrieben: „Haupt Str“, „Dr Külz Ring“
      if (mask[i] !== full && packed.length > 3) { const at = flat[i].indexOf(packed); if (at >= 0) { mask[i] = full; lvl[i] = at ? 2 : 3; } }
    }
    return { mask, lvl, seen };
  };
  let m = scan();
  const lost = words.map((w, i) => !m.seen[i] && !inTown(alts[i]) && w.length >= 4 && !m.mask.includes(full));
  if (lost.some(Boolean)) {
    alts = alts.map((a, i) => { const f = lost[i] ? alike(ix, words[i]) : []; if (f.length) typo = true; return f.length ? a.concat(f) : a; });
    if (typo) m = scan();
  }
  const hits = [], kx = near ? Math.cos(near.lat * RAD) * 111.32 : 0;
  const townOk = new Map();   // Ort+Ortsteil → passen die übrigen Wörter?
  for (let i = 0; i < N; i++) {
    const got = m.mask[i]; if (!got) continue;
    const exact = key[i] === ' ' + whole + ' ' || flat[i] === packed;
    for (let s = first[i]; s < first[i + 1]; s++) {
      let rank = typo ? 1 : exact ? 4 : m.lvl[i];
      if (got !== full) {
        const id = ix.town[s] * 65536 + ix.sub[s]; let ok = townOk.get(id * 64 + got);
        if (ok === undefined) {
          const t = townKey[ix.town[s]] + townKey[ix.sub[s]];
          ok = alts.every((a, w) => got >> w & 1 || a.some(x => t.includes(' ' + x)));
          townOk.set(id * 64 + got, ok);
        }
        if (!ok) continue;
        // Der Name ohne den Ort genau getroffen: „bahnhofstraße pirna“
        if (!typo && key[i] === ' ' + words.filter((_, w) => got >> w & 1).join(' ') + ' ') rank = 4;
      }
      const lat = ix.lat0 + ix.lat[s] * ix.qlat, lon = ix.lon0 + ix.lon[s] * ix.qlon;
      hits.push({ i, s, rank, lat, lon, d: near ? Math.hypot((lat - near.lat) * 110.57, (lon - near.lon) * kx) : 0 });
    }
  }
  hits.sort((a, b) => b.rank - a.rank || a.d - b.d || ix.kind[a.s] - ix.kind[b.s] || a.i - b.i || a.s - b.s);
  return hits.slice(0, limit).map(({ i, s, lat, lon, d }) => ({
    name: ix.names[i], lat: +lat.toFixed(5), lon: +lon.toFixed(5), town: label(ix, s), kind: ix.kind[s], ...(near && { km: Math.round(d * 100) / 100 }),
  }));
}
