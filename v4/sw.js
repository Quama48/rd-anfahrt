// Offline-Dienst von v4. App-Speicher je Version neu, Daten-Speicher bleibt über Updates (gefüllt von js/core/offline.js).
// Die Karte (map.pmtiles, Cache rd4.map.*) verwaltet js/map/tiles.js selbst: hier weder ausliefern noch aufräumen.
// Die Dateiliste unten erzeugt tools/sw_manifest.py – nie von Hand ändern.
/* PRECACHE:BEGIN */
const M = {"version":"cd74e03832","app":[["index.html","7cf0b5a870a36609",2413],["manifest.webmanifest","37435042ec895953",693],["css/base.css","8aa947b577d964de",2191],["css/check-view.css","717c578da6b19b44",1439],["css/detail.css","f576c7e6876d8c01",3555],["css/home.css","7a425479bde8f9f6",5155],["css/place.css","25d452784d2b5548",519],["css/plan.css","89e680d56667c92a",5490],["css/settings.css","8fa603c595037c16",2532],["css/shell.css","d08b2b26158e4984",5120],["css/spot.css","de0812f539607b2e",935],["css/tokens.css","4c84c1384e6326e1",7144],["css/ui.css","3598c425bf3199b2",17846],["css/welcome.css","e765b4e0304c7273",448],["js/check/autobahn.js","303bf6198f61f5bf",6911],["js/check/check.js","503788cfadfb694c",19197],["js/check/claude.js","ed95b45c5e62e6f6",15878],["js/check/land.js","bdeaf73be9ff5137",3590],["js/check/match.js","8d82214ca2a73376",2351],["js/core/dom.js","62eb9283adce3be6",3114],["js/core/geo.js","7351064988ea3d7e",6308],["js/core/offline.js","92e01db19dbbe891",12206],["js/core/state.js","5974422b863dba3a",4402],["js/data/catalog.js","8968cc3ef62be1ff",44706],["js/data/cats.js","d7d062abc0d7be1c",723],["js/data/vault.js","8c6f50333c363175",31779],["js/main.js","05f466f5182e6bff",9805],["js/map/map.js","8dbcafdf593961f7",16903],["js/map/style.js","0a5aee8c8a97d939",13097],["js/map/tiles.js","3eca71d7df71f2fa",7149],["js/route/core.js","77e3f7a8331ae79a",26608],["js/route/engine.js","536e5836ca134df5",1046],["js/route/router.js","b9d4242840bd68bf",7909],["js/route/router.worker.js","938c07b53a0db38c",440],["js/route/streets.js","f88f9c9d782a21cd",7765],["js/theme.js","b032c0a7be95fa84",279],["js/ui/check-view.js","0906efd202a77c95",8375],["js/ui/detail.js","098f1d83b68f84bc",25165],["js/ui/home.js","f29b13cbdfba9363",42697],["js/ui/icons.js","fc6cdced3dcafcfd",7954],["js/ui/place.js","b18eb7848d944674",9197],["js/ui/plan.js","7fb695b4d80367e6",23767],["js/ui/settings.js","d921dd45100f29cc",26938],["js/ui/shell.js","c692750bad9b8747",28821],["js/ui/spot.js","06a47adbf6ce0860",11369],["js/ui/welcome.js","ebc185c0d0a58efb",3619],["fonts/barlow-latin-400-normal.woff2","b0a8ad37ac45f5fb",22196],["fonts/barlow-latin-500-normal.woff2","cd759df8ef9efc98",22008],["fonts/barlow-latin-600-normal.woff2","4b52ddd4836b592d",22772],["fonts/barlow-latin-700-normal.woff2","2d797dd8b35dcb34",22788],["fonts/barlow-latin-ext-400-normal.woff2","122b24bc2a90b0ab",14268],["fonts/barlow-latin-ext-500-normal.woff2","3facdf66b60778c7",14416],["fonts/barlow-latin-ext-600-normal.woff2","b7f099c421968b58",14968],["fonts/barlow-latin-ext-700-normal.woff2","88c786d5fa8700a2",14836],["fonts/barlow-semi-condensed-latin-600-normal.woff2","f158417e9207b536",22984],["fonts/barlow-semi-condensed-latin-700-normal.woff2","fb958c8c20a05552",23244],["fonts/barlow-semi-condensed-latin-ext-600-normal.woff2","5a58c6c9887c7306",14848],["fonts/barlow-semi-condensed-latin-ext-700-normal.woff2","109b73c772cc7984",15076],["icons/apple-touch-icon.png","8c9e8eaa8d08975d",3377],["icons/icon-192.png","b5d4123ba4171e2e",3533],["icons/icon-512.png","b1fe1c51339e52a3",11631],["icons/icon-maskable-512.png","9d2e52633136c8c9",10832],["icons/icon.svg","50e59a0c56495b21",514],["vendor/maplibre-gl-worker.mjs","fd8b754fbcb0c1b8",506789],["vendor/maplibre-gl.css","f93fe18e5d97ae02",71325],["vendor/maplibre-gl.mjs","3088055b5d9d1643",1040768],["vendor/pmtiles.mjs","d7b769b5a609f051",19147]],"data":[["data/gemeinden.json","3ef437e44bf85fec",462899,1],["data/legacy-bbox.json","c47a8f084fc1d1ce",2043,1],["data/limits.json","a5206a351b98eaba",29685,1],["data/meta.json","04a4af9e42f9f786",4789,1],["data/places.json","ae798f33c6cac289",269142,1],["data/plans.json","8f0ddeebdce2f58e",156769,1],["data/points.json","ab14e7643e16f19f",650084,1],["data/profile.json","d9cf5d840f1eea22",41423,1],["data/roads.bin","3dd56ff4ec994b3e",7839876],["data/streets.bin","d938de21f7476de7",1747916],["data/plans/n146511946.webp","5fc18664850e2bd1",88860],["data/plans/n1833075355.webp","baca435dbb70aba6",123034],["data/plans/n1956477879.webp","d493eddba5ea3a8d",125524],["data/plans/r2405092.webp","6e8cbed2699ea173",118650],["data/plans/r5333051.webp","dd68e852bd141688",122274],["data/plans/r5378217.webp","76bee6172b8a4f5f",110196],["data/plans/r6205279.webp","371b723ea9127b35",101400],["data/plans/r7128679.webp","290d253881d44ee8",111308],["data/plans/w103154022.webp","49aa64764128846d",117092],["data/plans/w1125403263.webp","e35c7f1fc000ba4e",121466],["data/plans/w112703756.webp","a4b8b8bb07ef30fe",116774],["data/plans/w1147445163.webp","104296535143a16b",112244],["data/plans/w1149816910.webp","f6ea375cb8d38993",112040],["data/plans/w1199902953.webp","3e0ec51d8a131b19",118890],["data/plans/w120408509.webp","9bd33a4a8b716e9e",125838],["data/plans/w1214032585.webp","6e7127e09910a864",126782],["data/plans/w124086076.webp","0b94889f30b18e09",115054],["data/plans/w1287359050.webp","39c6d11f22074509",123978],["data/plans/w1310732990.webp","ad0fb73c3a55c692",118662],["data/plans/w133196882.webp","c9869dd11a3485f7",103944],["data/plans/w1353805061.webp","1fafd6dba9d5be7f",129624],["data/plans/w1382627695.webp","336fb0e0da0ebb2e",119402],["data/plans/w151344935.webp","807d3e3ff1f84a69",118440],["data/plans/w1550424508.webp","812fe7c1849570dd",122778],["data/plans/w1581959335.webp","3a622c28e1a51ed7",124026],["data/plans/w162129467.webp","9d78545e6d8a0151",129086],["data/plans/w162613711.webp","cad7243a2dc0335f",100298],["data/plans/w164779980.webp","55cf2698e08a03ab",127086],["data/plans/w18117043.webp","e4d94e800e905665",116960],["data/plans/w182446870.webp","f21d92b36dbdfa4c",125812],["data/plans/w182939282.webp","3dc5c82dae64cddd",119704],["data/plans/w189403676.webp","3cf4ad624e224ac0",124330],["data/plans/w19090800.webp","e5e65825fc1ab85f",116314],["data/plans/w196967433.webp","dbc9adbd9c0e7023",128042],["data/plans/w199053738.webp","cfd84c2bb4562062",120662],["data/plans/w205402586.webp","14b790927a7aff92",126124],["data/plans/w209237561.webp","c732d3892a3b2b19",121666],["data/plans/w23035602.webp","47e9b09b2be8d29d",120834],["data/plans/w232633239.webp","87b8656f41009618",110532],["data/plans/w233304989.webp","36dba37cced23ca4",120646],["data/plans/w23411134.webp","8992cbf742507267",123620],["data/plans/w265966761.webp","6bd8188eea5b6391",127146],["data/plans/w271975433.webp","e0c089894c7097cd",122716],["data/plans/w290598921.webp","ffe88db9ea68e1a4",119210],["data/plans/w298578620.webp","a1acc36aafc77aea",114740],["data/plans/w324754549.webp","e9a60d6067f87ad6",118788],["data/plans/w32611814.webp","5a622625ef4ec4c5",112894],["data/plans/w357141688.webp","c721fe6809439ed6",112702],["data/plans/w358200461.webp","f1971b9a3b81fbf9",115654],["data/plans/w364588888.webp","740b37999d0cfaa8",121774],["data/plans/w37030783.webp","905a2584f8f97051",120818],["data/plans/w397312810.webp","d9370f0d1db48c22",126500],["data/plans/w400738359.webp","b5e271ba399a0597",112364],["data/plans/w400767601.webp","ad8d9c8a066303f9",115180],["data/plans/w402967441.webp","bbca65be0b044e61",125436],["data/plans/w41399504.webp","8bc77699d96d8e14",121218],["data/plans/w42807680.webp","e22f4e53bd4d4c67",102070],["data/plans/w43137382.webp","ecee4575d9e6416c",116698],["data/plans/w44687805.webp","aefefa5651653121",128776],["data/plans/w449382601.webp","b8bafc46edeb8345",124834],["data/plans/w478312798.webp","dea51e03b7e0dfcc",106902],["data/plans/w530231569.webp","4776e636c80f636c",118358],["data/plans/w572832454.webp","7e59a2b0a7a28183",122730],["data/plans/w572894309.webp","6fc8c81ed655d7e1",121396],["data/plans/w573158875.webp","a6e249b7135e3a31",124998],["data/plans/w573225357.webp","82f2f44721aa79c1",109938],["data/plans/w573225362.webp","ef7f9e68ceb5076c",116138],["data/plans/w627275751.webp","3cb196e69cd6570b",119496],["data/plans/w74130654.webp","4f7c256e83346f07",126532],["data/plans/w776357436.webp","d2ba5406ad5c2348",103530],["data/plans/w779049608.webp","87ac0602ab733e42",118890],["data/plans/w81148433.webp","0fe729539780dcd2",119380],["data/plans/w89058781.webp","d8fb36c7893e145f",122114],["data/plans/w901111331.webp","8f1f9c969eeb114f",121046],["data/plans/w903569329.webp","248cbb92b92b9c13",106726],["data/plans/w961072648.webp","77965716619c202c",129082],["data/plans/w97413348.webp","0297ab78dc13ac94",118198]],"map":["data/map.pmtiles","a709851277c1a1cd",23018590]};
/* PRECACHE:END */

const APP = 'rd4.app.' + M.version;
const DATA = 'rd4.data.1';   // nur bei unverträglichem Datenformat hochzählen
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
    if ((k.startsWith('rd4.app.') && k !== APP) || (k.startsWith('rd4.data.') && k !== DATA)) await caches.delete(k);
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
