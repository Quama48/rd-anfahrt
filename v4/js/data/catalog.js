// Ziele, Suche und Ortsangaben. Reine Daten: eigene Orte kommen aus dem Tresor und bleiben im Speicher.
import { CATS } from './cats.js';
import { km, norm, clean, typoDist } from '../core/geo.js';
import { on } from '../core/state.js';

const BASE = new URL('../../data/', import.meta.url);
async function readJson(name) {
  const url = new URL(name, BASE);
  if (url.protocol === 'file:') return JSON.parse(await (await import('node:fs/promises')).readFile(url, 'utf8')); // node --test
  const r = await fetch(url); if (!r.ok) throw new Error(name + ': HTTP ' + r.status);
  return r.json();
}

let points = [], own = [], byId = new Map(), alias = {}, kliniken = {}, lims = [], marks = {};
let placeGrid = new Map(), placeList = [], vocab = new Set(), loading = null, vault = null, date = '';
let raw = null, prof = { stand: '', quellen: [], h: {} }, needs = [], bar = {};

// ---------- Aufbereitung ----------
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
    // Anschlussstelle: Autobahn oder Bundesstraße („A 4“), sonst ''
    ...(cat === 'az' && { road: /^[A-Z] \d+[a-z]?$/.test(parts[0]) ? parts[0] : '' }),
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

/**
 * Was das Haus laut Steckbrief kann, ist auch suchbar („stroke unit“, „urologie“) – aber nur, was es im Sinn von suits() wirklich hat.
 * Einschränkende Texte („keine eigene Stroke Unit“, „24 h nicht belegt“) stehen nie im Index: Sie fänden genau die falschen Häuser.
 */
function can(p) {
  const s = prof.h[p.id]; if (!s) return '';
  const out = (s.fach || []).map(f => FACH[f]);
  for (const d of NEED) if (d.key !== 'zna' && fits(p, d) >= (bar[d.key] || 2)) out.push(d.chip, ...WORDS[d.key] || []);
  for (const [key, c] of Object.entries(s.caps || {})) {
    const t = CAPS[key]; if (!t) continue;
    // Die Stufe nur, wenn sie einen Bedarf deckt; Zusätze (Thrombektomie, Chest Pain Unit) sind belegte Tatsachen
    if (NEED.some(d => d.cap === key && !d.flag && fits(p, d) >= (bar[d.key] || 2))) out.push(t.lvl[c[0]]?.[0]);
    out.push(...c.slice(2).map(f => key === 'brand' ? '' : t.more?.[f]));
  }
  return out.filter(Boolean).join(' ');
}
function index(p) {
  const n = ' ' + clean(p.name) + ' ';
  const k = kliniken[p.id];
  const extra = routesOf(p).map(r => r.zna).join(' ');
  const road = p.road ? p.road + ' ' + p.road.replace(' ', '') : '';
  // „keine allgemeine Notaufnahme“ darf bei der Suche nach „Notaufnahme Coswig“ kein Treffer sein
  const info = p.cat === 'kh' && p.er !== true ? p.info.split(' · ').filter(x => !/notaufnahme|notfall/i.test(x)).join(' ') : p.info;
  const h = n + clean([p.town, p.addr, info, CATS[p.cat]?.n, p.cat === 'kh' ? 'Krankenhaus' : '', p.sub, extra, can(p), road].join(' ')) + ' ';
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
  if (d && vault.status === 'open' && raw) rename(d);
}
/** Zusammengelegte oder ersetzte Ziele: Favoriten, Notizen, Markierungen und Wache im Tresor auf die gültige ID umschreiben,
 *  sonst hinge die Notiz an einer ID, die keine Ansicht mehr zeigt. */
function rename(d) {
  const to = id => typeof id === 'string' && !byId.has(id) && Object.hasOwn(alias, id) && byId.has(alias[id]) ? alias[id] : id;
  const old = [...d.favs, ...Object.keys(d.notes), ...Object.keys(d.marks), d.base].some(id => to(id) !== id);
  if (!old) return;
  vault.change(d => {
    d.favs = [...new Set(d.favs.map(to))];
    for (const id of Object.keys(d.notes)) if (to(id) !== id) { d.notes[to(id)] = [d.notes[to(id)], d.notes[id]].filter(Boolean).join('\n'); delete d.notes[id]; }
    for (const id of Object.keys(d.marks)) if (to(id) !== id) { d.marks[to(id)] ??= d.marks[id]; delete d.marks[id]; }
    d.base = to(d.base);
  }).catch(() => {});
}
on('vault', readVault);

// ---------- Laden ----------
function load() {
  return loading ||= (async () => {
    const soft = (n, d) => readJson(n).catch(() => d);
    const [pts, places, meta, kl, lim, pf, gem] = await Promise.all([readJson('points.json'), readJson('places.json'),
      soft('meta.json', {}), readJson('plans.json').catch(() => soft('kliniken.json', {})), soft('limits.json', []), soft('profile.json', null), soft('gemeinden.json', null)]);
    raw = { pts, kl, meta }; date = meta.date || '';
    lims = lim.map(([lat, lon, h, w, name, ref, kind]) => ({ lat, lon, h, w, name, ref, kind }));
    setBorders(gem);
    placeGrid = new Map(); placeList = [];
    for (const [full, type, lat, lon] of places) {
      const key = cell(lat, lon); if (!placeGrid.has(key)) placeGrid.set(key, []);
      const name = full.split(' - ')[0], p = { name, type, lat, lon, g: muniAt(lat, lon), c: clean(name) };
      placeGrid.get(key).push(p); placeList.push(p);
    }
    build(pf);
    try { const m = await import('./vault.js'); vault = m.vault || m.default; } catch { /* Tresor noch nicht da */ }
    if (vault) readVault();
    return catalog;
  })().catch(e => { loading = null; throw e; });
}
/** Ziele aus den Rohdaten und den Klinik-Steckbriefen (data/profile.json) aufbauen */
function build(pf) {
  prof = { stand: pf?.stand || '', quellen: pf?.quellen || [], h: pf?.h || {} };
  const { _alias, ...k } = raw.kl, merged = pf?.alias || {};
  kliniken = k; alias = { ..._alias, ...raw.meta.alias, ...merged };
  for (const a in alias) for (let i = 0; i < 5 && alias[alias[a]]; i++) alias[a] = alias[alias[a]];
  // Zusammengelegte Doppeleinträge: Der Plan zieht mit um, die alte ID bleibt als Alias (Favoriten!)
  for (const a in merged) if (kliniken[a] && !kliniken[alias[a]]) kliniken[alias[a]] = kliniken[a];
  // Die erste Zufahrt ist das Navigationsziel: allgemeine Notaufnahme vor Kinder-, Kopfklinik- und Nachteingang
  for (const k of Object.values(kliniken)) k.routes?.sort((a, b) => SPECIAL.test(norm(a.zna)) - SPECIAL.test(norm(b.zna)));
  const drop = new Set([...Object.keys(merged), ...pf?.weg || []]);   // weg = laut Recherche kein Krankenhaus
  points = raw.pts.filter(a => !drop.has(a[0])).concat(pf?.neu || []).map(make); byId = new Map(points.map(p => [p.id, p]));
  // Für Häuser mit Steckbrief gilt, was dort belegt ist: Notaufnahme ja/nein/zurückgenommen geht der Zielliste vor,
  // deren alte Zusätze („nur Herz-Notfälle“, Fachrichtungen laut OSM) entfallen
  for (const [id, h] of Object.entries(prof.h)) {
    const p = byId.get(id); if (!p || p.cat !== 'kh') continue;
    const was = p.er;
    if ('er' in h) p.er = h.er == null ? null : !!h.er;
    p.info = [p.er ? 'Notaufnahme' : p.er === false ? 'keine allgemeine Notaufnahme' : '', p.outside ? 'außerhalb Sachsens' : ''].filter(Boolean).join(' · ');
    // Neu belegte allgemeine Notaufnahme: Die alte Einschränkung am Eingang („nur Kinder-Notfallversorgung“) gilt nicht mehr
    const k = p.er && !was && kliniken[id];
    if (k?.routes) kliniken[id] = { ...k, routes: k.routes.map(r => ({ ...r, zna: r.zna.replace(/\s*\(nur [^)]*\)/, '') })) };
  }
  for (const id in kliniken) { const p = byId.get(id); if (p) { p.plan = true; if (kliniken[id].routes?.length && p.er === null && p.outside) p.er = true; } }
  // Eingang auf dem Gelände belegt die Notaufnahme, wo der Klinik selbst das Merkmal fehlt
  const entries = points.filter(p => p.cat === 'zna' && !SPECIAL.test(norm(p.name)));
  for (const p of points) if (p.cat === 'kh' && p.er === null && p.outside && entries.some(z => near(p, z, 0.3))) p.er = true;
  // Ein Eingang an einem Haus ohne belegte Notaufnahme (geschlossen, unklar) belegt selbst nichts
  for (const z of entries) if (!z.outside) {
    const by = points.filter(p => p.cat === 'kh' && near(p, z, 0.3));
    if (by.length && !by.some(p => p.er === true)) z.er = by.some(p => p.er === null) ? null : false;
  }
  // Solange kein Haus die strenge Stufe belegt (Herzkatheter rund um die Uhr), zählt die einfache – mit dem Zusatz „nicht belegt“
  bar = Object.fromEntries(NEED.map(d => [d.key, d.sure && !points.some(p => fits(p, d) === 2) ? 1 : 2]));
  vocab = new Set(Object.keys(SYN).filter(w => w.length > 3)); points.forEach(index);
  needs = NEED.filter(d => d.key === 'zna' || points.some(p => fits(p, d))).map(({ key, chip, sign, main }) => Object.freeze({ key, chip, sign, main: !!main }));
}
const near = (a, b, max) => Math.abs(a.lat - b.lat) < 0.02 && Math.abs(a.lon - b.lon) < 0.03 && km(a.lat, a.lon, b.lat, b.lon) <= max;

/** Punkt zu einer ID; kennt alte IDs (Alias) und eigene Orte. */
const get = id => byId.get(id) || own.find(p => p.id === id) || byId.get(alias[id]);

// ---------- Bedarf und Steckbrief ----------
// Steckbrief je Haus (data/profile.json, erzeugt von tools/profile.py):
//   {er: 1|0, eq: [Quelle…], st: Notfallstufe, tel: [[art, nr, Quelle, eigene Beschriftung?]], caps: {stroke: [Stufe, [Quelle…], Zusatz…]}, fach: […], fq: [Quelle…], anm}
// Bezeichnungen so, wie man sie im Rettungsdienst sagt. Stufe → [label, Einschränkung?, Einschränkung für sich allein lesbar?]
// In Listen steht die Einschränkung ohne Überschrift, darum dort mit dem Namen davor („Stroke Unit, Zertifikat nicht belegt“).
const CAPS = {
  stroke: { lvl: { ueberregional: ['Stroke Unit, überregional'], regional: ['Stroke Unit, regional'], telesu: ['Tele-Stroke-Unit, DSG-zertifiziert'],
    ja: ['Stroke Unit', 'Zertifikat nicht belegt'], tele: ['Schlaganfall-Telemedizin, keine eigene Stroke Unit'] },
    more: { tx: 'Thrombektomie' } },
  herz: { lvl: { pci24: ['Herzkatheter rund um die Uhr'], pci: ['Herzkatheter', '24 h nicht belegt'] }, more: { cpu: 'Chest Pain Unit', chir: 'Herzchirurgie' } },
  trauma: { lvl: { uetz: ['Überregionales Traumazentrum'], rtz: ['Regionales Traumazentrum'], ltz: ['Lokales Traumazentrum'] } },
  kind: { lvl: { klinik: ['Kinderklinik'] }, more: { zna: 'Kindernotaufnahme', its: 'Kinderintensivstation', chir: 'Kinderchirurgie' } },
  geburt: { lvl: { pnz1: ['Perinatalzentrum Level 1'], pnz2: ['Perinatalzentrum Level 2'], schwerpunkt: ['Perinataler Schwerpunkt'], klinik: ['Kreißsaal', 'kein Perinatalzentrum'] } },
  psych: { lvl: { ja: ['Psychiatrie'] }, more: { kjp: 'Kinder- und Jugendpsychiatrie' } },
  neurochir: { lvl: { ja: ['Neurochirurgie'] } },
  brand: { lvl: { zentrum: ['Zentrum für Schwerbrandverletzte'], kinder: ['Zentrum für brandverletzte Kinder', 'nur Kinder und Jugendliche', 'nur Kinder und Jugendliche'] }, more: { kinder: 'nimmt auch Kinder' } },
};
const FACH = { augen: 'Augenheilkunde', hno: 'HNO', uro: 'Urologie', mkg: 'Mund-Kiefer-Gesichtschirurgie', gyn: 'Gynäkologie', neuro: 'Neurologie',
  haut: 'Dermatologie', gefaess: 'Gefäßchirurgie', herzchir: 'Herzchirurgie', kinderchir: 'Kinderchirurgie' };
const TEL = { zna: 'Notaufnahme', kinder: 'Kindernotaufnahme', kreisssaal: 'Kreißsaal', zentrale: 'Zentrale' };
const STUFE = { 1: 'Basisnotfallversorgung', 2: 'Erweiterte Notfallversorgung', 3: 'Umfassende Notfallversorgung' };
// cap: Fähigkeit im Steckbrief · sure: nur diese Stufen decken den Bedarf sicher · flag: Zusatz muss belegt sein · test: eigene Bedingung
// fach: Fachabteilung genügt
// door: Eingang im Klinikplan, der für diesen Bedarf der richtige ist
const NEED = [
  { key: 'zna', chip: 'Notaufnahme', sign: 'Nächste Notaufnahme', main: true },
  // Nur telemedizinisch angebundene Häuser haben keine Stroke Unit: nie als Ziel, höchstens als Hinweis „näher“
  { key: 'stroke', chip: 'Schlaganfall', sign: 'Nächste Stroke Unit', main: true, cap: 'stroke', sure: ['ueberregional', 'regional', 'telesu', 'ja'] },
  // Ein Katheterlabor ohne belegte 24-h-Bereitschaft ist nachts eine Falle: zählt nicht, wird aber als „näher“ gemeldet
  { key: 'herz', chip: 'Herz', sign: 'Nächster Herzkatheter', main: true, cap: 'herz', sure: ['pci24'], door: /herz/ },
  { key: 'trauma', chip: 'Trauma', sign: 'Nächstes Traumazentrum', main: true, cap: 'trauma' },
  { key: 'kind', chip: 'Kind', sign: 'Nächste Kinderklinik', main: true, cap: 'kind', door: /kinder/ },
  { key: 'geburt', chip: 'Geburt', sign: 'Nächster Kreißsaal', main: true, cap: 'geburt', door: /kreisssaal|geburt|entbindung/ },
  { key: 'psych', chip: 'Psychiatrie', sign: 'Nächste Psychiatrie', main: true, cap: 'psych' },
  { key: 'tx', chip: 'Thrombektomie', sign: 'Nächste Thrombektomie', cap: 'stroke', flag: 'tx' },
  { key: 'neurochir', chip: 'Neurochirurgie', sign: 'Nächste Neurochirurgie', cap: 'neurochir' },
  // Erwachsene und Kinder getrennt: Die Kinderzentren (Unikliniken) nehmen keine Erwachsenen und umgekehrt
  { key: 'brand', chip: 'Verbrennung', sign: 'Nächstes Zentrum für Schwerbrandverletzte', cap: 'brand', test: c => c[0] === 'zentrum' },
  { key: 'brandkind', chip: 'Verbrennung Kind', sign: 'Nächstes Zentrum für brandverletzte Kinder', cap: 'brand', test: c => c[0] === 'kinder' || c.includes('kinder', 2) },
  { key: 'kjp', chip: 'Kinderpsychiatrie', sign: 'Nächste Kinder- und Jugendpsychiatrie', cap: 'psych', flag: 'kjp' },
  { key: 'herzchir', chip: 'Herzchirurgie', sign: 'Nächste Herzchirurgie', cap: 'herz', flag: 'chir', fach: 'herzchir', door: /herz/ },
  { key: 'kinderchir', chip: 'Kinderchirurgie', sign: 'Nächste Kinderchirurgie', cap: 'kind', flag: 'chir', fach: 'kinderchir', door: /kinder/ },
  { key: 'gefaess', chip: 'Gefäßchirurgie', sign: 'Nächste Gefäßchirurgie', fach: 'gefaess' },
  { key: 'neuro', chip: 'Neurologie', sign: 'Nächste Neurologie', fach: 'neuro' },
  { key: 'gyn', chip: 'Gynäkologie', sign: 'Nächste Gynäkologie', fach: 'gyn' },
  { key: 'uro', chip: 'Urologie', sign: 'Nächste Urologie', fach: 'uro' },
  { key: 'augen', chip: 'Augen', sign: 'Nächste Augenklinik', fach: 'augen' },
  { key: 'hno', chip: 'HNO', sign: 'Nächste HNO-Klinik', fach: 'hno' },
  { key: 'mkg', chip: 'MKG', sign: 'Nächste MKG-Chirurgie', fach: 'mkg' },
  { key: 'haut', chip: 'Haut', sign: 'Nächste Hautklinik', fach: 'haut' },
];
const needDef = key => NEED.find(d => d.key === key);
// Wörter, die im Suchfeld einen Bedarf meinen (klein, ohne Umlaute, ß = ss): Die Suche zeigt dann dieselbe Liste wie die Bedarfstaste
const WORDS = {
  stroke: ['schlaganfall', 'stroke', 'strokeunit', 'apoplex', 'hirninfarkt', 'hirnschlag'],
  herz: ['herz', 'herzinfarkt', 'infarkt', 'stemi', 'nstemi', 'herzkatheter', 'katheter', 'katheterlabor', 'pci', 'myokardinfarkt'],
  trauma: ['trauma', 'polytrauma', 'schockraum', 'schwerverletzt', 'schwerverletzte', 'traumazentrum'],
  kind: ['kind', 'kinder', 'kinderklinik', 'kindernotaufnahme', 'kindernotfallaufnahme', 'kinderkrankenhaus', 'padiatrie', 'kina'],
  geburt: ['geburt', 'kreisssaal', 'kreissaal', 'entbindung', 'geburtshilfe', 'geburtsklinik', 'entbindungsklinik', 'wehen'],
  psych: ['psychiatrie', 'psych', 'psychiatrisch', 'psychiatrische'],
  tx: ['thrombektomie'],
  neurochir: ['neurochirurgie', 'neurochirurgisch'],
  brand: ['verbrennung', 'verbrennungen', 'brandverletzt', 'brandverletzte', 'schwerbrandverletzt', 'schwerbrandverletzte', 'brandverletztenzentrum'],
  kjp: ['kinderpsychiatrie', 'jugendpsychiatrie', 'kjp'],
  herzchir: ['herzchirurgie'],
  kinderchir: ['kinderchirurgie'],
  gefaess: ['gefasschirurgie', 'gefass'],
  neuro: ['neurologie'],
  gyn: ['gynakologie', 'gyn', 'frauenklinik', 'frauenheilkunde'],
  uro: ['urologie'],
  augen: ['augen', 'augenklinik', 'augenheilkunde'],
  hno: ['hno'],
  mkg: ['mkg', 'kieferchirurgie', 'gesichtschirurgie'],
  haut: ['haut', 'hautklinik', 'dermatologie'],
};
const WORD_NEED = new Map(Object.entries(WORDS).flatMap(([k, ws]) => ws.map(w => [w, k])));
// Zwei Bedarfswörter zusammen: „verbrennung kind“, „kinder psychiatrie“, „herz chirurgie“
const PAIRS = { 'brand+kind': 'brandkind', 'kind+psych': 'kjp', 'chir+kind': 'kinderchir', 'chir+herz': 'herzchir', 'chir+gefaess': 'gefaess', 'chir+neuro': 'neurochir', 'kind+kjp': 'kjp', 'kind+kinderchir': 'kinderchir' };
// Wörter ohne eigene Aussage neben einem Bedarfswort („stroke unit“, „nächste kinderklinik“)
const FILLER = new Set(['unit', 'nachste', 'nachster', 'nachstes', 'mit', 'fur', 'zentrum', 'klinik', 'krankenhaus', 'station', 'und']);
/** Bedarf, den ein einzelnes Wort meint: genau, als Anfang (ab 6 Zeichen) oder mit einem Tippfehler (ab 7 Zeichen) */
function wordNeed(w) {
  if (WORD_NEED.has(w)) return WORD_NEED.get(w);
  if (w === 'chirurgie') return 'chir';
  if (w.length < 6) return null;
  let best = null;
  for (const [t, k] of WORD_NEED) if (t.startsWith(w) && (!best || t.length < best[0].length)) best = [t, k];
  if (best) return best[1];
  if (w.length < 7 || vocab.has(w)) return null;
  for (const [t, k] of WORD_NEED) if (t.length >= w.length - 1 && typoDist(w, t.slice(0, w.length + 1)) <= 1) return k;
  return null;
}
/** Suchtext → {d: Bedarf, rest: übrige Wörter (Ort, Klinikname)} oder null */
function needQuery(q) {
  const keys = new Set(), rest = [];
  for (const w of parse(q)) {
    const k = wordNeed(w.w) || (w.alts.length > 1 && w.alts.map(wordNeed).find(Boolean));
    if (k) keys.add(k); else if (!FILLER.has(w.w)) rest.push(w);
  }
  if (!keys.size || keys.size > 2) return null;
  const key = keys.size === 1 ? [...keys][0] : PAIRS[[...keys].sort().join('+')];
  const d = key && key !== 'chir' && needs.some(n => n.key === key) && needDef(key);
  if (!d) return null;
  if (rest.length && !points.some(p => fits(p, d) >= (bar[d.key] || 2) && named(p, rest))) return null;
  return { d, rest };
}
/** Alle Wörter stehen als Wortanfang im Namen oder Ort des Hauses („leipzig“, „uniklinik dresden“) */
const named = (p, words) => { const t = p._s.n + clean(p.town) + ' '; return words.every(w => w.alts.some(a => t.includes(' ' + a))); };
/** Bedarf (Schlüssel aus NEEDS), den der Suchtext meint – „schlaganfall“, „Kreißsaal Leipzig“, „stemi“ – oder null. */
const needOf = q => needQuery(q)?.d.key || null;
// Als „nächste Notaufnahme“ taugen nur allgemeine Häuser im Inland
const general = p => (p.cat === 'kh' || p.cat === 'zna') && !p.cc && !SPECIAL.test(clean(p.name)) && !/^(Psychiatrie|Neurologie)/.test(p.info);
/** 2 = Haus deckt den Bedarf laut Quelle, 1 = Fähigkeit da, aber mit Einschränkung (Herzkatheter ohne belegte 24 h), 0 = nein/nicht belegt */
function fits(p, d) {
  if (d.key === 'zna') return p.er === true && general(p) ? 2 : 0;
  const h = prof.h[p.id]; if (!h) return 0;
  if (d.fach && h.fach?.includes(d.fach)) return 2;
  const c = d.cap && h.caps?.[d.cap]; if (!c) return 0;
  if (d.flag) return c.includes(d.flag, 2) ? 2 : 0;
  if (d.test) return d.test(c) ? 2 : 0;
  return !d.sure || d.sure.includes(c[0]) ? 2 : 1;
}
/** Deckt das Ziel den Bedarf laut Quellen? Unbekannter Bedarf: nein. */
function suits(point, need) {
  const d = needDef(need), p = point && get(point.id);
  return !!(d && p && fits(p, d) >= (bar[d.key] || 2));
}
/** alone: detail muss ohne die Überschrift (label) verständlich sein – so steht es in Bedarfslisten und Suchtreffern */
function capText(key, c, alone = false) {
  const t = CAPS[key], [label, limit, own] = t?.lvl[c[0]] || [];
  if (!label) return null;
  // „auch Kinder“ sagt bei einem reinen Kinderzentrum nichts
  return { label, detail: [limit && alone ? own || label + ', ' + limit : limit,
    ...c.slice(2).filter(f => !(key === 'brand' && c[0] === 'kinder')).map(f => t.more?.[f])].filter(Boolean).join(' · ') };
}
const source = i => {
  const q = prof.quellen[i]; if (!q) return null;
  let host = ''; try { host = new URL(q[1]).hostname.replace(/^www\./, ''); } catch { /* ohne Adresse */ }
  return { titel: q[0] || host, url: q[1] || '' };
};
const sources = list => (list || []).map(source).filter(Boolean);
/** Wofür das Haus bei diesem Bedarf steht: {label, detail}; detail ist für sich allein verständlich */
function capFor(p, d) {
  const h = prof.h[p.id], c = d.cap && h?.caps?.[d.cap];
  return c && capText(d.cap, c, true) || (d.fach && h?.fach?.includes(d.fach) ? { label: FACH[d.fach], detail: '' } : null);
}
/**
 * Steckbrief einer Klinik aus belegten Angaben; null, wenn es keinen gibt.
 * @returns {{er:boolean|null, erSrc:{titel,url}[], stufe:number|null, stufeLabel:string, tel:{art,label,nr,src}[],
 *   caps:{key,label,detail,src:{titel,url}[]}[], fach:{key,label}[], fachSrc:{titel,url}[], stand:string, anm:string}|null}
 */
function profile(id) {
  const p = get(id), h = p && prof.h[p.id]; if (!h) return null;
  const caps = [];
  for (const key of Object.keys(CAPS)) {
    const c = h.caps?.[key], t = c && capText(key, c);
    if (t) caps.push({ key, ...t, src: sources(c[1]) });
  }
  return {
    er: h.er == null ? null : !!h.er, erSrc: sources(h.eq), stufe: h.st || null, stufeLabel: STUFE[h.st] || '',
    tel: (h.tel || []).map(([art, nr, q, label]) => ({ art, label: label || TEL[art] || 'Telefon', nr, src: source(q) })),
    caps, fach: (h.fach || []).filter(k => FACH[k]).map(key => ({ key, label: FACH[key] })), fachSrc: sources(h.fq), stand: prof.stand, anm: h.anm || '',
  };
}
/** Eingang für den Bedarf (Kindernotaufnahme, Kreißsaal …), sonst das übliche Navigationsziel */
function door(p, d) {
  const r = d.door && (kliniken[p.id]?.routes || []).find(r => d.door.test(clean(r.zna)));
  return r ? { lat: r.lat, lon: r.lon, label: r.zna, street: r.street, side: r.side } : target(p.id);
}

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

/** Häuser, die den Bedarf decken, nach Fahrzeit: Grundlage der Bedarfstaste (nextFor) und der Bedarfssuche (query) */
function housesFor(d, origin, times) {
  const sure = [], maybe = [];
  for (const p of points) { const f = fits(p, d); if (f) (f === 2 ? sure : maybe).push(p); }
  // Kein Zusammenfassen nach Nähe: Nachbarn auf einem Gelände (Herzzentrum neben Uniklinikum) sind verschiedene Häuser
  const rank = list => list.map(p => measure(p, origin, times)).sort((a, b) => cost(a, times) - cost(b, times));
  const full = r => ({ ...r, target: door(r.point, d), cap: capFor(r.point, d), ...(!sure.length && { unsure: true }) });
  return { list: rank(sure.length ? sure : maybe).map(full), maybe: sure.length ? rank(maybe) : [] };
}
const ROAD = /^(?:(a|b|s)|bab|autobahn) ?(\d{1,3}[a-z]?)(?: (.+))?$/;
/** „A4“, „a 4“, „A 4 Wilsdruff“: Anschlussstellen dieser Straße nach Nähe (leer, wenn dort keine bekannt ist); null, wenn der Text keine Straße meint */
function junctions(q, origin, times) {
  const m = ROAD.exec(clean(q)); if (!m) return null;
  const road = (m[1] || 'a').toUpperCase() + ' ' + m[2], rest = m[3] ? parse(m[3]).map(fuzzy) : [];
  // Unbekannte Straße: lieber nichts als die Treffer der Textsuche für „a“ und „99“
  return points.filter(p => p.cat === 'az' && p.road === road && rest.every(w => level(p, w)))
    .map(p => measure(p, origin, times)).sort((a, b) => cost(a, times) - cost(b, times) || a.point.name.localeCompare(b.point.name, 'de'));
}

/**
 * Ziele filtern und sortieren. Mit Suchtext gelten alle Kategorien. need: nur Häuser, die den Bedarf decken.
 * Meint der Suchtext selbst einen Bedarf (needOf), kommen dieselben Häuser in derselben Reihenfolge wie bei nextFor,
 * jede Zeile mit `need` (Schlüssel), `cap` ({label, detail}), `target` (passender Eingang) und, wenn das nicht der übliche Eingang ist,
 * `entrance`; ein Ort oder Klinikname dabei grenzt ein.
 * „A 4“ listet die Anschlussstellen dieser Autobahn nach Nähe.
 */
function query({ q = '', cats, origin, times, limit = 60, need } = {}) {
  let words = parse(q);
  const asked = !need && words.length ? needQuery(q) : null;
  // entrance wie bei der Textsuche: der Eingang für diesen Bedarf, wenn es nicht der übliche ist
  if (asked) return housesFor(asked.d, origin, times).list.filter(r => named(r.point, asked.rest)).slice(0, limit)
    .map(r => {
      // Eigener Eingang für diesen Bedarf: Zeit bis dorthin (steht unter „<id>@<lat>,<lon>“), wie Wegweiser und Zielansicht
      const own = r.target.label !== target(r.point.id).label, t = own && times?.get(`${r.point.id}@${r.target.lat},${r.target.lon}`);
      return { ...r, ...(t && { km: t.km, min: t.min }), need: asked.d.key, ...(own && { entrance: r.target }) };
    });
  const az = !need && words.length ? junctions(q, origin, times) : null;
  if (az) return az.slice(0, limit);
  const d = need && (needDef(need) || { key: need });
  const all = d ? points.filter(p => fits(p, d) >= (bar[d.key] || 2)) : own.length ? points.concat(own) : points;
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
  const usable = general;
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
/**
 * Die n nächsten Häuser für einen Bedarf: [{point,km,min,est,target,cap:{label,detail}|null,unsure?,nearer?,higher?}].
 * 'zna' wie nextErs(). Sonst nur Häuser mit belegter Fähigkeit, nach Fahrzeit; target ist der passende Eingang.
 * unsure = bisher belegt kein Haus die strenge Stufe (Herzkatheter: 24 h), dann zählen alle mit der Einschränkung in cap.detail;
 * nearer am ersten = näheres Haus mit dieser Einschränkung.
 * higher am ersten (nur 'trauma') = {point,km,min,cap}: nächstes Haus einer höheren Traumastufe, wenn das erste nicht überregional ist.
 */
function nextFor(need, origin, times, n = 4) {
  const d = needDef(need);
  if (!d || d.key === 'zna') return nextErs(origin, times, n).map(r => ({ ...r, cap: null }));
  if (!origin) return [];
  const { list, maybe } = housesFor(d, origin, times), out = list.slice(0, n), u = maybe[0];
  if (out.length && u && cost(u, times) < cost(out[0], times) * 0.85) out[0].nearer = { point: u.point, km: u.km, min: u.min, cap: capFor(u.point, d) };
  // Trauma: Das nächste Haus ist oft nur ein lokales Zentrum. Das nächste einer höheren Stufe steht dabei, damit es niemand übersieht.
  if (d.key === 'trauma' && out.length) {
    const lvl = r => TRAUMA.indexOf(prof.h[r.point.id]?.caps?.trauma?.[0]), up = lvl(out[0]) > 0 && list.find(r => lvl(r) >= 0 && lvl(r) < lvl(out[0]));
    if (up) out[0].higher = { point: up.point, km: up.km, min: up.min, cap: up.cap };
  }
  return out;
}
const TRAUMA = ['uetz', 'rtz', 'ltz'];   // von hoch nach niedrig
/** Nur für Tests und Werkzeuge: Steckbriefe (Format data/profile.json) ersetzen, null = keine */
function setProfile(pf) {
  if (!raw) throw new Error('erst load()');
  build(pf); own.forEach(index);
}

// ---------- Orte ----------
// Gemeindegrenzen (data/gemeinden.json, tools/gemeinden.py): Die Gemeinde kommt aus der Fläche, nicht vom nächsten Ortspunkt –
// sonst hieße Radebeul-Kötzschenbroda „Friedewald-Kötzschenbroda“. Der Standort wird so durchgesagt.
let munis = [], muniCells = new Map(), muniQ = 1e-4, lastMuni = -1;
const MC = 0.05;   // Rasterzelle in Grad für die Vorauswahl
function setBorders(d) {
  munis = []; muniCells = new Map(); lastMuni = -1;
  if (d?.v !== 1) return;
  muniQ = d.q;
  for (const [name, rings] of d.g) {
    const m = { name, rings: [], s: Infinity, w: Infinity, n: -Infinity, e: -Infinity };
    for (const r of rings) {
      const ys = new Int32Array(r.length / 2), xs = new Int32Array(r.length / 2);
      for (let i = 0, y = 0, x = 0; i < ys.length; i++) {
        ys[i] = y += r[2 * i]; xs[i] = x += r[2 * i + 1];
        if (y < m.s) m.s = y; if (y > m.n) m.n = y; if (x < m.w) m.w = x; if (x > m.e) m.e = x;
      }
      m.rings.push([ys, xs]);
    }
    const k = MC / muniQ, id = munis.push(m) - 1;
    for (let i = Math.floor(m.s / k); i <= Math.floor(m.n / k); i++) for (let j = Math.floor(m.w / k); j <= Math.floor(m.e / k); j++) {
      const key = i * 10000 + j; if (!muniCells.has(key)) muniCells.set(key, []);
      muniCells.get(key).push(id);
    }
  }
}
/** Liegt (y, x) in der Gemeinde? Ungerade Zahl von Ringen = innen (Enklaven sind eigene Ringe). */
function inMuni(m, y, x) {
  if (y < m.s || y > m.n || x < m.w || x > m.e) return false;
  let inside = false;
  for (const [ys, xs] of m.rings) for (let i = 0, j = ys.length - 1; i < ys.length; j = i++)
    if (ys[i] > y !== ys[j] > y && x < (xs[j] - xs[i]) * (y - ys[i]) / (ys[j] - ys[i]) + xs[i]) inside = !inside;
  return inside;
}
/** Index der Gemeinde, in der der Punkt liegt, oder -1 (außerhalb der bekannten Grenzen: Ausland, Rand) */
function muniAt(lat, lon) {
  const y = lat / muniQ, x = lon / muniQ;
  // Entlang einer Route liegt der nächste Punkt meist in derselben Gemeinde
  if (lastMuni >= 0 && inMuni(munis[lastMuni], y, x)) return lastMuni;
  for (const id of muniCells.get(Math.floor(lat / MC) * 10000 + Math.floor(lon / MC)) || []) if (inMuni(munis[id], y, x)) return lastMuni = id;
  return -1;
}

const cell = (lat, lon) => Math.round(lat * 10) + ',' + Math.round(lon * 10);
function nearestPlace(lat, lon, types, maxKm, ok) {
  let best = null, bd = maxKm;
  const r = Math.ceil(maxKm / 7), y = Math.round(lat * 10), x = Math.round(lon * 10);
  for (let i = y - r; i <= y + r; i++) for (let j = x - r; j <= x + r; j++) for (const p of placeGrid.get(i + ',' + j) || []) {
    if (!types.includes(p.type) || ok && !ok(p)) continue;
    const d = km(lat, lon, p.lat, p.lon); if (d <= bd) { bd = d; best = p; }
  }
  return best && { ...best, d: bd };
}
/**
 * „Gemeinde“ oder „Gemeinde-Ortsteil“. Die Gemeinde stammt aus den Gemeindegrenzen; der Ortsteil ist der nächste Ortspunkt
 * derselben Gemeinde im Umkreis von 2 km. Außerhalb der bekannten Grenzen (Ausland, Teile des Rands): der nächste Ort dort, ohne Ortsteil.
 */
function areaLabel(lat, lon) {
  if (!munis.length) {   // ohne Grenzdatei wie bis v3
    const s = nearestPlace(lat, lon, 'ctv', 12), sub = nearestPlace(lat, lon, 'sq', 1.5);
    return !s ? 'unbekannter Ort' : sub && sub.name !== s.name ? s.name + '-' + sub.name : s.name;
  }
  const g = muniAt(lat, lon);
  if (g < 0) return nearestPlace(lat, lon, 'ctv', 12, p => p.g < 0)?.name || 'unbekannter Ort';
  // Im Kernort (der Punkt mit dem Namen der Gemeinde ist der nächste) steht kein Ortsteil; Großstädte zeigen immer den Stadtteil
  const name = munis[g].name, sub = nearestPlace(lat, lon, 'tvhsq', 2, p => p.g === g);
  return !sub || name.startsWith(sub.name) ? name : sub.name.startsWith(name) ? sub.name : name + '-' + sub.name;   // „Stollberg/Erzgebirge“, „Freiberg Süd“
}
const KIND = { c: 'Stadt', t: 'Stadt', v: 'Ort', h: 'Ort', s: 'Stadtteil', q: 'Stadtteil' };
/** Wie areaLabel(), aber für den Ort selbst: „Moritzburg“, „Radebeul-Wahnsdorf“ */
function placeLabel(p) {
  const g = munis[p.g]?.name;
  return !g || g.startsWith(p.name) ? g || p.name : p.name.startsWith(g) ? p.name : g + '-' + p.name;
}
/**
 * Orte suchen (Ortsmitte aus data/places.json): [{name, label, type, lat, lon, km}], Nähe zuerst.
 * label = „Gemeinde“ oder „Gemeinde-Ortsteil“ wie areaLabel(); gleichnamige Orte in verschiedenen Gemeinden stehen getrennt.
 * type = 'Stadt' | 'Ort' | 'Stadtteil'; km = Luftlinie ab origin oder null. Reihenfolge: die Stadt, die genau so heißt; dann nach Nähe,
 * was so heißt, das Wort ganz enthält („Neustadt“ → „Äußere Neustadt“) oder als Stadt so anfängt; dann Namensanfang; dann Wortanfang.
 * Findet sich nichts, gilt ein Tippfehler (ab 8 Zeichen zwei) wie in der Zielsuche.
 */
function places(q, origin, limit = 5) {
  const c = clean(q), f = c.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u'), forms = f === c ? [c] : [c, f];
  if (c.length < 2) return [];
  let found = [];
  for (const p of placeList) {
    let rank = 0;
    for (const t of forms) {
      const town = p.type === 'c' || p.type === 't';
      rank = Math.max(rank, p.c === t ? town ? 5 : 3 : t.length < 3 ? 0 : (' ' + p.c + ' ').includes(' ' + t + ' ') || town && p.c.startsWith(t) ? 3
        : p.c.startsWith(t) ? 2 : p.c.includes(' ' + t) ? 1 : 0);
    }
    if (rank) found.push({ p, rank });
  }
  if (!found.length && c.length >= 4 && !/\d/.test(c)) {
    let max = c.length >= 8 ? 2 : 1;
    for (const p of placeList) {
      if (p.c.length < c.length - max) continue;
      const d = Math.min(...forms.map(t => typoDist(t, p.c.slice(0, t.length + max))));
      if (d < max) { max = d; found = [{ p, rank: 0 }]; } else if (d === max) found.push({ p, rank: 0 });
    }
  }
  const SIZE = 'ctvsqh';
  for (const r of found) r.km = origin ? km(origin.lat, origin.lon, r.p.lat, r.p.lon) : null;
  found.sort((a, b) => b.rank - a.rank || (origin ? a.km - b.km : SIZE.indexOf(a.p.type) - SIZE.indexOf(b.p.type)) || a.p.name.localeCompare(b.p.name, 'de'));
  const out = [], seen = new Set();
  for (const { p, km: d } of found) {
    if (out.length >= limit) break;
    const label = placeLabel(p), key = p.name + '|' + label;
    if (seen.has(key)) continue;   // derselbe Ort doppelt erfasst
    seen.add(key); out.push({ name: p.name, label, type: KIND[p.type] || 'Ort', lat: p.lat, lon: p.lon, km: d });
  }
  return out;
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
  load, get, query, target, nextEr, nextErs, nextFor, suits, needOf, profile, places, areaLabel, townsAlong, setOwn, setProfile,
  /** Gemeinde an einem Punkt laut Gemeindegrenzen oder '' (Ausland, unbekannt) */
  town: (lat, lon) => munis[muniAt(lat, lon)]?.name || '',
  /** Bedarfe mit mindestens einem Haus: [{key, chip, sign, main}]; main = Taste auf dem Start, sonst unter „Mehr“. Vor load(): nur Notaufnahme. */
  get NEEDS() { return needs.length ? needs : needs = [Object.freeze((({ key, chip, sign }) => ({ key, chip, sign, main: true }))(NEED[0]))]; },
  /** Plan wie in kliniken.json (img relativ zu v4/) */
  plan: async id => { await load(); return kliniken[get(id)?.id] || null; },
  /** Engstellen: [{lat,lon,h,w,name,ref,kind}] */
  limits: () => lims,
  get points() { return own.length ? points.concat(own) : points; },
  get date() { return date; },
};
export default catalog;
