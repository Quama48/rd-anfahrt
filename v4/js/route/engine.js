// Von Worker und Notbetrieb (ohne Worker) gemeinsam genutzt
import { parse, times, route, nearestRoad, setClosures } from './core.js';
import { parseStreets, searchStreets } from './streets.js';

const read = async name => {
  const r = await fetch(new URL('../../data/' + name, import.meta.url));
  if (!r.ok) throw new Error(name + ': HTTP ' + r.status);
  return r.arrayBuffer();
};
export async function load() { return parse(await read('roads.bin')); }

// Die Straßennamen (1,8 MB) kommen erst mit der ersten Suche
let streets = null;
const index = () => streets ||= read('streets.bin').then(parseStreets).catch(e => { streets = null; throw e; });

/** Antwort oder Promise darauf */
export function answer(net, q) {
  if (q.op === 'route') return route(net, q.from, q.to, q.veh);
  if (q.op === 'near') return nearestRoad(net, q.at);
  if (q.op === 'closures') return setClosures(net, q.items);
  if (q.op === 'streets') return index().then(ix => searchStreets(ix, q.q, q.near, q.limit));
  return times(net, q.from, q.points, q.veh);
}
