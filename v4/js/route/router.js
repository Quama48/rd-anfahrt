// Fahrzeiten und Routen auf dem Straßennetz, gerechnet im Worker. Rein lokal, funktioniert offline.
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

async function runTimes(from, points, veh) {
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
  /**
   * Fahrzeiten ab `from` ({lat,lon,heading?}) zu allen Punkten. Was fehlt, ist nicht erreichbar oder außerhalb.
   * @param {{vh:number,vw:number}} [veh] Maße in m; angeben, damit die Zeiten zu route() passen
   * @returns {Promise<Map<string,{km:number,min:number}>>} leer, wenn kein Netz da ist
   */
  times(from, points, veh) { return points.length > BIG ? latest([from, points, veh]) : runTimes(from, points, veh); },
  /**
   * Schnellste Route, Engstellen gemieden. coords beginnt/endet auf der Straße, nicht am Punkt selbst.
   * @returns {Promise<{km,min,coords,refs,limits,avoided}|null>} null = nicht erreichbar oder kein Netz
   */
  async route(from, to, veh) {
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
