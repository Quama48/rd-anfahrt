// Fahrzeiten und Routen auf dem Straßennetz, gerechnet im Worker. Rein lokal, funktioniert offline.
import * as land from '../check/land.js';

let post, date = null, seq = 0;
const open = new Map();                       // id → {ok, fail}

const ready = new Promise(resolve => {
  let settled = false, worker = null;
  // Notbetrieb: startet der Modul-Worker nicht, rechnet der Hauptthread (kurzes Stocken ist besser als gar keine Fahrzeit)
  const direct = async () => {
    if (settled) return; settled = true;
    try {
      const { load, answer } = await import('./engine.js'), net = await load();
      date = net.date;
      post = async q => { try { done({ id: q.id, res: await answer(net, q) }); } catch (e) { done({ id: q.id, error: String(e) }); } };
      resolve(true);
    } catch (e) { console.warn('Straßennetz fehlt:', e); resolve(false); }
  };
  try {
    worker = new Worker(new URL('./router.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (!('ready' in data)) return done(data);
      settled = true;
      if (!data.ready) { console.warn('Straßennetz fehlt:', data.error); worker.terminate(); return resolve(false); }
      date = data.date; post = q => worker.postMessage(q); resolve(true);
    };
    worker.onerror = e => {
      if (!settled) { e.preventDefault?.(); worker.terminate(); return direct(); }
      for (const id of [...open.keys()]) done({ id, error: 'Worker abgestürzt' });
    };
  } catch { direct(); }
});

function done({ id, res, error }) {
  const p = open.get(id); if (!p) return;
  open.delete(id); if (error) p.fail(new Error(error)); else p.ok(res);
}
async function ask(q) {
  if (!await ready) return null;
  return new Promise((ok, fail) => { q.id = ++seq; open.set(q.id, { ok, fail }); post(q); });
}
const spot = ({ lat, lon, heading, cat, outside }) => ({ lat, lon, heading, cat, outside });

// --- Amtliche Vollsperrungen: Der Rechenkern umfährt sie, solange die Daten da und frisch sind ---
// land.load() warnt, wenn sie fehlen oder älter als 48 h sind: Dann wird nichts umfahren, und die Prüfung heißt „unvollständig“.
const SYNC = 15 * 60e3;
let shut = { active: 0, mapped: 0, edges: 0, key: '' }, synced = 0, syncing = null, asked = 0;   // asked: schon gerechnete Zeiten und Routen
const subs = new Set();
function sync() {
  return syncing ||= (async () => {
    try {
      const { items, warnings } = await land.load();
      const list = warnings.length ? [] : items.filter(w => w.art === 'D').map(({ id, art, str, ort, lage, von, bis, lines }) => ({ id, art, str, ort, lage, von, bis, lines }));
      // Der Worker antwortet der Reihe nach: Nur was vor dieser Zeile gefragt wurde, ist noch mit den alten Sperrungen gerechnet
      const stale = asked > 0, now = await ask({ op: 'closures', items: list });
      synced = Date.now();
      if (!now) return;                                  // kein Straßennetz
      const changed = now.key !== shut.key; shut = now;
      if (changed && stale) for (const fn of subs) fn();
    } catch (e) { console.warn('Sperrungen:', e); } finally { syncing = null; }
  })();
}
// Die erste Rechnung wartet kurz auf die Sperrungen (meist sind sie vor dem Straßennetz da). Dauert es länger, wird ohne sie
// gerechnet und danach noch einmal: lieber gleich eine Fahrzeit als gar keine.
const first = Promise.race([sync(), new Promise(r => setTimeout(r, 800))]);
/** Vor jeder Rechnung: Sperrungen sind gesetzt, und alle 15 min wird nachgesehen, ob eine abgelaufen oder dazugekommen ist */
async function fresh() { await first; if (Date.now() - synced > SYNC) { synced = Date.now(); sync(); } }

async function runTimes(from, points, veh) {
  await fresh(); asked++;
  try { return await ask({ op: 'times', from: spot(from), points: points.map(p => ({ id: p.id, ...spot(p) })), veh }) || new Map(); }
  catch (e) { console.warn('Fahrzeiten:', e); return new Map(); }
}
// Große Listen (Startansicht): es läuft höchstens eine Anfrage, dahinter wartet nur die neueste.
// Überholte Aufrufer bekommen das Ergebnis der neuesten – so gewinnt nie ein alter Standort.
const BIG = 200;
let running = null, waiting = null;
function latest(args) {
  if (!running) return running = runTimes(...args).finally(() => { running = null; });
  if (waiting) { waiting.args = args; return waiting.promise; }
  const w = waiting = { args };
  return w.promise = running.then(() => { waiting = null; return latest(w.args); });
}

export const router = {
  /** true, sobald gerechnet werden kann; false = kein Netz, dann Luftlinie benutzen */
  ready,
  /** Stand der Straßendaten oder null */
  get date() { return date; },
  /** Was gerade umfahren wird: {active: geltende Vollsperrungen, mapped: davon im Netz gefunden, edges: gesperrte Straßenstücke} */
  get closures() { return { active: shut.active, mapped: shut.mapped, edges: shut.edges }; },
  /** fn läuft, sobald andere Sperrungen gelten als bisher: Fahrzeiten und Routen von vorher stimmen dann nicht mehr. @returns {() => void} abmelden */
  onClosures(fn) { subs.add(fn); return () => subs.delete(fn); },
  /**
   * Fahrzeiten ab `from` ({lat,lon,heading?}) zu allen Punkten, amtliche Vollsperrungen umfahren wie route().
   * Was fehlt, ist nicht erreichbar oder außerhalb.
   * @param {{vh:number,vw:number}} [veh] Maße in m; angeben, damit die Zeiten zu route() passen
   * @returns {Promise<Map<string,{km:number,min:number}>>} leer, wenn kein Netz da ist
   */
  times(from, points, veh) { return points.length > BIG ? latest([from, points, veh]) : runTimes(from, points, veh); },
  /**
   * Schnellste Route, Engstellen und amtliche Vollsperrungen gemieden. coords beginnt/endet auf der Straße, nicht am Punkt selbst.
   * around: Sperrungen, die diese Route umfährt [{id, str, ort, bis: 'JJJJ-MM-TT'}], extraMin: so viel länger als der gesperrte Weg.
   * clear: Kennungen der Vollsperrungen, durch die die Route sicher nicht führt. Wer Meldungen mit der Route abgleicht
   * (land.onRoute), lässt diese vorher weg, sonst gilt eine Sperrung auf der Gegenfahrbahn als „auf der Strecke“.
   * @returns {Promise<{km,min,coords,refs,limits,avoided,around,extraMin,clear}|null>} null = nicht erreichbar oder kein Netz
   */
  async route(from, to, veh) {
    await fresh(); asked++;
    try { return await ask({ op: 'route', from: spot(from), to: spot(to), veh }); }
    catch (e) { console.warn('Route:', e); return null; }
  },
  /**
   * Straßennamen suchen, offline und ohne Hausnummern. Der Text bleibt auf dem Gerät und wird nirgends gespeichert.
   * Gleichnamige Straßen in verschiedenen Orten sind getrennte Treffer; „bahnhofstr pirna“ grenzt auf den Ort ein.
   * Die Namensliste (1,8 MB) lädt mit der ersten Suche. Ohne Netz/Datei: [].
   * @param {{lat:number,lon:number}} [near] Treffer in der Nähe zuerst, dann mit km (Luftlinie)
   * @returns {Promise<{name:string, lat:number, lon:number, town:string, kind:number, km?:number}[]>}
   *   town wie catalog.areaLabel; kind 0 Straße, 1 Zufahrt/Fußgängerzone, 2 Wald-/Feldweg
   */
  async streets(q, near, limit = 20) {
    if (String(q ?? '').trim().length < 2) return [];
    try { return await ask({ op: 'streets', q: String(q).slice(0, 80), near: near && { lat: near.lat, lon: near.lon }, limit }) || []; }
    catch { console.warn('Straßensuche nicht möglich'); return []; }   // ohne Suchtext im Protokoll
  },
  /**
   * Nächste Straße zu einem Standort. name oder ref können leer sein (Autobahn: nur ref).
   * @returns {Promise<{name:string, ref:string, m:number}|null>} null = keine Straße im Umkreis von 1 km oder kein Netz
   */
  async nearestRoad(pos) {
    if (!Number.isFinite(pos?.lat) || !Number.isFinite(pos?.lon)) return null;
    try { return await ask({ op: 'near', at: { lat: pos.lat, lon: pos.lon } }); }
    catch { return null; }
  },
};
export default router;
