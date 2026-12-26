// Start: Suche, Bedarf, Wegweiser zum nächsten passenden Haus, eigene Wache, Favoriten, Liste nach Fahrzeit.
// Jeder Bereich wird nur neu geschrieben, wenn sich sein Markup wirklich ändert; Zeilen werden nach id abgeglichen. So flackert nichts.
import { $, html, navigate, on as delegate, raw, toast } from '../core/dom.js';
import { dist, fmtKm, fmtMin, norm, parseCoords } from '../core/geo.js';
import { LS, emit, on, origin, posNote, set, state } from '../core/state.js';
import { offline } from '../core/offline.js';
import { check } from '../check/check.js';
import { CATS } from '../data/cats.js';
import { catalog } from '../data/catalog.js';
import { vault } from '../data/vault.js';
import { router } from '../route/router.js';
import { icon } from './icons.js';
import { app, go, modal, sheet, view } from './shell.js';
import { near } from './spot.js';

const STEP = 40, FAR = 80, BIG = 2 * 1024 * 1024;   // Zeilen je Nachladen · km bis „außerhalb“ · ab hier lohnt eine Fortschrittsanzeige
const ORDER = ['kh', 'rw', 'pfl', 'own', 'hub', 'rp', 'az', 'fw', 'pol', 'sch', 'bhf'];
const STREETISH = /(strasse|str|weg|gasse|platz|allee|ring|damm|ufer|steig|chaussee|promenade|siedlung)( |$)/;
const FEW = 6, STREETS = 5;                        // Ziele vor den Straßen · Straßen vor „Mehr Straßen“
const PLACEHOLDER = 'Klinik, Ort, Straße ohne Nr.';

let ui = null, loaded = false, broken = false;
let q = '', searching = false, picking = false, before = 'peek', limit = STEP, hits = [];
let cat = LS.get('cat', 'kh'); if (!ORDER.includes(cat)) cat = 'kh';
let ers = [], lastPos = null, posNoteNow = '', waited = false;
let streets = [], streetsFor = '', bare = false, streetSeq = 0, streetTimer = 0, allStreets = false, allHits = false;
let hereRoad = null, hereAt = null;

// ---------- Schreiben ohne Flackern ----------
const put = (el, tpl) => { const s = [].concat(tpl || '').join(''); if (el._s !== s) { el._s = s; el.innerHTML = s; } };
/** Zeilen nach id abgleichen: Knoten bleiben erhalten, nur Geändertes wird neu geschrieben oder verschoben */
function patch(ul, rows) {
  const old = new Map([...ul.children].map(li => [li.dataset.key, li]));
  let at = ul.firstElementChild;
  for (const [id, tpl] of rows) {
    const li = old.get(id) || document.createElement('li');
    old.delete(id); li.dataset.key = id; put(li, tpl);
    if (li === at) at = at.nextElementSibling; else ul.insertBefore(li, at);
  }
  old.forEach(li => li.remove());
}

// ---------- Bausteine ----------
/** Punkt + Entfernung ab Startpunkt; ohne Fahrzeit Luftlinie */
function measured(point) {
  const t = state.times?.get(point.id), o = origin();
  return { point, km: t?.km ?? (o ? dist(o, point) : null), min: t?.min ?? null };
}
export function zeit(r, xl = '') {
  if (r.min != null) { const [n, u] = fmtMin(r.min); return html`<span class="zeit ${xl}"><i>ca.</i><b>${n}</b><i>${u}</i></span>`; }
  return r.km == null ? '' : html`<span class="zeit luft"><b>${fmtKm(r.km)}</b><i>Luftlinie</i></span>`;
}
const spoken = r => r.min != null ? `ca. ${Math.max(1, Math.round(r.min))} Minuten` : r.km != null ? fmtKm(r.km) + ' Luftlinie' : '';
const mark = p => p.cat === 'zna' || p.er === true ? html`<span class="na">${icon('zna')}</span>` : html`<span class="marke">${icon(p.cat)}</span>`;

/** Trennstellen selbst setzen: „Klini-kum“ und „Dres-den“ der automatischen Trennung lesen sich im Fahren schlecht */
const soft = s => s.replace(/([a-zäöüß]{3})(krankenhaus|kliniken|klinikum|klinik|aufnahme|zentrum|residenz|pflegeheim|feuerwehr|gymnasium)/g, '$1\u00ad$2');
/** Suchwörter im Originaltext markieren, auch über Umlaute und ß hinweg */
function hilite(text, words) {
  if (!words.length) return text;
  const chars = [...text], from = [], lit = new Set(); let flat = '';
  chars.forEach((c, i) => { if (c !== '\u00ad') for (const x of norm(c)) { flat += x; from.push(i); } });
  for (const w of words) for (let i = flat.indexOf(w); i >= 0; i = flat.indexOf(w, i + 1))
    if (w.length > 2 || !i || !/[a-z0-9]/.test(flat[i - 1])) for (let j = i; j < i + w.length; j++) lit.add(from[j]);
  return chars.map((c, i) => html`${lit.has(i) && !lit.has(i - 1) ? raw('<mark>') : ''}${c}${lit.has(i) && !lit.has(i + 1) ? raw('</mark>') : ''}`);
}
const wordsOf = s => [...new Set(norm(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean).flatMap(w => [w, w.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u')]))];

const LAND = { CZ: 'Tschechien', PL: 'Polen', XX: 'Ausland' };
function row(r, words = [], mixed = false) {
  const p = r.point, sub = [], has = s => norm(p.name).includes(norm(s));
  if (r.entrance) sub.push(r.entrance.label);
  // In gemischten Listen verrät nur das Symbol die Art, darum steht sie dabei, wenn der Name sie nicht nennt
  if (mixed && (p.own || !has(CATS[p.cat].n.slice(0, 6)))) sub.push(p.sub || CATS[p.cat].n);
  if (p.town && !has(p.town)) sub.push(p.town);
  if (LAND[p.cc]) sub.push(LAND[p.cc]);
  if (p.cat === 'kh' && p.er !== true) sub.push(p.er === false ? 'keine Notaufnahme' : 'Notaufnahme unbekannt');
  if (r.min != null) sub.push(raw(fmtKm(r.km).replace(' ', '&nbsp;')));
  return [p.id, html`<button type="button" class="zeile" data-id="${p.id}">${mark(p)}<span class="txt"><b>${hilite(soft(p.name), words)}</b>${sub.length ? html`<small>${sub.map((s, i) => html`${i ? ' · ' : ''}${typeof s === 'string' ? hilite(s, words) : s}`)}</small>` : ''}</span>${zeit(r)}</button>`];
}
const banner = (ic, title, text, actions) => html`<div class="banner">${icon(ic)}<div><b>${title}</b><p>${text}</p>${actions || ''}</div></div>`;
const act = (name, label, kind = 'linie') => html`<button type="button" class="btn ${kind}" data-act="${name}">${label}</button>`;
const hint = (ic, title, text, actions) => html`<div class="hinweis">${icon(ic)}<div><b>${title}</b>${text ? html`<small>${text}</small>` : ''}</div><div class="tun">${actions}</div></div>`;

// ---------- Nächste Notaufnahme ----------
function drawEr() {
  const o = origin(), choose = act('pick', 'Startpunkt wählen');
  put(ui.start, state.ref && html`<div class="startpunkt">${icon('own')}<span>Start: <b>${state.ref.name || 'gewählter Punkt'}</b></span><button type="button" class="btn icon" data-act="unref" aria-label="Startpunkt entfernen">${icon('close')}</button></div>`
    || (posNoteNow = posNote()) && html`<div class="startpunkt" role="status">${icon('warning')}<span>${posNoteNow}</span></div>`);
  let main, closer = null, rest = [];
  const need = currentNeed();
  if (broken) main = banner('warning', 'Ziele lassen sich nicht laden', 'Prüfe die Verbindung und versuch es noch einmal.', act('reload', 'Neu laden'));
  else if (!o && state.gps === 'denied') main = banner('locate', 'Standort fehlt', 'Erlaube ihn in den Einstellungen deines Geräts und lade die App neu.', html`<div class="btns">${choose}${act('reload', 'Neu laden')}</div>`);
  else if (!o && state.gps === 'off') main = banner('locate', 'Kein Standort', 'Dieses Gerät kann seinen Standort nicht bestimmen.', choose);
  else if (!o && waited) main = banner('locate', 'Standort wird gesucht …', 'Im Freien oder am Fenster geht es schneller.', choose);
  else if (!loaded || !o) main = html`<div class="skelett er-warten" role="status" aria-label="${loaded ? 'Standort wird gesucht' : 'Ziele werden geladen'}"></div><div class="btns"><span class="skelett"></span></div>`;
  else {
    ers = catalog.nextFor(need.key, o, state.times, 4);
    const r = ers[0], zna = need.key === 'zna';
    if (!zna && (!r || r.min == null && r.km > FAR)) main = banner('info', `${need.chip}: kein Haus in Reichweite`, 'In Sachsen und am nahen Rand ist der App hier kein passendes Haus bekannt. Frag die Leitstelle.', act('zna', 'Nächste Notaufnahme zeigen'));
    else if (!r || r.min == null && r.km > FAR) main = banner('info', 'Außerhalb des Gebiets', `Die App kennt Sachsen und den nahen Rand.${r ? ` Die nächste bekannte Notaufnahme ist ${fmtKm(r.km).replace(' ', '\u00a0')} entfernt (Luftlinie).` : ''}`, choose);
    else {
      const t = r.target, name = r.point.name;
      const label = r.unsure && zna ? 'Notaufnahme nicht belegt' : t.mine ? 'Deine Markierung' : t.label === name || t.label === 'Notaufnahme' ? '' : t.label;
      const way = t.street ? `über ${t.street}${t.doubt ? ', unsicher' : t.side ? `, ${t.side}seite` : ''}` : t.mine ? '' : 'Zufahrt unbekannt';
      const what = capText(r.cap, need);
      // Steht der Eingang schon in der Stufe („Kindernotaufnahme · …“), nicht noch einmal darunter
      const lines = [what, norm(what).includes(norm(label)) ? '' : label, way].filter(Boolean);
      main = html`<button type="button" class="wegweiser gross" data-nav="${r.point.id}" aria-label="Navigieren: ${[need.sign, name, ...lines, spoken(r)].join(', ')}">
          <span class="ziel"><small class="wofuer">${need.sign}</small><b>${soft(name)}</b><small>${lines.map((l, n) => html`${n ? raw('<br>') : ''}${l}`)}</small></span>${zeit(r, 'xl')}</button>
        <button type="button" class="btn linie breit" data-er="0">Ziel ansehen</button>`;
      closer = r.nearer; rest = ers.slice(1).filter(x => x.min != null || x.km <= FAR);
    }
  }
  put(ui.er, main);
  put(ui.nearer, closer && html`<button type="button" class="zeile" data-id="${closer.point.id}"><span class="marke">${icon('info')}</span><span class="txt"><b>${soft(closer.point.name)}</b><small>Näher, aber ${closer.cap ? closer.cap.detail || closer.cap.label : 'Notaufnahme unbekannt'}</small></span>${zeit(closer)}</button>`);
  patch(ui.rest, rest.map((r, i) => { const p = r.point, sub = [capText(r.cap, need), !norm(p.name).includes(norm(p.town)) && p.town, r.min != null && raw(fmtKm(r.km).replace(' ', '&nbsp;'))].filter(Boolean);
    return [p.id, html`<button type="button" class="zeile" data-er="${i + 1}">${mark(p)}<span class="txt"><b>${soft(p.name)}</b><small>${sub.map((s, n) => html`${n ? ' · ' : ''}${s}`)}</small></span>${zeit(r)}</button>`]; }));
}

// ---------- Bedarf ----------
// Nur im Arbeitsspeicher: Der Bedarf sagt etwas über den Patienten und gehört zu genau einem Einsatz.
const currentNeed = () => catalog.NEEDS.find(n => n.key === state.need) || catalog.NEEDS[0];
/** Stufe des Hauses; was der Kopf des Schilds schon sagt („Nächste Kinderklinik“), nicht wiederholen */
const capText = (cap, need) => cap ? [need.sign.endsWith(' ' + cap.label) ? '' : cap.label, cap.detail].filter(Boolean).join(' · ') : '';
function drawNeeds() {
  const all = catalog.NEEDS, now = currentNeed(), row = all.filter(n => n.main);
  ui.needs.hidden = all.length < 2;
  // Aus „Mehr“ gewählt: gleich hinter die Notaufnahme, damit die aktive Taste ohne Wischen zu sehen ist
  if (!now.main) row.splice(1, 0, now);
  const focused = ui.needs.contains(document.activeElement) && document.activeElement.dataset.need;
  put(ui.needs, html`${row.map(n => html`<button type="button" class="pille" data-need="${n.key}" aria-pressed="${String(n === now)}">${n.chip}</button>`)}${all.some(n => !n.main) ? html`<button type="button" class="pille" data-act="moreneeds" aria-haspopup="dialog">Mehr</button>` : ''}`);
  if (focused) $(`[data-need="${focused}"]`, ui.needs)?.focus({ preventScroll: true });
  if (now.key !== shownNeed) { shownNeed = now.key; showNeed(); }   // auch nach dem Rückfall auf Notaufnahme
}
let shownNeed = 'zna', leaveSearch = false;
function showNeed() {
  const b = $('[aria-pressed=true]', ui.needs); if (b) ui.needs.scrollTo({ left: b.offsetLeft - ui.needs.offsetLeft - (ui.needs.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
}
function setNeed(key) {
  set({ need: key }); draw();
  const o = origin(), r = o && ers[0]; if (r) app.map.fit([o, r.target].map(p => [p.lat, p.lon]));
}

// ---------- Eigene Wache, eigener Standort ----------
const base = () => loaded && vault.status === 'open' && vault.data.base ? catalog.get(vault.data.base) : null;
function drawOwn() {
  const rows = [], b = base(), r = b && measured(b);
  if (b) rows.push(['wache', html`<div class="wache"><button type="button" class="zeile" data-id="${b.id}"><span class="marke">${icon('base')}</span><span class="txt"><b>Zur Wache</b><small>${soft(b.name)}</small></span>${zeit(r)}</button>
    <button type="button" class="btn icon linie" data-act="tobase" aria-label="${`Zur Wache navigieren: ${[b.name, spoken(r)].filter(Boolean).join(', ')}`}">${icon('navigate')}</button></div>`]);
  const p = state.pos, text = !p ? (state.gps === 'denied' ? 'Zugriff ist gesperrt' : state.gps === 'off' ? 'Auf diesem Gerät nicht verfügbar' : 'Wird gesucht …')
    : [hereRoad?.text, loaded && catalog.areaLabel(p.lat, p.lon)].filter(Boolean).join(', ') || 'Straße und Koordinaten';
  rows.push(['hier', html`<button type="button" class="zeile" data-act="here"><span class="marke">${icon('locate')}</span><span class="txt"><b>Mein Standort</b><small>${text}</small></span></button>`]);
  patch(ui.own, rows);
  if (p && loaded && (!hereAt || dist(hereAt, p) > .03)) { hereAt = p; near(p).then(x => { if (hereAt === p) { hereRoad = x; drawOwn(); } }); }
}

// ---------- Hinweise ----------
const LEVEL_ICON = { running: 'works', frei: 'check', hinweise: 'works', sperrung: 'closed', partial: 'warning' };
function drawHints() {
  const last = loaded && check.latest(), lv = last && check.level(last.rec), key = last && `${last.rec.private ? 'privat' : last.point.id}/${last.rec.t}/${lv}`;   // „weggetippt“ steht im offenen Speicher: keine private ID hinein
  const urgent = lv === 'sperrung';
  // Ohne API-Key gleiche Symbole wie in der Prüfansicht
  const sign = { leer: 'info', hinweise: 'works' }[last && check.officialOnly(last.rec)] || LEVEL_ICON[lv];
  const c = sign && key !== LS.get('checkGone', '') && html`<div class="banner pruefung ${urgent ? 'sperrung' : lv === 'frei' ? 'ok' : ''}" role="status">${icon(sign)}
    <button type="button" class="mehr" data-check="${last.point.id}"><b>${check.title(last.rec)}</b><small>${last.point.name}</small></button>
    <button type="button" class="btn icon" data-gone="${key}" aria-label="Hinweis schließen">${icon('close')}</button></div>`;
  // Eine Sperrung gehört über den Wegweiser, alles andere stört dort nur
  put(ui.alarm, urgent && c); put(ui.check, !urgent && c);

  const rows = [], s = offline.status(), rest = s.bytesTotal - s.bytes, mb = b => Math.max(1, Math.round(b / 1048576)) + ' MB';
  if (s.state === 'ask' && LS.get('offline.later', 0) < Date.now()) rows.push(hint('download', 'Offline speichern', `${mb(rest)}, dann geht alles auch ohne Netz`, html`${act('later', 'Später')}${act('load', 'Laden')}`));
  else if (s.state === 'loading' && rest > BIG) rows.push(hint('download', 'Offline-Paket lädt', `${mb(s.bytes)} von ${mb(s.bytesTotal)}`, html`<progress max="100" value="${Math.round(s.bytes / s.bytesTotal * 100)}" aria-label="Offline-Paket"></progress>`));
  else if (s.state === 'full') rows.push(hint('warning', 'Offline-Paket unvollständig', s.message, act('load', 'Weiter')));
  if (vault.status === 'broken') rows.push(hint('warning', 'Eigene Daten lassen sich nicht öffnen', 'Alle anderen Ziele funktionieren weiter.', act('settings', 'Ansehen')));
  else if (vault.problem === 'missing') rows.push(hint('warning', 'Der Browser hat deine Daten gelöscht', 'Spiel sie aus einer Exportdatei wieder ein.', act('settings', 'Einspielen')));
  put(ui.notes, rows);
}

// ---------- Favoriten, Kategorien, Liste ----------
function drawFavs() {
  const favs = loaded ? vault.data.favs.map(id => catalog.get(id)).filter(Boolean) : [];
  ui.favs.hidden = !favs.length;
  patch($('ul', ui.favs), favs.map(p => row(measured(p), [], true)));
}
const locked = () => vault.status === 'locked';
const lockedHint = () => hint('lock', 'Eigene Orte sind gesperrt', '', act('unlock', 'Entsperren'));
const addPlace = () => act('place', html`${icon('plus')}Ort anlegen`);

function drawList() {
  if (searching) return drawSearch();
  ui.streets.hidden = true;
  const o = origin();
  ui.head.hidden = false; ui.unlock.hidden = true; ui.title.textContent = CATS[cat].pl + (o ? ' in der Nähe' : ' von A bis Z');
  if (!loaded) { put(ui.empty, !broken && Array.from({ length: 6 }, () => html`<div class="zeile"><span class="skelett bild"></span><span class="txt"><span class="skelett"></span><span class="skelett kurz"></span></span></div>`)); return; }
  hits = catalog.query({ cats: [cat], origin: o, times: state.times, limit: limit + 1 });
  patch(ui.list, hits.slice(0, limit).map(r => row(r)));
  put(ui.empty, cat !== 'own' ? '' : locked() ? lockedHint() : hits.length ? addPlace()
    : html`<p class="leer">Noch keine eigenen Orte. Halte die Karte an einer Stelle gedrückt oder leg hier einen an.</p>${addPlace()}`);
  more();
}
function drawSearch() {
  const words = wordsOf(q), at = parseCoords(q), link = !at && /https?:\/\/|goo\.gl/i.test(q);
  ui.title.textContent = at ? 'Punkt auf der Karte' : q ? 'Treffer' : picking ? 'Startpunkt wählen' : 'Zuletzt';
  hits = !loaded || at || link ? [] : q ? catalog.query({ q, origin: origin(), times: state.times, limit: limit + 1 }) : recent().map(measured);
  ui.head.hidden = !hits.length && !at && !(picking && !q);
  // Lange Trefferlisten kürzen, solange darunter Straßen stehen: Sonst erreicht man die nie
  const road = !at && !link && loaded ? streets : [];
  // Sieht die Eingabe nach einer Straße aus oder trägt kein Ziel das Wort im Namen (Treffer nur über die Adresse), stehen die Straßen oben
  const first = road.length > 0 && (STREETISH.test(norm(q)) || !hits.some(r => words.some(w => w.length > 2 && norm(r.point.name).includes(w))));
  if (first) { if (ui.head.previousElementSibling !== ui.streets) ui.head.before(ui.streets); }
  else if (ui.empty.nextElementSibling !== ui.streets) ui.empty.after(ui.streets);
  const cut = road.length && !first && !allHits && hits.length > FEW + 2;
  patch(ui.list, hits.slice(0, cut ? FEW : limit).map(r => row(r, words, true)));
  const e = [];
  if (cut) e.push(act('morehits', 'Mehr Ziele'));
  if (at) e.push(html`<p class="punkt"><b>${loaded ? catalog.areaLabel(at.lat, at.lon) : 'Koordinaten'}</b><small>${at.lat.toFixed(5)}, ${at.lon.toFixed(5)}${origin() ? ' · ' + fmtKm(dist(origin(), at)) + ' Luftlinie' : ''}</small></p>`,
    picking ? act('refhere', 'Von hier starten', 'stark') : html`<button type="button" class="wegweiser" data-act="navhere">${icon('navigate')}<span>Navigieren</span></button>${act('spothere', 'Punkt ansehen')}`);
  else if (link) e.push(html`<p class="leer">In diesem Link steckt kein Punkt. Öffne ihn in Google Maps, halte die Stelle gedrückt und kopiere die Koordinaten hierher.</p>`);
  else if (!loaded) e.push(html`<p class="leer">${broken ? 'Ziele lassen sich nicht laden.' : 'Ziele werden geladen …'}</p>`);
  else if (!q) e.push(html`<p class="leer">${picking ? 'Gib eine Klinik, eine Wache, einen Ort oder eine Straße ein. Hausnummern kennt die App nicht.' : 'Klinik, Wache, Ort oder Straße. Hausnummern kennt die App nicht. Koordinaten und Google-Links kannst du hier einfügen.'}</p>`);
  else if (!hits.length && !road.length) e.push(streetsFor !== q ? html`<p class="leer">Suche läuft …</p>` : html`<p class="leer">Nichts gefunden für „${q}“. Versuch es mit einem Teil des Namens und ohne Hausnummer.</p>`, picking || streetsFor !== q ? '' : addPlace());
  const own = loaded && q && !at && !link && locked();
  ui.unlock.hidden = !own; if (own && !hits.length) e.push(lockedHint());
  put(ui.empty, e); drawStreets(road, words); more(cut);
}
function drawStreets(list, words) {
  ui.streets.hidden = !list.length;
  const n = allStreets ? list.length : STREETS;
  put(ui.streetNote, list.length && bare ? 'Hausnummern kennt die App nicht, sie zeigt nur die Straße.' : '');
  patch($('ul', ui.streets), list.slice(0, n).map((s, i) => [`${s.lat},${s.lon},${s.name}`, html`<button type="button" class="zeile" data-street="${i}"><span class="marke">${icon('road')}</span>
    <span class="txt"><b>${hilite(s.name, words)}</b><small>${hilite(s.place, words)}${s.min != null ? html` · ${raw(fmtKm(s.km).replace(' ', '&nbsp;'))}` : ''}</small></span>${zeit(s)}</button>`]));
  put(ui.moreStreets, list.length > n && act('morestreets', 'Mehr Straßen'));
}
/** Straßen kommen aus dem Worker, also nach den Zielen. Alte Treffer bleiben stehen, bis die neuen da sind. */
function lookStreets() {
  clearTimeout(streetTimer); const my = ++streetSeq, text = q;
  allStreets = allHits = false;
  if (text.length < 3 || parseCoords(text) || /https?:\/\/|goo\.gl/i.test(text)) { streets = []; streetsFor = text; return; }
  streetTimer = setTimeout(async () => {
    const o = origin(), found = await router.streets(text, o, 20);
    const t = o && found.length ? await router.times(o, found.map((s, i) => ({ id: 's' + i, lat: s.lat, lon: s.lon })), { vh: state.settings.vh, vw: state.settings.vw }) : new Map();
    if (my !== streetSeq) return;
    // Erst mit den Fahrzeiten zeigen, dann springt nichts. Gleichnamige nach Fahrzeit, sonst bleibt die Reihenfolge der Suche.
    const names = found.map(s => norm(s.name)), rank = s => names.indexOf(norm(s.name));
    streets = found.map((s, i) => ({ ...s, place: s.town || catalog.areaLabel(s.lat, s.lon), km: s.km ?? null, min: null, ...t.get('s' + i) }))
      .sort((a, b) => rank(a) - rank(b) || (a.min ?? 1e9) - (b.min ?? 1e9));
    const no = text.match(/(?:^|\s)(\d+)\s*[a-z]?(?=[\s,]|$)/i)?.[1];
    streetsFor = text; bare = !!no && !found.some(s => s.name.includes(no));
    if (ui.el.scrollTop > 40) allHits = true;            // schon beim Blättern: Liste nicht mehr kürzen
    if (searching) drawList();
  }, 120);
}
const dropStreets = () => { clearTimeout(streetTimer); streetSeq++; streets = []; streetsFor = ''; allStreets = allHits = false; };
/** Wächter neu ansetzen, sonst meldet er sich nicht, wenn er nach dem Anhängen noch sichtbar ist */
function more(cut) { ui.io.unobserve(ui.end); if (!cut && hits.length > limit) ui.io.observe(ui.end); }

let mapKey = '';
/** Karte: Kliniken und Notaufnahmen immer (bei einem anderen Bedarf nur die passenden Häuser), dazu die gewählte Kategorie, eigene Orte und Favoriten; bei Suche nur die Treffer */
function drawMap() {
  if (!loaded) return;
  const found = searching && q && hits.length, { favs, own } = vault.data;
  const key = found ? hits.map(r => r.point.id).join() : [cat, state.need, vault.data.base, favs, JSON.stringify(own)].join('|');
  if (key === mapKey) return; mapKey = key;
  const f = new Set(favs), need = currentNeed().key, clinic = p => p.cat === 'kh' || p.cat === 'zna';
  app.mapPoints = found ? hits.map(r => r.point) : catalog.points.filter(p => clinic(p) && need !== 'zna' ? catalog.suits(p, need) : clinic(p) || p.own || p.cat === cat || f.has(p.id) || p.id === vault.data.base);
  emit('mappoints');
}
function draw() { drawNeeds(); drawEr(); drawOwn(); drawHints(); drawFavs(); drawList(); drawMap(); }

// ---------- Letzte Ziele: öffentliche im localStorage, eigene nur im Tresor ----------
function recent() {
  const all = [...LS.get('recent', []), ...(vault.data.recent || [])].sort((a, b) => b[1] - a[1]);
  return [...new Set(all.map(r => r[0]))].map(id => catalog.get(id)).filter(Boolean).slice(0, 5);
}
function remember(id) {
  const p = catalog.get(id), add = list => [[id, Date.now()], ...(list || []).filter(r => r[0] !== id)].slice(0, 5);
  if (!p || id === vault.data.base) return;            // die eigene Wache bleibt im Tresor
  if (!p.own) LS.set('recent', add(LS.get('recent', [])));
  else if (vault.status === 'open' && vault.data.recent?.[0]?.[0] !== id) vault.change(d => { d.recent = add(d.recent); });
}

// Wird ein Ziel zur eigenen Wache, verschwindet es aus dem offenen Verlauf: Sonst stünde es dort auch bei gesperrtem Tresor
on('vault', () => {
  const b = vault.status === 'open' && vault.data.base, list = LS.get('recent', []);
  if (b && list.some(r => r[0] === b)) LS.set('recent', list.filter(r => r[0] !== b));
});

// ---------- Handlungen ----------
const ll = ({ lat, lon }) => ({ lat, lon }), here = () => parseCoords(q);
/** at: Eingang für den gewählten Bedarf, sonst das übliche Ziel */
function drive(id, at) {
  const p = catalog.get(id), t = at || catalog.target(id); if (!p || !t) return;
  navigate(state.settings.navApp, t);
  remember(id); set({ need: 'zna' });
  if (state.settings.autoCheck) Promise.resolve().then(() => check.run(p)).catch(e => console.warn('Prüfung', e.message));
}
/** Zielansicht am selben Eingang öffnen, zu dem auch der Wegweiser führt (z. B. Kindernotaufnahme) */
function openHouse({ point: { id }, target: t }) {
  const usual = catalog.target(id), same = (a, b) => a && b && a.lat === b.lat && a.lon === b.lon;
  go('detail', !same(t, usual) && same(t, catalog.target(id, t.label)) ? { id, q: t.label } : { id });
}
function setRef(p) { set({ ref: { ...ll(p), name: p.name, own: !!p.own } }); app.map.fly({ ...ll(p), zoom: 11 }); endSearch('peek'); }

function startSearch() {
  if (searching) return;
  searching = true; limit = STEP; ui.el.classList.add('suchen'); ui.top.classList.add('suchen');
  sheet.snap('full', { instant: true }); ui.el.scrollTop = 0; drawList();
}
function endSearch(to = before) {
  if (!searching) return;
  searching = picking = false; q = ui.input.value = ''; dropStreets(); limit = STEP; ui.clear.hidden = true; ui.input.placeholder = PLACEHOLDER;
  ui.el.classList.remove('suchen'); ui.top.classList.remove('suchen'); ui.input.blur(); ui.el.scrollTop = 0;
  draw(); sheet.snap(to);
}
function typed() {
  q = ui.input.value.trim(); ui.clear.hidden = !ui.input.value; startSearch();
  limit = STEP; ui.el.scrollTop = 0; lookStreets(); drawList(); drawMap();
}
// Der gemeinsame Dialog kennt auch „PIN vergessen“
const unlock = () => import('./settings.js').then(m => m.askUnlock());
const ACTS = {
  zna() { setNeed('zna'); },
  async moreneeds() {
    const now = currentNeed(), key = await modal({ title: 'Wonach suchst du?', body: '', kind: 'auswahl', actions: [
      ...catalog.NEEDS.filter(n => !n.main && n !== now).map(n => ({ label: n.chip, value: n.key })), { label: 'Abbrechen', value: null, kind: 'zu' }] });
    if (key) { setNeed(key); $('[aria-pressed=true]', ui.needs)?.focus({ preventScroll: true }); }
  },
  here() { go('here'); },
  tobase() { const b = base(); if (b) { navigate(state.settings.navApp, catalog.target(b.id)); set({ need: 'zna' }); } },
  morehits() { allHits = true; drawList(); },
  morestreets() { allStreets = true; drawList(); $(`[data-street="${STREETS}"]`, ui.streets)?.focus({ preventScroll: true }); },
  unref() { set({ ref: null }); if (state.pos) app.map.fly({ ...ll(state.pos), zoom: 11 }); },
  pick() { picking = true; before = sheet.pos; ui.input.placeholder = 'Startpunkt suchen …'; startSearch(); ui.input.focus({ preventScroll: true }); },
  end() { endSearch(); },
  clear() { ui.input.value = ''; typed(); ui.input.focus({ preventScroll: true }); },
  reload() { location.reload(); },
  settings() { go('settings'); },
  place() { go('place'); },
  spothere() { go('spot', here()); },
  navhere() { navigate(state.settings.navApp, here()); set({ need: 'zna' }); },
  refhere() { const p = here(); setRef({ ...p, name: catalog.areaLabel(p.lat, p.lon) }); },
  load() { offline.start(); },
  later() { LS.set('offline.later', Date.now() + 7 * 864e5); drawHints(); toast('Du findest das Paket in den Einstellungen.'); },
  unlock,
};

view('home', {
  keep: true, snap: 'peek', peek: '.er',
  mount(el, params, ctx) {
    put(ctx.head, html`<div class="suche"><button type="button" class="btn icon zurueck" data-act="end" aria-label="Suche beenden">${icon('back')}</button>${icon('search')}
      <input type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" maxlength="2000" placeholder="${PLACEHOLDER}" aria-label="Ziel suchen">
      <button type="button" class="btn icon" data-act="clear" aria-label="Eingabe löschen" hidden>${icon('close')}</button></div>`);
    put(el, html`<div class="er"><div class="pillen bedarf" role="group" aria-label="Bedarf" hidden></div><div class="er-start"></div><div class="alarm"></div><div class="er-haupt"></div></div><div class="nearer"></div>
      <ul class="zeilen weitere" aria-label="Weitere Häuser"></ul><ul class="zeilen eigenes" aria-label="Wache und Standort"></ul><div class="check"></div><div class="notes"></div>
      <section class="favs" hidden><div class="abschnitt"><h2>Favoriten</h2></div><ul class="zeilen"></ul></section>
      <div class="pillen arten" role="group" aria-label="Kategorie">${ORDER.map(c => html`<button type="button" class="pille" data-cat="${c}" aria-pressed="${String(c === cat)}">${icon(c)}${CATS[c].pl}</button>`)}</div>
      <section><div class="abschnitt kopf"><h2 class="titel"></h2>${act('unlock', 'Eigene entsperren')}</div><ul class="zeilen liste"></ul><div class="empty"></div>
        <div class="strassen" hidden><div class="abschnitt"><h2>Straßen</h2></div><p class="leer strassen-hinweis"></p><ul class="zeilen"></ul><div class="mehr-strassen"></div></div><div class="ende"></div></section>`);
    ui = { el, top: ctx.head, input: $('input', ctx.head), clear: $('[data-act=clear]', ctx.head), unlock: $('[data-act=unlock]', el) };
    for (const [k, s] of Object.entries({ start: 'er-start', alarm: 'alarm', er: 'er-haupt', nearer: 'nearer', check: 'check', notes: 'notes', favs: 'favs', needs: 'bedarf', rest: 'weitere', own: 'eigenes', streets: 'strassen', streetNote: 'strassen-hinweis', moreStreets: 'mehr-strassen', pills: 'arten', head: 'kopf', title: 'titel', list: 'liste', empty: 'empty', end: 'ende' })) ui[k] = $('.' + s, el);
    ui.io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { limit += STEP; drawList(); } }, { root: el, rootMargin: '0px 0px 800px' });

    draw();
    catalog.load().then(() => { loaded = true; }, e => { console.error('Katalog', e); broken = true; }).then(draw);
    setTimeout(() => { waited = true; if (!origin()) drawEr(); }, 6000);
    requestAnimationFrame(() => { const p = $(`[data-cat=${cat}]`, el); ui.pills.scrollLeft = p.offsetLeft - ui.pills.offsetLeft - 16; });

    // Suche
    const box = $('.suche', ctx.head);
    box.addEventListener('pointerdown', () => { if (!searching) before = sheet.pos; });
    box.addEventListener('click', e => { if (!e.target.closest('button')) ui.input.focus({ preventScroll: true }); });
    // Mit Tab nur durchlaufen, sonst käme man an Bedarf und Wegweiser nicht vorbei; gesucht wird dann ab dem ersten Zeichen
    let tab = false;
    for (const t of ['keydown', 'pointerdown']) addEventListener(t, e => { tab = e.key === 'Tab'; }, true);
    ui.input.addEventListener('focus', () => { if (!tab) startSearch(); });
    ui.input.addEventListener('input', typed);
    ui.input.addEventListener('keydown', e => {
      if (e.key === 'Enter') ui.input.blur();
      if (e.key === 'Escape') { e.preventDefault(); if (ui.input.value) ACTS.clear(); else endSearch(); }
    });
    // Beim Blättern durch Treffer die Tastatur wegräumen
    el.addEventListener('touchmove', () => { if (document.activeElement === ui.input) ui.input.blur(); }, { passive: true });

    for (const root of [ctx.head, el]) delegate(root, 'click', '[data-act]', (e, t) => ACTS[t.dataset.act]());
    delegate(el, 'click', '[data-nav]', (e, t) => drive(t.dataset.nav, ers[0]?.point.id === t.dataset.nav && ers[0].target));
    delegate(el, 'click', '[data-er]', (e, t) => { const r = ers[t.dataset.er]; if (r) openHouse(r); });
    delegate(el, 'click', '[data-need]', (e, t) => setNeed(t.dataset.need));
    delegate(el, 'click', '[data-street]', (e, t) => {
      const s = streets[t.dataset.street], p = s && { ...ll(s), name: s.name }; if (!p) return;
      if (picking) setRef({ ...p, name: `${s.name}, ${s.place}` }); else go('spot', p);
    });
    delegate(el, 'click', '[data-check]', (e, t) => go('check', { id: t.dataset.check }));
    delegate(el, 'click', '[data-gone]', (e, t) => { LS.set('checkGone', t.dataset.gone); drawHints(); });
    delegate(el, 'click', '[data-id]', (e, t) => {
      const id = t.dataset.id;
      if (picking) return setRef(catalog.get(id));
      const r = searching && hits.find(r => r.point.id === id);
      if (r?.entrance) openHouse({ point: r.point, target: r.entrance }); else go('detail', { id });
    });
    delegate(el, 'click', '[data-cat]', (e, t) => {
      if (t.dataset.cat === cat) return;
      cat = t.dataset.cat; LS.set('cat', cat); limit = STEP;
      for (const b of ui.pills.children) b.setAttribute('aria-pressed', String(b === t));
      drawList(); drawMap();
      ui.pills.scrollTo({ left: t.offsetLeft - ui.pills.offsetLeft - (ui.pills.clientWidth - t.offsetWidth) / 2, behavior: 'smooth' });
    });

    // Zustand
    ctx.on(['pos', 'ref', 'gps', 'stale', 'times', 'vault', 'need'], ch => {
      // Reine Standortmeldungen kommen im Sekundentakt; erst ab 50 m ändert sich etwas Sichtbares
      if (ch.size === 1 && ch.has('pos') && lastPos && posNote() === posNoteNow && (state.ref || dist(lastPos, state.pos) < .05)) return;
      lastPos = state.pos; draw();
    });
    // Beim Sperren sofort, auch wenn die Startliste gerade verdeckt im DOM liegt
    on('vault', () => { if (vault.status !== 'locked') return; q = ui.input.value = ''; dropStreets(); ui.clear.hidden = true; hits = []; draw(); });
    // Startpunkt in einer anderen Ansicht gesetzt: zurück zum Wegweiser, nicht in die alte Trefferliste
    on('ref', () => { if (searching && app.view.name !== 'home') leaveSearch = !!state.ref; });
    ctx.on(['check', 'offline'], drawHints);
    ctx.on('sheet', () => { if (searching && !sheet.wide && (sheet.pos === 'peek' || sheet.pos === 'half' && !q)) endSearch(sheet.pos); });
    on('view', () => { const { name, params } = app.view; if (name === 'detail' && params.id && loaded) remember(params.id); });
  },
  show() { draw(); if (leaveSearch) { leaveSearch = false; queueMicrotask(() => endSearch('peek')); } },
});
