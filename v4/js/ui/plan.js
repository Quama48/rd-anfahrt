// Klinikplan: Luftbild mit Fahrweg, Eingängen und Straßennamen. createPlan() zeichnet Vorschau und Vollbild, unten die Ansicht „plan“.
//
// Das Bild wird nur per CSS-Transform bewegt, das Overlay liegt unverzerrt darüber: Linien, Schilder und Schrift bleiben beim Zoomen gleich groß.
// Koordinaten: q = [0…1, 0…1] im Bild, p = Bildpunkte (iw × ih), Bildschirm = p * s + t.
import { $, html, raw, render, toast, navigate, on as delegate } from '../core/dom.js';
import { on, set, state } from '../core/state.js';
import { catalog } from '../data/catalog.js';
import { vault } from '../data/vault.js';
import { icon } from './icons.js';
import { back, confirm, view } from './shell.js';
import { askUnlock } from './settings.js';
import { autoCheck } from './check-view.js';

const ico = n => raw(icon(n));
const NS = 'http://www.w3.org/2000/svg';
const still = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const toLL = (K, q) => ({ lat: K.bbox[3] - q[1] * (K.bbox[3] - K.bbox[1]), lon: K.bbox[0] + q[0] * (K.bbox[2] - K.bbox[0]) });
export const toQ = (K, p) => [(p.lon - K.bbox[0]) / (K.bbox[2] - K.bbox[0]), (K.bbox[3] - p.lat) / (K.bbox[3] - K.bbox[1])];
const inside = q => q.every(v => v >= 0 && v <= 1);
/** Himmelsrichtung aus den Daten → „über Borstraße, Südseite“ */
export const via = r => r?.street ? 'über ' + r.street + (r.side ? ', ' + r.side + 'seite' : '') : '';

/**
 * Was man im Plan anwählen kann: eigene Markierung, Eingänge; ohne beides die Zufahrten zum Gelände.
 * @returns {{kind:'mine'|'route'|'gate', q:number[], lat:number, lon:number, label:string, sub:string, route?:object, no:string}[]}
 */
export function stops(K, mark, target) {
  const list = K.routes.map(r => ({ kind: 'route', q: r.pts.at(-1), lat: r.lat, lon: r.lon, label: r.zna, sub: via(r), route: r }));
  // Der gesuchte Eingang (Kindernotaufnahme) steht vorn
  const first = target ? list.findIndex(x => x.lat === target.lat && x.lon === target.lon) : -1;
  if (first > 0) list.unshift(...list.splice(first, 1));
  if (mark) list.unshift({ kind: 'mine', q: toQ(K, mark), lat: mark.lat, lon: mark.lon, label: 'Deine Markierung', sub: 'Von dir gesetzt' });
  if (!list.length) for (const g of K.gates) list.push({ kind: 'gate', q: g.p, ...toLL(K, g.p), label: g.street || 'Zufahrt', sub: 'Zufahrt zum Gelände' + (g.side ? ', ' + g.side + 'seite' : '') });
  list.forEach((x, i) => { x.no = String(i + 1); });
  return list;
}

/**
 * Plan in ein Element zeichnen.
 * @param {HTMLElement} el Rahmen mit fester Größe
 * @param {object} K Plan aus catalog.plan()
 * @param {{stops:object[], sel?:number, live?:boolean, pad?:{top:number,bottom:number}, onPick?:(i:number)=>void, onZoom?:(near:boolean)=>void}} o live = zoom- und schiebbar
 */
export function createPlan(el, K, { stops: list, sel = 0, live = false, pad = { top: 0, bottom: 0 }, onPick, onZoom }) {
  const W = K.iw, H = K.ih, perM = W / K.m_per_img;
  let s = 0, tx = 0, ty = 0, vw = 0, vh = 0, marking = false, frame = 0, anim = 0, dead = false;
  el.classList.add('plan');
  render(el, html`<img class="plan-bild" src="${K.img}" alt="" draggable="false" style="width:${W}px;height:${H}px">
    <svg class="plan-svg" aria-hidden="true"><g class="wege"></g><g class="namen"></g><g class="punkte"></g></svg>
    <div class="plan-hud" aria-hidden="true"><svg class="nord" viewBox="0 0 28 40"><path d="M14 2l9 23-9-5-9 5z"/><text x="14" y="38">N</text></svg><span class="mass"><i></i><b></b></span></div>`);
  const img = $('.plan-bild', el), paths = $('.wege', el), names = $('.namen', el), dots = $('.punkte', el), bar = $('.mass i', el), barText = $('.mass b', el);
  img.onerror = () => el.classList.add('ohne-bild');
  let items = [], labels = [];

  const pts = a => a.map(q => (q[0] * W).toFixed(1) + ',' + (q[1] * H).toFixed(1)).join(' ');
  const node = (parent, tpl, q) => {
    const g = document.createElementNS(NS, 'g'); g.innerHTML = String(tpl); parent.append(g);
    const it = { g, x: q[0] * W, y: q[1] * H }; items.push(it); return it;
  };
  function build() {
    items = []; labels = []; names.textContent = dots.textContent = '';
    const main = list[sel]?.route, line = (r, c) => html`<polyline class="${c}" points="${pts(r.pts)}"/>`;
    paths.innerHTML = String(html`${(K.outline || []).map(r => html`<polyline class="umriss" points="${pts(r)}"/>`)}
      ${K.routes.filter(r => r !== main).map(r => [line(r, 'weg kontur'), line(r, 'weg')])}
      ${main && [line(main, 'weg haupt kontur'), line(main, 'weg haupt')]}`);
    const streets = new Set(K.routes.map(r => r.street));
    for (const l of [...K.labels].sort((a, b) => streets.has(b.n) - streets.has(a.n)))
      labels.push(Object.assign(node(names, html`<text class="${streets.has(l.n) ? 'wichtig' : ''}">${l.n}</text>`, l.p), { name: l.n, a: l.a, rad: l.a * Math.PI / 180, len: l.n.length * 7.6 + 8, off: 0 }));
    // Ist der Name der Zufahrtsstraße selbst nicht im Bild, steht er an der Einfahrt
    for (const [n, q] of [...(main ? [[main.street, main.entry]] : []), ...K.gates.map(g => [g.street, g.p])]) if (n)
      labels.push(Object.assign(node(names, html`<text class="wichtig">${n}</text>`, q), { tag: n, len: n.length * 7.6 + 8, off: 0 }));
    if (list[0]?.kind !== 'gate') for (const g of K.gates) if (!K.routes.some(r => Math.hypot(r.entry[0] - g.p[0], r.entry[1] - g.p[1]) < .012)) node(dots, html`<circle r="6" class="tor"/>`, g.p).tor = true;
    for (const q of K.heli || []) node(dots, html`<circle r="13" class="heli"/><text class="heli-h" y="6">H</text>`, q).tor = true;
    // Wie Verkehrszeichen 265 / 264, so steht es auch vor Ort
    for (const l of K.limits || []) {
      const v = l.h || l.w; if (!v) continue;
      node(dots, html`<circle r="18" class="schild-rund"/><text class="schild-zahl" y="5">${v.toFixed(1).replace('.', ',')}</text><path class="schild-pfeil" d="${l.h ? 'M-4-14h8l-4 5zM-4 14h8l-4-5z' : 'M-15-4v8l4-4zM15-4v8l-4-4z'}"/>`, l.p);
    }
    if (main) node(dots, html`<circle r="8" class="einfahrt"/>`, main.entry).tor = true;
    list.forEach((x, i) => { if (i !== sel) stop(x, i); });
    if (list[sel]) stop(list[sel], sel);
    layout(); draw();
  }
  function stop(x, i) {
    const on = i === sel, r = on ? 17 : 14;
    // Rot nur für die Notaufnahme; Zufahrten zum Gelände sind keine
    const it = node(dots, html`<rect class="halt${x.kind === 'gate' ? ' tor' : i === 0 ? ' rot' : ''}${on ? ' an' : ''}" x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}" rx="6"/>
      ${list.length > 1 ? html`<text class="nr" y="6">${x.no}</text>` : html`<svg x="-11" y="-11" width="22" height="22" class="zeichen">${ico('zna')}</svg>`}`, x.q);
    it.stop = i;
  }

  // ---------- Zeichnen ----------
  function draw() {
    frame = 0; if (dead || !vw) return;
    img.style.transform = `translate3d(${tx}px,${ty}px,0) scale(${s})`;
    paths.setAttribute('transform', `matrix(${s} 0 0 ${s} ${tx} ${ty})`);
    for (const i of items) {
      const o = i.off || 0, x = i.x * s + tx + (i.dx ?? (o && Math.cos(i.rad) * o)), y = i.y * s + ty + (i.dy ?? (o && Math.sin(i.rad) * o));
      i.g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})` + (i.a ? ` rotate(${i.a})` : ''));
    }
    const m = [100, 50, 20, 10, 5].find(m => m * perM * s <= 110) || 5;
    bar.style.width = m * perM * s + 'px'; barText.textContent = m + ' m';
  }
  const paint = () => { frame ||= requestAnimationFrame(draw); };

  /** Straßennamen so verteilen, dass sie weder sich noch Eingänge verdecken. Erst wenn das Bild ruht. */
  function layout() {
    if (!vw) return;
    const taken = items.filter(i => i.stop != null).map(i => [i.x * s + tx, i.y * s + ty, 22]), shown = new Set();
    // Knopf oben rechts, Nordpfeil und Maßstab unten links
    for (let x = 0; x <= 150; x += 25) taken.push([vw - x, live ? pad.top + 36 : 28, 20], [x, vh - pad.bottom - (live ? 44 : 24), 18]);
    for (const i of items) if (i.tor) taken.push([i.x * s + tx, i.y * s + ty, 11]);
    const free = at => at.every(p => taken.every(t => Math.hypot(t[0] - p[0], t[1] - p[1]) > t[2] + p[2]));
    const visible = at => at.every(([x, y]) => x > 6 && x < vw - 6 && y > pad.top + 8 && y < vh - pad.bottom - 8);
    for (const l of labels) {
      const cx = l.x * s + tx, cy = l.y * s + ty, n = Math.max(2, Math.ceil(l.len / 14)), dots = (x, y, c, z) => Array.from({ length: n + 1 }, (_, i) => [x + c * (i / n - .5) * l.len, y + z * (i / n - .5) * l.len, 9]);
      let hit;
      if (l.tag) {
        const w = l.len / 2, spots = shown.has(l.tag) || !visible([[cx, cy]]) ? [] : [[0, -22], [w + 22, 0], [-w - 22, 0], [0, 22], [w * .7, -22], [-w * .7, -22], [w * .7, 22], [-w * .7, 22]];
        hit = spots.map(([dx, dy]) => ({ dx, dy, at: dots(cx + dx, cy + dy, 1, 0) })).find(o => visible(o.at) && free(o.at));
        if (hit) { l.dx = hit.dx; l.dy = hit.dy; }
      } else {
        const c = Math.cos(l.rad), z = Math.sin(l.rad), spots = [0, -.5, .5, -1, 1].map(k => ({ off: k * l.len, at: dots(cx + c * k * l.len, cy + z * k * l.len, c, z) })).filter(o => free(o.at));
        hit = spots.find(o => visible(o.at)); if (hit) shown.add(l.name); else if (live && !visible([[cx, cy]])) hit = spots[0];
        if (hit) l.off = hit.off;
      }
      l.g.style.display = hit ? '' : 'none';
      if (hit) { if (l.tag) shown.add(l.tag); taken.push(...hit.at); }
    }
  }
  const settle = () => { layout(); paint(); onZoom?.(s > fitAll() * 1.25); };

  // ---------- Ausschnitt ----------
  const availH = () => Math.max(80, vh - pad.top - pad.bottom), mid = () => [vw / 2, pad.top + availH() / 2];
  const fitAll = () => Math.min(vw / W, availH() / H);
  const maxS = () => Math.max(fitAll() * 2, vw / (40 * perM));
  const minS = () => live ? fitAll() : Math.max(vw / W, vh / H);
  function limit() {
    s = clamp(s, minS(), maxS());
    const [mx, my] = mid(), w = W * s, h = H * s;
    if (marking) { tx = clamp(tx, mx - w, mx); ty = clamp(ty, my - h, my); return; }   // Kreuz bleibt immer auf dem Bild
    tx = w <= vw ? (vw - w) / 2 : clamp(tx, vw - w, 0);
    if (!live) { ty = clamp(ty, vh - h, 0); return; }
    ty = h <= availH() ? pad.top + (availH() - h) / 2 : clamp(ty, vh - pad.bottom - h, pad.top);
  }
  const zoomAt = (x, y, to) => { const k = clamp(to, minS(), maxS()) / s; tx = x - (x - tx) * k; ty = y - (y - ty) * k; s *= k; limit(); };
  const stopAnim = () => { cancelAnimationFrame(anim); anim = 0; };
  function run(step, ms) {
    stopAnim(); if (still.matches || !ms) { step(1); draw(); settle(); return; }
    const t0 = performance.now();
    const f = t => { const k = clamp((t - t0) / ms, 0, 1); step(1 - (1 - k) ** 3); draw(); if (k < 1) anim = requestAnimationFrame(f); else { anim = 0; settle(); } };
    anim = requestAnimationFrame(f);
  }
  /** Bildpunkt (cx, cy) mit Maßstab `to` in die Mitte holen */
  function center(cx, cy, to, ms = 240) {
    if (!vw) return;
    to = clamp(to, minS(), maxS());
    const [mx, my] = mid(), s0 = s || to, x0 = s ? (mx - tx) / s : cx, y0 = s ? (my - ty) / s : cy;
    run(k => { s = s0 * (to / s0) ** k; const x = x0 + (cx - x0) * k, y = y0 + (cy - y0) * k; tx = mx - x * s; ty = my - y * s; limit(); }, ms);
  }
  /** Eingang samt Fahrweg zeigen */
  function focus(i, ms) {
    const x = list[i]; if (!x) return overview(ms);
    const q = x.route ? [...x.route.pts, x.route.entry] : [x.q], xs = q.map(p => p[0] * W), ys = q.map(p => p[1] * H);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), room = live ? 110 : 80;
    const to = Math.min((vw - room) / (x1 - x0 || 1), (availH() - room) / (y1 - y0 || 1), vw / ((live ? 110 : 150) * perM));
    center((x0 + x1) / 2, (y0 + y1) / 2, to, ms);
  }
  const overview = ms => center(W / 2, H / 2, fitAll(), ms);

  const ro = new ResizeObserver(() => {
    if (!el.clientWidth || (el.clientWidth === vw && el.clientHeight === vh)) return;
    const first = !vw, [mx, my] = mid(), cx = (mx - tx) / s, cy = (my - ty) / s;
    vw = el.clientWidth; vh = el.clientHeight;
    if (!first && live) center(cx, cy, s, 0); else if (list[sel] && list[sel].kind !== 'gate') focus(sel, 0); else overview(0);
  });
  ro.observe(el); build();

  // ---------- Finger, Maus, Tastatur ----------
  if (live) {
    const fingers = new Map(); let track = [], moved = 0, lastTap = null, down = null, wheelEnd;
    const at = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const two = () => { const [a, b] = [...fingers.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 }; };
    const tap = ([x, y], t) => {
      if (lastTap && t - lastTap.t < 320 && Math.hypot(x - lastTap.x, y - lastTap.y) < 40) {
        lastTap = null;
        const s0 = s, to = clamp(s > maxS() * .7 ? fitAll() : s * 2.2, minS(), maxS()), ix = (x - tx) / s, iy = (y - ty) / s;
        run(k => { s = s0 * (to / s0) ** k; tx = x - ix * s; ty = y - iy * s; limit(); }, 240);
        return;
      }
      lastTap = { x, y, t };
      if (marking) return settle();
      const hit = items.filter(i => i.stop != null).map(i => [Math.hypot(i.x * s + tx - x, i.y * s + ty - y), i.stop]).sort((a, b) => a[0] - b[0])[0];
      if (hit && hit[0] < 30) onPick?.(hit[1]); else settle();
    };
    el.addEventListener('pointerdown', e => {
      if (e.button || fingers.size > 1) return;
      stopAnim(); try { el.setPointerCapture(e.pointerId); } catch { /* Finger schon wieder weg */ }
      if (!fingers.size) { moved = 0; down = at(e); track = []; } else moved = 99;
      fingers.set(e.pointerId, at(e));
    });
    el.addEventListener('pointermove', e => {
      const old = fingers.get(e.pointerId); if (!old) return;
      const now = at(e);
      if (fingers.size === 2) {
        const a = two(); fingers.set(e.pointerId, now); const b = two();
        tx += b.x - a.x; ty += b.y - a.y; zoomAt(b.x, b.y, s * b.d / a.d);
      } else {
        fingers.set(e.pointerId, now);
        const before = moved; moved = Math.max(moved, Math.hypot(now[0] - down[0], now[1] - down[1]));
        if (moved < 8) return;                                 // Zittern ist noch kein Schieben
        if (before >= 8) { tx += now[0] - old[0]; ty += now[1] - old[1]; limit(); }
        track.push([e.timeStamp, ...now]); while (track.length > 2 && e.timeStamp - track[0][0] > 90) track.shift();
      }
      paint();
    });
    const up = e => {
      if (!fingers.delete(e.pointerId) || fingers.size) { track = []; return; }
      if (e.type === 'pointerup' && moved < 8) return tap(down, e.timeStamp);
      const a = track[0], z = track.at(-1);
      // Beim Markieren kein Ausrollen: Das Kreuz soll stehen, wo der Finger losließ
      if (a && z[0] > a[0] && e.timeStamp - z[0] < 60 && !marking && !still.matches) {
        const dx = (z[1] - a[1]) / (z[0] - a[0]) * 180, dy = (z[2] - a[2]) / (z[0] - a[0]) * 180, x0 = tx, y0 = ty;
        run(k => { tx = x0 + dx * k; ty = y0 + dy * k; limit(); }, 420);
      } else settle();
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => {
      e.preventDefault(); stopAnim(); const [x, y] = at(e); zoomAt(x, y, s * Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0022))); paint();
      clearTimeout(wheelEnd); wheelEnd = setTimeout(() => { if (!dead) settle(); }, 120);
    }, { passive: false });
    el.addEventListener('keydown', e => {
      const [mx, my] = mid(), go = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key], z = { '+': 1.5, '=': 1.5, '-': 1 / 1.5 }[e.key];
      if (!go && !z) return;
      e.preventDefault(); stopAnim(); if (go) { tx += go[0]; ty += go[1]; limit(); } else zoomAt(mx, my, s * z); settle();
    });
    el.addEventListener('gesturestart', e => e.preventDefault());   // iOS: sonst zoomt die ganze Seite mit
  }

  return {
    focus, overview,
    /** Auswahl oder Eingänge ändern */
    set(next, i) { list = next; sel = i; build(); },
    setPad(p) {
      if (p.top === pad.top && p.bottom === pad.bottom) return;
      const [mx, my] = mid(), x = (mx - tx) / s, y = (my - ty) / s; pad = p; if (vw) center(x, y, s, 0);
    },
    /** Markieren: Die Mitte darf bis an den Bildrand wandern */
    mark(on) { marking = on; el.classList.toggle('markieren', on); if (!on && vw) { limit(); settle(); } },
    /** Stelle unter dem Fadenkreuz als q */
    aim() { const [mx, my] = mid(); return [clamp((mx - tx) / s / W, 0, 1), clamp((my - ty) / s / H, 0, 1)]; },
    zoomIn(q) { center(q[0] * W, q[1] * H, Math.max(s, vw / (90 * perM))); },
    destroy() { dead = true; stopAnim(); cancelAnimationFrame(frame); ro.disconnect(); },
  };
}

// ---------- Vollbild ----------
view('plan', {
  title: 'Klinikplan', snap: 'full',
  async mount(el, { id, q = '' }, ctx) {
    await catalog.load();
    const p = catalog.get(id), K = await catalog.plan(id);
    if (ctx.signal.aborted) return;
    if (!p || !K) { render(el, html`<p>Für dieses Ziel gibt es keinen Klinikplan.</p>`); return; }
    ctx.setTitle(p.name);

    // Eigene Ebene über Karte und Sheet: So stören sich Sheet-Ziehen und Plan-Schieben nicht
    const box = document.createElement('section'), sheetEl = $('#sheet');
    box.className = 'plan-voll'; box.setAttribute('aria-label', 'Klinikplan ' + p.name);
    render(box, html`<div class="plan-flaeche" tabindex="0" role="application" aria-label="Luftbild. Mit Pfeiltasten verschieben, mit Plus und Minus zoomen."></div>
      <svg class="kreuz" viewBox="-48 -48 96 96" aria-hidden="true" hidden><path class="rand" d="M0-44V-10M0 10V44M-44 0H-10M10 0H44"/><path d="M0-44V-10M0 10V44M-44 0H-10M10 0H44"/><circle r="3.500"/></svg>
      <header class="plan-kopf"><button type="button" class="btn icon" data-a="back" aria-label="Zurück">${ico('back')}</button><h1 tabindex="-1">${p.name}</h1></header>
      <button type="button" class="btn karte plan-zoom" data-a="zoom" hidden></button>
      <p class="plan-quelle">Luftbild © GeoSN, dl-de/by-2-0 · Wege © OpenStreetMap</p>
      <footer class="plan-fuss"></footer>`);
    $('#app').append(box); sheetEl.inert = true;
    const area = $('.plan-flaeche', box), kopf = $('.plan-kopf', box), fuss = $('.plan-fuss', box), kreuz = $('.kreuz', box), zoomBtn = $('.plan-zoom', box);
    let list, sel = 0, marking = false, near = true, saving = false;
    const mark = () => { const m = vault.data.marks?.[p.id]; return m && inside(toQ(K, m)) ? m : null; };
    const read = () => { list = stops(K, mark(), catalog.target(id, q)); };
    const none = () => !list.length || list[0].kind === 'gate';
    read(); if (none()) sel = -1;

    foot();
    const pads = () => ({ top: kopf.offsetHeight, bottom: fuss.offsetHeight });
    const plan = createPlan(area, K, { stops: list, sel, live: true, pad: pads(), onPick: pick,
      onZoom(n) { near = n; render(zoomBtn, html`${ico(n ? 'expand' : 'search')}${n ? 'Ganzes Gelände' : 'Näher ran'}`); zoomBtn.hidden = marking; } });
    const size = () => { const p = pads(); box.style.setProperty('--oben', p.top + 'px'); box.style.setProperty('--unten', p.bottom + 'px'); plan.setPad(p); };
    const ro = new ResizeObserver(size); size(); ro.observe(fuss); ro.observe(kopf);

    function foot() {
      if (marking) {
        render(fuss, html`<p class="plan-hinweis">Schieb das Luftbild, bis das Kreuz dort steht, wo der RTW hält.</p>
          <div class="btns"><button type="button" class="btn linie" data-a="cancel">Abbrechen</button><button type="button" class="btn stark" data-a="save">Hier halten</button></div>`);
        return;
      }
      const x = list[sel], mine = mark(), left = $('.pillen', fuss)?.scrollLeft || 0;
      const sub = !x ? 'Navigation führt zum Klinikgelände.' : x.kind === 'route' && K.doubt ? 'Zufahrt ' + x.sub + ' ist unsicher. Vor Ort prüfen.' : x.sub;
      render(fuss, html`${list.length > 1 && html`<div class="pillen" role="group" aria-label="Eingänge">${list.map((s, i) => html`<button type="button" class="pille" data-i="${i}" aria-pressed="${String(i === sel)}"><b>${s.no}</b>${s.label}</button>`)}</div>`}
        <p class="plan-wahl"><b>${x ? x.label : 'Zufahrt zur Notaufnahme unbekannt'}</b><span>${sub}</span></p>
        <div class="plan-tun"><button type="button" class="btn linie" data-a="mark">${ico(mine ? 'edit' : 'own')}${mine ? 'Ändern' : 'Markieren'}</button>
          ${mine && html`<button type="button" class="btn icon" data-a="unmark" aria-label="Markierung löschen">${ico('trash')}</button>`}
          <button type="button" class="wegweiser" data-a="nav">${ico('navigate')}<span>Navigieren</span></button></div>`);
      const row = $('.pillen', fuss); if (row) row.scrollLeft = left;
    }
    function pick(i) {
      sel = i; plan.set(list, sel); foot(); plan.focus(i);
      $(`.pille[data-i="${i}"]`, fuss)?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: still.matches ? 'auto' : 'smooth' });
    }
    function mode(on) {
      marking = on; kreuz.toggleAttribute('hidden', !on); zoomBtn.hidden = on; foot(); size(); plan.mark(on);
      if (on) { const m = mark(); plan.zoomIn(m ? toQ(K, m) : none() ? plan.aim() : list[0].q); }
      $(on ? '[data-a=save]' : '[data-a=mark]', fuss)?.focus({ preventScroll: true });
    }
    function refresh() {
      const old = list[sel]; read();
      // Auswahl behalten, wenn es sie noch gibt
      sel = old ? list.findIndex(x => x.kind === old.kind && x.q[0] === old.q[0] && x.q[1] === old.q[1]) : -1;
      if (sel < 0 && !none()) sel = 0;
      plan.set(list, sel); foot();
    }
    async function change(fn, ok) {
      if (saving) return false; saving = true;
      const done = await vault.change(fn); saving = false;
      toast(done ? ok : 'Das wurde nicht gespeichert. Versuch es noch einmal.', done ? 2800 : 6000);
      return done && !ctx.signal.aborted;
    }
    const acts = {
      back,
      zoom: () => near ? plan.overview() : sel >= 0 ? plan.focus(sel) : plan.zoomIn(plan.aim()),
      nav: () => { navigate(state.settings.navApp, list[sel] || catalog.target(id, q)); autoCheck(p); set({ need: 'zna' }); },
      mark: async () => { if (await askUnlock() && !ctx.signal.aborted) mode(true); },
      cancel: () => mode(false),
      save: async () => {
        const at = toLL(K, plan.aim()), m = { lat: +at.lat.toFixed(6), lon: +at.lon.toFixed(6) };
        if (await change(d => { d.marks[p.id] = m; }, 'Markiert. „Navigieren“ führt jetzt dorthin.')) { read(); sel = 0; plan.set(list, 0); mode(false); }
      },
      unmark: async () => {
        const yes = await confirm({ title: 'Markierung löschen?', body: K.routes.length ? 'Dann gilt wieder die Zufahrt aus den Kartendaten.' : 'Dann führt die Navigation wieder zum Klinikgelände.', ok: 'Löschen', danger: true });
        if (yes && await change(d => { delete d.marks[p.id]; }, 'Markierung gelöscht.')) refresh();
      },
    };
    delegate(box, 'click', '[data-a]', (e, b) => acts[b.dataset.a]());
    delegate(box, 'click', '[data-i]', (e, b) => pick(+b.dataset.i));
    const esc = e => { if (e.key === 'Escape' && !$('dialog[open]')) { if (marking) mode(false); else back(); } };
    addEventListener('keydown', esc);
    // Ohne calm(): Beim Sperren muss die Markierung sofort weg
    const off = on('vault', () => { if (saving) return; refresh(); if (marking && vault.status !== 'open') mode(false); });
    requestAnimationFrame(() => { if (!ctx.signal.aborted) $('h1', box).focus({ preventScroll: true }); });
    return () => { off(); ro.disconnect(); removeEventListener('keydown', esc); plan.destroy(); box.remove(); sheetEl.inert = false; };
  },
});
