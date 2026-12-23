// Offline-Dienst von v3. App-Speicher je Version neu, Daten-Speicher bleibt über Updates (gefüllt von js/core/offline.js).
// Die Karte (map.pmtiles, Cache rd3.map.*) verwaltet js/map/tiles.js selbst: hier weder ausliefern noch aufräumen.
// Die Dateiliste unten erzeugt tools/sw_manifest.py – nie von Hand ändern.
/* PRECACHE:BEGIN */
const M = {"version":"40a0848ce4","app":[["index.html","ef687581da0088e0",2370],["manifest.webmanifest","c09d21e0d270ea3e",693],["css/base.css","8aa947b577d964de",2191],["css/shell.css","5b5a97a0ffe62c0b",3976],["css/tokens.css","4c84c1384e6326e1",7144],["css/ui.css","35aa7d6e8f88f5ce",17509],["js/check/autobahn.js","18ddf00bd2b5bf64",4732],["js/check/claude.js","905af0a460a8d3dc",15711],["js/check/land.js","64179603eb1ed0bb",2887],["js/check/match.js","8d82214ca2a73376",2351],["js/core/dom.js","e9475fe126fc14b0",2332],["js/core/geo.js","1a808d86e65e5c8a",3395],["js/core/offline.js","4354a33b6b2c6aae",12206],["js/core/state.js","882256263a6d1605",2588],["js/data/catalog.js","c6984740f7ae64a9",16357],["js/data/cats.js","d7d062abc0d7be1c",723],["js/data/vault.js","aeaacca09ba1189a",25660],["js/main.js","3d70c38e28435cc4",5558],["js/map/map.js","09b179bf110a2231",16281],["js/map/style.js","6090e246abe6136a",11734],["js/map/tiles.js","ee2557e621a30db4",7149],["js/route/core.js","c2c7b6c71548b2c8",18373],["js/route/engine.js","0080accf64e9eec4",443],["js/route/router.js","515353e3eb65494f",3701],["js/route/router.worker.js","94eba8313ac05872",434],["js/theme.js","75f234fdcd2adc0b",279],["js/ui/detail.js","9de941b74724cd26",412],["js/ui/home.js","e7339fb5a4860e5f",667],["js/ui/icons.js","5f89d55b759a592a",7705],["js/ui/shell.js","0ec520cbbdb705e6",26128],["fonts/barlow-latin-400-normal.woff2","b0a8ad37ac45f5fb",22196],["fonts/barlow-latin-500-normal.woff2","cd759df8ef9efc98",22008],["fonts/barlow-latin-600-normal.woff2","4b52ddd4836b592d",22772],["fonts/barlow-latin-700-normal.woff2","2d797dd8b35dcb34",22788],["fonts/barlow-latin-ext-400-normal.woff2","122b24bc2a90b0ab",14268],["fonts/barlow-latin-ext-500-normal.woff2","3facdf66b60778c7",14416],["fonts/barlow-latin-ext-600-normal.woff2","b7f099c421968b58",14968],["fonts/barlow-latin-ext-700-normal.woff2","88c786d5fa8700a2",14836],["fonts/barlow-semi-condensed-latin-600-normal.woff2","f158417e9207b536",22984],["fonts/barlow-semi-condensed-latin-700-normal.woff2","fb958c8c20a05552",23244],["fonts/barlow-semi-condensed-latin-ext-600-normal.woff2","5a58c6c9887c7306",14848],["fonts/barlow-semi-condensed-latin-ext-700-normal.woff2","109b73c772cc7984",15076],["icons/apple-touch-icon.png","8c9e8eaa8d08975d",3377],["icons/icon-192.png","b5d4123ba4171e2e",3533],["icons/icon-512.png","b1fe1c51339e52a3",11631],["icons/icon-maskable-512.png","9d2e52633136c8c9",10832],["icons/icon.svg","50e59a0c56495b21",514],["vendor/maplibre-gl-worker.mjs","fd8b754fbcb0c1b8",506789],["vendor/maplibre-gl.css","f93fe18e5d97ae02",71325],["vendor/maplibre-gl.mjs","3088055b5d9d1643",1040768],["vendor/pmtiles.mjs","d7b769b5a609f051",19147]],"data":[["data/kliniken.json","0affe1eb1479e4d6",51362,1],["data/legacy-bbox.json","c47a8f084fc1d1ce",2043,1],["data/limits.json","a5206a351b98eaba",29685,1],["data/meta.json","76e44d28b9161e6b",738,1],["data/places.json","ae798f33c6cac289",269142,1],["data/points.json","008d3b376ef4deb2",669789,1],["data/roads.bin","33dcdcca791f46f1",7839876],["data/kh/n1956477879.jpg","f44be0226b5fd8b5",229798],["data/kh/r5378217.jpg","0d03a11fd920658a",241461],["data/kh/r6205279.jpg","67fa1d87dd8776f6",275434],["data/kh/r7128679.jpg","58094172064d64d1",230944],["data/kh/w112703756.jpg","81f7e31b9a03ac96",171433],["data/kh/w1147445163.jpg","304e89431bc96bdc",151332],["data/kh/w1310732990.jpg","83570a0e51b3b116",165132],["data/kh/w1353805061.jpg","55a63fe92d3cf3a7",178388],["data/kh/w1581959335.jpg","b2c34b73ff4040d7",178746],["data/kh/w182939282.jpg","d6014563e410e6de",254537],["data/kh/w19090800.jpg","615dc8085d3fc6a2",236749],["data/kh/w209237561.jpg","4e2a31db487ad338",196243],["data/kh/w232633239.jpg","c5073a7e9d0393d3",231270],["data/kh/w23411134.jpg","28071f907621e848",269848],["data/kh/w290598921.jpg","4af013af5a4bdbdd",189230],["data/kh/w298578620.jpg","3d9ef74c0961e041",234012],["data/kh/w324754549.jpg","828253a025beb4b9",197765],["data/kh/w357141688.jpg","7e845bbaeb3082c6",230512],["data/kh/w364588888.jpg","72396df8199f5e17",233479],["data/kh/w37030783.jpg","1012be150145f186",242050],["data/kh/w478312798.jpg","cd05b71facac7771",285412],["data/kh/w572894309.jpg","c284d36528fa6934",203019],["data/kh/w776357436.jpg","cb15c5f21b491ee7",163224],["data/kh/w81148433.jpg","d7b174352f723888",154333],["data/kh/w961072648.jpg","2d10ece8eebf0d51",174328]],"map":null};
/* PRECACHE:END */

const APP = 'rd3.app.' + M.version;
const DATA = 'rd3.data.1';   // nur bei unverträglichem Datenformat hochzählen
const url = p => new URL(p, self.registration.scope).href;
const data = new Map(M.data.map(([p, h]) => [url(p), h]));
const LIVE = url('data/sperrungen.json');   // ändert sich ohne neue Version: nicht im Manifest
const app = new Set(M.app.map(([p]) => url(p)));
const hex = async buf => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');

// Jede Datei wird gegen ihren Hash geprüft: nie alte und neue Module mischen (GitHub Pages cacht 10 min).
async function precache() {
  const c = await caches.open(APP);
  await Promise.all(M.app.map(async ([p, h]) => {
    const r = await fetch(url(p) + '?dl=' + h, { cache: 'reload' });
    if (!r.ok) throw new Error(p + ' ' + r.status);
    const body = await r.arrayBuffer();
    if (await hex(body) !== h) throw new Error('veraltet: ' + p);
    await c.put(url(p), new Response(body, { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } }));
  }));
}
let healing;
const heal = () => healing ||= precache().catch(() => {}).finally(() => { healing = null; });

self.addEventListener('install', e => e.waitUntil(precache()));   // kein skipWaiting: nie mitten in der Benutzung wechseln
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys())
    if ((k.startsWith('rd3.app.') && k !== APP) || (k.startsWith('rd3.data.') && k !== DATA)) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('message', e => {
  const port = e.ports[0];
  if (e.data === 'skip') self.skipWaiting();
  else if (e.data === 'manifest') port.postMessage({ ...M, cache: DATA });
  else if (e.data === 'refresh') e.waitUntil(precache().then(() => port.postMessage(true), () => port.postMessage(false)));
  else if (e.data === 'heal') e.waitUntil(heal().then(() => port?.postMessage(true)));
});

async function fromData(req, href) {
  const c = await caches.open(DATA);
  // Noch nicht neu geladen? Dann lieber die alte Fassung als gar keine.
  return await c.match(href + '?h=' + data.get(href)) || await c.match(href, { ignoreSearch: true }) || fetch(req);
}

// Netz zuerst, bei Funkloch oder lahmem Netz die letzte Fassung.
async function live() {
  const c = await caches.open(DATA), old = await c.match(LIVE);
  try {
    const r = await fetch(LIVE, { cache: 'no-store', signal: old ? AbortSignal.timeout(3000) : undefined });
    if (!r.ok) return old || r;
    const copy = new Response(await r.arrayBuffer(), { headers: { 'Content-Type': 'application/json' } });
    await c.put(LIVE, copy.clone()).catch(() => {});
    return copy;
  } catch (e) { if (old) return old; throw e; }
}

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  // APIs (Claude, Autobahn), eigene Downloads (?dl=) und Range-Anfragen (Karte) gehen direkt ins Netz.
  if (req.method !== 'GET' || !u.href.startsWith(self.registration.scope) || u.searchParams.has('dl') || req.headers.has('Range')) return;
  let href = u.origin + u.pathname;
  if (href === LIVE) { e.respondWith(live()); return; }
  if (data.has(href)) { e.respondWith(fromData(req, href)); return; }
  if (req.mode === 'navigate' && !app.has(href)) href = url('index.html');
  if (!app.has(href)) return;
  e.respondWith(caches.open(APP).then(async c => {
    const hit = await c.match(href);
    if (hit) return hit;
    // v1 (gleiche Domain) löscht beim Aktualisieren alle Caches: nachladen.
    e.waitUntil(heal());
    return fetch(req);
  }));
});
