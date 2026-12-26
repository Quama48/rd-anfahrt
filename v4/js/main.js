// Start. Reihenfolge: sofort Oberfläche, dann Daten, Tresor, GPS, Straßennetz, Karte. Jedes Modul darf fehlen, die App läuft trotzdem.
import { $, toast } from './core/dom.js';
import { dist } from './core/geo.js';
import { LS, emit, on, origin, set, state } from './core/state.js';
import { icon } from './ui/icons.js';
import { app, attachMap, closeModals, go, lazy, notice, preload, startRouter } from './ui/shell.js';

const load = (path, pick) => import(path).then(m => pick ? m[pick] ?? m.default ?? m : m, e => { console.warn(path + ' fehlt:', e.message); return null; });
const step = async (name, fn) => { try { return await fn(); } catch (e) { console.error(name, e); return null; } };

// --- Oberfläche ---
for (const [n, f] of Object.entries({ home: 'home', detail: 'detail', plan: 'plan', place: 'place', settings: 'settings', welcome: 'welcome', check: 'check-view', spot: 'spot', here: 'spot' }))
  lazy(n, () => import(`./ui/${f}.js`));

const dark = matchMedia('(prefers-color-scheme: dark)');
const effTheme = () => ['light', 'dark'].includes(state.settings.theme) ? state.settings.theme : dark.matches ? 'dark' : 'light';
function theme() {
  const t = state.settings.theme, r = document.documentElement, eff = effTheme();
  if (t === eff) r.dataset.theme = t; else delete r.dataset.theme;
  $('meta[name=theme-color]').content = eff === 'dark' ? '#0B1A1C' : '#E4EBE8';
  app.map.setTheme(eff);
}
theme(); dark.addEventListener('change', theme); on('settings', theme);

$('#btn-settings').innerHTML = icon('settings'); $('#btn-locate').innerHTML = icon('locate');
$('#btn-settings').onclick = () => go('settings');
$('#btn-locate').onclick = () => {
  app.startGps();
  if (state.pos) app.map.fly({ lat: state.pos.lat, lon: state.pos.lon, zoom: 13 });
  else toast(state.gps === 'denied' ? 'Standort ist gesperrt. Erlaube ihn in den Einstellungen deines Geräts.' : state.gps === 'off' ? 'Dieses Gerät hat keinen Standort.' : 'Standort wird gesucht …', 5000);
};
let centered = false;
on('pos', () => {
  app.map.setUser(state.pos);
  if (!centered && app.view.name === 'home') app.map.fly({ lat: state.pos.lat, lon: state.pos.lon, zoom: 11 });
  centered = true;
});
app.map.on('point', p => { const id = p?.id ?? p; if (id != null) go('detail', { id }, { replace: app.view.name === 'detail' }); });
// Tipp auf die eigene Standortmarke. Sie ist kein Kartenpunkt, darum zählt der Abstand in px (512er Kacheln).
let zoom = 0; app.map.on('move', m => { zoom = m.zoom; });
app.map.on('tap', t => {
  if (!state.pos || !zoom || app.view.name === 'here' || app.view.name === 'place') return;
  if (dist(t, state.pos) * 1000 / (40075016 * Math.cos(state.pos.lat * Math.PI / 180) / (512 * 2 ** zoom)) < 26) go('here');
});
app.map.on('unavailable', () => document.documentElement.classList.add('ohne-karte'));
app.map.on('longpress', p => { if (app.view.name !== 'place') go('place', { lat: p.lat, lon: p.lon }); });

// --- Fahrzeiten: neu bei > 250 m Bewegung (höchstens alle 10 s), sofort bei neuem Startpunkt oder neuen Orten ---
let catalog = null, vaultMod = null, router = null, from = null, running = false, again = false, lastRun = 0, timer = 0;
const points = () => catalog?.points || [];
// Einziger Schreiber für Kartenpunkte; die Startliste filtert über app.mapPoints
const drawPoints = () => app.map.setPoints(app.view.name === 'home' && app.mapPoints || points(), { favs: vaultMod?.data?.favs || [], times: state.times });
on(['times', 'mappoints'], drawPoints);
on('view', () => { if (app.mapPoints) drawPoints(); });
// Gerechnet wird zur Zufahrt (catalog.target), genau wie in der Zielansicht, sonst zeigen beide verschiedene Minuten.
// Hat ein Bedarf im Haus einen eigenen Eingang (Kindernotaufnahme), rechnet derselbe Lauf auch dorthin: Der Wegweiser zeigt
// die Zeit zu der Tür, zu der er führt. Diese Zeiten stehen zusätzlich unter „<id>@<lat>,<lon>“ in state.times.
let goals = null, doors = new Map(), raw = null;   // doors: Bedarf → [[Haus, Schlüssel der Zeit zum eigenen Eingang]]; raw: Zeiten ohne Bedarf
function targets() {
  if (goals) return goals;
  goals = points().map(p => { const t = catalog.target(p.id) || p; return { id: p.id, cat: p.cat, outside: p.outside, lat: t.lat, lon: t.lon }; });
  doors = new Map(); const seen = new Set();
  for (const n of catalog.NEEDS || []) {
    if (n.key === 'zna') continue;
    const list = [];
    for (const { point: p, target: t } of catalog.nextFor?.(n.key, origin(), null, 1e9) || []) {
      const usual = catalog.target(p.id) || p;
      if (!t || t.lat === usual.lat && t.lon === usual.lon) continue;
      const id = `${p.id}@${t.lat},${t.lon}`; list.push([p.id, id]);
      if (!seen.has(id)) { seen.add(id); goals.push({ id, cat: p.cat, outside: p.outside, lat: t.lat, lon: t.lon }); }
    }
    if (list.length) doors.set(n.key, list);
  }
  return goals;
}
/** Zeiten für den gewählten Bedarf: Häuser mit eigenem Eingang dafür zählen bis dorthin */
function shown() {
  const list = raw && doors.get(state.need); if (!list) return raw;
  const t = new Map(raw);
  for (const [id, key] of list) { const x = raw.get(key); if (x) t.set(id, x); }
  return t;
}
// Steht vor allen Ansichten in der Reihe: Wechselt der Bedarf, sehen sie gleich die passenden Zeiten, ohne neu zu rechnen
on('need', () => { if (raw && state.times) set({ times: shown() }); });
async function times() {
  clearTimeout(timer); timer = 0;
  const o = origin(); if (!router || !o || !points().length) return;
  if (running) { again = true; return; }
  running = true; const at = from = { lat: o.lat, lon: o.lon, heading: o.heading }; lastRun = Date.now();
  try { const t = await router.times(at, targets(), { vh: state.settings.vh, vw: state.settings.vw }), n = origin(); if (t && n && dist(n, at) < 3) { raw = t; set({ times: shown() }); } }
  catch (e) { console.error('Fahrzeiten', e); }
  running = false; if (again) { again = false; times(); }
}
on(['pos', 'ref'], changed => {
  const o = origin(); if (!o) return;
  const d = from ? dist(o, from) : Infinity; if (d < .25) return;
  if (d > 3) set({ times: null });                    // Zeiten vom alten Startpunkt wären falsch
  if (changed.has('ref') || d > 3) times(); else if (!timer) timer = setTimeout(times, Math.max(0, lastRun + 10000 - Date.now()));
});

// Andere Fahrzeugmaße → andere Strecken, sonst passen Start und Ziel nicht zusammen
const size = () => state.settings.vh + 'x' + state.settings.vw;
let lastSize = size();
on('settings', () => { if (size() !== lastSize) { lastSize = size(); times(); } });

// --- Ablauf ---
(async () => {
  const mods = { catalog: load('./data/catalog.js', 'catalog'), vault: load('./data/vault.js', 'vault'), router: load('./route/router.js', 'router') };
  let ownKey = '';
  on('catalog', () => { goals = null; times(); });
  on('vault', async () => {
    const v = await mods.vault, k = JSON.stringify([v?.data?.own, v?.data?.marks]);
    vaultMod = v; drawPoints();
    if (v?.status === 'locked') { closeModals(); if (state.ref?.own) set({ ref: null }); }   // offene Dialoge und der Startpunkt nennen eigene Orte
    if (k !== ownKey) { ownKey = k; goals = null; times(); }
  });

  await preload('home');
  const firstRun = !LS.get('welcome', false) && !history.state?.rd4 && await preload('welcome');
  await startRouter();
  if (firstRun) {
    // Erst erklären, dann nach dem Standort fragen: spätestens beim Verlassen des Erststarts
    await go('welcome');
    const off = on('view', () => { if (app.view.name !== 'welcome') { LS.set('welcome', true); off(); app.startGps(); } });
  } else app.startGps();

  const cat = step('Katalog', async () => { const c = await mods.catalog; await c?.load?.(); catalog = c; drawPoints(); emit('catalog'); });
  const vault = step('Tresor', async () => { const v = await mods.vault; await v?.open?.(); emit('vault');
    if (v?.status === 'broken') notice({ id: 'tresor', icon: 'warning', title: 'Eigene Daten nicht lesbar', text: 'Karte und Navigation gehen weiter.', action: 'Ansehen', run: () => go('settings') });
    else if (v?.problem === 'missing') notice({ id: 'tresor', icon: 'warning', title: 'Der Browser hat deine Daten gelöscht', text: 'Du kannst eine Sicherung einlesen.', action: 'Einstellungen', run: () => go('settings') });
  });
  const map = step('Karte', async () => {
    const m = await load('./map/map.js'), made = await m?.createMap?.($('#map'), { theme: effTheme() });
    if (made && made.available !== false) attachMap(made); else document.documentElement.classList.add('ohne-karte');
  });
  // Sperrungen kommen manchmal erst nach dem Straßennetz an oder laufen ab: dann still neu rechnen, die alten Zeiten bleiben solange stehen
  const roads = step('Straßennetz', async () => { const r = await mods.router; if (r && await r.ready) { await cat; router = r; r.onClosures?.(() => times()); times(); } });
  // Höchstens 8 s warten: Hängt ein Modul, muss der Offline-Speicher trotzdem gefüllt werden
  await Promise.race([Promise.all([cat, vault, map, roads]), new Promise(r => setTimeout(r, 8000))]);

  // Danach: übrige Ansichten vorwärmen, Offline-Speicher füllen
  ['detail', 'plan', 'place', 'settings', 'check', 'spot'].forEach(preload);
  step('Offline', async () => {
    const off = await load('./core/offline.js', 'offline');
    on('update', () => notice({ id: 'update', icon: 'refresh', title: 'Neue Version bereit', action: 'Neu starten', run: () => off.apply() }));
    // Karte fertig geladen: Kacheln jetzt vom Gerät nehmen
    let was = off?.status().state;
    on('offline', () => { const now = off.status().state; if (now === 'ready' && was === 'loading') app.map.reload(); was = now; });
    await off?.init?.();                              // meldet auch sw.js an
  });
})();
