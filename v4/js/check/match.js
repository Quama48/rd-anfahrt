// Liegt eine Meldung wirklich auf der Route? Nähe allein reicht nicht: Querstraßen, Brücken und die Gegenfahrbahn sind auch nah.
const rad = Math.PI / 180;

/**
 * Länge (km), die `line` gemeinsam mit `route` verläuft. Beide [[lat,lon],…] in Fahrtrichtung.
 * @param {{radius?:number, oneWay?:boolean}} opt radius in km; oneWay: nur gleiche Fahrtrichtung zählt
 */
export function overlap(line, route, { radius = 0.03, oneWay = false } = {}) {
  if (!line?.length || !route || route.length < 2) return 0;
  const kx = 111.32 * Math.cos(line[0][0] * rad), ky = 110.57;
  const xy = p => [p[1] * kx, p[0] * ky];
  const L = line.map(xy);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of L) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  x0 -= radius; x1 += radius; y0 -= radius; y1 += radius;
  // Nur Routenabschnitte im Umkreis der Meldung vergleichen
  const segs = [];
  for (let i = 1; i < route.length; i++) {
    const [ax, ay] = xy(route[i - 1]), [bx, by] = xy(route[i]);
    if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) continue;
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    if (len) segs.push([ax, ay, dx, dy, len]);
  }
  if (!segs.length) return 0;
  let sum = 0;
  for (let i = 1; i < L.length; i++) {
    const [ax, ay] = L[i - 1], dx = L[i][0] - ax, dy = L[i][1] - ay, len = Math.hypot(dx, dy);
    if (!len) continue;
    const n = Math.max(1, Math.ceil(len / 0.02));
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n, px = ax + dx * t, py = ay + dy * t;
      const hit = segs.some(([sx, sy, ex, ey, el]) => {
        const cos = (dx * ex + dy * ey) / (len * el);
        if ((oneWay ? cos : Math.abs(cos)) < 0.7) return false; // mehr als 45° Abweichung
        const u = Math.max(0, Math.min(1, ((px - sx) * ex + (py - sy) * ey) / (el * el)));
        return Math.hypot(px - sx - u * ex, py - sy - u * ey) <= radius;
      });
      if (hit) sum += len / n;
    }
  }
  return sum;
}

/** Länge einer Linie in km */
export function lineKm(line) {
  let s = 0;
  for (let i = 1; i < line.length; i++) s += Math.hypot((line[i][1] - line[i - 1][1]) * 111.32 * Math.cos(line[i][0] * rad), (line[i][0] - line[i - 1][0]) * 110.57);
  return s;
}
