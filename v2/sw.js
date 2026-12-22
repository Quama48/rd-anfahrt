// Offline-Cache: App + Daten. API-Aufrufe (Claude, Autobahn) gehen immer direkt ins Netz.
const CACHE = 'rd2.2.3.1';
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'manifest.webmanifest',
  'data/points.json', 'data/places.json', 'data/meta.json', 'data/limits.json', 'data/kliniken.json',
  'icons/icon-192.png', 'data/kh/n1956477879.jpg', 'data/kh/r5378217.jpg', 'data/kh/r6205279.jpg', 'data/kh/r7128679.jpg', 'data/kh/w112703756.jpg', 'data/kh/w1147445163.jpg', 'data/kh/w1310732990.jpg', 'data/kh/w1353805061.jpg', 'data/kh/w1581959335.jpg', 'data/kh/w182939282.jpg', 'data/kh/w19090800.jpg', 'data/kh/w209237561.jpg', 'data/kh/w232633239.jpg', 'data/kh/w23411134.jpg', 'data/kh/w290598921.jpg', 'data/kh/w298578620.jpg', 'data/kh/w324754549.jpg', 'data/kh/w357141688.jpg', 'data/kh/w364588888.jpg', 'data/kh/w37030783.jpg', 'data/kh/w478312798.jpg', 'data/kh/w572894309.jpg', 'data/kh/w776357436.jpg', 'data/kh/w81148433.jpg', 'data/kh/w961072648.jpg', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache:'reload'})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('rd2.') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('message', e => {
  if (e.data==='refresh') e.waitUntil(caches.open(CACHE)
    .then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))
    .then(()=>e.ports[0].postMessage(true),()=>e.ports[0].postMessage(false)));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit=await c.match(e.request,{ignoreSearch:true});
    if (hit) return hit;
    // v1 kann bei einer Aktualisierung alle Caches der Domain löschen.
    if (e.request.mode==='navigate'){
      try {
        await c.addAll(FILES);
        const page=await c.match(e.request,{ignoreSearch:true});
        if (page) return page;
      }catch{}
    }
    return fetch(e.request);
  }));
});
