// Kartenstil „Wegweisung bei Nacht“: Straßennetz vorn, Fläche ruhig. Farben aus --map-* (css/tokens.css), sonst die Werte hier.
const PALETTE = {
  dark: {
    bg: '#0B1A1C', green: '#12241F', urban: '#17262B', water: '#0C313D', building: '#1F3238', border: '#7D9399',
    road: '#2E444B', 'road-2': '#456069', 'road-3': '#64828B', casing: '#0A1316', rail: '#33454B',
    b: '#C9A33A', a: '#3F83DE', 'a-casing': '#08182C', text: '#E9F0F0', 'text-2': '#A9BABD', halo: '#0B1A1C',
    route: '#FFC800', 'route-casing': '#05090A', user: '#FFFFFF', 'user-edge': '#05090A',
  },
  light: {
    bg: '#E9EEEA', green: '#D3E3D0', urban: '#DADFDB', water: '#A8CDDA', building: '#D3D5CE', border: '#77827F',
    road: '#FFFFFF', 'road-2': '#FFFFFF', 'road-3': '#FFFFFF', casing: '#B4BCB8', rail: '#BCC2BF',
    b: '#F2C838', a: '#1457B8', 'a-casing': '#FFFFFF', text: '#142024', 'text-2': '#4A585B', halo: '#F7F8F4',
    route: '#FFC800', 'route-casing': '#101A1B', user: '#101A1B', 'user-edge': '#FFFFFF',
  },
};

/** Farben für ein Thema; gesetzte --map-*-Tokens gewinnen (die Seite muss das Thema schon zeigen) */
export function palette(theme) {
  const p = { ...PALETTE[theme] }, cs = getComputedStyle(document.documentElement);
  for (const k in p) { const v = cs.getPropertyValue('--map-' + k).trim(); if (v) p[k] = v; }
  return p;
}

const font = f => new URL('../../fonts/' + f, import.meta.url).href;
const LATIN = ['U+0000-00FF', 'U+2000-206F', 'U+20AC'], EXT = ['U+0100-02FF', 'U+1E00-1EFF'];
const face = w => ['', '-ext'].map((x, i) => ({ url: font(`barlow-semi-condensed-latin${x}-${w}-normal.woff2`), 'unicode-range': i ? EXT : LATIN }));
const SEMI = ['Barlow 600'], BOLD = ['Barlow 700'];

// Breite in px bei z6, z10, z13, z17
const w = (a, b, c, d) => ['interpolate', ['exponential', 1.35], ['zoom'], 6, a, 10, b, 13, c, 17, d];
const cls = (...c) => ['in', ['get', 'cls'], ['literal', c]];
const isLine = ['==', ['geometry-type'], 'LineString'], isPoly = ['==', ['geometry-type'], 'Polygon'];
const has = k => ['==', ['coalesce', ['get', k], 0], 1];

// Schild und Farbe nach der Nummer, nicht nach der Klasse: Auch Staatsstraßen sind in OSM teils „primary“
const kind = ['slice', ['coalesce', ['get', 'ref'], ' '], 0, 1];

// Straßen von unten nach oben: [id, Klassen, Farbe, minzoom, Breiten]
const ROADS = [
  ['service', [7], 'road', 14, [0, 0, 1, 5]],
  ['minor', [5, 6], 'road', 12, [0, 0, 1.5, 11]],
  ['tertiary', [4], 'road-2', 10, [0, .6, 2.4, 14]],
  ['secondary', [3], 'road-3', 8, [.4, 1.1, 3, 16]],
  ['primary', [2], 'b', 6, [.7, 1.7, 4, 18]],
  ['trunk', [1], 'b', 5, [.9, 2.2, 5, 20]],
  ['motorway', [0], 'a', 5, [1.4, 2.6, 6, 22]],
];

function base(p, theme) {
  const L = [];
  const add = (id, type, layer, paint, x = {}) => L.push({ id, type, source: 'tiles', 'source-layer': layer, paint, ...x });
  add('urban', 'fill', 'urban', { 'fill-color': p.urban });
  add('green', 'fill', 'green', { 'fill-color': p.green });
  add('water', 'fill', 'water', { 'fill-color': p.water }, { filter: isPoly });
  add('river', 'line', 'water', { 'line-color': p.water, 'line-width': w(.6, 1.2, 2.2, 8) }, { filter: isLine, layout: { 'line-cap': 'round' } });
  add('building', 'fill', 'buildings', { 'fill-color': p.building }, { minzoom: 13.5 });
  add('rail', 'line', 'rail', { 'line-color': p.rail, 'line-width': w(.5, .7, 1.2, 3), 'line-dasharray': [6, 2] }, { minzoom: 10 });
  add('border', 'line', 'border', { 'line-color': p.border, 'line-width': 1.4, 'line-opacity': .85, 'line-dasharray': [4, 2, 1, 2] });
  const road = ([id, c, color, minzoom, wd], cased) => {
    const edge = id === 'motorway' ? 1.6 : 1;
    add(`road-${id}${cased ? '-casing' : ''}`, 'line', 'roads', {
      'line-color': cased ? (id === 'motorway' ? p['a-casing'] : p.casing) : color === 'b' ? ['match', kind, ['S', 'K'], p['road-3'], p.b] : p[color],
      'line-width': cased ? w(...wd.map(v => v + edge * (v > 3 ? 2 : 1.2))) : w(...wd),
      'line-opacity': cased ? 1 : ['case', has('tunnel'), .5, 1],
    }, { minzoom: cased ? Math.max(minzoom, theme === 'light' ? 8 : 10) : minzoom, filter: cls(...c), layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['case', has('bridge'), 1, 0] } });
  };
  ROADS.forEach(r => road(r, true)); ROADS.forEach(r => road(r, false));
  return L;
}

const firstRef = ['let', 'r', ['get', 'ref'], ['case', ['in', ';', ['var', 'r']], ['slice', ['var', 'r'], 0, ['index-of', ';', ['var', 'r']]], ['var', 'r']]];

// Ortsname weicht Marken aus: erst Mitte, dann rundherum (k = Abstand in em; Großstädte weiter, dort steht oft der eigene Standort)
const around = k => ['center', [0, 0], 'bottom', [0, -k], 'top', [0, k], 'left', [k, 0], 'right', [-k, 0], 'bottom-left', [k, -k], 'bottom-right', [-k, -k], 'top-left', [k, k], 'top-right', [-k, k]];

function labels(p) {
  const src = { source: 'tiles' };
  const halo = { 'text-color': p.text, 'text-halo-color': p.halo, 'text-halo-width': 1.6 };
  const shield = (id, c, img, color, minzoom, size) => ({
    id: 'shield-' + id, type: 'symbol', ...src, 'source-layer': 'roads', minzoom, filter: ['all', ['<=', ['get', 'cls'], 4], ['in', kind, ['literal', c]]],
    layout: {
      'symbol-placement': 'line', 'symbol-spacing': ['interpolate', ['linear'], ['zoom'], 7, 220, 13, 340], 'text-field': firstRef, 'text-font': BOLD, 'text-size': size,
      'text-rotation-alignment': 'viewport', 'icon-rotation-alignment': 'viewport', 'icon-image': img, 'icon-text-fit': 'both', 'icon-text-fit-padding': [1.5, 5, 1.5, 5],
      'symbol-sort-key': ['get', 'cls'], 'text-padding': 12, 'icon-padding': 12,
    },
    paint: { 'text-color': color },
  });
  const place = (rank, minzoom, maxzoom, sizes, x = {}) => ({
    id: 'place-' + rank, type: 'symbol', ...src, 'source-layer': 'places', minzoom, maxzoom, filter: ['==', ['get', 'rank'], rank],
    layout: { 'text-field': ['get', 'name'], 'text-font': rank < 3 ? BOLD : SEMI, 'text-size': ['interpolate', ['linear'], ['zoom'], ...sizes], 'text-max-width': 8, 'text-padding': 4, ...(rank < 4 && { 'text-variable-anchor-offset': around(rank === 1 ? 1.9 : 1.1), 'text-justify': 'auto' }), 'text-line-height': 1.05 },
    paint: { ...halo, ...x },
  });
  // Reihenfolge = Vorrang: was weiter hinten steht, verdrängt das davor. Große Orte gehen auch vor Wachen und Kliniken, sonst fehlt die Orientierung.
  return { towns: [place(2, 6.8, 15, [7, 12.5, 13, 21]), place(1, 5, 14.5, [6, 14, 12, 25])], rest: [
    { id: 'road-name', type: 'symbol', ...src, 'source-layer': 'roads', minzoom: 13, filter: ['all', ['<=', ['get', 'cls'], 6], ['has', 'name']],
      layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': ['get', 'name'], 'text-font': SEMI, 'text-size': ['interpolate', ['linear'], ['zoom'], 13, 11.5, 17, 15], 'text-max-angle': 35, 'symbol-sort-key': ['get', 'cls'] },
      paint: { ...halo, 'text-color': p['text-2'] } },
    place(5, 12, 17, [12, 12, 16, 15], { 'text-color': p['text-2'] }),
    place(4, 10.5, 17, [10.5, 12, 15, 17], { 'text-color': p['text-2'] }),
    shield('s', ['S', 'K'], 'shield-s', '#101A1B', 11.5, 11),
    shield('b', ['B'], 'shield-b', '#101A1B', 9, 11.5),
    place(3, 8.6, 16, [8, 12.5, 14, 19]),
    shield('a', ['A'], 'shield-a', '#FFFFFF', 7, 12),
  ] };
}

const isCat = (...c) => ['in', ['get', 'cat'], ['literal', c]];
const icon = (theme, sel) => ['concat', 'm-', ['get', 'cat'], ['case', ['get', 'fav'], '-fav', ''], sel ? '-sel-' : '-', theme];

/** Ebenen für alles, was die App selbst einzeichnet */
function overlay(p, theme) {
  const halo = { 'text-color': p.text, 'text-halo-color': p.halo, 'text-halo-width': 1.8 };
  const size = (...s) => ['interpolate', ['linear'], ['zoom'], ...s];
  const pts = (id, filter, minzoom, layout) => ({
    id, type: 'symbol', source: 'points', minzoom, filter, paint: halo,
    layout: {
      'icon-image': icon(theme), 'icon-size': size(7, .6, 11, .8, 15, 1), 'symbol-sort-key': ['get', 'prio'], 'text-font': SEMI, 'text-size': 12.5, 'text-anchor': 'top', 'text-offset': [0, 1.15],
      'text-max-width': 9, 'text-line-height': 1.05, 'text-optional': true, 'text-padding': 3, ...layout,
    },
  });
  const nameFrom = z => ['step', ['zoom'], '', z, ['get', 'name']];
  const plain = ['all', ['!', ['get', 'fav']], ['!', ['get', 'sel']]];
  const znaIcon = { 'icon-size': size(7, .7, 11, 1, 15, 1.15), 'icon-allow-overlap': true, 'icon-padding': 0 };
  const znaText = {
    'icon-image': '', 'text-optional': false, 'text-font': BOLD, 'text-size': 13.5, 'text-offset': size(8.8, ['literal', [0, 1.5]], 11, ['literal', [0, 1.7]], 15, ['literal', [0, 1.95]]), 'text-padding': 0,
    'text-field': ['step', ['zoom'], '', 8.8, ['get', 'time'], 11.5, ['concat', ['get', 'time'], ['case', ['!=', ['get', 'time'], ''], '\n', ''], ['get', 'name']]],
  };
  const line = (id, source, paint, x) => ({ id, type: 'line', source, ...x, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint });
  return {
    lines: [
      line('route-casing', 'route', { 'line-color': p['route-casing'], 'line-width': w(7, 9, 12, 22) }),
      line('route-line', 'route', { 'line-color': p.route, 'line-width': w(4, 5.5, 7.5, 15) }),
      line('works-line', 'works', { 'line-color': ['case', ['get', 'closed'], '#D3202B', '#E8771A'], 'line-width': w(2, 3, 4, 8), 'line-dasharray': [1, 1.6] }, { filter: isLine }),
      { id: 'user-acc', type: 'fill', source: 'user', filter: isPoly, paint: { 'fill-color': p.user, 'fill-opacity': .13 } },
    ],
    places: [
      pts('pts-other', ['all', plain, isCat('hub', 'rp', 'fw', 'pol', 'sch', 'bhf', 'az', 'pfl')], 8.5, { 'icon-padding': size(9, 10, 13, 2), 'text-field': nameFrom(14.5) }),
      pts('pts-mid', ['all', plain, isCat('rw', 'own')], 9, { 'icon-padding': size(9, 5, 13, 1), 'text-field': nameFrom(13) }),
      pts('pts-kh', ['all', plain, isCat('kh')], 8.3, { 'icon-padding': 1, 'text-field': nameFrom(11.5) }),
      pts('pts-zna-2-text', ['all', plain, isCat('zna'), ['get', 'twin']], 13.5, znaText),
      pts('pts-zna-text', ['all', plain, isCat('zna'), ['!', ['get', 'twin']]], 8.8, znaText),
    ],
    symbols: [
      { id: 'limits', type: 'symbol', source: 'limits', minzoom: 9, filter: ['!', ['get', 'bad']],
        layout: { 'icon-image': 'limit-ok', 'icon-text-fit': 'both', 'icon-text-fit-padding': [2, 6, 2, 6], 'text-field': ['get', 'label'], 'text-font': BOLD, 'text-size': 12 }, paint: { 'text-color': '#101A1B' } },
      { id: 'works', type: 'symbol', source: 'works', filter: ['==', ['geometry-type'], 'Point'], minzoom: 7,
        layout: { 'icon-image': ['case', ['get', 'closed'], 'closed', 'works'], 'icon-size': size(7, .65, 12, 1), 'icon-allow-overlap': ['step', ['zoom'], false, 11, true], 'symbol-sort-key': ['case', ['get', 'closed'], 0, 1] } },
      pts('pts-fav', ['all', ['get', 'fav'], ['!', ['get', 'sel']]], 5, { 'icon-size': size(7, .75, 11, .95, 15, 1.1), 'icon-allow-overlap': true, 'text-field': nameFrom(10.5) }),
      pts('pts-zna-2', ['all', plain, isCat('zna'), ['get', 'twin']], 13.5, znaIcon),
      pts('pts-zna', ['all', plain, isCat('zna'), ['!', ['get', 'twin']]], 5, znaIcon),
      { id: 'limits-bad', type: 'symbol', source: 'limits', filter: ['get', 'bad'],
        layout: { 'icon-image': 'limit-bad', 'icon-allow-overlap': true, 'text-allow-overlap': true, 'text-field': ['get', 'num'], 'text-font': BOLD, 'text-size': 13 }, paint: { 'text-color': '#101A1B' } },
      { id: 'user', type: 'symbol', source: 'user', filter: ['==', ['geometry-type'], 'Point'],
        layout: { 'icon-image': ['case', ['get', 'dir'], 'user-dir-' + theme, 'user-' + theme], 'icon-rotate': ['get', 'heading'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true } },
      pts('pts-sel', ['get', 'sel'], 0, { 'icon-image': icon(theme, true), 'icon-size': 1, 'icon-allow-overlap': true, 'text-allow-overlap': true, 'text-font': BOLD, 'text-size': 14, 'text-offset': [0, 1.7], 'text-field': ['get', 'name'] }),
    ],
  };
}

/** Ebenen mit antippbaren Zielen */
export const HIT_LAYERS = ['pts-sel', 'pts-zna', 'pts-zna-2', 'pts-zna-text', 'pts-zna-2-text', 'pts-fav', 'pts-kh', 'pts-mid', 'pts-other', 'works', 'limits-bad', 'limits'];

/**
 * @param {'light'|'dark'} theme
 * @param {{tiles:string[],minzoom:number,maxzoom:number,bounds:number[]}|null} tiles  null = keine Kacheln (nur eigene Ebenen)
 * @param {Object<string, object>} data  GeoJSON je Quelle
 */
export function buildStyle(theme, tiles, data) {
  const p = palette(theme), o = overlay(p, theme), l = labels(p);
  const sources = Object.fromEntries(Object.entries(data).map(([k, d]) => [k, { type: 'geojson', data: d }]));
  if (tiles) sources.tiles = { type: 'vector', ...tiles };
  return {
    version: 8, sources, transition: { duration: 0 },
    'font-faces': { 'Barlow 600': face(600), 'Barlow 700': face(700) },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': p.bg } },
      ...(tiles ? base(p, theme) : []), ...o.lines, ...(tiles ? l.rest : []), ...o.places, ...(tiles ? l.towns : []), ...o.symbols,
    ],
  };
}
