// Geometrie und Formatierung. Reine Funktionen, auch in Node testbar.
const R = 6371, rad = Math.PI / 180;

/** Luftlinie in km */
export function km(aLat, aLon, bLat, bLon) {
  const dp = (bLat - aLat) * rad, dl = (bLon - aLon) * rad;
  const x = Math.sin(dp / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
export const dist = (a, b) => km(a.lat, a.lon, b.lat, b.lon);

const DIRS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
/** Himmelsrichtung von a nach b, z. B. "SO" */
export function bearing(a, b) {
  const y = Math.sin((b.lon - a.lon) * rad) * Math.cos(b.lat * rad);
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad);
  return DIRS[Math.round(((Math.atan2(y, x) / rad) + 360) % 360 / 45) % 8];
}

const de = (n, d) => n.toFixed(d).replace('.', ',');
export function fmtKm(d) { return d < 1 ? Math.round(d * 100) * 10 + ' m' : (d < 10 ? de(d, 1) : Math.round(d)) + ' km'; }
/** Fahrzeit: [Zahl, Einheit], damit die Zahl groß gesetzt werden kann */
export function fmtMin(m) {
  m = Math.max(1, Math.round(m));
  return m < 60 ? [String(m), 'min'] : [Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'), 'h'];
}
export const fmtM = v => de(v, 2) + ' m';

/** Vergröbern auf rund 1 km: das Einzige, was an Claude gehen darf */
export const coarse = p => ({ lat: +p.lat.toFixed(2), lon: +p.lon.toFixed(2) });

/** Abstand Punkt–Strecke in km (flache Näherung, reicht für Sachsen) */
export function distToSeg(p, a, b) {
  const kx = 111.32 * Math.cos(a.lat * rad), ky = 110.57;
  const ax = a.lon * kx, ay = a.lat * ky, dx = b.lon * kx - ax, dy = b.lat * ky - ay;
  const px = p.lon * kx - ax, py = p.lat * ky - ay;
  const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - t * dx, py - t * dy);
}
/** Abstand zu einer Linie [[lat,lon],…] in km */
export function distToLine(p, coords) {
  let best = Infinity;
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1], b = coords[i];
    // Weit entfernte Abschnitte überspringen
    if (Math.min(a[0], b[0]) - p.lat > best / 110 || p.lat - Math.max(a[0], b[0]) > best / 110) continue;
    best = Math.min(best, distToSeg(p, { lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] }));
  }
  return best;
}

/** Koordinaten oder Google-/Apple-Maps-Link → {lat, lon} | null */
export function parseCoords(s) {
  s = String(s || '').trim(); if (!s) return null;
  try { s = decodeURIComponent(s); } catch { /* unverändert weiter */ }
  const pats = [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
    /[?&](?:q|ll|query|destination|daddr|center|coordinate)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/, /(-?\d{1,2}[.,]\d{3,})\s*[,; ]\s*(-?\d{1,3}[.,]\d{3,})/];
  for (const re of pats) {
    const m = s.match(re); if (!m) continue;
    const a = parseFloat(m[1].replace(',', '.')), b = parseFloat(m[2].replace(',', '.'));
    if (a > 47 && a < 56 && b > 5 && b < 16) return { lat: a, lon: b };
    if (b > 47 && b < 56 && a > 5 && a < 16) return { lat: b, lon: a };
  }
  return null;
}

/** Suchtext vereinheitlichen: klein, ohne Umlaut-Punkte, ß → ss */
export const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
