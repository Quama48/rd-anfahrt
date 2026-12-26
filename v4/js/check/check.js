// Baustellen-Check: berechnete Route gegen amtliche Meldungen, Engstellen und (mit API-Key) Websuche durch Claude.
// An Claude gehen nur: Start und privates Ziel auf rund 1 km genau, Ortsnamen, Straßennummern, Datum, Fahrzeugmaße.
import { state, origin, on, emit, LS } from '../core/state.js';
import { coarse, dist, distToLine } from '../core/geo.js';
import { catalog } from '../data/catalog.js';
import { vault } from '../data/vault.js';
import { router } from '../route/router.js';
import * as autobahn from './autobahn.js';
import * as land from './land.js';
import { overlap, lineKm } from './match.js';
import { ask, modelOf, netError, safeText, usage, testKey, MODELS } from './claude.js';

const TTL = 3 * 3600e3;
/** Gehört immer ans Ergebnis */
export const HINT = 'Google Maps kann anders fahren. Ohne Gewähr, Meldungen können fehlen oder veraltet sein.';

/**
 * @typedef {object} Rec
 * @property {'running'|'done'|'error'} state
 * @property {number} t Zeitpunkt
 * @property {string} destId
 * @property {string} start Ortsname
 * @property {string} dest Zielname (privat: nur „Eigener Ort“)
 * @property {boolean} exact true = berechnete Route, false = nur Luftlinie
 * @property {{id,road,title,sub,blocked,text,zeitraum,narrow?}[]} autobahn Autobahn GmbH; narrow = Durchfahrtsbreite in m, zu schmal
 * @property {{id,title,sub,blocked,text,zeitraum}[]} land Baustelleninformationssystem
 * @property {string|null} landStand Datum dieser Daten, „23.12.2026“
 * @property {{h,w,name,lat,lon,bad}[]} limits Engstellen auf der Route
 * @property {{ergebnis:string, meldungen:{ort,strasse,art,zeitraum,auf_strecke,url}[]}=} result Claude; url '' = Quelle nicht bestätigt
 * @property {string[]} warnings jede Warnung heißt: Prüfung unvollständig
 * @property {string=} error
 * @property {string[]=} citations
 * @property {{usd,searches,fetches,unknown}=} cost
 */

// ---------- Strecke ----------
const meter = n => n.toFixed(2).replace('.', ',') + ' m';
/** Privat ist auch ein Start, der auf einem eigenen Ort liegt („Von hier starten“), und die eigene Wache: wohin man täglich zurückfährt, verrät den Arbeitsort */
const isPrivate = (point, start) => !!point.own || point.id === vault.data.base || (!!state.ref && vault.data.own.some(o => dist(o, start) < 0.05));
const destOf = p => catalog.target(p.id) || { lat: p.lat, lon: p.lon };

/** Beschreibung für Claude. Einzige Stelle, an der der Text entsteht, der das Gerät verlässt. */
function describe(point, start, route) {
  const a = coarse(start), b = coarse(destOf(point)), s = state.settings;
  const from = catalog.areaLabel(a.lat, a.lon), area = catalog.areaLabel(b.lat, b.lon);
  const coord = c => `ca. ${c.lat.toFixed(2)}, ${c.lon.toFixed(2)}, ±1 km`;
  const towns = catalog.townsAlong(route ? route.coords : [[a.lat, a.lon], [b.lat, b.lon]], route ? 1.5 : 2.5);
  const refs = route ? route.refs.filter(r => /^[ABSKL] ?\d+[a-z]?$/.test(r)) : [];
  return [
    'Datum: ' + new Date().toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }),
    `Start: Bereich ${from} (${coord(a)})`,
    'Ziel: ' + (point.own ? `Bereich ${area} (${coord(b)})` : [point.name, point.town].filter(Boolean).join(', ')),
    route ? `Berechnete Route: ca. ${Math.max(1, Math.round(route.km))} km` : `Luftlinie: ca. ${Math.max(1, Math.round(dist(a, b)))} km, Route unbekannt`,
    (route ? 'Orte an der Strecke: ' : 'Orte im Korridor: ') + (towns.join(', ') || from),
    refs.length && 'Straßen auf der Route: ' + refs.slice(0, 20).join(', '),
    `Fahrzeug: Rettungswagen, Höhe ${meter(s.vh)}, Breite ${meter(s.vw)} inkl. Spiegel`,
  ].filter(Boolean).join('\n');
}

/** Bekanntes für Claude: von Landesdaten nur Straßennummern, Straßennamen würden ein privates Ziel zu genau verraten */
function knownText(rec) {
  const out = rec.autobahn.map(w => `${w.title} ${w.sub}`.trim());
  for (const w of rec.land) { const ref = /\b[BSK] ?\d{1,4}\b/.exec(w.title); if (ref) out.push(`${ref[0]}: ${w.sub}`); }
  return [...new Set(out)].join('; ') || 'nichts';
}

/** Ergebnis oder null; hängt nie */
function settle(p) {
  let timer;
  return Promise.race([p, new Promise(r => { timer = setTimeout(r, 20e3, null); })]).catch(() => null).finally(() => clearTimeout(timer));
}
const routes = new Map(); // Schlüssel → Route, auch für question()
router.onClosures?.(() => routes.clear());   // andere Sperrungen, andere Umfahrung
async function routeFor(key, start, point) {
  if (routes.has(key)) return routes.get(key);
  if (!await settle(router.ready)) return null;
  const { vh, vw } = state.settings;
  const r = await settle(router.route(start, destOf(point), { vh, vw }));
  if (!r?.coords?.length) return null;
  if (routes.size > 20) routes.clear();
  routes.set(key, r);
  return r;
}

// ---------- Verlauf ----------
// Prüfungen zu eigenen Orten bleiben im Arbeitsspeicher, damit localStorage nichts über sie verrät.
const recs = new Map(Object.entries(LS.get('checks', {})));
// Abgelaufene Prüfungen gleich beim Start vergessen: Sie verraten sonst grob, wo man wann war
for (const [k, r] of recs) if (!(Date.now() - r?.t < TTL)) recs.delete(k);
LS.set('checks', Object.fromEntries(recs));
const live = new Map(); // Schlüssel → laufende Prüfung
const logs = new Map(); // Schlüssel → Diagnose, nur im Speicher
let last = null;
for (const r of recs.values()) if (r.state === 'running') {
  r.state = 'error'; r.error = 'Prüfung unterbrochen, weil die App geschlossen wurde.'; r.cost = { usd: 0, searches: 0, fetches: 0, unknown: true };
}
const drop = k => { recs.delete(k); logs.delete(k); };
function save(key, rec) {
  recs.set(key, rec);
  for (const [k, r] of recs) if (!live.has(k) && (Date.now() - r.t > TTL || (r.private && vault.status === 'locked'))) drop(k);
  LS.set('checks', Object.fromEntries([...recs].filter(([, r]) => !r.private).slice(-20)));
  emit('check');
}
// Beim Sperren auch private Verläufe vergessen. Wird ein Ziel zur eigenen Wache, gelten auch seine älteren Prüfungen als privat.
on('vault', () => {
  const base = vault.status === 'open' && vault.data.base;
  if (base && [...recs.values()].some(r => r.destId === base && !r.private)) {
    for (const r of recs.values()) if (r.destId === base) r.private = true;
    LS.set('checks', Object.fromEntries([...recs].filter(([, r]) => !r.private).slice(-20)));
  }
  if (vault.status !== 'locked') return;
  for (const [k, r] of recs) if (r.private && !live.has(k)) drop(k);
  routes.clear(); emit('check');
});

function keyOf(point, start) {
  const a = coarse(start), b = coarse(destOf(point)), s = state.settings;
  return [a.lat, a.lon, point.id, b.lat, b.lon, s.vh, s.vw, modelOf(s.model), s.restrict, s.restrict ? s.domains : ''].join('_');
}
/** Passendes Ergebnis: gleicher Start oder ein Punkt auf der schon geprüften Route (unterwegs nicht neu bezahlen) */
function find(point, start) {
  const fresh = r => r && (r.state === 'running' || Date.now() - r.t < TTL);
  const key = keyOf(point, start), hit = recs.get(key);
  if (fresh(hit)) return { key, rec: hit };
  const tail = '_' + key.split('_').slice(2).join('_');
  let best = null;
  for (const [k, rec] of recs) {
    if (rec.destId !== point.id || !fresh(rec) || !rec.path || !k.endsWith(tail)) continue;
    if (distToLine(start, rec.path) < 1 && (!best || rec.t > best.rec.t)) best = { key: k, rec };
  }
  return best;
}

// ---------- Amtliche Quellen ----------
/**
 * Autobahn-Meldungen der eigenen Fahrtrichtung. Die Linie einer Meldung läuft in Fahrtrichtung, darauf achtet schon autobahn.onRoute.
 * Rampen laufen aber ein Stück neben der Gegenfahrbahn her: Darum zählt eine Meldung erst, wenn die Route ein echtes Stück mit ihr teilt.
 * Dieselbe Baustelle steht oft mehrfach in den Daten (je Fahrstreifen): bleibt einmal, mit der schmalsten Durchfahrt.
 */
function ownSide(items, coords) {
  const seen = new Set();
  return items.filter(w => w.line.length < 2 || overlap(w.line, coords, { radius: 0.15, oneWay: true }) >= Math.min(0.5, lineKm(w.line) / 2))
    .sort((a, b) => (a.width || 99) - (b.width || 99))
    .filter(w => { const k = [w.title, w.sub, w.zeitraum, w.blocked].join('|'); return !seen.has(k) && seen.add(k); });
}
/** Was an amtlichen Daten fehlt oder alt ist, in ganzen Sätzen. Jeder Satz heißt: Prüfung unvollständig. */
function gaps(ab, bis) {
  const out = [], off = !state.online, net = off ? 'Kein Netz: ' : '';
  if (ab.warnings.length) {
    const roads = ab.warnings.join(' ').match(/\bA ?\d+/g) || [];
    out.push(off || !roads.length || roads.length >= autobahn.ROADS.length ? net + 'Autobahn-Meldungen konnten nicht geladen werden.'
      : `Autobahn-Meldungen fehlen für ${roads.map(r => r.replace(/^A ?/, 'A ')).join(', ')}: Der Dienst hat nicht geantwortet.`);
  } else if (off && ab.t) out.push(`Kein Netz: Autobahn-Meldungen sind von ${new Date(ab.t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr, neuere fehlen.`);
  if (!bis.stand) out.push(net + 'Amtliche Sperrungen des Freistaats konnten nicht geladen werden.');
  else if (bis.warnings.length) out.push(`Amtliche Sperrungen des Freistaats sind alt (Stand ${bis.stand}). Die Route umfährt deshalb keine Sperrungen.`);
  return out;
}

// ---------- Prüfung ----------
/**
 * Strecke prüfen. Gespeichertes Ergebnis (3 h) ohne neue Kosten, solange nicht `force`.
 * Nach einem Fehler, der Geld gekostet haben kann, wird nur mit `force` neu geprüft.
 * @returns {Promise<Rec>}
 */
export function run(point, { force = false } = {}) {
  const start = origin();
  if (!start) return Promise.resolve({ state: 'error', t: Date.now(), destId: point.id, start: '', dest: '', exact: false, autobahn: [], land: [], landStand: null, limits: [], warnings: [], error: 'Kein Standort. GPS abwarten oder einen Startpunkt wählen.' });
  const old = find(point, start);
  if (old && live.has(old.key)) return live.get(old.key);
  if (old && !force) {
    const { rec } = old, paid = rec.cost && (rec.cost.usd > 0 || rec.cost.unknown);
    // Ohne Key geprüft und jetzt ist einer da: Websuche nachholen
    if (paid || (rec.state === 'done' && !vault.data.apiKey)) { last = old.key; emit('check'); return Promise.resolve(rec); }
  }
  const key = keyOf(point, start), from = { lat: start.lat, lon: start.lon }, a = coarse(from);
  const rec = {
    state: 'running', t: Date.now(), destId: point.id, private: isPrivate(point, from),
    start: catalog.areaLabel(a.lat, a.lon), dest: point.own ? 'Eigener Ort' : point.id === vault.data.base ? 'Meine Wache' : point.name,
    exact: false, autobahn: [], land: [], landStand: null, limits: [], warnings: [],
  };
  const log = []; logs.set(key, log); last = key;
  const job = work(point, from, key, rec, log).then(() => { rec.t = Date.now(); live.delete(key); save(key, rec); return rec; });
  live.set(key, job); save(key, rec);
  return job;
}

async function work(point, start, key, rec, log) {
  const apiKey = vault.data.apiKey;
  try {
    const [route, ab, bis] = await Promise.all([routeFor(key, start, point), autobahn.load(), land.load()]);
    emit('works');
    rec.exact = !!route;
    if (route) {
      const n = route.coords.length, step = Math.ceil(n / 80);
      rec.km = Math.round(route.km);
      rec.path = route.coords.filter((_, i) => i % step === 0 || i === n - 1).map(([lat, lon]) => { const c = coarse({ lat, lon }); return [c.lat, c.lon]; });
      rec.limits = route.limits.map(({ h, w, name, lat, lon, bad }) => ({ h, w, name, lat, lon, bad: !!bad }));
      // Vollsperrungen, die die Route umfährt oder die nur dicht daneben liegen (Gegenfahrbahn), stehen nicht „auf der Strecke“
      rec.land = land.onRoute(bis.items.filter(w => !(w.art === 'D' && route.clear?.includes(w.id))), route.coords);
    } else rec.warnings.push('Route nicht berechenbar. Geprüft wurde nur der Bereich um die Luftlinie, ohne Engstellen und Landesdaten.');
    rec.autobahn = (route ? ownSide(autobahn.onRoute(ab.items, route.coords, route.refs), route.coords) : autobahn.nearLine(ab.items, start, destOf(point)))
      .map(({ id, road, title, sub, blocked, text, zeitraum, width }) => ({ id, road, title, sub, blocked, text, zeitraum, ...(width && width < state.settings.vw + 0.1 && { narrow: width }) }));
    rec.landStand = bis.stand;
    rec.warnings.push(...gaps(ab, bis));
    log.push(['Amtliche Quellen', [`Autobahn GmbH: ${rec.autobahn.length} auf der Strecke`, `Baustelleninformationssystem (Stand ${bis.stand || 'fehlt'}): ${rec.land.length} auf der Strecke`, ...rec.warnings].join('\n')]);
    save(key, rec); // Amtliches sofort zeigen, Claude braucht länger
    if (vault.status === 'locked') rec.warnings.push('Tresor gesperrt, deshalb keine Websuche.');
    else if (!apiKey) rec.warnings.push('Keine Websuche ohne Claude-Schlüssel. „In Claude fragen“ nutzt stattdessen dein Claude-Abo.');
    else if (!state.online) throw new Error('Kein Netz. Websuche nicht möglich.');
    else {
      const { model, restrict, domains } = state.settings;
      await ask(`${describe(point, start, route)}\nBereits bekannt (amtlich): ${knownText(rec)}`,
        { key: apiKey, model, restrict, domains, alive: () => vault.status !== 'locked' }, rec, log);
    }
    rec.state = 'done';
  } catch (e) {
    rec.state = 'error';
    rec.error = safeText(netError(e), apiKey);
    log.push(['Fehler', rec.error]);
  }
}

/** Ergebnis für dieses Ziel vom aktuellen Start aus @returns {Rec|null} */
export function get(point) {
  const start = origin();
  return (start && find(point, start)?.rec) || null;
}

/** Jüngste Prüfung der letzten 3 h, auch nach einem Neustart (eigene Orte nur in derselben Sitzung) → {point, rec}|null */
export function latest() {
  const rec = [...recs.values()].filter(r => r.state === 'running' || Date.now() - r.t < TTL).sort((a, b) => b.t - a.t)[0];
  const point = rec && catalog.get(rec.destId);
  return point ? { point, rec } : null;
}

const closed = rec => rec.autobahn?.some(w => w.blocked) || rec.land?.some(w => w.blocked)
  || rec.result?.ergebnis === 'sperrung' || rec.result?.meldungen.some(m => m.art === 'Vollsperrung' && m.auf_strecke);
/**
 * Gesamturteil. Sperrung schlägt alles (auch während Claude noch sucht, siehe rec.state),
 * „frei“ gibt es nur nach vollständiger Prüfung mit Quellen.
 */
export function level(rec) {
  if (!rec) return null;
  if (closed(rec) || rec.autobahn?.some(w => w.narrow) || rec.limits?.some(l => l.bad)) return 'sperrung';
  if (rec.state === 'running') return 'running';
  const r = rec.result;
  if (rec.state !== 'done' || rec.warnings.length || !r || !rec.exact) return 'partial';
  return rec.autobahn.length || rec.land.length || rec.limits.length || r.meldungen.length || r.ergebnis !== 'frei' ? 'hinweise' : 'frei';
}
/**
 * Amtlich vollständig geprüft, nur die Websuche fehlt (kein API-Key). Die Überschrift nennt beides, das Zeichen ist nie ein Haken.
 * @returns {null|'leer'|'hinweise'} leer = nichts gemeldet
 */
export function officialOnly(rec) {
  if (rec?.state !== 'done' || rec.result || !rec.exact || rec.warnings.length !== 1 || level(rec) !== 'partial' || vault.data.apiKey) return null;
  return rec.autobahn.length || rec.land.length || rec.limits.length ? 'hinweise' : 'leer';
}
/** Überschrift zum Urteil */
export const title = rec => ({ leer: 'Amtlich nichts gemeldet, Prüfung unvollständig', hinweise: 'Amtliche Hinweise, Prüfung unvollständig' }[officialOnly(rec)] || {
  running: 'Strecke wird geprüft', frei: 'Keine Hinweise gefunden', hinweise: 'Hinweise auf der Strecke', partial: 'Prüfung unvollständig',
  sperrung: rec && closed(rec) ? 'Straße auf der Strecke gesperrt' : 'Fahrzeug passt nicht durch',
}[level(rec)] || '');

// ---------- In Claude fragen ----------
/** Dieselbe Frage für einen Claude-Chat (Abo statt API-Guthaben). Abschicken muss der Nutzer selbst. '' ohne Standort. */
export function question(point) {
  const start = origin(); if (!start) return '';
  return `Welche aktuellen Verkehrsbehinderungen gibt es auf dieser Strecke in Sachsen? Nutze die Websuche.

${describe(point, start, routes.get(keyOf(point, start)))}

Suche nach Vollsperrungen, Baustellen, Umleitungen, gesperrten Brücken und Engstellen, die das Fahrzeug nicht passieren kann, auch in Meldungen von Gemeinden und regionalen Medien. Nenne nur, was heute gilt oder in den nächsten 24 Stunden beginnt, jeweils mit Ort, Straße, Zeitraum und Quellen-Link. Sperrungen zuerst, kurz antworten. Wenn du nichts findest, sag das klar und erfinde nichts.`;
}
/** Route vorab berechnen, damit question() die Straßennummern kennt. Rechnet nur auf dem Gerät. */
export async function prepare(point) {
  const start = origin(); if (start) await routeFor(keyOf(point, start), start, point);
}
/**
 * Claude-App mit der Frage öffnen; die Frage liegt vorher in der Zwischenablage. Direkt im Tipp aufrufen.
 * @returns {Promise<{opened:boolean, copied:boolean}>} opened=false: App fehlt wohl → share() anbieten
 */
export async function openInClaude(point) {
  const q = question(point); if (!q) return { opened: false, copied: false };
  const copy = navigator.clipboard?.writeText(q).then(() => true, () => false) ?? false;
  let left = false; const gone = () => { left = true; };
  document.addEventListener('visibilitychange', gone);
  const copied = await Promise.race([copy, new Promise(r => setTimeout(r, 400, false))]);
  location.href = 'claude://claude.ai/new?q=' + encodeURIComponent(q);
  await new Promise(r => setTimeout(r, 1500));
  document.removeEventListener('visibilitychange', gone);
  return { opened: left || document.hidden, copied };
}
export const canShare = () => !!globalThis.navigator?.share;
/** Frage über das Teilen-Menü weitergeben. Braucht einen eigenen Tipp. */
export const share = point => navigator.share({ text: question(point) }).then(() => true, () => false);

// ---------- Karte und Einstellungen ----------
let asked = false;
/**
 * Bekannte amtliche Meldungen für die Karte, sofort und ohne Abruf bei Dritten (Autobahn erst nach einem Check).
 * Kommt etwas dazu: Ereignis 'works'.
 * @returns {{id,src:'autobahn'|'land',lat,lon,lines:number[][][],isBlocked:boolean,title,sub,text,zeitraum}[]}
 */
export function works() {
  if (!asked) { asked = true; land.load().then(() => emit('works')); }
  const out = ({ id, src, blocked, title: t, sub, text, zeitraum }, lines) => {
    const [lat, lon] = lines[0][lines[0].length >> 1];
    return { id, src, lat, lon, lines, isBlocked: blocked, title: t, sub, text, zeitraum };
  };
  return [...autobahn.known().map(w => out(w, [w.line])), ...land.known().map(w => out(w, w.lines))];
}
/** Zuletzt gestartete Prüfung mit Rohverlauf, nur aus dieser Sitzung → {rec, log:[[Titel, Text]]}|null */
export const diagnosis = () => last && recs.has(last) ? { rec: recs.get(last), log: logs.get(last) || [] } : null;

export const check = { run, get, latest, level, officialOnly, title, question, prepare, openInClaude, canShare, share, works, diagnosis, usage, testKey, MODELS, HINT, QUELLE: land.QUELLE, QUELLE_URL: land.QUELLE_URL };
export default check;
