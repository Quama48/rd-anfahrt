// Tresor: eigene Orte, Notizen, Notaufnahme-Markierungen, Favoriten, eigene Wache, API-Key.
//
// Ein zufälliger Datenschlüssel (DEK) verschlüsselt alles mit AES-GCM-256. Der DEK liegt nur verpackt auf der Platte:
//   device  mit einem nicht exportierbaren CryptoKey aus IndexedDB (Standard, keine Rückfrage)
//   pin     mit PBKDF2(PIN)                  – ersetzt „device“
//   bio     mit WebAuthn-PRF (Face ID)       – zusätzlich zu „pin“, nie allein
// Chiffrat und Verpackungen stehen in EINEM IndexedDB-Datensatz: jeder Schreibvorgang und jeder Moduswechsel ist
// damit atomar, ein Abbruch lässt immer den vollständigen alten oder den vollständigen neuen Stand zurück.
// Zwei Tabs: geschrieben wird nur, wenn der gelesene Stand noch aktuell ist, sonst neu lesen und Änderung wiederholen.
import { LS, DEFAULTS, emit, setSettings } from '../core/state.js';
import { CATS } from './cats.js';

const DB = 'rd4', STORE = 'vault', MAIN = 'main';
const ITER = 600000, ITER_V2 = 310000, AUTO_LOCK = 30 * 60e3;
const NOTE_MAX = 4000;
const subtle = globalThis.crypto?.subtle;
const utf8 = s => new TextEncoder().encode(s);
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');

const isOwn = id => id.startsWith('u');
const OWN_ID = /^u[\w-]{1,40}$/, PUB_ID = /^[a-tv-z]\d{1,20}$/;
/** Neue Kennung für einen eigenen Ort */
export const newId = () => 'u' + Date.now().toString(36) + hex(rnd(3));

// ---------- IndexedDB ----------
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let db = null;
async function connect(version) {
  if (db) return db;
  const c = await new Promise((ok, no) => {
    const r = indexedDB.open(DB, version);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  // Falls jemand anderes die Datenbank ohne unseren Speicher angelegt hat
  if (!c.objectStoreNames.contains(STORE)) { const v = c.version + 1; c.close(); return connect(v); }
  c.onversionchange = () => { c.close(); if (db === c) db = null; };
  c.onclose = () => { if (db === c) db = null; };
  return db = c;
}
/** fn(store) in einer Transaktion; gilt erst nach „complete“. */
async function tx(kind, fn) {
  let t;
  try { t = (await connect()).transaction(STORE, kind); }
  catch (e) { if (e.name !== 'InvalidStateError') throw e; db = null; t = (await connect()).transaction(STORE, kind); } // iOS trennt im Hintergrund
  const done = new Promise((ok, no) => { t.oncomplete = ok; t.onabort = () => no(t.error || new Error('abgebrochen')); });
  done.catch(() => {});
  let out;
  try { out = await fn(t.objectStore(STORE)); } catch (e) { try { t.abort(); } catch { /* schon beendet */ } throw e; }
  await done; return out;
}
const getRec = () => tx('readonly', s => req(s.get(MAIN)));
/** Schreiben nur, wenn sich seit dem Lesen von `seen` nichts geändert hat */
const putRec = (rec, seen) => tx('readwrite', async s => {
  const now = await req(s.get(MAIN));
  if ((now?.rev || 0) !== (seen?.rev || 0) || now?.kid !== seen?.kid) return false;
  await req(s.put(rec, MAIN)); return true;
});

// ---------- Krypto ----------
const aes = (iv, use) => ({ name: 'AES-GCM', iv, additionalData: utf8('rd4:' + use) });
// Exportierbar nur im Arbeitsspeicher: sonst ließe sich später keine weitere Verpackung (Face ID) anlegen.
const newDek = async () => ({ dek: await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']), kid: hex(rnd(8)) });
async function wrap(dek, kek, use) { const iv = rnd(12); return { iv, ct: new Uint8Array(await subtle.wrapKey('raw', dek, kek, aes(iv, use))) }; }
const unwrap = (w, kek, use) => subtle.unwrapKey('raw', w.ct, kek, aes(w.iv, use), 'AES-GCM', true, ['encrypt', 'decrypt']);
async function seal(dek, data) { const iv = rnd(12); return { iv, ct: new Uint8Array(await subtle.encrypt(aes(iv, 'data'), dek, utf8(JSON.stringify(data)))) }; }
const unseal = async (dek, r) => JSON.parse(new TextDecoder().decode(await subtle.decrypt(aes(r.iv, 'data'), dek, r.ct)));

const KEK = [{ name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']];
async function pinKek(pin, salt, iterations) {
  const base = await subtle.importKey('raw', utf8(pin), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, ...KEK);
}
async function prfKek(bits, info = 'rd4:bio') {
  const base = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: utf8(info) }, base, ...KEK);
}
async function deviceKeys() {
  const k = await newDek(), key = await subtle.generateKey(...KEK);
  return { ...k, wraps: { device: { key, ...await wrap(k.dek, key, 'device') } } };
}
async function pinWrap(dek, pin) {
  const salt = rnd(16); return { salt, iter: ITER, ...await wrap(dek, await pinKek(pin, salt, ITER), 'pin') };
}

// ---------- Zustand ----------
let mem = null;                 // offen: {dek, kid, rev, rec, data}; dek null = noch nie gespeichert
let status = 'init', mode = 'device', problem = '', error = '', leftover = false;
let closed = null;              // Sicht auf den Tresor, solange er nicht offen ist
const modeOf = w => w?.pin ? w.bio ? 'pin+bio' : 'pin' : 'device';
// Zeitpunkt des letzten bewussten reset(). In localStorage statt nur als Nachricht: ein eingefrorener Tab verpasst Nachrichten.
const resetAt = () => +LS.get('reset', 0) || 0;
const publicFavs = () => { const f = LS.get('favs', []); return Array.isArray(f) ? f.filter(x => typeof x === 'string' && PUB_ID.test(x)) : []; };
const empty = () => ({ own: [], notes: {}, marks: {}, favs: publicFavs(), base: '', apiKey: '' });
const freeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
// Als Mikrotask, damit ein Fehler in einer Ansicht nicht wie ein Speicherfehler aussieht
const changed = () => { closed = null; queueMicrotask(() => emit('vault')); };

let tail = Promise.resolve();
/** Alles, was Tresor oder Datensatz anfasst, läuft nacheinander */
const queue = fn => { const p = tail.then(fn); tail = p.catch(() => {}); return p; };

const channel = globalThis.document && globalThis.BroadcastChannel ? new BroadcastChannel('rd4.vault') : null;
if (channel) channel.onmessage = e => { if (status !== 'init') queue(e.data === 'lock' ? doLock : sync); };
const tell = m => { try { channel?.postMessage(m); } catch { /* andere Tabs lesen vor dem Schreiben ohnehin neu */ } };

function setBroken(why) { mem = null; status = 'broken'; problem = why; return false; }
async function enter(rec, dek) {
  let data; try { data = await unseal(dek, rec); } catch { return setBroken('data'); }
  mem = { dek, kid: rec.kid, rev: rec.rev, rec, since: resetAt(), data: freeze({ ...empty(), ...data }) };
  status = 'open'; mode = modeOf(rec.wraps); problem = ''; mirror(); return true;
}
/** Datensatz in den Zustand übernehmen → true, wenn der Tresor danach offen ist */
async function load(rec) {
  if (!rec) {
    mem = { dek: null, kid: null, rev: 0, rec: null, since: resetAt(), data: freeze(empty()) };
    // Merker da, Datensatz weg: der Browser hat aufgeräumt. Weiterarbeiten geht, aber es wird gesagt.
    status = 'open'; mode = 'device'; problem = LS.get('vault', false) ? 'missing' : ''; return true;
  }
  const w = rec.wraps || {}; mode = modeOf(w);
  if (rec.v !== 1) return setBroken('version');
  if (!rec.iv || !rec.ct) return setBroken('data');
  if (w.pin) { mem = null; status = 'locked'; problem = ''; return false; }
  let dek; try { dek = await unwrap(w.device, w.device.key, 'device'); } catch { return setBroken('key'); }
  return enter(rec, dek);
}
/** Speicher an den Datensatz angleichen (anderer Tab kann geschrieben, PIN gesetzt oder entfernt haben) */
async function align(rec) {
  // Datensatz weg: hat der Browser ihn gelöscht, gilt der Speicherstand weiter. Nach reset() in einem anderen Tab nicht,
  // sonst kämen die alten Daten samt API-Key zurück.
  if (mem && !rec && resetAt() <= mem.since) return true;
  if (mem?.dek && mem.kid === rec?.kid) return mem.rev === rec.rev || enter(rec, mem.dek);
  return load(rec);
}
async function sync() {
  const before = mem, st = status;
  try { await align(await getRec()); } catch { return; }
  if (before !== mem || st !== status) changed();
}
/** Öffentliche Favoriten auch gesperrt zeigen; eigene Orte bleiben im Tresor. */
function mirror() { LS.set('favs', mem.data.favs.filter(id => !isOwn(id))); }

function tidy(d) {
  const own = new Set(d.own.map(o => o.id)), gone = id => isOwn(id) && !own.has(id);
  d.favs = [...new Set(d.favs)].filter(id => !gone(id));
  for (const o of [d.notes, d.marks]) for (const id of Object.keys(o)) if (gone(id) || !o[id]) delete o[id];
  if (typeof d.base !== 'string' || gone(d.base)) d.base = '';
}
/** Lesen → ändern → verschlüsseln → schreiben → erst dann gilt es. keys(mem) liefert bei Bedarf neue Verpackungen. */
async function commit(fn, keys) {
  let bug = null; error = '';
  try {
    for (let i = 0; i < 40; i++) {
      const seen = await getRec(), st = status;
      if (!await align(seen)) { error = status; if (st !== status) changed(); return false; }
      const d = structuredClone(mem.data);
      try { await fn?.(d); tidy(d); } catch (e) { bug = e; throw e; }
      const k = keys ? await keys(mem) : mem.dek ? { dek: mem.dek, kid: mem.kid, wraps: mem.rec.wraps } : await deviceKeys();
      const rec = { v: 1, rev: Math.max(seen?.rev || 0, mem.rev) + 1, kid: k.kid, wraps: k.wraps, ...await seal(k.dek, d) };
      if (!await putRec(rec, seen)) {   // anderer Tab war schneller: zufällig warten, sonst verhungert einer
        await new Promise(ok => setTimeout(ok, Math.random() * 15 * Math.min(i + 1, 10))); continue;
      }
      if (!seen) navigator.storage?.persist?.().catch(() => {});
      mem = { dek: k.dek, kid: k.kid, rev: rec.rev, rec, since: mem.since, data: freeze(d) };
      mode = modeOf(rec.wraps); problem = '';
      LS.set('vault', true); mirror(); tell('sync'); changed(); return true;
    }
  } catch (e) { if (bug) throw bug; }
  error = 'save'; return false;
}
function doLock() {
  if (status !== 'open' || mode === 'device') return false;
  mem = null; status = 'locked'; changed(); return true;
}

// ---------- Face ID (WebAuthn PRF) ----------
const prfBits = cred => cred.getClientExtensionResults()?.prf?.results?.first;
async function askPrf(id, salt) {
  return prfBits(await navigator.credentials.get({ publicKey: {
    challenge: rnd(32), allowCredentials: [{ type: 'public-key', id, transports: ['internal'] }], userVerification: 'required', timeout: 60000,
    extensions: { prf: { eval: { first: salt } } } } }));
}

// ---------- Prüfen und Zusammenführen ----------
const obj = o => o && typeof o === 'object' && !Array.isArray(o) ? o : {};
const arr = a => Array.isArray(a) ? a.slice(0, 5000) : [];
const line = (s, n) => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n) : '';
const text = s => typeof s === 'string' ? s.replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, NOTE_MAX) : '';
const num = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;

/** Fremde Daten → geprüfte Daten im Format ab v3. old = {bbox, alias} bei Ständen aus v1/v2. */
function clean(src, old) {
  const out = { own: [], notes: {}, marks: {}, favs: [], base: '', apiKey: '' }, used = new Set(); let skipped = 0;
  const key = id => old && Object.hasOwn(old.alias, id) ? old.alias[id] : id;
  const addNote = (id, n) => { n = text(n); if (n && n !== out.notes[id]) out.notes[id] = out.notes[id] ? text(out.notes[id] + '\n' + n) : n; };
  for (const o of arr(src.own)) {
    const name = line(o?.name, 80);
    if (!name || !num(o.lat, -90, 90) || !num(o.lon, -180, 180)) { skipped++; continue; }
    const id = typeof o.id === 'string' && OWN_ID.test(o.id) && !used.has(o.id) ? o.id : newId(); used.add(id);
    out.own.push({ id, name, cat: typeof o.cat === 'string' && Object.hasOwn(CATS, o.cat) ? o.cat : 'own', lat: o.lat, lon: o.lon, addr: line(o.addr, 120), town: line(o.town ?? o.ort, 120) });
    addNote(id, o.note);
  }
  const known = id => PUB_ID.test(id) || used.has(id);
  for (const [id, n] of Object.entries(obj(src.notes)).slice(0, 5000)) { if (known(id) && typeof n === 'string') addNote(key(id), n); else skipped++; }
  if (old) for (const [id0, q] of Object.entries(obj(src.zna))) {
    const id = key(id0), b = Object.hasOwn(old.bbox, id) && old.bbox[id];
    if (!b || !Array.isArray(q) || q.length !== 2 || !q.every(v => num(v, 0, 1))) { skipped++; continue; }
    // Bildanteile im v2-Plan (Ursprung oben links) → Koordinaten
    out.marks[id] ??= { lat: +(b[3] - q[1] * (b[3] - b[1])).toFixed(6), lon: +(b[0] + q[0] * (b[2] - b[0])).toFixed(6) };
  } else for (const [id, m] of Object.entries(obj(src.marks)).slice(0, 5000)) {
    if (known(id) && num(m?.lat, 47, 56) && num(m?.lon, 5, 16)) out.marks[id] = { lat: m.lat, lon: m.lon }; else skipped++;
  }
  for (const id of arr(src.favs)) if (typeof id === 'string' && known(id)) out.favs.push(key(id)); else skipped++;
  if (typeof src.base === 'string' && src.base) { if (known(src.base)) out.base = key(src.base); else skipped++; }
  if (typeof src.apiKey === 'string' && /^[\x21-\x7e]{10,300}$/.test(src.apiKey.trim())) out.apiKey = src.apiKey.trim();
  return { out, skipped };
}
/** Geprüfte Daten ergänzen; Vorhandenes gewinnt immer. */
async function merge({ out, skipped }) {
  let n;
  const ok = await vault.change(d => {
    n = { own: 0, notes: 0, marks: 0, favs: 0, base: false, apiKey: false, skipped };
    for (const o of out.own) if (!d.own.some(x => x.id === o.id)) { d.own.push({ ...o }); n.own++; }
    for (const k of ['notes', 'marks']) for (const [id, v] of Object.entries(out[k])) if (!d[k][id]) { d[k][id] = v; n[k]++; }
    for (const id of out.favs) if (!d.favs.includes(id)) { d.favs.push(id); n.favs++; }
    if (out.apiKey && !d.apiKey) { d.apiKey = out.apiKey; n.apiKey = true; }
    if (out.base && !d.base && (!isOwn(out.base) || d.own.some(x => x.id === out.base))) { d.base = out.base; n.base = true; }
  });
  if (!ok) throw new Error(needOpen() || 'Speichern fehlgeschlagen. Es wurde nichts übernommen.');
  return n;
}
const needOpen = () => status === 'locked' ? 'Erst entsperren.' : status === 'open' ? '' : 'Der Tresor ist nicht lesbar.';
const mustOpen = () => { const m = needOpen(); if (m) throw new Error(m); };
async function legacyRef() {
  try { const r = await fetch(new URL('../../data/legacy-bbox.json', import.meta.url)); if (r.ok) return await r.json(); } catch { /* unten */ }
  throw new Error('Plandaten zum Umrechnen fehlen. Bitte mit Internet erneut versuchen.');
}

// ---------- Alte Versionen (nur lesen!) ----------
const oldRaw = k => { try { return localStorage.getItem(k); } catch { return null; } };
const oldJson = (k, d) => { try { return JSON.parse(oldRaw(k)) ?? d; } catch { return d; } };
const filled = d => ['own', 'favs'].some(k => obj(d)[k]?.length) || ['notes', 'zna'].some(k => Object.keys(obj(obj(d)[k])).length);
async function oldDecrypt(raw, pin) {
  const un = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  let e; try { e = JSON.parse(raw); e = { salt: un(e.salt), iv: un(e.iv), ct: un(e.ct) }; } catch { throw new Error('Die alten Daten sind beschädigt.'); }
  const base = await subtle.importKey('raw', utf8(String(pin ?? '')), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'PBKDF2', salt: e.salt, iterations: ITER_V2, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  try { return JSON.parse(new TextDecoder().decode(await subtle.decrypt({ name: 'AES-GCM', iv: e.iv }, key, e.ct))); } catch { throw new Error('Falsche PIN oder beschädigte Daten.'); }
}
/** Einstellungen einer alten Version übernehmen, soweit hier noch nichts selbst eingestellt ist */
function takeSettings(which) {
  const s = obj(oldJson(which === 'v3' ? 'rd3.settings' : 'rd2.settings', {})), mine = obj(LS.get('settings', {})), p = {};
  for (const k of ['vh', 'vw']) if (num(s[k], 1.5, 5)) p[k] = s[k];
  if (typeof s.model === 'string' && /^claude-[\w-]{3,60}$/.test(s.model)) p.model = s.model;
  if (typeof s.restrict === 'boolean') p.restrict = s.restrict;
  const auto = which === 'v3' ? s.autoCheck : s.auto;
  if (typeof auto === 'boolean') p.autoCheck = auto;
  if (typeof s.domains === 'string') p.domains = s.domains.slice(0, 2000);
  if (which === 'v3') {
    if (['system', 'light', 'dark'].includes(s.theme)) p.theme = s.theme;
    if (['google', 'apple'].includes(s.navApp)) p.navApp = s.navApp;
  }
  for (const k of Object.keys(p)) if (k in mine && mine[k] !== DEFAULTS[k]) delete p[k];  // hier schon selbst eingestellt
  if (Object.keys(p).length) setSettings(p);
}

// ---------- Version 3 (nur lesen!) ----------
// Gleiche Bauart wie dieser Tresor, aber Datenbank „rd3“ und Zusatzdaten „rd3:…“. Dort wird nichts angelegt, geändert oder gelöscht.
const aes3 = (iv, use) => ({ name: 'AES-GCM', iv, additionalData: utf8('rd3:' + use) });
const NO_V3 = 'Der Tresor von Version 3 lässt sich von hier nicht öffnen. Sichere die Daten in Version 3 als Datei (Einstellungen) und lies die Datei hier ein.';
const fail = (msg, code) => Object.assign(new Error(msg), { code });
/** Datensatz des v3-Tresors | null, wenn es keinen gibt. Wirft, wenn der Speicher nicht lesbar ist. */
async function v3Rec() {
  // open() würde eine fehlende Datenbank anlegen: erst nachsehen, und falls doch neu, sofort abbrechen
  if (indexedDB.databases) { if (!(await indexedDB.databases()).some(d => d.name === 'rd3')) return null; }
  else if (!oldJson('rd3.vault', false)) return null;
  let fresh = false;
  const c = await new Promise((ok, no) => {
    const r = indexedDB.open('rd3');
    r.onupgradeneeded = () => { fresh = true; r.transaction.abort(); };
    r.onsuccess = () => ok(r.result); r.onerror = e => { e.preventDefault?.(); fresh ? ok(null) : no(r.error); };
  });
  if (!c) return null;
  try {
    if (!c.objectStoreNames.contains(STORE)) return null;
    return await req(c.transaction(STORE, 'readonly').objectStore(STORE).get(MAIN)) || null;
  } finally { c.close(); }
}
/** Inhalt des v3-Tresors. pin leer und Face ID eingerichtet: Face ID. Wirft mit deutscher Meldung und code 'pin' | 'cancel' | 'unreadable'. */
async function v3Data(rec, pin) {
  const w = obj(rec.wraps); let dek;
  if (rec.v !== 1 || !rec.iv || !rec.ct || !(w.pin || w.device?.key)) throw fail(NO_V3, 'unreadable');
  const open = (x, kek, use) => subtle.unwrapKey('raw', x.ct, kek, aes3(x.iv, use), 'AES-GCM', false, ['decrypt']);
  if (!w.pin) { try { dek = await open(w.device, w.device.key, 'device'); } catch { throw fail(NO_V3, 'unreadable'); } }
  else if (pin != null && pin !== '') {
    try { dek = await open(w.pin, await pinKek(String(pin), w.pin.salt, w.pin.iter), 'pin'); } catch { throw fail('Falsche PIN oder beschädigte Daten.', 'pin'); }
  } else if (w.bio) {
    try { dek = await open(w.bio, await prfKek(await askPrf(w.bio.id, w.bio.salt), 'rd3:bio'), 'bio'); }
    catch { throw fail('Face ID hat nicht geklappt. Gib die PIN aus Version 3 ein.', 'cancel'); }
  } else throw fail('Gib die PIN aus Version 3 ein.', 'pin');
  try { return obj(JSON.parse(new TextDecoder().decode(await subtle.decrypt(aes3(rec.iv, 'data'), dek, rec.ct)))); } catch { throw fail(NO_V3, 'unreadable'); }
}
const has = d => filled(d) || Object.keys(obj(obj(d).marks)).length > 0 || !!obj(d).apiKey;
// Was legacy() über v3 weiß. Der Blick in die Datenbank ist asynchron, deshalb beim Öffnen einmal vorab.
let old3 = { state: 'none', bio: false, filled: false };
async function probeV3() {
  let rec;
  try { rec = await v3Rec(); } catch { return old3 = { state: oldJson('rd3.vault', false) ? 'unreadable' : 'none', bio: false, filled: false }; }
  if (!rec) return old3 = { state: 'none', bio: false, filled: false };
  if (obj(rec.wraps).pin && rec.v === 1) return old3 = { state: 'pin', bio: !!rec.wraps.bio, filled: true };
  try { return old3 = { state: 'device', bio: false, filled: has(await v3Data(rec)) }; } catch { return old3 = { state: 'unreadable', bio: false, filled: false }; }
}

export const vault = {
  /** 'init' (vor open) | 'open' | 'locked' | 'broken' */
  get status() { return status; },
  /** 'device' | 'pin' | 'pin+bio' */
  get mode() { return mode; },
  /** Bei 'broken': 'key' | 'data' | 'version' | 'storage'. Bei 'open': '' | 'missing' (Browser hat Daten gelöscht). */
  get problem() { return problem; },
  /** Grund des letzten false: 'pin' | 'format' | 'save' | 'locked' | 'broken' | 'cancel' | 'unsupported' */
  get error() { return error; },
  /** Eingefroren. own: [{id,name,cat,lat,lon,addr,town}], notes: {id: Text} (auch für eigene Orte), marks: {id: {lat,lon}}, favs: [id],
   *  base: ID der eigenen Wache (Rettungswache oder eigener Ort) oder '', apiKey.
   *  Nicht offen: leer, nur favs mit öffentlichen Zielen. */
  get data() { return mem?.data ?? (closed ??= freeze(empty())); },

  /** Beim Start aufrufen. Fragt nie etwas. Wirft nicht; Ergebnis steht in status. */
  open: () => queue(async () => {
    if (status === 'open' || status === 'locked') return status;
    try { await load(await getRec()); } catch { setBroken('storage'); }
    try { await probeV3(); } catch { /* ohne v3 geht alles */ }
    changed(); return status;
  }),

  /** Einzige Art zu ändern: await vault.change(d => { d.favs.push(id) }) → true, wenn gespeichert.
   *  false: nichts geändert (vault.error). fn kann bei gleichzeitigem Schreiben in einem zweiten Tab mehrmals laufen
   *  und darf darin nicht selbst auf change() warten. Wird ein eigener Ort entfernt, fallen Notiz, Markierung und Favorit mit weg. */
  change: fn => queue(() => commit(fn)),
  toggleFav: id => vault.change(d => { const i = d.favs.indexOf(id); if (i < 0) d.favs.push(id); else d.favs.splice(i, 1); }),

  /** PIN setzen oder ändern (6–12 Ziffern). Der Geräteschlüssel entfällt. */
  setPin: pin => queue(() => {
    if (!/^\d{6,12}$/.test(pin)) { error = 'format'; return false; }
    return commit(null, async m => {
      // Neuer Datenschlüssel, damit alte Verpackungen (Reste auf der Platte, alte PIN) nichts Neues mehr öffnen.
      // Mit Face ID bleibt er, weil deren Verpackung sonst eine neue Abfrage bräuchte.
      const bio = m.rec?.wraps.bio, k = bio ? m : await newDek();
      return { dek: k.dek, kid: k.kid, wraps: { pin: await pinWrap(k.dek, pin), ...(bio && { bio }) } };
    });
  }),
  /** Zurück zum Geräteschlüssel (auch Face ID entfällt). Muss offen sein. */
  removePin: () => queue(() => commit(null, deviceKeys)),
  /** Entsperren; offen: prüft nur die PIN. */
  unlock: pin => queue(async () => {
    error = '';
    let rec; try { rec = await getRec(); } catch { error = 'save'; return false; }
    if (!rec?.wraps?.pin) { const ok = await align(rec); if (!ok) error = status; changed(); return ok; }
    let dek; const w = rec.wraps.pin;
    try { dek = await unwrap(w, await pinKek(String(pin ?? ''), w.salt, w.iter), 'pin'); } catch { error = 'pin'; return false; }
    if (!await enter(rec, dek)) error = status;
    changed(); return status === 'open';
  }),
  /** Sperren; wirkt nur mit PIN, auch in anderen Tabs. Laufende Speichervorgänge werden vorher fertig. */
  lock() { tell('lock'); return queue(doLock); },

  /** Kann dieses Gerät Face ID/Touch ID mit PRF? (vorher fragen, bevor der Schalter gezeigt wird)
   *  Nur wenn der Browser es ausdrücklich meldet: Ohne Auskunft entstünde erst ein Passkey und danach die Absage. */
  async bioAvailable() {
    const P = globalThis.PublicKeyCredential;
    try {
      if (!P?.getClientCapabilities || !await P.isUserVerifyingPlatformAuthenticatorAvailable()) return false;
      return (await P.getClientCapabilities())?.['extension:prf'] === true;
    } catch { return false; }
  },
  /** true, wenn enableBio() zuletzt einen Passkey angelegt hat, der sich nicht nutzen lässt (error 'unsupported'). Dann dazusagen:
   *  Der Passkey „RD Anfahrt“ kann in den Einstellungen des Geräts unter Passwörter gelöscht werden. */
  get leftover() { return leftover; },
  /** Face ID zusätzlich zur PIN. Direkt aus dem Tipp heraus aufrufen, sonst lehnt iOS ab. */
  async enableBio() {
    error = ''; leftover = false;
    if (status !== 'open' || mode === 'device') { error = status === 'open' ? 'pin' : status; return false; }
    const salt = rnd(32); let id, kek;
    try {
      const cred = await navigator.credentials.create({ publicKey: {
        challenge: rnd(32), rp: { name: 'RD Anfahrt' }, user: { id: utf8('rd4-tresor'), name: 'RD Anfahrt', displayName: 'RD Anfahrt' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], timeout: 60000,
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
        extensions: { prf: { eval: { first: salt } } } } });
      if (!cred.getClientExtensionResults()?.prf?.enabled) { error = 'unsupported'; leftover = true; return false; }
      id = new Uint8Array(cred.rawId); leftover = true;       // ab hier gibt es den Passkey; scheitert der Rest, bleibt er übrig
      const bits = prfBits(cred) || await askPrf(id, salt);
      if (!bits) { error = 'unsupported'; return false; }
      kek = await prfKek(bits);
    } catch (e) { error = e.name === 'NotSupportedError' ? 'unsupported' : 'cancel'; return false; }
    const ok = await queue(() => commit(null, async m => {
      if (!m.rec?.wraps.pin) throw new Error('PIN fehlt');   // in einem anderen Tab entfernt: ohne PIN kein Rückweg
      return { dek: m.dek, kid: m.kid, wraps: { pin: m.rec.wraps.pin, bio: { id, salt, ...await wrap(m.dek, kek, 'bio') } } };
    }));
    leftover = !ok; return ok;
  },
  disableBio: () => queue(() => commit(null, m => {
    const { bio, ...wraps } = m.rec?.wraps || {};
    return m.dek ? { dek: m.dek, kid: m.kid, wraps } : deviceKeys();
  })),
  /** Mit Face ID entsperren. false + error 'cancel': PIN anbieten. */
  async unlockBio() {
    error = '';
    let rec; try { rec = await getRec(); } catch { error = 'save'; return false; }
    const w = rec?.wraps?.bio; if (!w) { error = 'unsupported'; return false; }
    let kek;
    try { const bits = await askPrf(w.id, w.salt); if (!bits) { error = 'unsupported'; return false; } kek = await prfKek(bits); } catch { error = 'cancel'; return false; }
    return queue(async () => {
      try {
        const now = await getRec();   // neu lesen: während der Abfrage kann ein anderer Tab geschrieben haben
        const dek = await unwrap(now.wraps.bio, kek, 'bio');
        if (!await enter(now, dek)) error = status;
      } catch { error = 'cancel'; return false; }
      changed(); return status === 'open';
    });
  },

  /** Nur nach ausdrücklicher Bestätigung (PIN vergessen, Tresor kaputt): leer neu beginnen.
   *  Der alte, verschlüsselte Datensatz wird beiseitegelegt, nicht gelöscht. */
  reset: () => queue(async () => {
    error = '';
    try {
      LS.set('reset', Math.max(Date.now(), resetAt() + 1));
      await tx('readwrite', async s => { const old = await req(s.get(MAIN)); if (old) { await req(s.put(old, 'alt-' + Date.now())); await req(s.delete(MAIN)); } });
    } catch { error = 'save'; return false; }
    LS.del('vault'); await load(null); tell('sync'); changed(); return true;
  }),

  /** → JSON-Text im Klartext, ohne API-Key. Vor dem Teilen darauf hinweisen. */
  exportData() {
    mustOpen(); const { own, notes, marks, favs, base } = mem.data;
    return JSON.stringify({ app: 'rd-anfahrt', v: 4, exported: new Date().toISOString(), own, notes, marks, favs, base }, null, 1);
  },
  /** Exportdatei aus v1 bis v4 (Text) ergänzen → {own,notes,marks,favs,base,apiKey,skipped}: Anzahl neuer Einträge (base, apiKey: übernommen?). Wirft mit deutscher Meldung. */
  async importData(json) {
    mustOpen();
    if (typeof json === 'string') { if (json.length > 2e7) throw new Error('Die Datei ist zu groß.'); try { json = JSON.parse(json); } catch { json = null; } }
    const d = obj(json);
    if (d.app !== 'rd-anfahrt') throw new Error('Das ist keine RD-Anfahrt-Datei.');
    if (d.v > 4) throw new Error('Die Datei stammt aus einer neueren Version. Bitte erst die App aktualisieren.');
    return merge(clean({ ...d, apiKey: '' }, d.v >= 3 ? null : await legacyRef()));
  },

  /** Stände älterer Versionen in diesem Browser. v1/v2/v3: es gibt etwas zu übernehmen; pin: welche eine PIN braucht (needsPin: irgendeine);
   *  bio.v3: statt der PIN geht auch Face ID (importLegacy('v3') ohne PIN); blocked.v3: der v3-Tresor ist von hier nicht lesbar,
   *  dann hilft nur die Exportdatei aus Version 3; done: schon übernommen. v3 stimmt erst nach open(). */
  legacy() {
    const done = obj(LS.get('legacyDone', {})), pin = { v1: oldRaw('rd.enc') != null, v2: oldRaw('rd2.enc') != null, v3: old3.state === 'pin' };
    const v1 = pin.v1 || filled(oldJson('rd.plain', {})) || filled({ favs: oldJson('rd.favs', []) });
    const v2 = pin.v2 || filled({ favs: oldJson('rd2.favs', []) }) || oldRaw('rd2.settings') != null;
    const v3 = old3.state === 'unreadable' || old3.filled || filled({ favs: oldJson('rd3.favs', []) }) || oldRaw('rd3.settings') != null;
    return { v1, v2, v3, needsPin: pin.v1 || pin.v2 || pin.v3, pin, bio: { v3: old3.bio }, blocked: { v3: old3.state === 'unreadable' },
      done: { v1: !!done.v1, v2: !!done.v2, v3: !!done.v3 } };
  },
  /** 'v1' | 'v2' | 'v3' mit deren PIN übernehmen; die alten Daten bleiben unberührt. Ergebnis wie importData, wirft mit deutscher Meldung.
   *  v3: eigene Orte, Notizen, Markierungen, Favoriten, API-Key und Einstellungen. Fehler tragen code 'pin' (PIN fehlt/falsch),
   *  'cancel' (Face ID abgebrochen) oder 'unreadable' (nur über die Exportdatei). Mit Face ID direkt aus dem Tipp heraus aufrufen. */
  async importLegacy(which, pin) {
    mustOpen();
    if (!['v1', 'v2', 'v3'].includes(which)) throw new Error('Unbekannte Version.');
    let n;
    if (which === 'v3') {
      let rec; try { rec = await v3Rec(); } catch { throw fail(NO_V3, 'unreadable'); }
      const src = rec ? await v3Data(rec, pin) : {};
      // Öffentliche Favoriten liegen zusätzlich offen im Speicher (für die gesperrte Ansicht)
      n = await merge(clean({ ...src, favs: [...arr(src.favs), ...arr(oldJson('rd3.favs', []))] }, null));
    } else {
      const p = which === 'v2' ? 'rd2.' : 'rd.', enc = oldRaw(p + 'enc');
      const src = enc != null ? obj(await oldDecrypt(enc, pin)) : which === 'v1' ? obj(oldJson('rd.plain', {})) : {};
      n = await merge(clean({ ...src, favs: oldJson(p + 'favs', []), apiKey: which === 'v2' ? src.apiKey : '' }, await legacyRef()));
    }
    if (which !== 'v1') takeSettings(which);
    LS.set('legacyDone', { ...obj(LS.get('legacyDone', {})), [which]: true });
    return n;
  },
};

// Auto-Sperre: Zeitgeber, solange der Tab lebt; iOS friert ihn ein, deshalb beim Zurückkommen zusätzlich die Uhr.
let hiddenAt = 0, timer;
globalThis.document?.addEventListener('visibilitychange', () => {
  clearTimeout(timer);
  if (document.hidden) { hiddenAt = Date.now(); timer = setTimeout(() => queue(doLock), AUTO_LOCK); return; }
  if (hiddenAt && Date.now() - hiddenAt >= AUTO_LOCK) queue(doLock);
  else if (status !== 'init') queue(sync);
  hiddenAt = 0;
});
