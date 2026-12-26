// Amtliche Meldungen der Autobahn GmbH (verkehr.autobahn.de, CORS erlaubt, kostenlos).
// Es werden immer ganze Autobahnen abgefragt: Der Dienst erfährt weder Standort noch Ziel.
import { distToSeg } from '../core/geo.js';
import { LS } from '../core/state.js';
import { overlap } from './match.js';

/**
 * Amtstexte lesbar machen. Ausgeschrieben wird nur, was eindeutig ist; alles andere bleibt, wie es kommt.
 * Reihenfolge zählt: „AK Schkeuditzer Kreuz“ vor „AK“, „beide RF“ vor „RF“.
 */
const WORDS = [
  [/\s*->\s*/g, ' → '], [/\s+\|\s+/g, ', '],
  [/(?<![\d.])(\d+)\.(\d{1,2})(?=\s?(?:km|m|t)\b)/g, '$1,$2'], [/(\bkm \d+(?:,\d+)? ?- ?\d+|\bkm \d+)\.(\d+)/gi, '$1,$2'],
  [/ \((?:AS|AK|AD)\)/g, ''], [/\bAK (?=(?:\S+ )?Kreuz\b)/g, ''], [/\bAD (?=(?:\S+ )?Dreieck\b)/g, ''],
  [/\bAK\b/g, 'Autobahnkreuz'], [/\bAD\b/g, 'Autobahndreieck'], [/\bAS\b/g, 'Anschlussstelle'],
  [/\bBAB (?=A ?\d)/g, ''], [/\bBAB (?=\d)/g, 'A'], [/\bBAB-/g, 'Autobahn-'], [/\bPWC\b/g, 'Parkplatz'],
  [/\bFBE\b/g, 'Fahrbahnerneuerung'], [/\bbeide (?:RF|RiFa)\b/g, 'beide Richtungsfahrbahnen'], [/\b(?:RF|RiFa)\b/g, 'Richtungsfahrbahn'], [/\bbeide FR\b/g, 'beide Fahrtrichtungen'], [/\bFRi?\b/g, 'Fahrtrichtung'],
  [/\bzw\. ?/g, 'zwischen '], [/ u\. /g, ' und '], [/\bi\. ?A\. ?/g, 'im Auftrag von '], [/\bim OT:? /g, 'im Ortsteil '], [/[ ,/-]*\bOT:? /g, ', Ortsteil '],
  [/\bSEDD\b/g, 'Stadtentwässerung Dresden'], [/\b(?:LH Dresden|LHDD?)\b/g, 'Stadt Dresden'], [/\bim Auftrag (?:von )?(?=Stadt)/g, 'im Auftrag der '],
  [/\bAW-Leitung/g, 'Abwasserleitung'], [/\bTW-Leitung|\bTWL\b/g, 'Trinkwasserleitung'], [/\bRWL\b/g, 'Regenwasserleitung'], [/\bTW-(?=[A-Z])/g, 'Trinkwasser-'],
  [/\b(?:LSA|LZA)\b/g, 'Ampel'], [/\bBÜ(?= )/g, 'Bahnübergang'], [/\bOD\b/g, 'Ortsdurchfahrt'], [/\bOU\b/g, 'Ortsumgehung'],
  [/\bBE-Fläche/g, 'Baustelleneinrichtungsfläche'], [/(\d)\. ?BA\b/g, '$1. Bauabschnitt'], [/(\d) ?lfm\b/g, '$1 m'],
  [/([A-ZÄÖÜa-zäöüß])str\./g, '$1straße'], [/\bStr\./g, 'Straße'], [/\bStrassen/g, 'Straßen'],
  [/ ?\((?:siehe|lt\.) (?:VZ|Anlage|Lageplan)[^)]*\)/g, ''], [/^(?:siehe|lt\.) (?:VZP?|Anlage|Lageplan)$/, ''],
  [/^(.+?) - \1(?= - |$)/, '$1'], [/^, /, ''],
];
export const plain = s => WORDS.reduce((t, [a, b]) => t.replace(a, b), String(s ?? '').trim()).trim();

export const ROADS = ['A4', 'A13', 'A14', 'A17', 'A38', 'A72'];
const SERVICES = ['roadworks', 'closure', 'warning'];
const TTL = 30 * 60e3, SOON = 2 * 3600e3;
const inArea = ([lat, lon]) => lat > 50.1 && lat < 51.75 && lon > 11.8 && lon < 15.1;

/** Beginn aus dem Meldungstext, z. B. „23.12.26 von 17:00 bis 21:00 Uhr“ → ms | null */
function startOf(w, desc) {
  const m = /(\d\d)\.(\d\d)\.(\d\d) (?:(?:um|von) )?(\d\d):(\d\d)/.exec(desc.join(' '));
  const t = m ? new Date(2000 + +m[3], m[2] - 1, +m[1], +m[4], +m[5]).getTime() : Date.parse(w.startTimestamp);
  return Number.isFinite(t) ? t : null;
}

function parse(road, svc, w) {
  const desc = (Array.isArray(w.description) ? w.description : []).map(s => String(s ?? '').trim()).filter(Boolean);
  let line = w.geometry?.type === 'LineString' ? w.geometry.coordinates.map(c => [+c[1], +c[0]]) : [];
  const at = [+w.coordinate?.lat, +w.coordinate?.long];
  if (!line.length && at.every(Number.isFinite)) line = [at];
  if (!line.length || !line.some(inArea)) return null;
  const step = Math.ceil(line.length / 120);
  line = line.filter((_, i) => i % step === 0 || i === line.length - 1).map(p => p.map(n => +n.toFixed(5)));
  const width = /Durchfahrtsbreite:\s*(\d+(?:[.,]\d+)?)\s*m/.exec(desc.join(' '));
  return {
    id: String(w.identifier || road + svc + line[0]), src: 'autobahn', svc, road, line,
    title: plain(String(w.title || road).replace(/^(A\d+) \| (.*)$/, (_, a, b) => a + ': ' + b.replace(' - ', ' – '))), sub: plain(w.subtitle),
    blocked: w.isBlocked === true || w.isBlocked === 'true',
    future: w.future === true || w.future === 'true', start: startOf(w, desc),
    zeitraum: desc.filter(d => /^(Beginn|Ende):/.test(d) || /^\d\d\.\d\d\.\d\d /.test(d)).slice(0, 2).join(' · '),
    width: width ? parseFloat(width[1].replace(',', '.')) : null,
    text: desc.filter(d => !/^(Zeitraum|Die Baustelle ist|\(Ende der Gesamt|Beginn:|Ende:|\d\d\.\d\d\.\d\d )/.test(d)).slice(0, 4)
      .map(d => plain(d).replace(/^A\d+: .+? → .+?, (?=zwischen )/, '')).join(' · '), // Fahrtrichtung steht schon in sub
  };
}

let mem = null; // {t, items}
const cached = () => mem ||= LS.get('abCache', null);

/**
 * Alle Meldungen für Sachsen laden (30 min Zwischenspeicher).
 * @returns {Promise<{items:object[], warnings:string[], t:number}>} warnings: nicht abrufbare Autobahnen
 */
export async function load({ force = false } = {}) {
  const c = cached();
  if (!force && c && Date.now() - c.t < TTL) return { ...c, warnings: [] };
  const failed = new Set();
  const lists = await Promise.all(ROADS.flatMap(road => SERVICES.map(async svc => {
    try {
      const res = await fetch(`https://verkehr.autobahn.de/o/autobahn/${road}/services/${svc}`, { signal: AbortSignal.timeout(15e3) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json();
      if (!Array.isArray(j?.[svc])) throw new Error('ungültige Antwort');
      return j[svc].map(w => parse(road, svc, w)).filter(Boolean);
    } catch { failed.add(road); return []; }
  })));
  const items = [...new Map(lists.flat().map(i => [i.svc + i.id, i])).values()];
  if (failed.size) return { items, t: Date.now(), warnings: ['Autobahn GmbH nicht vollständig abrufbar: ' + ROADS.filter(r => failed.has(r)).join(', ')] };
  mem = { t: Date.now(), items };
  LS.set('abCache', mem);
  return { ...mem, warnings: [] };
}

/** Gilt jetzt oder beginnt in den nächsten zwei Stunden */
const active = (w, now = Date.now()) => !w.future || (w.start != null && w.start <= now + SOON);
/** Zuletzt geladene Meldungen, ohne Netzabruf; nach 12 h zu alt für die Karte */
export const known = () => { const c = cached(); return c && Date.now() - c.t < 12 * 3600e3 ? c.items.filter(w => active(w)) : []; };

const pt = p => ({ lat: p[0], lon: p[1] });
const near = (p, coords, r) => coords.some((c, i) => i && distToSeg(pt(p), pt(coords[i - 1]), pt(c)) <= r);

/** Meldungen auf der Route: höchstens 150 m daneben, gleiche Fahrtrichtung, Autobahn wird wirklich befahren */
export function onRoute(items, coords, refs = []) {
  const roads = new Set(refs.map(r => r.replace(/\s/g, '')));
  return items.filter(w => active(w) && roads.has(w.road) &&
    // Einzelpunkte haben keine Richtung, da zählt nur der Abstand
    (w.line.length > 1 ? overlap(w.line, coords, { radius: 0.15, oneWay: true }) > 0 : near(w.line[0], coords, 0.15)));
}
/** Rückfall ohne Router: bis 3 km neben der Luftlinie, beide Richtungen */
export const nearLine = (items, a, b) => items.filter(w => active(w) && w.line.some(p => distToSeg(pt(p), a, b) <= 3));
