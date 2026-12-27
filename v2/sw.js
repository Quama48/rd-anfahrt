// RD Anfahrt: Diese Version gibt es nicht mehr. Wer sie noch installiert hat, bekommt beim nächsten Start mit Netz diese Datei
// statt des alten Offline-Dienstes. Sie räumt dessen Speicher auf, meldet sich ab und schickt offene Fenster zu Version 4.
// Eigene Orte, Notizen und Einstellungen (localStorage, IndexedDB) bleiben unberührt: Version 4 kann sie übernehmen.
const ZIEL = new URL('../v4/', self.registration.scope).href;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  // Nur die Speicher von Version 1 bis 3. Auf derselben Adresse können andere Seiten liegen.
  for (const k of await caches.keys()) if (/^(rd-anfahrt-|rd2\.|rd3\.)/.test(k)) await caches.delete(k);
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  await self.registration.unregister();
  for (const c of wins) {
    if (!c.url.startsWith(self.registration.scope) || c.url.startsWith(ZIEL)) continue;
    try { await c.navigate(ZIEL); } catch (e) { /* fremdes Fenster: lädt beim nächsten Öffnen die Umleitung */ }
  }
})()));
