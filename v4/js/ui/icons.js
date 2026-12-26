// Eigener Symbolsatz (24er Raster, Strich 2, runde Enden, currentColor). Keine Marken, keine Schutzzeichen.
import { esc, raw } from '../core/dom.js';

const dot = (x, y, r = 1.3) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
const p = d => `<path d="${d}"/>`;
const c = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const r = (x, y, w, h, rx = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
const STAR = 'M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.2 6.1L12 17l-5.500 2.900 1.2-6.100-4.500-4.200 6.1-.8z';

const PATHS = {
  // Kategorien
  kh:  r(4, 4, 16, 17) + p('M9 9v7M15 9v7M9 12.500h6') + p('M2 21h20'),
  zna: p('M13 3h6a2 2 0 012 2v14a2 2 0 01-2 2h-6') + p('M2.500 12H15M10.500 7.500L15 12l-4.500 4.500'),
  rw:  p('M3 11l9-7 9 7') + p('M5 10v11h14V10') + p('M8 21v-7h8v7M8 17.500h8'),
  hub: p('M3 4h18M12 4v4') + p('M9 8h4a6 6 0 016 6v1a1 1 0 01-1 1h-7a5 5 0 01-5-5V9a1 1 0 011-1zM7 11H3V8') + p('M9 16v4M15 16v4M6 20h13'),
  rp:  p('M12 22s-7-6.200-7-12a7 7 0 0114 0c0 5.800-7 12-7 12z') + p('M12 7v6M9 10h6'),
  pfl: p('M3 19V6M3 15h18v4M21 15v-3a3 3 0 00-3-3h-7v6') + c(7, 11.500, 1.800),
  az:  p('M6 3L4 21M18 3l2 18') + p('M12 4v2M12 10v3M12 17v3'),
  fw:  p('M12 3c1 4 6 6 6 11.500a6 6 0 01-12 0c0-2.500 1.200-4 2.500-5 0 2 1 3 2 3C12 10 10.500 7 12 3z'),
  pol: p('M12 3l8 3v5c0 5-3.500 8.500-8 10-4.500-1.500-8-5-8-10V6z') + p('M12 8.500l1.100 2.300 2.500.3-1.800 1.700.5 2.500-2.300-1.200-2.300 1.200.5-2.500-1.800-1.700 2.500-.3z'),
  sch: p('M2 9l10-5 10 5-10 5z') + p('M6 11.500V17c3 2.700 9 2.700 12 0v-5.500M22 9v6'),
  bhf: r(5, 3, 14, 14, 3) + p('M5 10h14M9 17l-3 4M15 17l3 4') + dot(9, 13.500) + dot(15, 13.500),
  own: p('M12 22s-7-6.200-7-12a7 7 0 0114 0c0 5.800-7 12-7 12z') + c(12, 10, 2.500),

  // Bedienung
  search: c(11, 11, 7) + p('M16.200 16.200L21 21'),
  close: p('M6 6l12 12M18 6L6 18'),
  back: p('M19 12H5M11 6l-6 6 6 6'),
  chevron: p('M9 5l7 7-7 7'),
  plus: p('M12 5v14M5 12h14'),
  check: p('M4 12.500l5 5L20 6.500'),
  settings: p('M4 6h9M19 6h1M4 12h1M11 12h9M4 18h9M19 18h1') + c(16, 6, 2.500) + c(8, 12, 2.500) + c(16, 18, 2.500),
  star: p(STAR),
  'star-fill': `<path d="${STAR}" fill="currentColor"/>`,
  navigate: `<path d="M20.500 3.500L14 21l-3-8-8-3z" fill="currentColor"/>`,
  locate: c(12, 12, 6.500) + p('M12 2v3.500M12 18.500V22M2 12h3.500M18.500 12H22') + dot(12, 12, 2.500),
  compass: c(12, 12, 9) + p('M15.500 8.500l-2 5-5 2 2-5z'),
  layers: p('M12 3l9 5-9 5-9-5z') + p('M3 12.500l9 5 9-5M3 16.500l9 5 9-5'),
  route: c(6, 18, 2.500) + c(18, 6, 2.500) + p('M8.500 18H16a3 3 0 000-6H8a3 3 0 010-6h7.500'),
  warning: p('M12 3.500L22 20.500H2z') + p('M12 10v4.500') + dot(12, 17.500),
  closed: c(12, 12, 9) + p('M7 12h10'),
  works: p('M9.500 4h5L18 19H6z') + p('M3 21h18M8.400 9h7.200M7.200 14h9.600'),
  height: p('M4 3h16M4 21h16M12 6v12M8.500 9.500L12 6l3.500 3.500M8.500 14.500L12 18l3.500-3.500'),
  width: p('M3 4v16M21 4v16M6 12h12M9.500 8.500L6 12l3.500 3.500M14.500 8.500L18 12l-3.500 3.500'),
  note: p('M6 3h9l4 4v14H6z') + p('M14 3v5h5M9.500 12.500h6M9.500 16.500h6'),
  edit: p('M4 20l1-4.500L16 4.500a2.100 2.100 0 013.500 3L8.500 19zM14 6.500l3.500 3.500'),
  trash: p('M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6'),
  share: p('M12 15V3M7.500 7.500L12 3l4.500 4.500M8 11H5v10h14V11h-3'),
  copy: r(9, 9, 11, 12) + p('M15 5V3H4v13h2'),
  lock: r(5, 11, 14, 10) + p('M8 11V8a4 4 0 018 0v3') + dot(12, 16, 1.600),
  unlock: r(5, 11, 14, 10) + p('M8 11V7a4 4 0 017.800-1.200') + dot(12, 16, 1.600),
  faceid: p('M3 8V5a2 2 0 012-2h3M16 3h3a2 2 0 012 2v3M21 16v3a2 2 0 01-2 2h-3M8 21H5a2 2 0 01-2-2v-3') + p('M8.500 9v1.500M15.500 9v1.500M12.500 9v4h-1M8.500 15.500c2 1.700 5 1.700 7 0'),
  info: c(12, 12, 9) + p('M12 11v6') + dot(12, 7.500),
  refresh: p('M20 12a8 8 0 11-2.600-5.900M20 3v5h-5'),
  download: p('M12 3v12M7 10.500l5 5 5-5M4 20h16'),
  upload: p('M12 16V4M7 8.500l5-5 5 5M4 20h16'),
  plan: r(3, 3, 18, 18) + p('M3 14h7V8h5v13M15 11h6'),
  expand: p('M14 4h6v6M20 4l-6 6M10 20H4v-6M4 20l6-6'),
  sun: c(12, 12, 4) + p('M12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M4.900 4.900l1.800 1.800M17.300 17.300l1.800 1.800M4.900 19.100l1.800-1.800M17.300 6.700l1.800-1.800'),
  moon: p('M20 14.500A8.500 8.500 0 019.500 4a8.500 8.500 0 1010.500 10.500z'),
  'apple-maps-neutral': p('M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15'),
  'claude-neutral': p('M4 4h16v13H11l-5 4v-4H4z') + dot(8.500, 10.500) + dot(12, 10.500) + dot(15.500, 10.500),
  clock: c(12, 12, 9) + p('M12 7v5l3.500 2'),
  phone: p('M5 4h4l2 5-2.500 1.500a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z'),
  road: p('M4 5h13l3.500 3.500L17 12H4zM11 12v9M11 2.500V5'),
  base: p('M3 11l9-7 9 7M5 9.500V21h14V9.500') + p('M9 15l2.200 2.200L15.500 13'),
  offline: p('M3 9a14 14 0 0118 0M6.500 13a9 9 0 0111 0M10 16.800a4 4 0 014 0') + dot(12, 20, 1.500) + p('M4 3l16 18'),
};

export const ICON_NAMES = Object.keys(PATHS);

/** Symbol als Markup. Ohne label ist es Dekoration (aria-hidden). Unbekannter Name → Info-Zeichen. */
export function icon(name, { size = 24, label } = {}) {
  const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
  return raw(`<svg class="icon" width="${+size}" height="${+size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false" ${a11y}>${PATHS[name] || PATHS.info}</svg>`);
}

// Kartenpunkte: nur Notaufnahme ist rot, Klinik blaugrau mit H, Rest ruhig. Form UND Farbe unterscheiden.
// Nur Notaufnahme (rot) und Autobahn (blau) tragen Farbe; der Rest unterscheidet sich über Form und Symbol
const TINT = { az: '#1457B8', own: '#EEF5F3', pfl: '#4A5F60' };

/**
 * Karten-Sprite als SVG-String (40×40, ausgewählt 52×52; Anker = Mitte). `scale` für Retina (dazu pixelRatio = scale).
 * @param {string} cat  Schlüssel aus CATS
 */
export function markerSvg(cat, { fav = false, selected = false, theme = 'dark', scale = 1 } = {}) {
  const dark = theme === 'dark';
  const ring = selected ? '#FFC800' : dark ? '#F4F7F6' : '#FFFFFF';
  const edge = dark ? '#06100F' : '#1C2B2C';
  const main = cat === 'zna' || cat === 'kh';
  const fill = cat === 'zna' ? '#D3202B' : cat === 'kh' ? (dark ? '#D9E4E3' : '#2F474A') : TINT[cat] || TINT.pfl;
  const ink = cat === 'own' || (cat === 'kh' && dark) ? '#101A1B' : '#FFFFFF';
  // Grundform in 40er Raster: Klinik/Notaufnahme eckig, Eigene als Raute, Autobahn-Anschluss als Schild, Rest rund
  const s = cat === 'zna' ? 30 : cat === 'kh' ? 26 : 0;
  const shape = attrs => s ? `<rect x="${20 - s / 2}" y="${20 - s / 2}" width="${s}" height="${s}" rx="7" ${attrs}/>`
    : cat === 'own' ? `<path d="M20 4.500L35.500 20 20 35.500 4.500 20z" ${attrs}/>`
    : cat === 'az' ? `<path d="M12 8h16l7 12-7 12H12L5 20z" ${attrs}/>`
    : `<circle cx="20" cy="20" r="12.500" ${attrs}/>`;
  const glyph = main
    ? `<path d="${cat === 'zna' ? 'M13.500 12v16M26.500 12v16M13.500 20h13' : 'M15 13.500v13M25 13.500v13M15 20h10'}" fill="none" stroke="${ink}" stroke-width="${cat === 'zna' ? 4.500 : 3.800}" stroke-linecap="round"/>`
    : `<g transform="translate(11.600 11.600) scale(.7)" fill="none" stroke="${ink}" color="${ink}" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round">${PATHS[cat === 'own' ? 'plus' : cat] || PATHS.info}</g>`;
  const star = fav ? `<path transform="translate(24 0) scale(.68)" d="${STAR}" fill="#FFC800" stroke="${edge}" stroke-width="2.500" stroke-linejoin="round"/>` : '';
  const px = (selected ? 52 : 40) * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 40 40">`
    + shape(`fill="none" stroke="${edge}" stroke-opacity=".55" stroke-width="${selected ? 8 : 5}" stroke-linejoin="round"`)
    + shape(`fill="${fill}" stroke="${ring}" stroke-width="${selected ? 4 : 2}" stroke-linejoin="round"`)
    + glyph + star + '</svg>';
}
