// Gemeinsamer Zustand mit Abos. Private Daten liegen NICHT hier, sondern im Tresor (data/vault.js).
export const LS = {
  get(k, d) { try { const v = localStorage.getItem('rd4.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('rd4.' + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { localStorage.removeItem('rd4.' + k); },
};

export const DEFAULTS = {
  vh: 3.05, vw: 2.70,                 // RTW inkl. Spiegel
  model: 'claude-sonnet-5-6', restrict: true, domains: '', autoCheck: true,
  theme: 'system',                    // system | light | dark
  navApp: 'google',                   // google | apple
};

export const state = {
  pos: null,                          // {lat, lon, acc, heading, t}
  gps: 'wait',                        // wait | ok | denied | off
  stale: false,                       // pos stammt von früher (Hintergrund, GPS weg), die neue Messung fehlt noch
  ref: null,                          // {lat, lon, name, own}: „Von hier starten“; own = eigener Ort, fällt beim Sperren weg
  times: null,                        // Map id → {km, min} ab origin()
  need: 'zna',                        // gewählter Bedarf (Schlüssel aus catalog.NEEDS). Wird nie gespeichert.
  online: globalThis.navigator?.onLine ?? true,
  settings: { ...DEFAULTS, ...LS.get('settings', {}) },
};

const subs = new Set();
/** on(['pos','ref'], fn) → Abmelden. fn bekommt die Menge geänderter Schlüssel. */
export function on(keys, fn) { const s = { keys: [].concat(keys), fn }; subs.add(s); return () => subs.delete(s); }
/** Für Ereignisse ohne eigenen Zustand, z. B. emit('vault'), emit('check') */
export function emit(...keys) { for (const s of [...subs]) if (s.keys.some(k => keys.includes(k))) s.fn(new Set(keys)); }
export function set(patch) {
  const changed = Object.keys(patch).filter(k => state[k] !== patch[k]);
  if (!changed.length) return;
  Object.assign(state, patch); emit(...changed);
}
export function setSettings(patch) {
  const settings = { ...state.settings, ...patch };
  LS.set('settings', settings); set({ settings });
}
/** Startpunkt für Sortierung, Route und Check */
export const origin = () => state.ref || state.pos;

const OLD = 2 * 60e3, NEED_OLD = 10 * 60e3;
let watch = null, hiddenAt = 0;
export function startGps() {
  if (!('geolocation' in navigator)) { set({ gps: 'off' }); return; }
  if (watch != null) navigator.geolocation.clearWatch(watch);
  watch = navigator.geolocation.watchPosition(
    p => set({ gps: 'ok', stale: false, pos: { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, heading: p.coords.heading, t: Date.now() } }),
    e => {
      if (e.code === 1) set({ gps: 'denied', stale: !!state.pos });
      else if (!state.pos) set({ gps: 'wait' });
      else if (Date.now() - state.pos.t > OLD) set({ stale: true });
    },
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
}
// Zurück aus Google Maps steht das Auto woanders. Bis zur neuen Messung nicht so tun, als gälte der alte Standort noch.
globalThis.document?.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  // Der Bedarf gehört zu einem Einsatz: nach langer Pause gilt wieder die Notaufnahme, damit kein alter Bedarf unbemerkt bleibt
  if (hiddenAt && Date.now() - hiddenAt >= NEED_OLD) set({ need: 'zna' });
  if (watch == null || Date.now() - hiddenAt < OLD) return;
  if (state.pos) set({ stale: true });
  startGps();
});
/** Einschränkung zum Standort, die neben jeder Fahrzeit stehen muss; '' = alles gut */
export function posNote() {
  const p = state.pos; if (state.ref || !p) return '';
  if (state.stale) return `Standort von ${new Date(p.t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr, ${state.gps === 'denied' ? 'Zugriff ist gesperrt' : 'wird aktualisiert …'}`;
  return p.acc > 500 ? `Standort nur ungefähr (±${(p.acc / 1000).toFixed(1).replace('.', ',')} km)` : '';
}
// Nach dem Losfahren gilt wieder „Notaufnahme“ – aber erst, wenn die Karten-App wirklich aufging (siehe navigate() in dom.js)
globalThis.document?.addEventListener('rd:left', () => set({ need: 'zna' }));
globalThis.addEventListener?.('online', () => set({ online: true }));
globalThis.addEventListener?.('offline', () => set({ online: false }));
