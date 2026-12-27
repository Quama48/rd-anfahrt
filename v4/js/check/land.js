// Amtliche Sperrungen auf Bundes-, Staats-, Kreis- und Gemeindestraßen (Baustelleninformationssystem Sachsen).
// Kopie auf dem eigenen Server, siehe tools/sperrungen.py. Abgeglichen wird nur auf dem Gerät.
import { overlap, lineKm } from './match.js';
import { distToLine } from '../core/geo.js';
import { plain } from './autobahn.js';

const MAX_AGE = 48 * 3600e3;
/** Quellenvermerk: Wortlaut verlangt der Anbieter, Belege in tools/quellen_sperrungen.md */
export const QUELLE = 'Landesamt für Straßenbau und Verkehr des Landes Sachsen, Baustelleninformationssystem Sachsen (dl-de/by-2-0, Daten bearbeitet)';
export const QUELLE_URL = 'https://www.baustellen.sachsen.de/baustellendaten-dienste-3997.html';
let data = null, pending = null;

/** @returns {Promise<{items:object[], stand:string|null, warnings:string[]}>} */
export async function load() {
  // Nach sechs Stunden neu holen, damit eine lange offene App nicht auf altem Stand bleibt
  if (data && Date.now() - data.t > 6 * 3600e3) pending = null;
  await (pending ||= fetch(new URL('../../data/sperrungen.json', import.meta.url), { signal: AbortSignal.timeout(20e3) })
    .then(r => { if (!r.ok) throw new Error(); return r.json(); })
    .then(j => {
      if (!Array.isArray(j?.items) || !j.items.length || !/^\d{4}-\d\d-\d\d$/.test(j.stand)) throw new Error();
      data = { stand: j.stand, t: Date.now(), items: j.items.filter(w => Array.isArray(w?.lines)) };
    })
    .catch(() => { pending = null; }));
  if (!data) return { items: [], stand: null, warnings: ['Amtliche Sperrungen nicht verfügbar.'] };
  const old = Date.now() - time(data.stand) > MAX_AGE;
  return { items: data.items, stand: day(data.stand), warnings: old ? [`Amtliche Sperrungen: Stand ${day(data.stand).slice(0, 6)}`] : [] };
}

/** „2026-05-04T06“ → ms; reine Tage gelten ab 0 Uhr bzw. bis Tagesende. Unbekannt = gilt */
function time(s, end) {
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d))?$/.exec(s || '');
  return m ? new Date(+m[1], m[2] - 1, +m[3], m[4] ? +m[4] : end ? 24 : 0).getTime() : end ? Infinity : 0;
}
const active = (w, now = Date.now()) => time(w.von) <= now + 2 * 3600e3 && time(w.bis, true) > now;

const day = s => s ? s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4) + (s[10] ? ' ' + s.slice(11, 13) + ' Uhr' : '') : '';
const shape = w => ({
  id: 'land-' + w.id + w.von + w.art, src: 'land', road: w.str, title: [w.str, w.ort].map(plain).filter(Boolean).join(', ') || 'Straße ohne Namen',
  sub: w.was, art: w.art, blocked: w.art === 'D', kl: w.kl, ort: plain(w.ort),
  text: [w.lage, w.grund].map(plain).filter(Boolean).join(' · '), zeitraum: [day(w.von), day(w.bis)].filter(Boolean).join(' bis '),
});

/** Zuletzt geladene, heute gültige Sperrungen mit Linien */
export const known = () => (data?.items || []).filter(w => active(w)).map(w => ({ ...shape(w), lines: w.lines }));

/**
 * Vollsperrungen direkt am Punkt (höchstens `m` Meter neben der Linie). Liegt das Ziel selbst im gesperrten Abschnitt, endet die
 * Route davor oder führt nur wenige Meter hinein: onRoute() meldet dann nichts, der Hinweis muss trotzdem kommen.
 */
export const atPoint = (items, p, m = 35) => items.filter(w => w.art === 'D' && active(w) && w.lines.some(l => distToLine(p, l) * 1000 <= m)).map(shape);

/** Maßnahmen, die die Route wirklich befährt (Verlauf deckt sich, nicht bloß Kreuzung) */
export const onRoute = (items, coords) => items.filter(w => active(w) && w.lines.some(l => {
  const both = overlap(l, coords);
  return both > 0 && both >= Math.min(0.06, lineKm(l) * 0.6);
})).map(shape);
