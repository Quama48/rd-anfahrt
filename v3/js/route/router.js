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
      post = q => { try { done({ id: q.id, res: answer(net, q) }); } catch (e) { done({ id: q.id, error: String(e) }); } };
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
};
export default router;
