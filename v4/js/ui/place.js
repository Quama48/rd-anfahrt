// Ort anlegen und bearbeiten. Die Karte bleibt sichtbar: man schiebt sie unter der Nadel, bis sie richtig steht.
import { view, go, sheet, app, confirm } from './shell.js';
import { $, $$, html, render, raw, toast } from '../core/dom.js';
import { state } from '../core/state.js';
import { parseCoords } from '../core/geo.js';
import { CATS } from '../data/cats.js';
import { catalog } from '../data/catalog.js';
import { vault, newId } from '../data/vault.js';
import { icon } from './icons.js';
import { askUnlock, vaultError, brokenText } from './settings.js';

const fmt = p => p.lat.toFixed(5) + ', ' + p.lon.toFixed(5);
const SHORT = /(maps\.app\.goo\.gl|goo\.gl\/|maps\.apple\/p\/|g\.co\/)/i;

view('place', {
  title: 'Neuer Ort',
  snap: 'half',
  mount(el, params, ctx) {
    let own = null, pos = null, source = 'map', shown = null;
    const id = params.id;

    // Nadel über der sichtbaren Kartenfläche (dieselbe Mitte, die die Karte bei „move“ meldet)
    const pin = document.createElement('div');
    pin.className = 'place-pin'; pin.setAttribute('aria-hidden', 'true');
    pin.innerHTML = '<svg viewBox="0 0 40 52" width="40" height="52"><path d="M20 50C20 50 37 31 37 19A17 17 0 0 0 3 19C3 31 20 50 20 50Z" fill="var(--gelb)" stroke="var(--auf-gelb)" stroke-width="2.5"/><circle cx="20" cy="19" r="6" fill="var(--auf-gelb)"/></svg>';
    document.getElementById('sheet').before(pin);
    const placePin = () => {
      const sh = document.getElementById('sheet'), h = document.getElementById('map').clientHeight;
      const left = sheet.wide ? sh.offsetWidth : 0, bottom = sheet.wide ? 0 : Math.min(sheet.visible, h * .62);
      pin.style.left = (left + innerWidth) / 2 + 'px'; pin.style.top = (sh.offsetTop + h - bottom) / 2 + 'px';
      pin.hidden = !app.map.available || (!sheet.wide && sheet.pos === 'full') || !pos || vault.status !== 'open';
    };

    const showPos = () => {
      const out = $('.place-pos', el); if (out) out.textContent = pos ? fmt(pos) : 'Noch keine Lage. Karte verschieben oder Standort wählen.';
    };
    const move = (p, fly = true) => {
      pos = { lat: p.lat, lon: p.lon };
      if (fly) app.map.fly({ ...pos, zoom: 16 });
      showPos(); placePin();
    };

    const form = () => {
      own = id ? vault.data.own.find(o => o.id === id) : null;
      const note = own ? vault.data.notes[own.id] || '' : '';
      render(el, html`
        <div class="segment place-src">${[['map', 'Karte'], ['gps', 'Standort'], ['link', 'Link']].map(([v, l]) =>
          html`<button type="button" data-src="${v}" aria-pressed="${String(v === source)}">${l}</button>`)}</div>
        <p class="place-pos" role="status"></p>
        <div class="place-link" hidden>
          <label class="feld"><span>Koordinaten oder Karten-Link</span><input name="coords" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="51.05041, 13.73726"><small></small></label>
        </div>
        <label class="feld"><span>Name</span><input name="name" maxlength="80" autocomplete="off" value="${own?.name || params.name || ''}"><small></small></label>
        <label class="feld"><span>Art</span><select name="cat">${Object.entries(CATS).map(([k, c]) => html`<option value="${k}" ${k === (own?.cat || 'own') ? raw('selected') : ''}>${c.n}</option>`)}</select></label>
        <label class="feld"><span>Adresse</span><input name="addr" maxlength="120" autocomplete="off" value="${own?.addr || ''}"></label>
        <label class="feld"><span>Notiz</span><textarea name="note" maxlength="4000" rows="3" placeholder="Zufahrt, Tor, Schlüssel …">${note}</textarea></label>
        ${own ? html`<button type="button" class="btn rot breit" data-del>${icon('trash')}Ort löschen</button>` : ''}`);
      render(ctx.foot, html`<button type="button" class="btn stark breit" data-save>Ort speichern</button>`);
      showPos();
    };

    const locked = () => {
      const broken = vault.status === 'broken';
      render(el, html`<div class="banner">${icon(broken ? 'warning' : 'lock')}<div><b>${broken ? 'Speichern nicht möglich' : 'Gesperrt'}</b>
        <p>${broken ? brokenText() : 'Eigene Orte liegen verschlüsselt. Entsperre, um weiterzumachen.'}</p>
        <button type="button" class="btn stark" ${broken ? raw('data-settings') : raw('data-unlock')}>${broken ? 'Zu den Einstellungen' : 'Entsperren'}</button></div></div>`);
      render(ctx.foot, html``);
    };

    // Ausgangslage: eigener Ort, übergebene Koordinaten, sonst Standort
    const initial = () => {
      const start = own || (Number.isFinite(params.lat) ? params : params.coords ? parseCoords(params.coords) : null) || state.pos;
      if (start) move(start);
    };
    // Nur beim Wechsel offen/zu neu zeichnen: eigenes Speichern darf Eingaben nicht zurücksetzen.
    const sync = () => {
      const now = vault.status === 'open' ? 'open' : vault.status === 'init' ? 'init' : 'closed';
      if (now === shown) return;
      shown = now;
      ctx.setTitle(id ? 'Ort bearbeiten' : 'Neuer Ort');
      if (now === 'open') { form(); initial(); } else if (now === 'closed') locked(); else render(el, html`<span class="skelett"></span>`);
      placePin();
    };

    sync();
    if (vault.status === 'init') vault.open();
    ctx.on(['vault'], sync);

    const offMove = app.map.on('move', m => { if (m.user && source !== 'link' && shown === 'open') { if (source === 'gps') setSource('map'); move(m, false); } });
    const offLong = app.map.on('longpress', p => { if (shown === 'open') { setSource('map'); move(p); } });
    ctx.on(['sheet', 'view'], placePin);
    const ro = new ResizeObserver(placePin); ro.observe(document.getElementById('map'));
    const later = setTimeout(placePin, 320);   // nach der Sheet-Bewegung

    function setSource(v) {
      source = v;
      $$('[data-src]', el).forEach(b => b.setAttribute('aria-pressed', b.dataset.src === v));
      const link = $('.place-link', el); if (link) link.hidden = v !== 'link';
    }

    el.addEventListener('click', e => {
      const src = e.target.closest('[data-src]')?.dataset.src;
      if (src) {
        setSource(src);
        if (src === 'gps') {
          app.startGps();
          if (state.pos) { move(state.pos); if (state.pos.acc > 40) toast(`Standort ungenau (±${Math.round(state.pos.acc)} m). Karte nachschieben.`, 4000); }
          else toast(state.gps === 'denied' ? 'Standort ist gesperrt. Erlaube ihn in den Einstellungen deines Geräts.' : 'Standort wird gesucht. Tippe gleich noch einmal.', 4000);
        }
        if (src === 'link') { sheet.snap('full'); $('[name=coords]', el).focus(); }
        return;
      }
      if (e.target.closest('[data-unlock]')) askUnlock();
      else if (e.target.closest('[data-settings]')) go('settings');
      else if (e.target.closest('[data-del]')) remove();
    });

    el.addEventListener('input', e => {
      const t = e.target;
      if (t.name === 'name') mark(t, '');
      if (t.name !== 'coords') return;
      const v = t.value.trim(), c = parseCoords(v);
      if (c) { mark(t, ''); move(c); }
      else mark(t, !v ? '' : SHORT.test(v) ? 'Kurzlinks kann die App nicht lesen. Öffne den Link, kopiere dort die Koordinaten und füge sie hier ein.'
        : v.length > 8 ? 'Keine Koordinaten erkannt. Beispiel: 51.05041, 13.73726' : '');
    });

    function mark(input, message) {
      const f = input.closest('.feld');
      f.classList.toggle('fehler', !!message); input.setAttribute('aria-invalid', !!message);
      render($('small', f), message ? html`${icon('warning')}${message}` : html``);
    }

    async function save() {
      const nameIn = $('[name=name]', el), name = nameIn.value.trim();
      if (!name) { mark(nameIn, 'Gib dem Ort einen Namen.'); sheet.snap('full'); nameIn.focus(); return; }
      if (!pos) { toast('Erst die Lage wählen: Karte, Standort oder Link.', 4000); sheet.snap('half'); return; }
      const rec = { id: own?.id || newId(), name, cat: $('[name=cat]', el).value, lat: +pos.lat.toFixed(6), lon: +pos.lon.toFixed(6),
        addr: $('[name=addr]', el).value.trim(), town: catalog.areaLabel?.(pos.lat, pos.lon) || '' };
      const note = $('[name=note]', el).value.trim();
      const ok = await vault.change(d => {
        const i = d.own.findIndex(o => o.id === rec.id);
        if (i < 0) d.own.push(rec); else d.own[i] = rec;
        if (note) d.notes[rec.id] = note; else delete d.notes[rec.id];
      });
      if (!ok) { toast(vaultError(), 5000); return; }
      toast('Gespeichert.');
      if (ctx.active) go('detail', { id: rec.id }, { replace: true });
    }

    async function remove() {
      const gone = own.id;
      if (!await confirm({ title: 'Ort löschen?', body: `„${own.name}“ wird mit Notiz und Favorit entfernt.`, ok: 'Löschen', danger: true })) return;
      if (!await vault.change(d => { d.own = d.own.filter(o => o.id !== gone); })) { toast(vaultError(), 5000); return; }
      toast('Gelöscht.');
      if (ctx.active) go('home');
    }

    ctx.foot.addEventListener('click', e => { if (e.target.closest('[data-save]')) save(); });
    return () => { offMove(); offLong(); ro.disconnect(); clearTimeout(later); pin.remove(); };
  },
});
