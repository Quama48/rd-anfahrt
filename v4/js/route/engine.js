// Von Worker und Notbetrieb (ohne Worker) gemeinsam genutzt
import { parse, times, route } from './core.js';

export async function load() {
  const r = await fetch(new URL('../../data/roads.bin', import.meta.url));
  if (!r.ok) throw new Error('roads.bin: HTTP ' + r.status);
  return parse(await r.arrayBuffer());
}
export const answer = (net, q) => q.op === 'route' ? route(net, q.from, q.to, q.veh) : times(net, q.from, q.points, q.veh);
