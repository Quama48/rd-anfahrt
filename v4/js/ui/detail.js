// Ziel: Fahrzeit, Zufahrt, Route auf der Karte, Navigieren. Darunter alles, was man beim Hinfahren noch braucht.
import { $, html, raw, render, toast, navigate, on as delegate } from '../core/dom.js';
import { bearing, dist, fmtKm, fmtM, fmtMin } from '../core/geo.js';
import { on, origin, posNote, set, state } from '../core/state.js';
import { CATS } from '../data/cats.js';
import { catalog } from '../data/catalog.js';
import { vault } from '../data/vault.js';
import { router } from '../route/router.js';
import { check } from '../check/check.js';
import * as land from '../check/land.js';
import { icon } from './icons.js';
import { app, go, modal, view } from './shell.js';
import { askUnlock } from './settings.js';
import { createPlan, stops, via } from './plan.js';
import { autoCheck, limitText, mountCheck } from './check-view.js';

const ico = n => raw(icon(n));
const FAIL = 'Das wurde nicht gespeichert. Versuch es noch einmal.';
const KLINIK = ['kh', 'zna'];
const TEL_FOR = { kind: 'kinder', kinderchir: 'kinder', geburt: 'kreisssaal' };   // wer beim Bedarf zuerst abnehmen soll
const CAP_OF = { tx: 'stroke', herzchir: 'herz', kinderchir: 'kind', kjp: 'psych' };   // Bedarf, der nur ein Zusatz einer Fähigkeit ist
const copy = (text, ok) => (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => toast(ok), () => toast('Kopieren hat nicht geklappt.'));

const day = iso => iso.split('-').reverse().join('.');
const schild = ref => html`<span class="schild" data-art="${/^[ABSK]/.exec(ref)?.[0] || 'S'}">${ref}</span>`;
/** Höchstens sechs Schilder: die großen Straßen zuerst auswählen, aber in Fahrtreihenfolge zeigen */
function signs(refs) {
  const rank = r => { const i = 'ABSK'.indexOf(r[0]); return i < 0 ? 4 : i; };
  const keep = new Set([...refs].sort((a, b) => rank(a) - rank(b)).slice(0, 6));
  return refs.filter(r => keep.has(r));
}

/** Weiche Trennstellen für lange Wörter, sonst steht ein einzelnes „s“ in der nächsten Zeile */
const soft = s => s.replace(/\p{L}{14,}/gu, w => w.replace(/(\p{L}{4,}?)(?=(?:krankenhaus|klinik|zentrum|wache|heim|station|stift|schule|feuerwehr|pflege)\p{L}*$)/giu, '$1\u00ad'));

async function editNote(p) {
  if (vault.status !== 'open' && !await askUnlock()) return;
  const body = document.createElement('label'); body.className = 'feld notiz-feld';
  render(body, html`<span>Zum Beispiel Tor-Code oder Halteplatz</span><textarea rows="5" maxlength="4000"></textarea><small>Bleibt verschlüsselt auf diesem Gerät.</small>`);
  const box = $('textarea', body); box.value = vault.data.notes[p.id] || '';
  const ok = await modal({ title: 'Notiz', body, actions: [{ label: 'Abbrechen', value: null, kind: 'linie' }, { label: 'Speichern', kind: 'stark', value: async () => {
    const t = box.value.trim();
    if (!await vault.change(d => { if (t) d.notes[p.id] = t; else delete d.notes[p.id]; })) throw new Error(FAIL);
    return true;
  } }] });
  if (ok) toast('Notiz gespeichert');
}
/** Beim Sperren darf der Text auch nicht im offenen Dialog stehen bleiben */
const closeNote = () => document.querySelectorAll('.notiz-feld').forEach(n => { const d = n.closest('dialog'); $('textarea', n).value = ''; d?.dispatchEvent(new Event('cancel', { cancelable: true })); });

view('detail', {
  title: 'Ziel', snap: 'half', peek: '.d-zeit',
  async mount(el, { id, q = '' }, ctx) {
    const isOwn = /^u/.test(id);
    render(el, html`<div class="d-zeit"></div><div class="d-zufahrt"></div><div class="d-hinweise" aria-live="polite"></div><div class="d-tel"></div><section class="d-steckbrief"></section><div class="d-eingaenge"></div><div class="d-plan"></div>
      <section class="d-check" hidden><div class="abschnitt"><h2>Baustellen auf der Strecke</h2></div><div class="pruefung"></div></section><section class="d-notiz"></section><section class="d-mehr"></section>`);
    const part = n => $('.d-' + n, el), wait = html`<span class="skelett" style="width:45%;height:56px"></span><span class="sr">Fahrzeit wird berechnet</span>`;
    render(part('zeit'), wait);
    await catalog.load();
    if (vault.status === 'init' && isOwn) await vault.open();
    const K = await catalog.plan(id);
    if (ctx.signal.aborted) return;
    // route: undefined = wird berechnet, null = geht nicht
    let p, target, route, plan = null, routed = null, seq = 0, closures = [], atGoal = [], checking = false, retried = false;

    // ---------- Kopf: Fahrzeit, Zufahrt ----------
    function time() {
      const o = origin(), box = part('zeit');
      if (!o) {
        render(box, html`<p class="d-ohne">${state.gps === 'denied' ? 'Standort ist gesperrt. Navigieren geht trotzdem.' : state.gps === 'off' ? 'Kein Standort auf diesem Gerät. Navigieren geht trotzdem.' : 'Standort wird gesucht …'}</p>`);
        return;
      }
      const t = route || (route === undefined && state.times?.get(p.id)), note = posNote(), from = state.ref ? html`<span>ab ${state.ref.name || 'Startpunkt'}</span>` : note && html`<span>${note}</span>`;
      if (t) {
        const [n, unit] = fmtMin(t.min);
        render(box, html`<span class="zeit xl"><i>ca.</i><b>${n}</b><i>${unit}</i></span><div class="d-strecke"><b>${fmtKm(t.km)}</b>${from}${route?.refs.length > 0 && html`<div class="schilder">${signs(route.refs).map(schild)}</div>`}</div>`);
      } else if (route === undefined) render(box, wait);
      else render(box, html`<span class="zeit xl"><b>${fmtKm(dist(o, target))}</b></span><div class="d-strecke"><b>Luftlinie, Richtung ${bearing(o, target)}</b>${from}<span>Fahrzeit nicht berechenbar</span></div>`);
    }
    function access() {
      const t = target, clinic = KLINIK.includes(p.cat), lines = [];
      if (t.mine) lines.push('Zu deiner Markierung', 'Von dir im Klinikplan gesetzt');
      // Zuerst: Der Klinikplan kennt manchmal noch den Eingang einer geschlossenen Notaufnahme
      else if (clinic && p.er === false) lines.push('Keine allgemeine Notaufnahme verzeichnet', t.street ? 'Zufahrt ' + via(t) : 'Navigation führt zum Klinikgelände.');
      else if (t.street) { if (K?.routes.length > 1) lines.push(t.label); lines.push('Zufahrt ' + via(t)); }
      else if (clinic) lines.push('Zufahrt unbekannt', p.cat === 'zna' || t.label === 'Notaufnahme' ? 'Navigation führt zur Notaufnahme, wie sie auf der Karte steht.' : 'Navigation führt zum Klinikgelände.');
      if (p.addr || p.town) lines.push(p.addr || p.town);
      if (isBase()) lines.unshift('Deine Wache');
      if (!clinic) lines.push(p.own ? [...new Set([CATS.own.n, p.sub])].filter(Boolean).join(', ') : CATS[p.cat]?.n);
      render(part('zufahrt'), html`${lines.map((t, i) => html`<p class="${i ? 'd-neben' : 'd-haupt'}">${t}</p>`)}`);
    }
    function hints() {
      const out = [], s = state.settings, limits = route?.limits || [], bad = limits.find(l => l.bad), near = limits.filter(l => !l.bad);
      const add = (sign, head, text, red) => out.push(html`<div class="banner${red ? ' sperrung' : ''}">${ico(sign)}<div><b>${head}</b><p>${text}</p></div></div>`);
      // „Eine Fahrtrichtung“ kann die eigene sein: nennen, aber nicht als Vollsperrung ausgeben
      for (const w of closures.slice(0, 2)) add('closed', (w.blocked ? 'Gesperrt: ' : 'Eine Richtung gesperrt: ') + w.title, [w.text, w.zeitraum].filter(Boolean).join(' · '), w.blocked);
      if (closures.length > 2) add('closed', closures.length === 3 ? '1 weitere Sperrung' : `${closures.length - 2} weitere Sperrungen`, closures.slice(2, 6).map(w => w.title).join(' · ') + (closures.length > 6 ? ' …' : ''), closures.slice(2).some(w => w.blocked));
      for (const w of atGoal.slice(0, 2)) add('closed', 'Sperrung direkt am Ziel: ' + w.title, ['Die Zufahrt kann betroffen sein, vor Ort klären.', w.text, w.zeitraum].filter(Boolean).join(' · '), true);
      // Umfahrene Vollsperrungen: ruhig sagen, was die Route meidet und was das kostet. Rot bleibt für Sperrungen, durch die sie führen muss.
      const around = route?.around || [];
      if (around.length) {
        const name = w => w.str || w.ort || 'Straße ohne Namen', until = w => w.bis ? `bis ${day(w.bis.slice(0, 10))}` : '';
        const more = route.extraMin >= 0.5 ? `ca. ${Math.round(route.extraMin)} min länger` : 'kaum länger';
        if (around.length === 1) add('route', `Umfährt die Sperrung ${name(around[0])}`, [[around[0].str && around[0].ort, until(around[0])].filter(Boolean).join(', '), more].filter(Boolean).join(' · ') + `. ${state.settings.navApp === 'apple' ? 'Apple Karten' : 'Google Maps'} kann anders fahren: Vergleiche mit der Route hier auf der Karte.`);
        else add('route', `Umfährt ${around.length} Sperrungen`, [...around.slice(0, 3).map(w => name(w) + (until(w) && ` (${until(w)})`)), around.length > 3 && `${around.length - 3} weitere`, 'zusammen ' + more].filter(Boolean).join(' · ') + `. ${state.settings.navApp === 'apple' ? 'Apple Karten' : 'Google Maps'} kann anders fahren: Vergleiche mit der Route hier auf der Karte.`);
      }
      if (bad) {
        const high = bad.h && s.vh + .05 >= bad.h;
        add(high ? 'height' : 'width', 'Fahrzeug passt nicht durch', `${limitText(bad)}${bad.name && ' (' + bad.name + ')'}. Dein Fahrzeug ist ${high ? fmtM(s.vh) + ' hoch' : fmtM(s.vw) + ' breit'}. Eine andere Route wurde nicht gefunden.`, true);
      } else if (route?.avoided) add('route', 'Umfahrung wegen Engstelle', 'Der kürzere Weg ist zu niedrig oder zu schmal für dein Fahrzeug. Google Maps kennt deine Maße nicht: Vergleiche mit der Route hier auf der Karte.');
      if (near.length) add(near[0].h ? 'height' : 'width', 'Es wird knapp', near.slice(0, 3).map(l => limitText(l) + (l.name ? ' (' + l.name + ')' : '')).join(' · ') + (near.length > 3 ? ` und ${near.length - 3} weitere` : ''));
      if (K?.doubt && !target.mine) add('warning', 'Zufahrt unsicher', 'Vor Ort prüfen. Kennst du die richtige Stelle, markier sie im Klinikplan.');
      render(part('hinweise'), out);
    }

    // ---------- Anrufen, Steckbrief ----------
    const isBase = () => !!p && vault.data.base === p.id;
    function phones(tel = []) {
      const first = TEL_FOR[state.need], list = [...tel].sort((a, b) => (b.art === first) - (a.art === first));
      render(part('tel'), list.map(t => html`<a class="btn linie" href="tel:${t.nr.replace(/[^+\d]/g, '')}">${ico('phone')}<span>${t.label} anrufen</span><span class="d-nr">${t.nr.replace(/^\+49\s*/, '0')}</span></a>`));
    }
    /** Was das Haus kann. Zuerst der gewählte Bedarf; nur belegte Angaben, Lücken heißen Lücken. */
    function brief() {
      const box = part('steckbrief');
      if (!KLINIK.includes(p.cat)) { phones(); render(box, ''); return; }
      const f = catalog.profile(p.id); phones(f?.tel);
      const row = (name, sub) => html`<li><b>${name}</b>${sub && html`<small>${sub}</small>`}</li>`;
      const er = row(p.er ? 'Notaufnahme' : p.er === false ? 'Keine allgemeine Notaufnahme' : 'Notaufnahme nicht belegt', f?.stufe && `${f.stufeLabel} (Stufe ${f.stufe})`);
      const head = html`<div class="abschnitt"><h2>Ausstattung</h2></div>`;
      if (!f) {
        // Ein Eingang auf dem Gelände hat keinen eigenen Steckbrief, das Haus dahinter schon
        const house = p.cat === 'zna' && catalog.points.filter(k => k.cat === 'kh' && dist(k, p) <= .3 && catalog.profile(k.id)).sort((a, b) => dist(a, p) - dist(b, p))[0];
        render(box, house ? html`${head}<ul class="zeilen randlos"><li><button type="button" class="zeile" data-haus="${house.id}"><span class="marke">${ico('kh')}</span><span class="txt"><b>${house.name}</b><small>Zeigt, was das Haus kann</small></span></button></li></ul>`
          : html`${head}${p.cat === 'kh' && html`<ul class="d-kann">${er}</ul>`}<p>Keine Angaben zur Ausstattung</p><p class="fein">Die Zuweisung macht die Leitstelle.</p>`);
        return;
      }
      const need = state.need !== 'zna' && catalog.NEEDS.find(n => n.key === state.need);
      const hit = need && (f.caps.find(c => c.key === need.key) || f.fach.find(c => c.key === need.key) || f.caps.find(c => c.key === CAP_OF[need.key])), ok = need && catalog.suits(p, need.key), extra = need && CAP_OF[need.key];
      const [sign, name, sub] = !need ? [] : ok ? ['check', extra ? need.chip : hit.label, [extra ? hit.label : hit.detail, `passt zu „${need.chip}“`].filter(Boolean).join(' · ').replace(/^p/, 'P')]
        : hit && !extra ? ['warning', hit.label, `${need.chip}: nur eingeschränkt, ${hit.detail || 'Einzelheiten nicht belegt'}`]
        : ['closed', `${need.chip}: in den Quellen nicht belegt`, `${hit ? `Vorhanden: ${hit.label}. ` : ''}Frag vor der Anfahrt die Leitstelle.`];
      const caps = f.caps.filter(c => c !== hit || extra), fach = f.fach.filter(c => c !== hit);
      // Je Quelle einmal, dahinter, was sie belegt
      const src = new Map(), cite = (list, what) => { for (const q of list) { const k = q.url || q.titel; if (!src.has(k)) src.set(k, { ...q, what: [] }); src.get(k).what.push(what); } };
      cite(f.erSrc, 'Notaufnahme'); for (const c of f.caps) cite(c.src, c.label); cite(f.fachSrc || [], 'Fachabteilungen');
      const link = q => html`<b>${q.titel}</b><small>Belegt: ${q.what.join(', ')}</small>`;
      render(box, html`${head}
        ${need && html`<div class="banner d-bedarf${ok ? ' ok' : ''}">${ico(sign)}<div><b>${name}</b><p>${sub}</p></div></div>`}
        <ul class="d-kann">${er}${caps.map(c => row(c.label, c.detail))}</ul>
        ${fach.length > 0 && html`<p class="d-fach"><b>Weitere Fachabteilungen:</b> ${fach.map(c => c.label).join(', ')}</p>`}
        ${f.anm && html`<p class="d-fach">${f.anm}</p>`}
        <p class="fein">Übersicht ohne Gewähr${f.stand ? ', Stand ' + day(f.stand) : ''}. Die Zuweisung macht die Leitstelle.</p>
        ${src.size > 0 && html`<details class="d-quellen"><summary>Quellen (${src.size})</summary><ul>${[...src.values()].map(q => html`<li>${/^https?:/.test(q.url) ? html`<a href="${q.url}" target="_blank" rel="noopener noreferrer" aria-label="Quelle öffnen: ${q.titel}">${link(q)}</a>` : html`<div>${link(q)}</div>`}</li>`)}</ul></details>`}`);
    }

    // ---------- Route ----------
    async function drive(fit) {
      const my = ++seq, o = origin();
      if (!o) { route = undefined; routed = null; app.map.showRoute(null); app.map.fly({ lat: target.lat, lon: target.lon, zoom: 14 }); time(); hints(); return; }
      routed = { lat: o.lat, lon: o.lon };
      const { vh, vw } = state.settings;
      const r = await router.route(o, { lat: target.lat, lon: target.lon, cat: p.cat, outside: p.outside }, { vh, vw });
      if (my !== seq || ctx.signal.aborted) return;
      route = r; closures = []; atGoal = [];
      if (r) app.map.showRoute(r.coords, { limits: r.limits, fit });
      else { app.map.showRoute(null); if (fit) app.map.fit([[o.lat, o.lon], [target.lat, target.lon]]); }
      time(); hints();
      if (!r) return;
      const { items } = await land.load();   // eigene Kopie der amtlichen Sperrungen, geht auch offline
      if (my !== seq || ctx.signal.aborted) return;
      // Ohne Vollsperrungen, die die Route umfährt oder die nur dicht daneben liegen (r.clear): Rot heißt, sie führt hindurch
      closures = land.onRoute(items.filter(w => !(w.art === 'D' && r.clear?.includes(w.id))), r.coords).filter(w => w.blocked || 'FG'.includes(w.art)).sort((a, b) => b.blocked - a.blocked);
      // Sperrung direkt am Ziel: Die Route endet davor, onRoute() meldet sie nicht
      atGoal = land.atPoint(items, target).filter(w => !closures.some(c => c.id === w.id)); if (closures.length || atGoal.length) hints();
    }
    ctx.on(['pos', 'ref'], c => {
      if (!p) return;
      const o = origin();
      if (c.has('ref') || !routed || !o || dist(o, routed) > .25) drive(!routed || c.has('ref')); else if (route === null) time();
    });
    // Start und Ziel müssen dieselbe Zahl zeigen: Weicht die Liste ab, die Route vom selben Standort nachrechnen
    ctx.on(['times', 'gps'], c => {
      if (!p) return;
      const t = state.times?.get(p.id);
      if (!route) time(); else if (c.has('times') && t && !q && Math.round(t.min) !== Math.round(route.min)) drive(false);
    });
    let said = posNote(); ctx.on(['pos', 'stale', 'gps'], () => { const n = posNote(); if (p && n !== said) { said = n; time(); } });
    let size = state.settings.vh + '/' + state.settings.vw;
    ctx.on('settings', () => { const now = state.settings.vh + '/' + state.settings.vw; if (p && now !== size) { size = now; drive(false); } });

    // ---------- Eingänge, Plan, Notiz, Mehr ----------
    const doors = () => K ? stops(K, target.mine ? target : null, target) : [];
    function entrances() {
      const more = doors().slice(1).filter(x => x.kind === 'route');
      render(part('eingaenge'), more.length ? html`<div class="abschnitt"><h2>Weitere Eingänge</h2></div><ul class="zeilen randlos">${more.map(x => html`<li><button type="button" class="zeile" data-tor="${x.lat},${x.lon}" aria-label="Navigieren: ${x.label}"><span class="marke">${ico('zna')}</span><span class="txt"><b>${x.label}</b><small>${x.sub}</small></span><span class="d-los">${ico('navigate')}</span></button></li>`)}</ul>` : '');
    }
    function planBox() {
      plan?.destroy(); plan = null;
      if (!K) return;
      const list = doors(), none = !list.length || list[0].kind === 'gate';
      render(part('plan'), html`<div class="abschnitt"><h2>Klinikplan</h2></div>
        <div class="d-bild"><div class="d-vorschau"></div><button type="button" data-a="plan" aria-label="Klinikplan groß ansehen"><span class="d-gross">${ico('expand')}Groß ansehen</span></button></div>
        ${list[0]?.route && html`<p class="d-legende"><span></span>Fahrweg${K.routes.length > 1 ? ' zum ersten Eingang' : ''} laut OpenStreetMap</p>`}
        ${(K.text || []).filter(t => K.routes.length < 2 || !K.routes.some(r => t.startsWith(r.zna + ':'))).map(t => html`<p class="d-text">${t}</p>`)}
        <p class="fein">Luftbild © GeoSN, dl-de/by-2-0. Einbahnstraßen und Schranken auf dem Gelände sind nicht berücksichtigt.</p>`);
      plan = createPlan($('.d-vorschau', el), K, { stops: list, sel: none ? -1 : 0, pad: { top: 40, bottom: 0 } });
    }
    function note() {
      const t = vault.data.notes[p.id] || (p.own ? p.info : ''), shut = vault.status === 'locked';
      render(part('notiz'), html`<div class="abschnitt"><h2>Notiz</h2>${t && html`<button type="button" class="btn icon" data-a="note" aria-label="Notiz bearbeiten">${ico('edit')}</button>`}</div>
        ${t ? html`<p class="d-notiztext">${t}</p>` : html`<button type="button" class="btn linie breit" data-a="note">${ico(shut ? 'lock' : 'note')}${shut ? 'Notizen entsperren' : 'Notiz hinzufügen'}</button>`}`);
    }
    function more() {
      const google = state.settings.navApp !== 'apple', line = (a, sign, name, sub) => html`<li><button type="button" class="zeile" data-a="${a}"><span class="marke">${ico(sign)}</span><span class="txt"><b>${name}</b>${sub && html`<small>${sub}</small>`}</span></button></li>`;
      render(part('mehr'), html`<div class="abschnitt"><h2>Mehr</h2></div><ul class="zeilen randlos">
        ${line('other', google ? 'apple-maps-neutral' : 'navigate', google ? 'Mit Apple Karten navigieren' : 'Mit Google Maps navigieren')}
        ${!p.own && target.label !== p.name && dist(target, p) > .03 && line('site', 'kh', 'Zum Klinikgelände', 'Statt zur Notaufnahme')}
        ${(p.cat === 'rw' || p.own) && line('base', 'base', isBase() ? 'Nicht mehr meine Wache' : 'Als meine Wache festlegen', isBase() ? '' : catalog.get(vault.data.base) ? `Ersetzt ${catalog.get(vault.data.base).name}` : 'Steht dann mit Fahrzeit auf dem Start')}
        ${line('ref', 'route', 'Von hier starten', 'Fahrzeiten und Routen ab diesem Ort')}
        ${line('copy', 'copy', 'Koordinaten kopieren', `${target.lat.toFixed(5)}, ${target.lon.toFixed(5)}`)}
        ${line('share', 'share', 'Teilen', p.own ? 'Gibt Name und genaue Lage weiter' : '')}
        ${p.own && line('edit', 'edit', 'Bearbeiten', 'Name, Lage, Kategorie oder löschen')}</ul>
        ${!p.own && html`<p class="fein">Daten © OpenStreetMap-Mitwirkende${catalog.date ? ', Stand ' + day(catalog.date) : ''}. Zufahrt vor Ort prüfen.</p>`}`);
    }
    function star() {
      const on = vault.data.favs.includes(p.id);
      render(ctx.actions, html`<button type="button" class="btn icon" data-a="fav" aria-pressed="${String(on)}" aria-label="Favorit">${ico(on ? 'star-fill' : 'star')}</button>`);
    }

    /** Alles zeichnen; Plan und Route nur, wenn sich das Navigationsziel geändert hat */
    function all() {
      const old = target; p = catalog.get(id);
      // Direkt über die Adresse geöffnet, bevor die Ziele geladen sind: einmal nachfassen statt „nicht gefunden“
      if (!p) { if (!retried) { retried = true; catalog.load().then(() => { if (!ctx.signal.aborted && catalog.get(id)) all(); }, () => {}); } return gone(); }
      target = catalog.target(id, q);
      ctx.setTitle(soft(p.name), p.own); star(); access(); brief(); entrances(); note(); more(); part('check').hidden = false;
      if (!old || old.lat !== target.lat || old.lon !== target.lon || !old.mine !== !target.mine) {
        render(ctx.foot, html`<button type="button" class="wegweiser" data-a="nav">${ico('navigate')}<span>Navigieren</span></button>`);
        planBox(); app.map.select(p); route = undefined; closures = []; atGoal = []; time(); hints(); drive(true);
      }
      if (checking) return;
      checking = true; check.prepare(p); mountCheck($('.pruefung', el), p, ctx);
      // Ohne API-Key kostet die amtliche Prüfung nichts, also gleich mitmachen
      const free = () => { if (state.settings.autoCheck && origin() && state.online && vault.status !== 'init' && !vault.data.apiKey && !check.get(p)) check.run(p); };
      free(); if (!origin()) { const off = ctx.on('pos', () => { off(); if (p) free(); }); }
    }
    /** Eigener Ort gesperrt oder gelöscht: nichts davon stehen lassen */
    function gone() {
      const shut = isOwn && vault.status !== 'open';
      seq++; target = undefined; plan?.destroy(); plan = null;
      app.map.showRoute(null); app.map.select(null);
      ctx.setTitle(shut ? 'Eigener Ort' : 'Ziel nicht gefunden'); render(ctx.actions, ''); render(ctx.foot, '');
      for (const n of ['zufahrt', 'hinweise', 'tel', 'steckbrief', 'eingaenge', 'plan', 'notiz', 'mehr']) render(part(n), '');
      part('check').hidden = true;
      render(part('zeit'), html`<div class="banner">${ico(shut ? 'lock' : 'info')}<div><b>${shut ? 'Deine Orte sind gesperrt' : 'Dieses Ziel gibt es nicht mehr'}</b><p>${shut ? 'Entsperr sie, um dieses Ziel zu sehen.' : 'Such es über den Start noch einmal.'}</p><button type="button" class="btn linie" data-a="${shut ? 'unlock' : 'home'}">${shut ? 'Entsperren' : 'Zum Start'}</button></div></div>`);
    }

    const drives = (to, nav = state.settings.navApp) => { navigate(nav, to); autoCheck(p); };
    const acts = {
      nav: () => drives(target),
      other: () => drives(target, state.settings.navApp === 'apple' ? 'google' : 'apple'),
      site: () => drives(p),
      plan: () => go('plan', q ? { id, q } : { id }),
      note: () => editNote(p),
      edit: () => go('place', { id: p.id }),
      home: () => go('home'),
      unlock: () => askUnlock(),
      copy: () => copy(`${target.lat.toFixed(5)}, ${target.lon.toFixed(5)}`, 'Koordinaten kopiert'),
      ref: () => { set({ ref: { lat: target.lat, lon: target.lon, name: p.name, own: p.own } }); go('home'); },
      fav: async () => {
        if (vault.status !== 'open' && !await askUnlock()) return;
        const had = vault.data.favs.includes(id);
        toast(await vault.toggleFav(id) ? (had ? 'Kein Favorit mehr' : 'Als Favorit gespeichert') : FAIL);
      },
      base: async () => {
        const off = isBase(), key = p.id;   // Absicht vor dem Entsperren merken, danach kann die Zeile anders heißen
        if (vault.status !== 'open' && !await askUnlock()) return;
        const ok = await vault.change(d => { if (!off) d.base = key; else if (d.base === key) d.base = ''; });
        toast(ok ? (off ? 'Nicht mehr deine Wache' : 'Als deine Wache gespeichert') : FAIL);
      },
      share: async () => {
        const url = `https://www.google.com/maps/search/?api=1&query=${target.lat.toFixed(6)},${target.lon.toFixed(6)}`, text = p.name + (target.label !== p.name ? ', ' + target.label : '');
        if (!navigator.share) return copy(text + '\n' + url, 'Link kopiert');
        try { await navigator.share({ title: p.name, text, url }); } catch { /* abgebrochen */ }
      },
    };
    for (const x of [el, ctx.foot, ctx.actions]) delegate(x, 'click', '[data-a]', (e, b) => acts[b.dataset.a]());
    delegate(el, 'click', '[data-haus]', (e, b) => go('detail', { id: b.dataset.haus }));
    ctx.on('need', () => { if (p) brief(); });
    delegate(el, 'click', '[data-tor]', (e, b) => { const [lat, lon] = b.dataset.tor.split(',').map(Number); drives({ lat, lon }); });

    // Ohne ctx.on(): Beim Sperren verschwinden private Daten sofort, nicht erst nach der Berührung
    const off = on('vault', () => { if (vault.status !== 'open') closeNote(); all(); });
    all();
    return () => { off(); seq++; plan?.destroy(); app.map.showRoute(null); app.map.select(null); };
  },
});
