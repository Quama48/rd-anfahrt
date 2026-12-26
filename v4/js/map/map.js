// MapLibre-Karte hinter einer kleinen Schnittstelle. Alle Setter merken sich den gewünschten Zustand; gezeichnet wird, sobald
// die Bibliothek da ist. So darf die Shell sofort loslegen, und nach einem GPU-Verlust (iOS im Hintergrund) lässt sich alles neu aufbauen.
import { CATS } from '../data/cats.js';
import { markerSvg } from '../ui/icons.js';
import { buildStyle, palette, HIT_LAYERS } from './style.js';
import { MapSource } from './tiles.js';

const SACHSEN = [[11.8, 50.15], [15.1, 51.72]], LIMIT = [[10.6, 49.4], [16.2, 52.5]];
const HIT = 26;                       // px um den Finger: Trefferfläche 52 × 52
const PRIO = Object.fromEntries(['zna', 'kh', 'own', 'rw', 'hub', 'pfl', 'az', 'rp', 'pol', 'fw', 'bhf', 'sch'].map((c, i) => [c, i]));
const FC = features => ({ type: 'FeatureCollection', features });
const feat = (geometry, properties = {}) => ({ type: 'Feature', geometry, properties });
const pt = (p, props) => feat({ type: 'Point', coordinates: [p.lon, p.lat] }, props);
const line = (coords, props) => feat({ type: 'LineString', coordinates: coords.map(c => [c[1], c[0]]) }, props);
const metres = v => v.toFixed(2).replace('.', ',').replace(/0$/, '');
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function hasWebGL() {
  try { const gl = document.createElement('canvas').getContext('webgl2'); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl; } catch { return false; }
}

/**
 * Karte in ein Element bauen. Rückgabe sofort nutzbar.
 *  - setPoints(list, {favs:Set|Array, times:Map}): Punkte wie im Katalog; times zeigt Minuten unter Notaufnahmen (cat zna oder er === true)
 *  - select(id|Point|null): Point auch für Orte, die nicht in der Liste sind (z. B. Langdruck-Stelle)
 *  - showRoute([[lat,lon]…]|null, {limits, fit=true}); showWorks(Meldungen mit lat/lon und/oder line [[lat,lon]…], blocked = gesperrt)
 *  - on(): 'point' {id,point,lat,lon} · 'longpress' {lat,lon} · 'move' {lat,lon,zoom,user} · 'work' Eintrag · 'limit' Engstelle · 'tap' {lat,lon} · 'unavailable'
 *  - ready: Promise<boolean>; reload(): Kacheln neu suchen (z. B. nach Download)
 * @param {HTMLElement} el
 */
export function createMap(el, { theme = 'dark' } = {}) {
  const fns = {};
  const emit = (type, v) => { for (const f of fns[type] || []) f(v); };
  const on = (type, f) => { (fns[type] ??= new Set()).add(f); return () => fns[type].delete(f); };
  const api = { available: hasWebGL(), ready: Promise.resolve(false), on };
  if (!api.available) {
    for (const k of ['setUser', 'setPoints', 'select', 'showRoute', 'showWorks', 'fly', 'fit', 'setPadding', 'setTheme', 'reload', 'resize']) api[k] = () => {};
    return api;
  }

  const s = { theme, points: [], byId: new Map(), favs: new Set(), times: null, sel: null, limits: [], works: [], pad: { top: 0, bottom: 0, left: 0, right: 0 } };
  const data = { user: FC([]), points: FC([]), route: FC([]), limits: FC([]), works: FC([]) };
  let lib, map, tiles = null, archive, rev = 0, live = false, cam = null, view = null;

  const credit = Object.assign(document.createElement('a'), { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener', textContent: '© OpenStreetMap', className: 'map-credit' });
  credit.style.cssText = 'position:absolute;z-index:1;font:500 11px/1 var(--schrift,system-ui,sans-serif);padding:3px 5px;border-radius:5px;text-decoration:none';
  const paintFrame = () => {
    const p = palette(s.theme);
    el.style.background = p.bg; credit.style.color = p.text; credit.style.background = p.halo;
    credit.style.bottom = s.pad.bottom + 4 + 'px'; credit.style.right = s.pad.right + 6 + 'px';
  };

  // --- Daten → Karte (gebündelt je Tick)
  const queued = new Set();
  function push(...names) {
    if (!queued.size) queueMicrotask(() => { if (live) for (const n of queued) map.getSource(n)?.setData(data[n]); queued.clear(); });
    names.forEach(n => queued.add(n));
  }
  function buildPoints() {
    const seen = new Set(), out = [], reds = [];
    const add = (p, sel) => {
      if (seen.has(p.id)) return; seen.add(p.id);
      const cat = p.er === true ? 'zna' : CATS[p.cat] ? p.cat : 'own', t = s.times?.get?.(p.id)?.min;
      // Klinik und ihr Notaufnahme-Eingang sind eine Marke; der Eingang erscheint erst nah dran
      const twin = cat === 'zna' && reds.some(q => Math.abs(q.lat - p.lat) < .006 && Math.abs(q.lon - p.lon) < .0095);
      if (cat === 'zna') reds.push(p);
      out.push(pt(p, { id: p.id, cat, twin, name: p.name || '', fav: s.favs.has(p.id), sel, prio: PRIO[cat], time: cat === 'zna' && Number.isFinite(t) ? 'ca. ' + Math.max(1, Math.round(t)) + ' min' : '' }));
    };
    if (s.sel) add(s.sel, true);
    for (const p of s.points) if (p.cat !== 'zna') add(p, false);
    for (const p of s.points) if (p.cat === 'zna') add(p, false);
    data.points = FC(out); push('points');
  }

  // --- Kamera. Versatz statt Karten-Padding: Die Karte bleibt ruhig, wenn das Sheet wandert, während man selbst schiebt.
  const inset = () => {
    const { pad } = s;   // voll ausgezogenes Sheet: nicht in den Restschlitz quetschen
    return { top: pad.top, right: pad.right, bottom: Math.min(pad.bottom, el.clientHeight * .62), left: Math.min(pad.left, el.clientWidth * .6) };
  };
  function run(target, ms) {
    cam = target; if (!live) return;
    const p = inset(), duration = calm() ? 0 : ms;
    if (target.coords) {
      const b = new lib.LngLatBounds(); for (const c of target.coords) b.extend([c[1], c[0]]);
      const m = 48;   // rechts mehr: dort liegt der Standort-Knopf
      map.fitBounds(b, { padding: { top: p.top + m, bottom: p.bottom + m, left: p.left + m, right: p.right + 76 }, maxZoom: 15.5, duration, linear: true });
      return;
    }
    const zoom = target.zoom ?? Math.max(map.getZoom(), 12), a = map.project(map.getCenter()), b = map.project([target.lon, target.lat]);
    const o = { center: [target.lon, target.lat], zoom, offset: [(p.left - p.right) / 2, (p.top - p.bottom) / 2], duration };
    if (duration && Math.hypot(a.x - b.x, a.y - b.y) > 2.5 * el.clientHeight) map.flyTo({ ...o, duration: 850 }); else map.easeTo(o);
  }

  // --- Bilder
  async function addImages(theme) {
    const m = map, ratio = 2, jobs = [], p = palette(theme);
    const put = (id, im, o) => { if (!m.hasImage(id)) m.addImage(id, im, { pixelRatio: ratio, ...o }); };
    for (const cat in CATS) for (const fav of [false, true]) for (const selected of [false, true]) {
      const id = `m-${cat}${fav ? '-fav' : ''}${selected ? '-sel' : ''}-${theme}`;
      if (m.hasImage(id)) continue;
      const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markerSvg(cat, { fav, selected, theme, scale: ratio }));
      jobs.push(im.decode().then(() => put(id, im)));
    }
    const draw = (wd, h, fn) => { const c = document.createElement('canvas'); c.width = wd * ratio; c.height = h * ratio; const g = c.getContext('2d'); g.scale(ratio, ratio); fn(g); return g.getImageData(0, 0, c.width, c.height); };
    // Straßenschilder: dehnbare Mitte, Rand bleibt scharf
    const sign = (id, fill, rim, edge) => put(id, draw(20, 18, g => {
      for (const [i, r, c] of [[0, 4.5, edge], [1, 3.5, rim], [2.2, 2.5, fill]]) { g.fillStyle = c; g.beginPath(); g.roundRect(i, i, 20 - 2 * i, 18 - 2 * i, r); g.fill(); }
    }), { stretchX: [[12, 28]], stretchY: [[12, 24]], content: [6, 5, 34, 31] });
    sign('shield-a', '#1457B8', '#FFFFFF', '#1457B8'); sign('shield-b', '#FFC800', '#101A1B', '#FFC800');
    sign('shield-s', '#FFFFFF', '#101A1B', '#FFFFFF'); sign('limit-ok', '#FFFFFF', '#5B6B6E', '#FFFFFF');
    const disc = (g, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(20, 20, r, 0, 7); g.fill(); };
    put('limit-bad', draw(40, 40, g => { disc(g, 20, '#101A1B'); disc(g, 18.8, '#FFFFFF'); disc(g, 18, '#D3202B'); disc(g, 14, '#FFFFFF'); }));
    put('closed', draw(40, 40, g => { disc(g, 15, '#FFFFFF'); disc(g, 13.6, '#D3202B'); g.fillStyle = '#FFFFFF'; g.fillRect(11, 17.4, 18, 5.2); }));
    put('works', draw(40, 40, g => {
      const tri = (k, c) => { g.fillStyle = g.strokeStyle = c; g.lineWidth = k; g.lineJoin = 'round'; g.beginPath(); g.moveTo(20, 9); g.lineTo(31.5, 29); g.lineTo(8.5, 29); g.closePath(); g.stroke(); g.fill(); };
      tri(7, '#101A1B'); tri(4, '#F08A24'); g.fillStyle = '#101A1B'; g.fillRect(18.6, 14.5, 2.8, 8); g.fillRect(18.6, 24.3, 2.8, 2.8);
    }));
    for (const dir of [false, true]) put(`user-${dir ? 'dir-' : ''}${theme}`, draw(64, 64, g => {
      g.translate(32, 32);
      if (dir) { g.fillStyle = p.user; g.strokeStyle = p['user-edge']; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath(); g.moveTo(0, -27); g.lineTo(10, -11); g.lineTo(-10, -11); g.closePath(); g.stroke(); g.fill(); }
      for (const [r, c] of [[13, p['user-edge']], [11, p.user], [6.5, p.route]]) { g.fillStyle = c; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }
    }));
    await Promise.all(jobs);
  }

  // --- Kacheln
  async function openTiles() {
    try {
      const { PMTiles } = await import('../../vendor/pmtiles.mjs');
      const a = new PMTiles(new MapSource()), h = await a.getHeader();
      // rev in der Adresse: Nach einem Update dürfen keine Kacheln der alten Fassung stehen bleiben
      archive = a; tiles = { tiles: [`rdmap://${++rev}/{z}/{x}/{y}`], minzoom: h.minZoom, maxzoom: h.maxZoom, bounds: [h.minLon, h.minLat, h.maxLon, h.maxLat] };
    } catch { tiles = null; }           // offline ohne geladene Karte: Ziele und Route gehen trotzdem
  }
  const restyle = () => map.setStyle(buildStyle(s.theme, tiles, data), { diff: true });

  // --- Bedienung
  function bindInput() {
    let held = 0, timer, start;
    const cancel = () => { clearTimeout(timer); start = null; };
    const longpress = e => { held = Date.now(); start = null; emit('longpress', { lat: e.lngLat.lat, lon: e.lngLat.lng }); };
    map.on('touchstart', e => { cancel(); if (e.points.length === 1) { start = e.point; timer = setTimeout(() => longpress(e), 520); } });
    map.on('touchmove', e => { if (start && Math.hypot(e.point.x - start.x, e.point.y - start.y) > 9) cancel(); });
    // Nach dem Langdruck kommt beim Loslassen noch ein Klick, egal wie lange gehalten wurde
    map.on('touchend', () => { if (held && !start) held = Date.now(); cancel(); });
    for (const t of ['touchcancel', 'dragstart', 'zoomstart']) map.on(t, cancel);
    map.on('contextmenu', e => { e.preventDefault(); cancel(); if (Date.now() - held > 900) longpress(e); });
    map.on('click', e => {
      if (Date.now() - held < 500) { held = 0; return; }
      const { x, y } = e.point, layers = HIT_LAYERS.filter(l => map.getLayer(l));
      let best, bd = Infinity;
      for (const f of map.queryRenderedFeatures([[x - HIT, y - HIT], [x + HIT, y + HIT]], { layers })) {
        const q = map.project(f.geometry.coordinates), zna = f.properties.cat === 'zna';
        const d = Math.hypot(q.x - x, q.y - y) - (zna ? 6 : 0);   // bei Gedränge gewinnt im Zweifel die Notaufnahme
        if (d < bd) { bd = d; best = f; }
      }
      if (!best) return emit('tap', { lat: e.lngLat.lat, lon: e.lngLat.lng });
      const { i, id } = best.properties;
      if (best.source === 'works') return emit('work', s.works[i]);
      if (best.source === 'limits') return emit('limit', s.limits[i]);
      const point = s.byId.get(id) || s.sel;
      if (point) emit('point', { id: point.id, point, lat: point.lat, lon: point.lon });
    });
    map.on('movestart', e => { if (e.originalEvent) cam = null; });
    map.on('moveend', e => {
      const p = inset(), c = map.unproject([(p.left + el.clientWidth - p.right) / 2, (p.top + el.clientHeight - p.bottom) / 2]);
      emit('move', { lat: c.lat, lon: c.lng, zoom: map.getZoom(), user: !!e.originalEvent });
    });
  }

  async function boot() {
    map = new lib.Map({
      container: box, style: buildStyle(s.theme, tiles, data), attributionControl: false, maxBounds: LIMIT, minZoom: 5.5, maxZoom: 18,
      ...(view || { bounds: SACHSEN }), pixelRatio: Math.min(devicePixelRatio || 1, 2.5), fadeDuration: calm() ? 0 : 150,
      maxTileCacheZoomLevels: 2, dragRotate: false, pitchWithRotate: false, touchPitch: false, locale: { 'Map.Title': 'Karte' },
    });
    map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
    map.on('error', e => { if (e.error?.name !== 'AbortError') console.warn('Karte:', e.error?.message || e); });
    bindInput();
    if (!map.isStyleLoaded()) await new Promise(r => map.once('style.load', r));
    await addImages(s.theme);
    live = true; push(...Object.keys(data)); if (cam) run(cam, 0);
  }
  // iOS wirft im Hintergrund gern den GPU-Kontext weg; kommt er nicht von selbst wieder, neu aufbauen
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && live) setTimeout(() => {
      if (!live || !map.getCanvas().getContext('webgl2')?.isContextLost()) return;
      view = { center: map.getCenter(), zoom: map.getZoom() }; live = false;
      try { map.remove(); } catch { /* Kontext ist eh weg */ }
      boot();
    }, 1200);
  });

  const box = document.createElement('div'); box.style.cssText = 'position:absolute;inset:0;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none';
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  el.append(box, credit); paintFrame();

  api.ready = (async () => {
    try {
      const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('../../vendor/maplibre-gl.css', import.meta.url).href });
      const styled = new Promise(r => { css.onload = css.onerror = r; }); document.head.prepend(css);
      [lib] = await Promise.all([import('../../vendor/maplibre-gl.mjs'), openTiles(), styled]);
      box.style.position = 'absolute';   // .maplibregl-map setzt sonst relative
      lib.addProtocol('rdmap', async ({ url }, abort) => {
        const [, z, x, y] = url.slice(8).split('/').map(Number), t = await archive.getZxy(z, x, y, abort.signal);
        return { data: t?.data || new ArrayBuffer(0) };
      });
      await boot(); return true;
    } catch (e) { console.warn('Karte nicht verfügbar:', e?.message || e); live = false; api.available = false; box.remove(); emit('unavailable'); return false; }
  })();
  addEventListener('online', () => { if (live && !tiles) api.reload(); });

  return Object.assign(api, {
    setUser(pos) {
      const f = [];
      if (pos) {
        const { lat, lon, acc = 0, heading } = pos, dir = Number.isFinite(heading);
        if (acc > 25) {
          const ring = [], r = Math.min(acc, 5000), dy = r / 110574, dx = r / (111320 * Math.cos(lat * Math.PI / 180));
          for (let i = 0; i <= 48; i++) { const a = i / 24 * Math.PI; ring.push([lon + dx * Math.cos(a), lat + dy * Math.sin(a)]); }
          f.push(feat({ type: 'Polygon', coordinates: [ring] }));
        }
        f.push(pt(pos, { dir, heading: dir ? heading : 0 }));
      }
      data.user = FC(f); push('user');
    },
    setPoints(list, { favs, times } = {}) {
      s.points = list || []; if (favs) s.favs = new Set(favs); if (times !== undefined) s.times = times;
      s.byId = new Map(s.points.map(p => [p.id, p])); buildPoints();
    },
    select(p) { s.sel = p == null ? null : typeof p === 'object' ? p : s.byId.get(p) || (s.sel?.id === p ? s.sel : null); buildPoints(); },
    showRoute(coords, { limits = [], fit = true } = {}) {
      const ok = coords?.length > 1; s.limits = ok ? limits : [];
      data.route = FC(ok ? [line(coords)] : []);
      data.limits = FC(s.limits.map((l, i) => { const v = l.h || l.w; return pt(l, { i, bad: !!l.bad, num: v ? metres(v) : '!', label: v ? metres(v) + ' m' : 'eng' }); }));
      push('route', 'limits'); if (ok && fit) run({ coords }, 600);
    },
    showWorks(list) {
      s.works = list || [];
      data.works = FC(s.works.flatMap((x, i) => {
        const l = x.line || [], p = { i, closed: !!x.blocked || x.svc === 'closure' }, mid = l[l.length >> 1];
        const at = Number.isFinite(x.lat) ? x : mid && { lat: mid[0], lon: mid[1] };
        return [...(l.length > 1 ? [line(l, p)] : []), ...(at ? [pt(at, p)] : [])];
      })); push('works');
    },
    fly(t) { if (t) run({ lat: t.lat, lon: t.lon, zoom: t.zoom }, 450); },
    fit(coords) { if (coords?.length) run({ coords }, 600); },
    setPadding(p) {
      const old = s.pad; s.pad = { ...old, ...p }; paintFrame();
      if (cam && ['top', 'bottom', 'left', 'right'].some(k => old[k] !== s.pad[k])) run(cam, 240);   // Ziel bleibt über dem Sheet sichtbar
    },
    async setTheme(t) { s.theme = t; paintFrame(); if (!live) { if (await api.ready) api.setTheme(s.theme); return; } await addImages(t); if (live && s.theme === t) restyle(); },
    async reload() { await openTiles(); if (live) restyle(); },
    resize() { map?.resize(); },
  });
}
