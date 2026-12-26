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

/** Suchtext: wie norm(), Satzzeichen werden Wortgrenzen, „Str.“ wird „Strasse“ */
export const clean = s => norm(s).replace(/str\./g, 'strasse ').replace(/[^a-z0-9ąćęłńóśźżčřšžěďťňů]+/g, ' ').trim();

/** Tippfehler-Abstand (mit Buchstabendrehern) zwischen w und dem besten Wortanfang von t */
export function typoDist(w, t) {
  let prev2 = null, prev = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= w.length; i++) {
    const cur = [i];
    for (let j = 1; j <= t.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (w[i - 1] === t[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && w[i - 1] === t[j - 2] && w[i - 2] === t[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
    }
    prev2 = prev; prev = cur;
  }
  return Math.min(...prev);
}

// ---------- Koordinaten zum Durchsagen ----------
const A = 6378137, F = 1 / 298.257223563, N = F / (2 - F), K0 = 0.9996;   // WGS 84
const AM = A / (1 + N) * (1 + N * N / 4 + N ** 4 / 64);
const ALPHA = [N / 2 - 2 * N * N / 3 + 5 * N ** 3 / 16, 13 * N * N / 48 - 3 * N ** 3 / 5, 61 * N ** 3 / 240];
/** WGS 84 → UTM {zone, band, e, n} in Metern (Krüger-Reihe, auf Millimeter genau). Ohne die Sonderzonen um Norwegen. */
export function utm(lat, lon) {
  const zone = Math.min(60, Math.floor(((lon + 180) % 360 + 360) % 360 / 6) + 1);
  const p = lat * rad, l = (lon - (zone * 6 - 183)) * rad, c = 2 * Math.sqrt(N) / (1 + N);
  const t = Math.sinh(Math.atanh(Math.sin(p)) - c * Math.atanh(c * Math.sin(p)));
  const xi = Math.atan2(t, Math.cos(l)), eta = Math.atanh(Math.sin(l) / Math.hypot(1, t));
  let e = eta, n = xi;
  ALPHA.forEach((a, i) => { const j = 2 * (i + 1); e += a * Math.cos(j * xi) * Math.sinh(j * eta); n += a * Math.sin(j * xi) * Math.cosh(j * eta); });
  return { zone, band: 'CDEFGHJKLMNPQRSTUVWXX'[Math.max(0, Math.min(20, Math.floor((lat + 80) / 8)))], e: 500000 + K0 * AM * e, n: (lat < 0 ? 1e7 : 0) + K0 * AM * n };
}
/**
 * Ein Standort in den drei Schreibweisen, die Leitstelle und Hubschrauber verstehen.
 * @returns {{dd:string, dmm:string, utm:string}} z. B. {dd: '51.10440, 13.64280', dmm: 'N 51° 06,264′ E 013° 38,568′', utm: '33U 404982 5662311'}
 */
export function fmtCoords(lat, lon) {
  // Minuten erst als ganze Tausendstel runden, sonst entsteht „59,9996 → 60,000“
  const part = (v, pos, neg, w) => {
    const k = Math.round(Math.abs(v) * 60000), d = Math.floor(k / 60000), m = k % 60000;
    return `${v < 0 ? neg : pos} ${String(d).padStart(w, '0')}° ${String(Math.floor(m / 1000)).padStart(2, '0')},${String(m % 1000).padStart(3, '0')}′`;
  };
  const u = utm(lat, lon);
  return {
    dd: `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
    dmm: `${part(lat, 'N', 'S', 2)} ${part(lon, 'E', 'W', 3)}`,
    utm: `${u.zone}${u.band} ${String(Math.round(u.e)).padStart(6, '0')} ${String(Math.round(u.n)).padStart(7, '0')}`,
  };
}
