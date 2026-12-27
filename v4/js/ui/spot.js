// Zwei Ansichten ohne eigenes Ziel im Katalog: „Punkt auf der Karte“ (Straßentreffer, Koordinaten, Link) und „Mein Standort“.
// Beides steht nur im Arbeitsspeicher; nach einem Neuladen ist der Punkt weg.
import { html, navigate, on as delegate, render, toast, $ } from '../core/dom.js';
import { dist, fmtCoords, fmtKm, fmtM } from '../core/geo.js';
import { origin, posNote, set, state } from '../core/state.js';
import { catalog } from '../data/catalog.js';
import { router } from '../route/router.js';
import * as land from '../check/land.js';
import { icon } from './icons.js';
import { limitText } from './check-view.js';
import { zeit } from './home.js';
import { app, go, view } from './shell.js';

/** Nächste Straße: {text, name, ref, m} oder null */
export async function near(p) {
  const r = await router.nearestRoad(p).catch(() => null), text = r && (r.name || r.ref);
  return text ? { ...r, text } : null;
}
const copy = (text, ok) => (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => toast(ok), () => toast('Kopieren hat nicht geklappt.'));
const schild = ref => html`<span class="schild" data-art="${/^[ABSK]/.exec(ref)?.[0] || 'S'}">${ref}</span>`;
const line = (a, sign, name, sub) => html`<li><button type="button" class="zeile" data-a="${a}"><span class="marke">${icon(sign)}</span><span class="txt"><b>${name}</b><small>${sub}</small></span></button></li>`;
const banner = (sign, title, text, action = '', red = false) => html`<div class="banner ${red ? 'sperrung' : ''}">${icon(sign)}<div><b>${title}</b><p>${text}</p>${action}</div></div>`;
const veh = () => ({ vh: state.settings.vh, vw: state.settings.vw });

view('spot', {
  title: 'Punkt auf der Karte', snap: 'half', peek: '.spot-zeit',
  async mount(el, { lat, lon, name }, ctx) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      render(el, banner('info', 'Diesen Punkt gibt es nicht mehr', 'Punkte merkt sich die App nicht. Such ihn über den Start noch einmal.', html`<button type="button" class="btn linie">Zum Start</button>`));
      $('button', el).onclick = () => go('home'); return;
    }
    const p = { lat, lon }; let route, from = null, seq = 0, place = '', title = name || '';
    render(el, html`<div class="spot-zeit"></div><p class="spot-ort"></p><div class="spot-hinweise" aria-live="polite"></div><ul class="zeilen randlos">
      ${line('ref', 'locate', 'Von hier aus suchen', 'Die nächsten Kliniken ab diesem Punkt')}${line('save', 'own', 'Als Ort speichern', 'Mit Name und Notiz, nur auf diesem Gerät')}
      ${line('copy', 'copy', 'Koordinaten kopieren', fmtCoords(lat, lon).dd)}</ul>`);
    render(ctx.foot, html`<button type="button" class="wegweiser" data-a="nav">${icon('navigate')}<span>Navigieren</span></button>`);

    const acts = {
      nav() { navigate(state.settings.navApp, p); },
      ref() { set({ ref: { ...p, name: [title, place].filter(Boolean).join(', ') || 'gewählter Punkt', own: false } }); app.map.fly({ ...p, zoom: 11 }); go('home'); },
      save() { go('place', name ? { ...p, name } : p); },
      copy() { copy(fmtCoords(lat, lon).dd, 'Koordinaten kopiert'); },
    };
    for (const x of [el, ctx.foot]) delegate(x, 'click', '[data-a]', (e, b) => acts[b.dataset.a]());

    function head() {
      const o = origin(), box = $('.spot-zeit', el);
      ctx.setTitle(title || place || 'Punkt auf der Karte', 'Punkt auf der Karte');
      render($('.spot-ort', el), html`${title && title !== place ? place : ''}`);
      const start = state.ref ? 'ab ' + (state.ref.name || 'Startpunkt') : posNote();
      render(box, !o ? html`<p>${state.gps === 'denied' ? 'Standort ist gesperrt. Navigieren geht trotzdem.' : state.gps === 'off' ? 'Kein Standort auf diesem Gerät. Navigieren geht trotzdem.' : 'Standort wird gesucht …'}</p>`
        : route === undefined ? html`<span class="skelett" style="width:45%;height:56px"></span><span class="sr">Fahrzeit wird berechnet</span>`
        : html`${zeit(route || { km: dist(o, p), min: null }, 'xl')}<div class="spot-strecke">${route && html`<b>${fmtKm(route.km)}</b>`}${start && html`<span>${start}</span>`}${route?.refs.length > 0 && html`<div class="schilder">${route.refs.slice(0, 6).map(schild)}</div>`}</div>`);
    }
    function hints(closed = []) {
      const bad = route?.limits.find(l => l.bad), out = closed.slice(0, 2).map(w => banner('closed', (w.goal ? 'Sperrung direkt am Ziel: ' : 'Gesperrt: ') + w.title, [w.goal && 'Die Zufahrt kann betroffen sein, vor Ort klären.', w.text, w.zeitraum].filter(Boolean).join(' · '), '', true));
      if (bad) out.push(banner('warning', 'Fahrzeug passt nicht durch', `${limitText(bad)}${bad.name ? ' (' + bad.name + ')' : ''}. Dein Fahrzeug: ${fmtM(state.settings.vh)} hoch, ${fmtM(state.settings.vw)} breit.`, '', true));
      // Umfahrene Vollsperrungen ruhig nennen, wie in der Zielansicht
      const around = (route?.around || []).filter(a => !closed.some(g => g.goal && g.id.startsWith('land-' + a.id)));   // steht schon rot da
      if (around.length) {
        const name = w => w.str || w.ort || 'Straße ohne Namen', until = w => w.bis ? 'bis ' + w.bis.slice(0, 10).split('-').reverse().join('.') : '';
        const more = route.extraMin >= 0.5 ? `ca. ${Math.round(route.extraMin)} min länger` : 'kaum länger';
        out.push(around.length === 1
          ? banner('route', `Umfährt die Sperrung ${name(around[0])}`, [[around[0].str && around[0].ort, until(around[0])].filter(Boolean).join(', '), more].filter(Boolean).join(' · ') + `. ${state.settings.navApp === 'apple' ? 'Apple Karten' : 'Google Maps'} kann anders fahren: Vergleiche mit der Route hier auf der Karte.`)
          : banner('route', `Umfährt ${around.length} Sperrungen`, [...around.slice(0, 3).map(name), around.length > 3 && `${around.length - 3} weitere`, 'zusammen ' + more].filter(Boolean).join(' · ') + `. ${state.settings.navApp === 'apple' ? 'Apple Karten' : 'Google Maps'} kann anders fahren: Vergleiche mit der Route hier auf der Karte.`));
      }
      if (bad) { /* steht schon oben */ } else if (route?.avoided) out.push(banner('route', 'Umfahrung wegen Engstelle', 'Google Maps kennt deine Maße nicht: Vergleiche mit der Route hier auf der Karte.'));
      render($('.spot-hinweise', el), out);
    }
    async function drive(fit) {
      const my = ++seq, o = origin();
      if (!o) { route = undefined; from = null; app.map.fly({ ...p, zoom: 15 }); head(); return; }
      from = { lat: o.lat, lon: o.lon };
      const r = await router.route(o, p, veh()); if (my !== seq || ctx.signal.aborted) return;
      route = r;
      if (r) app.map.showRoute(r.coords, { limits: r.limits, fit }); else { app.map.showRoute(null); if (fit) app.map.fit([[o.lat, o.lon], [lat, lon]]); }
      head(); hints(); if (!r) return;
      const { items } = await land.load().catch(() => ({ items: [] })); if (my !== seq || ctx.signal.aborted) return;
      // Sperrungen, die die Route sicher nicht durchfährt (umfahren, Gegenfahrbahn, Parallelstraße), zählen nicht
      const closed = land.onRoute(items.filter(w => !(w.art === 'D' && r.clear?.includes(w.id))), r.coords).filter(w => w.blocked);
      // Sperrung direkt am Ziel: Die Route endet davor, onRoute() meldet sie nicht
      const here = land.atPoint(items, p).filter(w => !closed.some(c => c.id === w.id)).map(w => ({ ...w, title: w.title, goal: true }));
      if (closed.length || here.length) hints([...here, ...closed]);
    }
    ctx.on(['pos', 'ref'], c => { const o = origin(); if (c.has('ref') || !from || !o || dist(o, from) > .25) drive(!from || c.has('ref')); });
    ctx.on(['gps', 'stale'], head);

    app.map.select({ id: 'punkt', cat: 'own', name: name || '', ...p }); head(); drive(true);
    catalog.load().then(() => { place = catalog.areaLabel(lat, lon); if (!ctx.signal.aborted) head(); }, () => {});
    if (!name) near(p).then(r => { if (r && !ctx.signal.aborted) { title = (r.m > 60 ? 'Nahe ' : '') + r.text; head(); } });
    return () => { seq++; app.map.showRoute(null); app.map.select(null); };
  },
});

const FORMS = [['dd', 'Dezimalgrad'], ['dmm', 'Grad und Minuten'], ['utm', 'UTM']];
view('here', {
  title: 'Mein Standort', snap: 'half', peek: '.hier-ort',
  mount(el, params, ctx) {
    let shown = null, road = null, last = '';
    const put = tpl => { const s = String(tpl); if (s !== last) { last = s; const a = document.activeElement?.dataset?.form; render(el, tpl); if (a) $(`[data-form="${a}"]`, el)?.focus({ preventScroll: true }); } };
    const draw = () => {
      if (!shown) {
        const none = { denied: ['Standort ist gesperrt', 'Erlaube ihn in den Einstellungen deines Geräts und lade die App neu.'], off: ['Kein Standort', 'Dieses Gerät kann seinen Standort nicht bestimmen.'] }[state.gps];
        put(html`<div class="hier-ort">${banner('locate', ...(none || ['Standort wird gesucht …', 'Im Freien oder am Fenster geht es schneller.']), state.gps === 'denied' ? html`<button type="button" class="btn linie" data-reload>Neu laden</button>` : '')}</div>`);
        return;
      }
      const c = fmtCoords(shown.lat, shown.lon), acc = Math.round(shown.acc), old = state.stale && posNote();
      const at = new Date(shown.t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      put(html`<div class="hier-ort"><p class="hier-strasse">${road ? html`${road.m > 60 ? 'Nahe ' : ''}${road.text}${road.ref && road.ref !== road.text ? html` ${schild(road.ref)}` : ''}` : catalog.areaLabel(shown.lat, shown.lon)}</p>${road && html`<p class="hier-stadt">${catalog.areaLabel(shown.lat, shown.lon)}</p>`}</div>
        <p class="hier-mess">${acc > 100 ? icon('warning') : ''}<span>${acc > 100 ? 'Nur ungefähr' : 'Genauigkeit'}: ±${acc > 1000 ? fmtKm(acc / 1000) : acc + ' m'}, gemessen um ${at} Uhr${old ? '. Neue Messung fehlt noch.' : ''}</span></p>
        <ul class="zeilen randlos">${FORMS.map(([k, n]) => html`<li><button type="button" class="zeile" data-form="${k}" aria-label="${`${n} kopieren: ${c[k]}`}"><span class="txt"><small>${n}</small><b class="hier-wert">${c[k]}</b></span>${icon('copy')}</button></li>`)}</ul>
        <p class="hier-fein">Straße und Koordinaten bleiben auf deinem Gerät. Weitergegeben wird nur, was du selbst kopierst oder durchsagst.</p>`);
    };
    // Beim Durchsagen dürfen die Zahlen nicht wackeln: erst neu schreiben, wenn man sich bewegt hat oder die Messung klar besser ist
    const update = (first = false) => {
      const p = state.pos;
      if (p && (!shown || dist(p, shown) * 1000 > Math.max(15, Math.min(p.acc / 2, 50)) || p.acc < shown.acc * .7)) {
        if (!shown || dist(p, shown) > .03) app.map.fly({ lat: p.lat, lon: p.lon, zoom: 16 });
        shown = p; near(p).then(r => { if (shown === p && !ctx.signal.aborted) { road = r; draw(); } });
        if (!first) return;                              // Straße und Zahlen wechseln gemeinsam
      }
      draw();
    };
    app.startGps(); update(true);
    catalog.load().then(() => { if (!ctx.signal.aborted) draw(); }, () => {});
    ctx.on(['pos', 'gps', 'stale'], () => update());
    delegate(el, 'click', '[data-form]', (e, b) => copy(fmtCoords(shown.lat, shown.lon)[b.dataset.form], FORMS.find(f => f[0] === b.dataset.form)[1] + ' kopiert'));
    delegate(el, 'click', '[data-reload]', () => location.reload());
  },
});
