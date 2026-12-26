// Hülle um core.js: lädt das Straßennetz und beantwortet Anfragen der Reihe nach.
import { load, answer } from './engine.js';
const net = load();
net.then(n => postMessage({ ready: true, date: n.date }), e => postMessage({ ready: false, error: String(e) }));
onmessage = async ({ data }) => {
  try { postMessage({ id: data.id, res: await answer(await net, data) }); }
  catch (e) { postMessage({ id: data.id, error: String(e) }); }
};
