// Ziele, Suche und Ortsangaben. Reine Daten: eigene Orte kommen aus dem Tresor und bleiben im Speicher.
import { CATS } from './cats.js';
import { km, norm } from '../core/geo.js';
import { on } from '../core/state.js';

const BASE = new URL('../../data/', import.meta.url);
async function readJson(name) {
  const url = new URL(name, BASE);
  if (url.protocol === 'file:') return JSON.parse(await (await import('node:fs/promises')).readFile(url, 'utf8')); // node --test
  const r = await fetch(url); if (!r.ok) throw new Error(name + ': HTTP ' + r.status);
  return r.json();
}

let points = [], own = [], byId = new Map(), alias = {}, kliniken = {}, lims = [], marks = {};
let placeGrid = new Map(), vocab = new Set(), loading = null, vault = null, date = '';

// ---------- Aufbereitung ----------
/** Suchtext: wie norm(), Satzzeichen werden Wortgrenzen, „Str.“ wird „Strasse“ */
const clean = s => norm(s).replace(/str\./g, 'strasse ').replace(/[^a-z0-9ąćęłńóśźżčřšžěďťňů]+/g, ' ').trim();
const FOREIGN = /nemocnice|szpital|léčeb|lécebna|lázně|zakład|pečovatel|ośrodek|pogotowie|centrum medyczne|územní|hospic v /i;
// Häuser und Eingänge, die nicht als „nächste Notaufnahme“ taugen
const SPECIAL = /psychiatr|forensi|\breha|kurklinik|tagesklinik|hospiz|augenklinik|hautkrank|orthopad|poliklinik|\bmvz\b|arztehaus|epilepsie|kinder|kopfklinik|nachteingang|urologie|selbsthilfe/;

function make(a) {
  const [id, cat, name, lat, lon, place = '', addr = '', info = '', flag, er] = a;
  const town = place.split(' - ')[0]; // „Bautzen - Budyšin“
  const parts = info.split(' · ');
  const cc = typeof flag === 'string' ? flag : FOREIGN.test(name) ? 'XX' : '';
  return {
    id, cat, name, lat, lon, town, addr, info, own: false, plan: false, cc,
    outside: !!flag || parts.includes('außerhalb Sachsens'),
    er: cat === 'zna' ? true : cat !== 'kh' ? null : er === 1 || er === true ? true : er === 0 || er === false ? false
      : parts.includes('Notaufnahme') ? true : parts.includes('keine Notaufnahme lt. OSM') ? false : null,
  };
}

const CATWORDS = {
  kh: ['kh', 'krankenhaus', 'krankenhauser', 'klinik', 'kliniken', 'klinikum'], er: ['zna', 'nfa', 'notaufnahme', 'notaufnahmen', 'rettungsstelle'],
  rw: ['rw', 'rettungswache', 'rettungswachen', 'wache'], hub: ['hubschrauber', 'heli', 'landeplatz', 'landeplatze'],
  rp: ['rp', 'rettungspunkt', 'rettungspunkte'], pfl: ['pflegeheim', 'pflegeheime', 'altenheim', 'seniorenheim'],
  az: ['autobahn', 'anschlussstelle', 'auffahrt', 'abfahrt'], fw: ['fw', 'feuerwehr'], pol: ['polizei'],
  sch: ['schule', 'schulen'], bhf: ['bahnhof', 'bf', 'bhf'],
};
const SYN = {
  uniklinik: ['universitatsklinik'], uni: ['universitat'], ukd: ['carl gustav carus'], ukl: ['universitatsklinikum leipzig', 'ukl'],
  kh: ['krankenhaus', 'klinik'], krankenhaus: ['klinik'], zna: ['notaufnahme', 'notfallaufnahme', 'notfallzentrum', 'rettungsstelle'],
  notaufnahme: ['notfallaufnahme', 'notfallzentrum', 'rettungsstelle', 'zna'],
  kindernotaufnahme: ['kindernotfallaufnahme'], kina: ['kindernotaufnahme', 'kindernotfallaufnahme'],
  rw: ['rettungswache'], rp: ['rettungspunkt'], fw: ['feuerwehr'], heli: ['landeplatz', 'hubschrauber'], hubschrauber: ['landeplatz'],
  altenheim: ['pflege', 'senioren'], seniorenheim: ['pflege', 'senioren'], pflegeheim: ['pflege'], bhf: ['bahnhof'], bf: ['bahnhof'],
};

function index(p) {
  const n = ' ' + clean(p.name) + ' ';
  const k = kliniken[p.id];
  const extra = routesOf(p).map(r => r.zna).join(' ');
  const h = n + clean([p.town, p.addr, p.info, CATS[p.cat]?.n, p.cat === 'kh' ? 'Krankenhaus' : '', p.sub, extra].join(' ')) + ' ';
  Object.defineProperty(p, '_s', { value: { n, h }, enumerable: false, configurable: true });
  for (const w of h.split(' ')) if (w.length > 2 && !/\d/.test(w)) vocab.add(w);
  return p;
}

// ---------- Eigene Orte ----------
/** Eigene Orte und Markierungen setzen (kommt sonst aus dem Tresor). */
function setOwn(list = [], m = {}) {
  marks = m || {};
  own = (list || []).filter(o => o && o.id && Number.isFinite(+o.lat) && Number.isFinite(+o.lon)).map(o => index({
    id: o.id, cat: 'own', name: o.name || 'Eigener Ort', lat: +o.lat, lon: +o.lon, town: o.town || o.ort || '', addr: o.addr || '',
    info: o.note || '', sub: CATS[o.cat]?.n || '', own: true, outside: false, plan: false, cc: '', er: null,
  }));
}
function readVault() {
  let d = null;
  try { if (vault && vault.status !== 'locked') d = vault.data; } catch { /* gesperrt */ }
  setOwn(d?.own, d?.marks);
}
on('vault', readVault);

// ---------- Laden ----------
function load() {
  return loading ||= (async () => {
    const soft = (n, d) => readJson(n).catch(() => d);
    const [pts, places, meta, kl, lim] = await Promise.all([readJson('points.json'), readJson('places.json'),
      soft('meta.json', {}), readJson('plans.json').catch(() => soft('kliniken.json', {})), soft('limits.json', [])]);
    const { _alias, ...k } = kl;
    kliniken = k; alias = { ..._alias, ...meta.alias }; date = meta.date || '';
    lims = lim.map(([lat, lon, h, w, name, ref, kind]) => ({ lat, lon, h, w, name, ref, kind }));
    placeGrid = new Map();
    for (const [name, type, lat, lon] of places) {
      const key = cell(lat, lon); if (!placeGrid.has(key)) placeGrid.set(key, []);
      placeGrid.get(key).push({ name: name.split(' - ')[0], type, lat, lon });
    }
    // Die erste Zufahrt ist das Navigationsziel: allgemeine Notaufnahme vor Kinder-, Kopfklinik- und Nachteingang
    for (const k of Object.values(kliniken)) k.routes?.sort((a, b) => SPECIAL.test(norm(a.zna)) - SPECIAL.test(norm(b.zna)));
    points = pts.map(make); byId = new Map(points.map(p => [p.id, p]));
    for (const id in kliniken) { const p = byId.get(id); if (p) { p.plan = true; if (kliniken[id].routes?.length && p.er === null && p.outside) p.er = true; } }
    // Eingang auf dem Gelände belegt die Notaufnahme, wo der Klinik selbst das Merkmal fehlt
    const entries = points.filter(p => p.cat === 'zna' && !SPECIAL.test(norm(p.name)));
    for (const p of points) if (p.cat === 'kh' && p.er === null && p.outside && entries.some(z => near(p, z, 0.3))) p.er = true;
    // Ein Eingang an einem Haus ohne belegte Notaufnahme (geschlossen, unklar) belegt selbst nichts
    for (const z of entries) if (!z.outside) {
      const by = points.filter(p => p.cat === 'kh' && near(p, z, 0.3));
      if (by.length && !by.some(p => p.er === true)) z.er = by.some(p => p.er === null) ? null : false;
    }
    vocab = new Set(Object.keys(SYN).filter(w => w.length > 3)); points.forEach(index);
    try { const m = await import('./vault.js'); vault = m.vault || m.default; } catch { /* Tresor noch nicht da */ }
    if (vault) readVault();
    return catalog;
  })().catch(e => { loading = null; throw e; });
}
const near = (a, b, max) => Math.abs(a.lat - b.lat) < 0.02 && Math.abs(a.lon - b.lon) < 0.03 && km(a.lat, a.lon, b.lat, b.lon) <= max;

/** Punkt zu einer ID; kennt alte IDs (Alias) und eigene Orte. */
const get = id => byId.get(id) || own.find(p => p.id === id) || byId.get(alias[id]);

// ---------- Ziel ----------
// Ohne Notaufnahme zählen nur Zufahrten, deren Name die Einschränkung selbst nennt („nur Kinder …“)
const routesOf = p => (kliniken[p.id]?.routes || []).filter(r => p.er !== false || /\(nur /.test(r.zna));
/** Zufahrt, die zum Suchtext passt (z. B. „Kindernotaufnahme“): nur wenn der Text nicht schon den Kliniknamen meint */
function entrance(p, words) {
  const routes = routesOf(p);
  if (!routes.length || !words.length) return null;
  const rest = words.filter(w => !(p._s.n + clean(p.town)).includes(w.w));
  if (!rest.length) return null;
  const r = routes.find(r => { const t = clean(r.zna); return rest.every(w => w.alts.some(a => t.includes(a))); });
  return r ? { lat: r.lat, lon: r.lon, label: r.zna, street: r.street, side: r.side } : null;
}
/** Navigationsziel: eigene Markierung > passende/erste Notaufnahme-Route > Punkt. q wählt den Eingang. */
function target(id, q = '') {
  const p = get(id); if (!p) return null;
  const k = kliniken[p.id], m = marks[p.id];
  if (k && m) {
    const b = k.bbox;
    const ll = Array.isArray(m) ? { lon: b[0] + m[0] * (b[2] - b[0]), lat: b[3] - m[1] * (b[3] - b[1]) } : { lat: m.lat, lon: m.lon };
    // Nur auf dem Gelände: Eine fremde oder beschädigte Sicherung darf die Navigation nicht woandershin lenken
    if (ll.lon >= b[0] && ll.lon <= b[2] && ll.lat >= b[1] && ll.lat <= b[3]) return { ...ll, label: 'Notaufnahme', mine: true };
  }
  const hit = entrance(p, parse(q));
  if (hit) return hit;
  const r = routesOf(p)[0];
  if (r) return { lat: r.lat, lon: r.lon, label: r.zna, street: r.street, side: r.side, ...(k?.doubt && { doubt: true }) };
  if (p.cat === 'kh' && p.er) {
    const z = points.filter(z => z.cat === 'zna' && !SPECIAL.test(norm(z.name)) && near(p, z, 0.3))
      .sort((a, b) => km(p.lat, p.lon, a.lat, a.lon) - km(p.lat, p.lon, b.lat, b.lon))[0];
    if (z) return { lat: z.lat, lon: z.lon, label: 'Notaufnahme' };
  }
  return { lat: p.lat, lon: p.lon, label: p.name };
}

// ---------- Suche ----------
function parse(q) {
  return clean(q).split(' ').filter(Boolean).map(w => {
    const alts = [w, ...(SYN[w] || [])];
    const f = w.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u'); // „goerlitz“
    if (f !== w) alts.push(f, ...(SYN[f] || []));
    return { w, alts, num: /^\d+$/.test(w) };
  });
}
/** Abstand (mit Buchstabendrehern) zwischen w und dem besten Wortanfang von t */
function typoDist(w, t) {
  let prev2 = null, prev = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= w.length; i++) {
    const cur = [i];
    for (let j = 1; j <= t.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (w[i - 1] === t[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && w[i - 1] === t[j - 2] && w[i - 2] === t[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
    }
    prev2 = prev; prev = cur;
  }
  return Math.min(...prev);
}
const fuzzyCache = new Map();
/** Tippfehler: nur wenn das Wort nirgends vorkommt, ähnliche Wörter aus dem Bestand einsetzen */
function fuzzy(word) {
  const { w, alts, num } = word;
  if (num || w.length < 4 || alts.length > 1) return word;
  let f = fuzzyCache.get(w);
  if (!f) {
    let max = w.length >= 8 ? 2 : 1, hits = [];
    for (const t of vocab) {
      if (t.includes(w)) { hits = []; break; }
      if (t.length < w.length - max) continue;
      const d = typoDist(w, t.slice(0, w.length + max));
      if (d < max) { max = d; hits = [t]; } else if (d === max) hits.push(t);
    }
    if (fuzzyCache.size > 500) fuzzyCache.clear();
    fuzzyCache.set(w, f = hits.slice(0, 12));
  }
  return f.length ? { w, alts: [w, ...f.flatMap(t => [t, ...(SYN[t] || [])])], num } : word;
}
/** 0 = passt nicht, 1 = irgendwo, 2 = im Namen, 3 = Wortanfang im Namen */
function level(p, { alts, num }) {
  let best = 0;
  for (const a of alts) {
    if (p._s.n.includes(' ' + a)) return 3;
    if (num) { if (p._s.h.includes(' ' + a)) best = Math.max(best, 1); }
    else if (p._s.n.includes(a)) best = Math.max(best, 2);
    else if (p._s.h.includes(a)) best = Math.max(best, 1);
  }
  return best;
}
const catRank = p => p.cat === 'own' || p.cat === 'kh' ? 0 : p.cat === 'zna' ? 1 : 2;
function measure(p, origin, times, at) {
  const t = times?.get(p.id);
  const air = origin ? km(origin.lat, origin.lon, (at || p).lat, (at || p).lon) : null;
  return { point: p, km: t?.km ?? air, min: t?.min ?? null, est: !t };
}
// Ohne Fahrzeit grob aus der Luftlinie, damit beides gemeinsam sortiert werden kann
const cost = (r, times) => r.km == null ? Infinity : times ? r.min ?? r.km * 1.4 : r.km;

/** Ziele filtern und sortieren. Mit Suchtext gelten alle Kategorien. */
function query({ q = '', cats, origin, times, limit = 60 } = {}) {
  let words = parse(q);
  const all = own.length ? points.concat(own) : points;
  const found = [];
  if (!words.length) {
    const want = cats ? new Set(cats instanceof Set || Array.isArray(cats) ? cats : Object.keys(cats).filter(k => cats[k])) : null;
    for (const p of all) if (!want || want.has(p.cat)) found.push({ ...measure(p, origin, times), rank: 0 });
  } else {
    // Reine Gattungsbegriffe („kh“, „zna“) listen die Gattung nach Nähe
    const groups = words.map(w => Object.keys(CATWORDS).find(c => CATWORDS[c].includes(w.w)));
    const generic = groups.every(g => g && g === groups[0]) ? groups[0] : null;
    if (generic) {
      for (const p of all) {
        const ok = generic === 'er' ? p.er === true && (p.cat === 'kh' || p.cat === 'zna') : p.cat === generic || (p.own && p.sub === CATS[generic]?.n);
        if (ok) found.push({ ...measure(p, origin, times), rank: 0 });
      }
    } else {
      words = words.map(fuzzy);
      const phrase = ' ' + words.map(w => w.w).join(' ');
      for (const p of all) {
        let low = 3, ok = true;
        const town = ' ' + clean(p.town);
        for (const w of words) {
          let l = level(p, w); if (!l) { ok = false; break; }
          // Ein genannter Ort zählt wie ein Treffer im Namen („uniklinik dresden“)
          if (words.length > 1 && w.alts.some(a => town.startsWith(' ' + a))) l = 3;
          low = Math.min(low, l);
        }
        if (!ok) continue;
        const at = entrance(p, words);
        const rank = p._s.n === phrase + ' ' ? 4 : low === 3 || at ? 3 : low;
        found.push({ ...measure(p, origin, times, at), ...(at && { entrance: at }), rank });
      }
    }
  }
  found.sort((a, b) => b.rank - a.rank || (a.rank > 1 ? catRank(a.point) - catRank(b.point) : 0)
    || cost(a, times) - cost(b, times) || a.point.name.localeCompare(b.point.name, 'de'));
  return found.slice(0, limit).map(({ rank, ...r }) => r);
}

/** Die n nächsten Notaufnahmen: [{point,km,min,est,unsure,target}]. Der erste Eintrag trägt ggf. `nearer`. */
function nextErs(origin, times, n = 5) {
  if (!origin) return [];
  const usable = p => (p.cat === 'kh' || p.cat === 'zna') && !p.cc && !SPECIAL.test(clean(p.name)) && !/^(Psychiatrie|Neurologie)/.test(p.info);
  const clinics = points.filter(p => p.cat === 'kh' && p.er === true && usable(p));
  const sure = clinics.concat(points.filter(z => z.cat === 'zna' && z.er === true && usable(z) && !clinics.some(c => near(c, z, 0.6))));
  const unknown = points.filter(p => p.cat === 'kh' && p.er === null && usable(p));
  const rank = list => list.map(p => measure(p, origin, times)).sort((a, b) => cost(a, times) - cost(b, times));
  const ranked = rank(sure.length ? sure : unknown), found = [];
  // Mehrere Eingänge oder Einträge desselben Hauses zählen nur einmal
  for (const r of ranked) {
    if (found.length >= n) break;
    if (!found.some(f => near(f.point, r.point, 0.6) || (r.point.cat === 'zna' && r.point.name.includes(f.point.name)))) found.push(r);
  }
  const out = found.map(r => ({ ...r, unsure: !sure.length, target: target(r.point.id) }));
  // Ein deutlich näheres Haus ohne Beleg wird mitgemeldet, damit es niemand übersieht
  if (out.length && sure.length) {
    const u = rank(unknown)[0];
    if (u && cost(u, times) < cost(out[0], times) * 0.7) out[0].nearer = { point: u.point, km: u.km, min: u.min };
  }
  return out;
}
/** Nächste Notaufnahme für die Startkarte. unsure = Notaufnahme laut Daten nicht belegt. */
const nextEr = (origin, times) => nextErs(origin, times, 1)[0] || null;

// ---------- Orte ----------
const cell = (lat, lon) => Math.round(lat * 10) + ',' + Math.round(lon * 10);
function nearestPlace(lat, lon, types, maxKm) {
  let best = null, bd = maxKm;
  const r = Math.ceil(maxKm / 7), y = Math.round(lat * 10), x = Math.round(lon * 10);
  for (let i = y - r; i <= y + r; i++) for (let j = x - r; j <= x + r; j++) for (const p of placeGrid.get(i + ',' + j) || []) {
    if (!types.includes(p.type)) continue;
    const d = km(lat, lon, p.lat, p.lon); if (d <= bd) { bd = d; best = p; }
  }
  return best && { ...best, d: bd };
}
/** „Gemeinde“ oder „Gemeinde-Ortsteil“ */
function areaLabel(lat, lon) {
  const s = nearestPlace(lat, lon, 'ctv', 12), sub = nearestPlace(lat, lon, 'sq', 1.5);
  if (!s) return 'unbekannter Ort';
  return sub && sub.name !== s.name ? s.name + '-' + sub.name : s.name;
}
/** Orte entlang einer Route [[lat,lon],…] in Fahrtreihenfolge, höchstens 15 */
function townsAlong(coords, maxKm = 1.5) {
  if (!coords?.length) return [];
  const seen = new Set();
  const visit = ([lat, lon]) => { if (nearestPlace(lat, lon, 'ctvsq', maxKm)) seen.add(areaLabel(lat, lon)); };
  visit(coords[0]);
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1], b = coords[i];
    const n = Math.max(1, Math.ceil(km(a[0], a[1], b[0], b[1]) / 0.5));
    for (let j = 1; j <= n; j++) visit([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
  }
  const list = [...seen];
  // Gleichmäßig ausdünnen, Start und Ziel behalten
  return list.length <= 15 ? list : Array.from({ length: 15 }, (_, i) => list[Math.round(i * (list.length - 1) / 14)]);
}

export const catalog = {
  load, get, query, target, nextEr, nextErs, areaLabel, townsAlong, setOwn,
  /** Plan wie in kliniken.json (img relativ zu v3/) */
  plan: async id => { await load(); return kliniken[get(id)?.id] || null; },
  /** Engstellen: [{lat,lon,h,w,name,ref,kind}] */
  limits: () => lims,
  get points() { return own.length ? points.concat(own) : points; },
  get date() { return date; },
};
export default catalog;
