// Gemeinsamer Zustand mit Abos. Private Daten liegen NICHT hier, sondern im Tresor (data/vault.js).
export const LS = {
  get(k, d) { try { const v = localStorage.getItem('rd3.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('rd3.' + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { localStorage.removeItem('rd3.' + k); },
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
  ref: null,                          // {lat, lon, name}: „Von hier starten“
  times: null,                        // Map id → {km, min} ab origin()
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

export function startGps() {
  if (!('geolocation' in navigator)) { set({ gps: 'off' }); return; }
  navigator.geolocation.watchPosition(
    p => set({ gps: 'ok', pos: { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, heading: p.coords.heading, t: Date.now() } }),
    e => { if (e.code === 1) set({ gps: 'denied' }); else if (!state.pos) set({ gps: 'wait' }); },
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
}
globalThis.addEventListener?.('online', () => set({ online: true }));
globalThis.addEventListener?.('offline', () => set({ online: false }));
