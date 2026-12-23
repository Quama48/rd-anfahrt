// Offline-Paket: Service Worker anmelden, Daten und Karte laden, Updates anbieten.
// Lädt aus der Seite (nicht im Worker): iOS beendet Worker, die App läuft solange sie vorn ist.
import { emit, LS } from './state.js';

const CHUNK = 2 * 1024 * 1024;       // große Dateien in Stücken, damit ein Abbruch wenig kostet
const SMALL = 2 * 1024 * 1024;       // so viel darf auch ungefragt übers Mobilnetz
const PARTS = 'rd3.parts';
const root = new URL('../../', import.meta.url).href;
const LIVE = root + 'data/sperrungen.json';

let reg, manifest, tiles, running, abort, applying = false;
let st = { ready: false, done: 0, total: 0, bytes: 0, bytesTotal: 0, state: 'idle', message: '' };

const publish = patch => { st = { ...st, ...patch }; emit('offline'); };
const keyOf = ([p, h]) => root + p + '?h=' + h;
const hex = async blob => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
const TYPES = { json: 'application/json', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const ask = (worker, msg) => new Promise((ok, no) => {
  const ch = new MessageChannel(), t = setTimeout(() => no(new Error('keine Antwort')), 60000);
  ch.port1.onmessage = e => { clearTimeout(t); ok(e.data); };
  worker.postMessage(msg, [ch.port2]);
});

/** Wartet, bis UNSER Worker die Seite steuert (beim ersten Besuch kann das noch der von v1 sein). */
async function controlled() {
  await navigator.serviceWorker.ready;
  const ours = () => navigator.serviceWorker.controller?.scriptURL === root + 'sw.js';
  if (!ours()) await new Promise(ok => {
    const h = () => { if (ours()) { navigator.serviceWorker.removeEventListener('controllerchange', h); ok(); } };
    navigator.serviceWorker.addEventListener('controllerchange', h); h();
  });
  return navigator.serviceWorker.controller;
}

/** Cache ansehen: was fehlt? Die Karte zählt als eine Datei und kommt nach Zielen und Straßennetz. */
async function scan() {
  const cache = await caches.open(manifest.cache), parts = await caches.open(PARTS);
  const have = new Set((await cache.keys()).map(r => r.url));
  const items = manifest.data.map(f => ({ f, size: f[2], core: !!f[3], miss: !have.has(keyOf(f)) }));
  let partial = 0;
  for (const r of await parts.keys()) {
    const u = new URL(r.url), it = items.find(i => i.miss && u.href.startsWith(keyOf(i.f) + '&p='));
    if (it) partial += Math.min(CHUNK, it.size - CHUNK * +u.searchParams.get('p'));
  }
  if (manifest.map) {
    const [, hash, size] = manifest.map, m = await tiles?.mapStatus().catch(() => null);
    // Größe mitprüfen: GitHub Pages kann nach dem Ausliefern noch ~10 min die alte Karte geben.
    const miss = !m?.ready || m.bytesTotal !== size || LS.get('offline.map', hash) !== hash;
    const at = items.findIndex(i => !i.core && !i.f[0].endsWith('.bin'));
    items.splice(at < 0 ? items.length : at, 0, { map: true, size, miss });
    if (miss && !m?.ready) partial += Math.min(size, m?.bytes || 0);
  }
  // Ohne vollständigen App-Speicher startet offline nichts: zählt als eine Datei mit.
  const shell = await caches.open('rd3.app.' + manifest.version);
  const stored = new Set((await shell.keys()).map(r => r.url));
  items.unshift({ app: true, size: manifest.app.reduce((a, f) => a + f[2], 0), miss: manifest.app.some(f => !stored.has(root + f[0])) });
  const missing = items.filter(i => i.miss);
  const sum = list => list.reduce((a, i) => a + i.size, 0);
  const total = items.length, bytesTotal = sum(items);
  publish({ done: total - missing.length, total, bytes: bytesTotal - sum(missing) + partial, bytesTotal, ready: !missing.length });
  return missing;
}

const dataId = () => manifest.data.map(f => f[1]).join('') + (manifest.map?.[1] || '');
// iOS verrät das Netz nicht: ohne sichere Auskunft wird gefragt.
function mayLoad(missing) {
  const c = navigator.connection;
  if (missing.reduce((a, i) => a + i.size, 0) <= SMALL || LS.get('offline.ok') === dataId()) return true;
  return !!c && !c.saveData && (c.type === 'wifi' || c.type === 'ethernet');
}

async function get(href, range, signal) {
  const r = await fetch(href, { cache: 'no-store', signal, headers: range ? { Range: range } : {} });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r;
}

async function fetchFile(file, signal) {
  const [path, hash, size] = file, key = keyOf(file), src = root + path + '?dl=' + hash;
  const cache = await caches.open(manifest.cache), parts = await caches.open(PARTS);
  const n = size > CHUNK * 1.5 ? Math.ceil(size / CHUNK) : 1;
  let blob;
  if (n > 1) {
    const list = [], base = st.bytes;
    let loaded = 0;
    for (let i = 0; i < n && !blob; i++) {
      let part = await (await parts.match(key + '&p=' + i))?.blob();
      if (!part) {
        const r = await get(src, `bytes=${i * CHUNK}-${Math.min(size, (i + 1) * CHUNK) - 1}`, signal);
        part = await r.blob();
        if (r.status !== 206) { blob = part; break; }   // Server ohne Range: alles auf einmal bekommen
        await parts.put(key + '&p=' + i, new Response(part));
        publish({ bytes: Math.max(st.bytes, base + loaded + part.size) });
      }
      loaded += part.size; list.push(part);
    }
    blob ||= new Blob(list);
  } else blob = await (await get(src, null, signal)).blob();

  const ok = await hex(blob) === hash;
  if (ok) {
    await cache.put(key, new Response(blob, { headers: { 'Content-Type': TYPES[path.split('.').pop()] || 'application/octet-stream' } }));
    // alte Fassungen derselben Datei erst jetzt entfernen
    for (const r of await cache.keys()) if (r.url !== key && r.url.split('?')[0] === root + path) await cache.delete(r);
  }
  for (let i = 0; i < n; i++) await parts.delete(key + '&p=' + i);
  if (!ok) throw Object.assign(new Error('hash'), { stale: true });
}

async function fetchMap(signal) {
  if (!tiles) throw new Error('Kartenmodul fehlt');
  const base = st.bytes - ((await tiles.mapStatus()).bytes || 0);
  await tiles.downloadMap({ signal, onProgress: p => publish({ bytes: Math.min(st.bytesTotal, Math.max(st.bytes, base + p.bytes)) }) });
  if ((await tiles.mapStatus()).bytesTotal === manifest.map[2]) LS.set('offline.map', manifest.map[1]);
}

async function run(missing) {
  abort = new AbortController();
  const { signal } = abort;
  publish({ state: 'loading', message: '' });
  try {
    navigator.storage?.persist?.().catch(() => {});
    for (const item of missing) {
      signal.throwIfAborted();
      await (item.map ? fetchMap(signal) : fetchFile(item.f, signal));
      await scan();
    }
    const rest = await scan();
    if (rest.every(i => i.app || i.map)) await cleanup();
    settle(rest, missing);
  } catch (e) {
    if (signal.aborted) publish({ state: 'paused' });
    else if (e.name === 'QuotaExceededError') publish({ state: 'full', message: 'Speicher voll. Mach auf dem iPhone Platz frei und tippe auf Weiter.' });
    else if (e.stale) { reg.update().catch(() => {}); publish({ state: 'error', message: 'Daten passen nicht zu dieser Version. Lade die App neu.' }); }
    else publish({ state: 'offline', message: 'Keine Verbindung. Es geht später weiter.' });
  }
}

/** Zustand nach einem Durchlauf; tried = was gerade geladen werden sollte. */
function settle(rest, tried = []) {
  const failed = message => publish({ state: navigator.onLine ? 'error' : 'offline', message });
  if (!rest.length) publish({ state: 'ready', message: '' });
  else if (rest.some(i => i.map) && tried.some(i => i.map)) failed('Die neue Karte ist noch nicht da. Versuch es später noch einmal.');
  else if (rest.every(i => i.app)) failed('Die App ist nicht vollständig gespeichert. Lade sie mit Netz neu.');
  else publish({ state: LS.get('offline.paused', false) ? 'paused' : 'ask', message: '' });
}

/** Dateien, die es in dieser Version nicht mehr gibt. */
async function cleanup() {
  const cache = await caches.open(manifest.cache);
  const want = new Set(manifest.data.map(keyOf));
  for (const r of await cache.keys()) if (!want.has(r.url) && r.url !== LIVE) await cache.delete(r);
  await caches.delete(PARTS);
}

let checking;
/** Stand neu prüfen und, wenn erlaubt, weiterladen. */
const refresh = () => checking ||= check().finally(() => { checking = null; });
async function check() {
  if (!reg) return { ...st };
  const worker = await controlled();
  manifest = await ask(worker, 'manifest');
  if (manifest.map) tiles ||= await import(root + 'js/map/tiles.js').catch(() => null);
  if (running) return { ...st };
  let missing = await scan();
  if (missing.some(i => i.app)) { await ask(worker, 'heal').catch(() => {}); missing = await scan(); }
  fetch(LIVE).catch(() => {});   // der Worker legt die Sperrungen dabei ab
  // Kleine Kerndaten (Ziele, Orte) kommen immer, das große Paket nur mit Erlaubnis.
  const todo = missing.filter(i => !i.app);
  const list = !LS.get('offline.paused', false) && mayLoad(todo) ? todo : todo.filter(i => i.core);
  if (list.length) await (running = run(list).finally(() => { running = null; }));
  else settle(missing);
  return { ...st };
}

export const offline = {
  /** → {ready, done, total, bytes, bytesTotal, state, message}; state: idle|ask|loading|paused|offline|full|error|ready|unsupported */
  status: () => ({ ...st }),
  /** true, sobald eine neue Version bereitliegt (Event 'update'). */
  updateReady: false,

  /** Einmal beim App-Start aufrufen. */
  async init() {
    if (!('serviceWorker' in navigator) || !globalThis.caches) { publish({ state: 'unsupported' }); return; }
    const sw = navigator.serviceWorker;
    sw.addEventListener('controllerchange', () => { if (applying) location.reload(); });
    try { reg = await sw.register(root + 'sw.js', { updateViaCache: 'none' }); }
    catch { reg = await sw.getRegistration(root); }
    if (!reg || reg.scope !== root) { reg = null; publish({ state: 'error', message: 'Offline-Speicher ließ sich nicht einrichten.' }); return; }
    const found = () => { if (reg.waiting && reg.active) { offline.updateReady = true; emit('update'); } };
    const watch = w => w?.addEventListener('statechange', () => {
      if (w.state === 'installed') found();
      // Erste Installation gescheitert (meist: Speicher voll)
      if (w.state === 'redundant' && !reg.active) publish({ state: 'error', message: 'App ließ sich nicht offline speichern. Prüfe Netz und freien Speicher.' });
    });
    watch(reg.installing); found();
    reg.addEventListener('updatefound', () => watch(reg.installing));
    addEventListener('online', () => refresh().catch(() => {}));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      reg.update().catch(() => {});
      refresh().catch(() => {});
    });
    await refresh().catch(() => {});
  },

  /** Nutzer will das Paket laden (auch über Mobilfunk) bzw. fortsetzen. */
  async start() {
    LS.del('offline.paused');
    await checking;
    if (!manifest) await refresh();
    if (manifest) LS.set('offline.ok', dataId());
    return refresh();
  },

  pause() {
    LS.set('offline.paused', true);
    if (running) abort.abort();
    else if (!st.ready) publish({ state: 'paused' });
  },

  refresh,

  /** „Neu starten“ nach Event 'update'. */
  apply() {
    if (!reg?.waiting) return location.reload();
    applying = true; reg.waiting.postMessage('skip');
  },

  /** „App neu laden“ in den Einstellungen. false = kein Netz, nichts geändert. */
  async reload() {
    if (!reg) { location.reload(); return true; }
    try { await reg.update(); } catch { return false; }
    const next = reg.installing;
    if (next) await new Promise(ok => next.addEventListener('statechange', () => { if (next.state !== 'installing') ok(); }));
    if (reg.waiting) { offline.apply(); return true; }
    if (!(await ask(reg.active, 'refresh').catch(() => false))) return false;
    location.reload(); return true;
  },

  /** Datendatei direkt aus dem Speicher → Blob|null (Karte: siehe map/tiles.js) */
  async file(path) {
    const hit = await globalThis.caches?.match(root + path, { cacheName: 'rd3.data.1', ignoreSearch: true });
    return hit ? hit.blob() : null;
  },
};
