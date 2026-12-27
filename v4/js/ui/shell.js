/* Shell: Karte im Hintergrund, Bottom-Sheet, Ansichten-Router, Dialoge.

   ANSICHT BAUEN (js/ui/detail.js):

     import { view, go, back, sheet, app, modal, confirm, calm } from './shell.js';
     view('detail', {
       title: 'Ziel',            // Kopf „‹ Titel“ kommt automatisch; head:false = Kopf ganz selbst füllen (ctx.head)
       snap: 'half',             // Raste beim Öffnen: peek | half | full. Bei „Zurück“ gilt wieder die alte.
       peek: '.wegweiser',       // optional: peek reicht bis Unterkante dieses Elements. Oder Zahl in px (ohne Safe-Area). Ohne Angabe: Kopf + Fuß
       keep: false,              // true: bleibt beim Verlassen im DOM (Startliste), dann show(params, ctx) bei Rückkehr
       mount(el, params, ctx) {  // el = scrollender Inhalt. Darf async sein. Rückgabe: Aufräumfunktion (optional)
         ctx.setTitle('Klinikum Chemnitz');
         render(ctx.actions, html`<button class="btn icon" aria-label="Favorit">…</button>`);     // rechts im Kopf
         render(ctx.foot, html`<button class="wegweiser">Navigieren</button>`);  // klebt in peek/half/full am sichtbaren unteren Rand
         ctx.on(['pos', 'times'], changed => …);   // wie state.on, aber: endet mit der Ansicht, ruht solange sie verdeckt ist
                                                   // und feuert nie während einer Berührung (Listen sortieren sich nicht unterm Finger um)
         el.addEventListener('click', …);          // el ist je Mount neu, Abmelden unnötig. ctx.signal = AbortSignal für fetch & Co.
         return () => app.map.showRoute(null);
       },
     });

   go('detail', { id })                 neue Seite in der History (Zurück-Wischen geht). go(name, params, { replace: true }) ersetzt.
   go('home')                           springt zur Wurzel zurück, statt sie nochmals zu stapeln.
   back()                               eine Seite zurück, notfalls Start.
   sheet.snap('half') ; sheet.pos ; sheet.wide (linke Spalte ab 900 px und im Querformat am Handy)
   app.map                              immer benutzbar: Aufrufe vor dem Laden der Karte werden nachgeholt, ohne Karte passiert nichts.
   app.view                             { name, params } der aktuellen Ansicht; emit('view') bei Wechsel.
   app.startGps()                       Standort anfragen (beliebig oft aufrufbar).
   calm(fn)                             → Funktion, die fn sofort ausführt, während Berührung/Wischen aber einmalig danach.
   await modal({ title, body, actions: [{ label, value, kind }] })
                                        → value oder null (Esc, Hintergrund). body: Text, html``, Node. kind: 'stark' | 'linie' | 'rot'.
                                        value darf eine Funktion (dialog) => Ergebnis sein (auch async); undefined = Dialog bleibt offen,
                                        geworfene Fehler erscheinen im Dialog.
   kind: 'auswahl' = Aktionen als zweispaltige Liste zum Antippen
   await confirm({ title, body, ok: 'Löschen', danger: true })  → true/false
   notice({ id, icon, title, text, action, run })  bleibender Hinweis oben über der Karte, mit Schließen-Knopf. → Entfernen           */

import { $, html, raw, render, toast } from '../core/dom.js';
import { emit, on, startGps } from '../core/state.js';
import * as iconMod from './icons.js';

export { toast };
const ico = n => { try { return raw(iconMod.icon(n)); } catch { return ''; } };
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
// Quer am Handy bleibt neben einem Sheet von unten kein Platz für Karte und Knöpfe. Gleiche Bedingung in shell.css und ui.css.
const wideMq = matchMedia('(min-width: 900px), (min-width: 560px) and (max-height: 500px)');
const ROOT = 'home';

// ---------- Karte: Stellvertreter, bis die echte da ist ----------
let realMap = null;
const mapCalls = new Map(), mapSubs = [];
const mapProxy = {
  get available() { return !!realMap?.available; },
  /** Das echte Kartenobjekt, falls eine Ansicht mehr braucht */
  get raw() { return realMap; },
  on(type, fn) {
    let off, dead = false; const sub = m => { if (!dead) off = m.on(type, fn); };
    if (realMap) sub(realMap); else mapSubs.push(sub);
    return () => { dead = true; if (typeof off === 'function') off(); };
  },
};
for (const k of ['setUser', 'setPoints', 'select', 'showRoute', 'showWorks', 'setPadding', 'setTheme', 'reload', 'fly', 'fit']) mapProxy[k] = (...a) => {
  if (realMap) return realMap[k]?.(...a);
  if (k === 'fly' || k === 'fit') { mapCalls.delete('fly'); mapCalls.delete('fit'); }
  mapCalls.set(k, a);
};

let gpsOn = false;
export const app = {
  map: mapProxy,
  view: { name: null, params: {} },
  /** Startliste: nur diese Punkte auf der Karte zeigen (null = alle). Danach emit('mappoints'). */
  mapPoints: null,
  startGps() { if (!gpsOn) { gpsOn = true; startGps(); } },
};
/** main.js übergibt hier die fertige Karte */
export function attachMap(m) {
  if (!m) return;
  realMap = m;
  // Zuerst der Rand, damit nachgeholte Kartenfahrten ihn schon kennen
  if (mapCalls.has('setPadding')) m.setPadding?.(...mapCalls.get('setPadding'));
  for (const [k, a] of mapCalls) if (k !== 'setPadding') m[k]?.(...a);
  mapCalls.clear(); mapSubs.splice(0).forEach(s => s(m));
}

// ---------- Ruhe während der Berührung ----------
let touching = false, busyUntil = 0, calmTimer;
const waiting = new Set();
const busy = () => touching || performance.now() < busyUntil;
function flush() {
  clearTimeout(calmTimer);
  if (!waiting.size || touching) return;
  const rest = busyUntil - performance.now();
  if (rest > 0) { calmTimer = setTimeout(flush, rest + 5); return; }
  const list = [...waiting]; waiting.clear(); list.forEach(f => f());
}
/** calm(fn): siehe oben. Der Klick kommt erst nach touchend, darum die kurze Nachlaufzeit. */
export function calm(fn) {
  let args; const run = () => fn(...args);
  return (...a) => { args = a; if (busy()) { waiting.add(run); flush(); } else run(); };
}
const settleIn = ms => { busyUntil = Math.max(busyUntil, performance.now() + ms); flush(); };
function press(up, target) {
  touching = true;
  // Am Ziel selbst lauschen: Wird es aus dem DOM entfernt, käme touchend am document nie an.
  const end = e => { if (e.touches?.length) return; for (const u of up) { target.removeEventListener(u, end); removeEventListener(u, end, true); } touching = false; settleIn(150); };
  for (const u of up) { target.addEventListener(u, end); addEventListener(u, end, true); }
}
addEventListener('touchstart', e => { if (!touching) press(['touchend', 'touchcancel'], e.target); }, { capture: true, passive: true });
addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && !touching) press(['pointerup', 'pointercancel'], e.target); }, true);
addEventListener('scroll', () => settleIn(150), { capture: true, passive: true });

// ---------- Bottom-Sheet ----------
const root = $('#app'), sh = $('#sheet'), grip = $('#griff'), viewsEl = $('#views'), feet = $('#feet'), probe = $('#safe');
let cur = null;
let vis = 0, max = 0, snaps = { peek: 230, half: 0, full: 0 }, pos = 'peek', drag = null, glide = 0, animTimer, placed = false;

export const sheet = {
  get pos() { return pos; },
  get wide() { return wideMq.matches; },
  /** Sichtbare Höhe in px */
  get visible() { return vis; },
  snap(p, { instant = false } = {}) {
    if (!(p in snaps)) return;
    const changed = p !== pos; pos = p;
    settle(instant);
    if (changed) emit('sheet');
  },
};

function measure() {
  if (!root.clientHeight) return;
  const safeB = probe.offsetHeight, H = root.clientHeight;
  max = sh.offsetHeight;
  let peek = 0;
  if (cur) {
    const want = cur.def.peek, foot = cur.foot.offsetHeight, top = grip.offsetHeight + cur.head.offsetHeight;
    const at = typeof want === 'string' ? $(want, cur.el) : null;
    if (typeof want === 'number') peek = want + safeB;
    else if (at) peek = top + at.getBoundingClientRect().bottom - cur.body.getBoundingClientRect().top + cur.body.scrollTop + (foot || safeB);
    else if (want) peek = 230 + safeB;
    else peek = top + (foot || safeB);
    root.style.setProperty('--foot', foot + 'px');
  }
  peek = Math.round(Math.min(Math.max(peek, 96), H * .66));
  snaps = { peek, half: Math.min(Math.max(Math.round(H * .55), peek + 60), max), full: max };
  if (!drag) settle(!placed);
}
const place = () => { sh.style.transform = `translate3d(0,${(max - vis).toFixed(1)}px,0)`; };

function settle(instant) {
  const to = snaps[pos], moved = Math.abs(to - vis) > .5;
  if (moved || instant) {
    vis = to; placed = true;
    sh.classList.toggle('anim', !instant && !reduced.matches);
    place();
    clearTimeout(animTimer); animTimer = setTimeout(() => sh.classList.remove('anim'), 280);
  }
  root.dataset.snap = pos;
  const covered = pos === 'full' && !sheet.wide;
  $('#map').inert = covered; $('#fabs').inert = covered; $('#hinweise').inert = covered;
  grip.setAttribute('aria-label', pos === 'full' ? 'Liste verkleinern' : 'Liste vergrößern');
  grip.setAttribute('aria-expanded', String(pos !== 'peek'));
  pad();
}
let lastPad = '';
function pad() {
  const top = sh.offsetTop, p = sheet.wide ? { top, bottom: 0, left: sh.offsetWidth } : { top, bottom: Math.round(Math.min(vis, snaps.half)), left: 0 };
  const key = JSON.stringify(p); if (key !== lastPad) { lastPad = key; app.map.setPadding(p); }
}

/* Ziehen. Zwei Welten: Ist das Sheet voll offen, scrollt der Browser selbst (Schwung, Barrierefreiheit). Sonst ist der Inhalt
   nicht scrollbar und der Finger bewegt das Sheet. Wechsel mitten in der Geste:
   - hochziehen über „full“ hinaus → wir scrollen den Inhalt weiter, mit eigenem Ausrollen
   - nativ bis zum Anfang gescrollt und weiter nach unten → Sheet übernimmt; overflow:hidden (.held) stoppt den nativen Scroll */
function start(x, y, target, t) {
  cancelAnimationFrame(glide); glide = 0;
  const body = target.closest('.view-body');
  drag = { x, y, last: y, mode: null, body, st: body?.scrollTop || 0, s: [[t, y]], caught: false };
  if (sh.classList.contains('anim')) {
    vis = max - new DOMMatrix(getComputedStyle(sh).transform).m42;
    clearTimeout(animTimer); sh.classList.remove('anim'); place(); drag.caught = true;
  }
}
function move(x, y, e) {
  const d = drag; if (!d) return;
  const dy = y - d.last;
  if (!d.mode) {
    const ax = Math.abs(x - d.x), ay = Math.abs(y - d.y);
    if (ax < 5 && ay < 5) { if (d.caught && e.cancelable) e.preventDefault(); return; }
    if (ax > ay && !d.caught) { d.mode = 'x'; return; }
    d.mode = d.body && !d.caught && pos === 'full' && (y < d.y || d.body.scrollTop > 0) ? 'scroll' : 'drag';
    if (d.mode === 'drag') sh.classList.add('drag');
  }
  if (d.mode === 'x') return;
  d.s.push([e.timeStamp, y]); while (d.s.length > 2 && e.timeStamp - d.s[0][0] > 100) d.s.shift();
  if (d.mode === 'scroll') {
    d.last = y;
    if (dy <= 0 || d.body.scrollTop > 0) return;
    d.mode = 'drag'; d.st = 0; d.body.classList.add('held'); sh.classList.add('drag');
  }
  if (e.cancelable) e.preventDefault();
  d.last = y;
  let rest = -dy;                                  // > 0: Finger nach oben
  if (rest < 0 && d.st > 0) { const u = Math.min(d.st, -rest); d.st -= u; rest += u; }
  const next = vis + rest;
  if (next > max) { if (d.body) d.st = Math.min(d.st + next - max, d.body.scrollHeight - d.body.clientHeight); vis = max; }
  else vis = next < snaps.peek && rest < 0 ? vis + rest * .3 : next;
  if (d.body && Math.abs(d.body.scrollTop - d.st) >= .5) d.body.scrollTop = d.st;
  place();
}
function end(t) {
  const d = drag; drag = null; if (!d) return;
  sh.classList.remove('drag');
  if (d.mode !== 'drag') { if (d.caught) sheet.snap(nearest(0)); return; }
  const a = d.s[0], z = d.s[d.s.length - 1];
  const v = z[0] > a[0] && t - z[0] < 80 ? -(z[1] - a[1]) / (z[0] - a[0]) : 0;   // px/ms, > 0 nach oben
  d.body?.classList.remove('held');
  if (vis >= max && d.st > 0) { sheet.snap('full'); roll(d.body, d.st, v); return; }
  sheet.snap(nearest(v));
}
function nearest(v) {
  const order = ['peek', 'half', 'full'], aim = vis + v * 160;
  let best = order.reduce((a, b) => Math.abs(snaps[b] - aim) < Math.abs(snaps[a] - aim) ? b : a);
  // Ein klarer Wisch geht immer mindestens eine Raste weiter
  if (Math.abs(v) > .25) {
    const next = v > 0 ? order.find(p => snaps[p] > vis + 1) : [...order].reverse().find(p => snaps[p] < vis - 1);
    if (next && (snaps[next] - snaps[best]) * v > 0) best = next;
  }
  return best;
}
function roll(body, st, v) {
  let t0 = performance.now();
  const step = t => {
    const dt = Math.min(40, Math.max(0, t - t0)); t0 = t;
    st += v * dt; v *= Math.pow(.998, dt); body.scrollTop = st;
    glide = Math.abs(v) > .03 && st > 0 && st < body.scrollHeight - body.clientHeight ? requestAnimationFrame(step) : 0;
  };
  if (Math.abs(v) > .03) glide = requestAnimationFrame(step);
}

sh.addEventListener('touchstart', e => {
  if (sheet.wide || drag || e.touches.length > 1 || e.target.closest('[data-nodrag], input[type=range]')) return;
  const box = e.target.closest('textarea'); if (box && box.scrollHeight > box.clientHeight + 1) return;
  const t = e.target, id = e.changedTouches[0].identifier, find = l => [...l].find(x => x.identifier === id);
  start(e.changedTouches[0].clientX, e.changedTouches[0].clientY, t, e.timeStamp);
  // Auch hier am Ziel lauschen, sonst hängt das Sheet, wenn der Inhalt neu gerendert wird
  const mv = ev => { const p = find(ev.touches); if (p) move(p.clientX, p.clientY, ev); };
  const up = ev => {
    if (find(ev.touches)) return;
    t.removeEventListener('touchmove', mv); t.removeEventListener('touchend', up); t.removeEventListener('touchcancel', up); end(ev.timeStamp);
  };
  t.addEventListener('touchmove', mv, { passive: false }); t.addEventListener('touchend', up); t.addEventListener('touchcancel', up);
}, { passive: true });

// Maus am Griff (schmale Fenster), Klick danach unterdrücken
let mouseMoved = false;
grip.addEventListener('pointerdown', e => {
  mouseMoved = false; if (e.pointerType !== 'mouse' || e.button) return;
  grip.setPointerCapture(e.pointerId); start(e.clientX, e.clientY, grip, e.timeStamp);
  const mv = ev => { move(ev.clientX, ev.clientY, ev); if (Math.abs(ev.clientY - e.clientY) > 5) mouseMoved = true; };
  const up = ev => { for (const [k, f] of Object.entries({ pointermove: mv, pointerup: up, pointercancel: up })) grip.removeEventListener(k, f); if (mouseMoved) end(ev.timeStamp); else drag = null; };
  grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
});
grip.addEventListener('click', () => { if (mouseMoved) { mouseMoved = false; return; } sheet.snap(pos === 'half' ? 'full' : 'half'); });
grip.addEventListener('keydown', e => {
  const o = ['peek', 'half', 'full'], i = o.indexOf(pos), n = { ArrowUp: i + 1, ArrowDown: i - 1, Home: 0, End: 2 }[e.key];
  if (o[n]) { e.preventDefault(); sheet.snap(o[n]); }
});
sh.addEventListener('wheel', e => { if (!sheet.wide && pos !== 'full' && e.deltaY > 0 && e.deltaY > Math.abs(e.deltaX)) sheet.snap('full'); }, { passive: true });

// Tastatur: Eingabefelder sofort (ohne Animation) nach oben holen, sonst schiebt iOS die ganze Seite.
const typing = t => t?.matches?.('input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=file]), textarea, select, [contenteditable]');
sh.addEventListener('focusin', e => {
  if (sheet.wide || pos === 'full') return;
  const t = e.target, hiddenBelow = () => t !== grip && !t.classList.contains('view-body') && t.matches(':focus-visible') && t.getBoundingClientRect().bottom > root.clientHeight - feet.offsetHeight;
  if (typing(t) || hiddenBelow()) sheet.snap('full', { instant: true });
});
const vv = window.visualViewport;
let kbOpen = false;
function keyboard() {
  const h = Math.round(innerHeight - vv.height * vv.scale), kb = h > 100 ? h : 0;
  document.documentElement.style.setProperty('--kb', kb + 'px');
  root.classList.toggle('kb', kb > 0);
  if (scrollY || scrollX) scrollTo(0, 0);
  const a = document.activeElement;
  if (kb && !kbOpen && typing(a)) requestAnimationFrame(() => {
    const b = a.closest('.view-body, .dlg'), r = a.getBoundingClientRect();
    if (b && r.bottom > innerHeight - kb - 72) b.scrollTop += r.top - 140;
  });
  kbOpen = kb > 0;
}
vv?.addEventListener('resize', keyboard); vv?.addEventListener('scroll', keyboard);

root.addEventListener('scroll', () => { root.scrollTop = 0; });   // iOS < 16 kennt overflow: clip nicht

const ro = new ResizeObserver(() => { if (!drag) measure(); });
[root, probe, sh].forEach(x => ro.observe(x));
wideMq.addEventListener('change', () => { lastPad = ''; measure(); });

// ---------- Ansichten ----------
const defs = new Map(), loaders = new Map(), kept = new Map(), memory = new Map();
let turn = 0, rootParams = null, started = false;

/** Ansicht anmelden, Aufbau siehe Dateikopf */
export function view(name, def) { defs.set(name, def); }
/** Ansicht erst bei Bedarf laden: lazy('detail', () => import('./detail.js')) */
export function lazy(name, load) { loaders.set(name, load); }
/** Lädt eine Ansicht vor; true, wenn sie danach angemeldet ist */
export async function preload(name) {
  if (!defs.has(name) && loaders.has(name)) { try { await loaders.get(name)(); } catch (e) { console.warn('Ansicht „' + name + '“ fehlt:', e.message); } }
  return defs.has(name);
}

const hashOf = (name, p) => name === ROOT ? '#/' : '#/' + name + (p?.id != null ? '?id=' + encodeURIComponent(p.id) : '');   // nur die id: Koordinaten gehören nicht in den Verlauf
function parseHash() {
  const m = location.hash.match(/^#\/([a-z-]+)(?:\?id=(.+))?$/); if (!m) return null;
  try { return { name: m[1], params: m[2] ? { id: decodeURIComponent(m[2]) } : {} }; } catch { return null; }
}
const idx = () => history.state?.i ?? 0;
// Koordinaten und Namen nur im Arbeitsspeicher: Der Browser sichert history.state auf der Platte.
const full = new Map(), publicOnly = p => ({ ...(p?.id != null && { id: p.id }) });   // auch q nicht: Der gewählte Eingang verrät Suche oder Bedarf
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function go(name, params = {}, { replace = false } = {}) {
  closeModals();
  if (name === ROOT && idx() > 0) { rootParams = params; history.go(-idx()); return; }
  if (app.view.name === name && same(app.view.params, params) && !replace) { if (name !== ROOT) sheet.snap(cur?.def.snap || 'half'); return; }
  remember();
  const rep = replace || name === ROOT, i = rep ? idx() : idx() + 1;
  for (const m of [memory, full]) for (const k of m.keys()) if (k >= i) m.delete(k);
  full.set(i, params);
  history[rep ? 'replaceState' : 'pushState']({ rd4: 1, name, params: publicOnly(params), i }, '', hashOf(name, params));
  return open(name, params, i);
}
export function back() { if (idx() > 0) history.back(); else go(ROOT); }

addEventListener('popstate', e => {
  closeModals(); remember();
  let s = e.state;
  if (!s?.rd4) {
    // Adresse von Hand geändert: ein neuer Eintrag. Was an dieser Stelle früher stand (z. B. der Erststart), gilt nicht mehr
    s = { rd4: 1, ...(parseHash() || { name: ROOT, params: {} }), i: (cur?.i ?? 0) + 1 };
    for (const m of [memory, full]) for (const k of m.keys()) if (k >= s.i) m.delete(k);
    history.replaceState(s, '', hashOf(s.name, s.params));
  }
  if (s.name === ROOT && rootParams) { s = { ...s, params: rootParams }; history.replaceState(s, '', hashOf(ROOT, {})); }
  rootParams = null;
  open(s.name, full.get(s.i) || s.params, s.i, true);
});

function remember() {
  if (cur) memory.set(cur.i, { top: cur.body.scrollTop, snap: pos, focus: document.activeElement });
}

async function open(name, params, i, isBack = false) {
  const my = ++turn;
  if (!defs.has(name)) await preload(name);
  if (my !== turn) return;
  const def = defs.get(name) || { title: 'Nicht verfügbar', snap: 'half', mount: el => { render(el, html`<p>Dieser Bereich konnte nicht geladen werden. Geh zurück und versuch es noch einmal.</p>`); } };
  leave();
  cancelAnimationFrame(glide);
  const old = kept.get(name), v = old || build(name, def);
  Object.assign(v, { i, params, shown: true }); cur = v;
  app.view = { name, params };
  v.el.hidden = v.foot.hidden = false;
  if (old) { const m = [...v.missed.values()]; v.missed.clear(); m.forEach(f => f()); safely(v, () => def.show?.(params, v.ctx)); }
  else {
    if (def.keep) kept.set(name, v);
    const r = safely(v, () => def.mount(v.body, params, v.ctx));
    Promise.resolve(r).then(u => { if (typeof u === 'function') { if (v.gone) u(); else v.unmount = u; } }, e => failed(v, e));
  }
  const m = isBack ? memory.get(i) : null;
  v.el.classList.toggle('enter', started);
  measure();
  sheet.snap(m?.snap || def.snap || 'half', { instant: !started });
  const top = m?.top ?? 0;
  v.body.scrollTop = top;
  if (top) requestAnimationFrame(() => { if (cur === v && !touching) v.body.scrollTop = top; });
  document.title = name === ROOT ? 'RD Anfahrt' : (v.tab || v.title.textContent) + ' – RD Anfahrt';
  if (started && !v.el.contains(document.activeElement)) {
    const f = m?.focus?.isConnected && v.el.contains(m.focus) && !typing(m.focus) ? m.focus : v.title.isConnected ? v.title : v.body;
    f.focus({ preventScroll: true });
  }
  started = true;
  emit('view');
}

function build(name, def) {
  const el = document.createElement('section'), foot = document.createElement('div');
  el.className = 'view view-' + name; foot.className = 'view-foot foot-' + name;
  render(el, html`<header class="view-head">${def.head === false || name === ROOT ? '' : html`<button type="button" class="btn icon view-back" aria-label="Zurück">${ico('back')}</button><h1 class="view-title" tabindex="-1">${def.title || ''}</h1><div class="view-actions"></div>`}</header><div class="view-body" tabindex="-1"></div>`);
  $('.view-back', el)?.addEventListener('click', back);
  const ctl = new AbortController(), offs = [];
  const v = { name, def, el, foot, offs, ctl, missed: new Map(), head: $('.view-head', el), body: $('.view-body', el), title: $('.view-title', el) || document.createElement('h1') };
  v.title.textContent ||= def.title || '';
  v.ctx = {
    head: v.head, foot, actions: $('.view-actions', el), signal: ctl.signal,
    get active() { return cur === v; },
    /** geheim: eigener Ort (true) oder Ersatztext. Der Fenstertitel landet sonst im Verlauf des Browsers. */
    setTitle(t, geheim) { v.title.textContent = t; v.tab = geheim === true ? 'Eigener Ort' : geheim || t; if (cur === v) document.title = v.tab + ' – RD Anfahrt'; },
    on(keys, fn) {
      let acc = new Set();
      const run = () => { if (v.gone) return; if (!v.shown) { v.missed.set(fn, run); return; } const c = acc; acc = new Set(); fn(c); };
      const soft = calm(run), off = on(keys, c => { c.forEach(k => acc.add(k)); soft(); });
      offs.push(off); return off;
    },
  };
  viewsEl.append(el); feet.append(foot);
  ro.observe(v.head); ro.observe(foot);
  // Inhalt ändert seine Höhe (Wegweiser erscheint) → peek neu messen
  v.mo = new MutationObserver(() => requestAnimationFrame(() => { if (cur === v && !drag) measure(); }));
  if (typeof def.peek === 'string') v.mo.observe(v.body, { childList: true, subtree: true });
  return v;
}
function leave() {
  if (!cur) return;
  const v = cur; cur = null; v.el.hidden = v.foot.hidden = true; v.shown = false;
  if (v.def.keep) return;
  v.gone = true; v.ctl.abort(); v.offs.forEach(f => f()); v.mo.disconnect(); ro.unobserve(v.head); ro.unobserve(v.foot);
  try { v.unmount?.(); } catch (e) { console.error(e); }
  v.el.remove(); v.foot.remove();
}
function safely(v, fn) { try { return fn(); } catch (e) { failed(v, e); } }
function failed(v, e) {
  console.error('Ansicht ' + v.name, e); if (v.gone) return;
  render(v.body, html`<div class="banner"><p>Hier ist etwas schiefgelaufen.</p><button type="button" class="btn linie">Neu laden</button></div>`);
  $('button', v.body).onclick = () => location.reload();
}

/** Von main.js: erste Ansicht zeigen. Bei einem Direktlink liegt der Start darunter, damit „Zurück“ funktioniert. */
export function startRouter() {
  history.scrollRestoration = 'manual';
  const s = history.state;
  if (s?.rd4) return open(s.name, s.params, s.i);
  const h = parseHash();
  history.replaceState({ rd4: 1, name: ROOT, params: {}, i: 0 }, '', '#/');
  if (h && h.name !== ROOT) { history.pushState({ rd4: 1, ...h, i: 1 }, '', hashOf(h.name, h.params)); return open(h.name, h.params, 1); }
  return open(ROOT, {}, 0);
}

// ---------- Dialoge ----------
const openDialogs = new Set();
/** Alle Dialoge abbrechen, z. B. beim Sperren */
export function closeModals() { [...openDialogs].forEach(c => c(null)); }

export function modal({ title, body, kind = '', actions = [{ label: 'OK', value: true, kind: 'stark' }] }) {
  return new Promise(resolve => {
    const d = document.createElement('dialog'), before = document.activeElement;
    d.className = 'modal dlg ' + kind; d.setAttribute('aria-labelledby', 'dlg-title');
    render(d, html`<h2 id="dlg-title" tabindex="-1">${title}</h2><div class="dlg-body inhalt"></div><p class="dlg-error" role="alert" hidden></p>
      <div class="dlg-actions btns">${actions.map((a, i) => html`<button type="button" data-i="${i}" class="btn ${a.kind || 'linie'}">${a.label}</button>`)}</div>`);
    const box = $('.dlg-body', d), err = $('.dlg-error', d);
    if (body instanceof Node) box.append(body); else if (typeof body === 'string') render(box, body && html`<p>${body}</p>`); else render(box, body);
    let done = false, busyAct = false, downOut = false;
    const close = val => { if (done) return; done = true; openDialogs.delete(close); d.close(); d.remove(); if (before?.isConnected) before.focus({ preventScroll: true }); resolve(val); };
    const act = async a => {
      if (busyAct) return;
      if (typeof a.value !== 'function') return close(a.value ?? null);
      const btns = [...d.querySelectorAll('.dlg-actions button')];
      busyAct = true; btns.forEach(b => { b.disabled = true; }); err.hidden = true;
      try { const r = await a.value(d); if (r !== undefined) close(r); } catch (e) { err.textContent = e.message || 'Das hat nicht geklappt.'; err.hidden = false; }
      busyAct = false; btns.forEach(b => { b.disabled = false; });
    };
    d.addEventListener('pointerdown', e => { downOut = e.target === d; });
    d.addEventListener('click', e => {
      const b = e.target.closest('.dlg-actions [data-i]'); if (b) { act(actions[b.dataset.i]); return; }
      const r = d.getBoundingClientRect();   // Innenabstand des Dialogs zählt nicht als Hintergrund
      if (e.target === d && downOut && (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right)) close(null);
    });
    d.addEventListener('keydown', e => { if (e.key !== 'Enter' || !e.target.matches('input')) return; e.preventDefault(); const a = actions.find(x => x.kind === 'stark'); if (a) act(a); });
    d.addEventListener('cancel', e => { e.preventDefault(); close(null); });
    d.addEventListener('close', () => close(null));
    document.body.append(d); openDialogs.add(close); d.showModal();
    ($('[autofocus], input, textarea', d) || $('#dlg-title', d)).focus();
  });
}
export const confirm = ({ title, body = '', ok = 'OK', cancel = 'Abbrechen', danger = false }) =>
  modal({ title, body, actions: [{ label: cancel, value: false, kind: 'linie' }, { label: ok, value: true, kind: danger ? 'rot' : 'stark' }] }).then(v => v === true);

/** Bleibender Hinweis über der Karte; gleiche id ersetzt den alten */
export function notice({ id, icon: ic = 'info', title, text = '', action, run }) {
  const box = $('#hinweise'), n = document.createElement('div');
  box.querySelector(`[data-id="${id}"]`)?.remove();
  n.className = 'banner'; n.dataset.id = id;
  render(n, html`${ico(ic)}<div><b>${title}</b>${text ? html`<p>${text}</p>` : ''}<button type="button" class="btn linie">${action}</button></div><button type="button" class="btn icon zu" aria-label="Hinweis schließen">${ico('close')}</button>`);
  $('.linie', n).onclick = () => { n.remove(); run(); };
  $('.zu', n).onclick = () => n.remove();
  box.append(n); return () => n.remove();
}
// Google Maps ging nicht auf (App fehlt oder Rückfrage abgelehnt): Weblink anbieten, mit eigenem Tipp (siehe navigate() in core/dom.js)
globalThis.document?.addEventListener('rd:nomaps', e => notice({
  id: 'nomaps', icon: 'navigate', title: 'Google Maps hat sich nicht geöffnet',
  text: 'Ist die App installiert? Sonst geht es im Browser weiter. Apple Karten kannst du in den Einstellungen wählen.',
  action: 'Im Browser öffnen', run: () => window.open(e.detail.url, '_blank', 'noopener'),
}));
