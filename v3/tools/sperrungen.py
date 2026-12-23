#!/usr/bin/env python3
"""Amtliche Sperrungen Sachsen -> v3/data/sperrungen.json (nur Standardbibliothek).

Quelle: LASuV, Baustelleninformationssystem Sachsen. Lizenz und Belege: quellen_sperrungen.md
Die Quelle erlaubt keinen Direktabruf aus dem Browser (kein CORS), deshalb dieser Umweg.
Autobahnen fehlen absichtlich: die fragt die App live bei der Autobahn GmbH ab.

Aufruf: python3 v3/tools/sperrungen.py [zip-Datei]
"""
import io, json, math, pathlib, re, sys, urllib.request, zipfile

URL = 'https://www.list.smwa.sachsen.de/gdi/download/baustelleninfo/Baustelleninfo_Sachsen_geojson.zip'
OUT = pathlib.Path(__file__).resolve().parent.parent / 'data' / 'sperrungen.json'
ARTEN = set('DFGCNBA')  # ohne O (Halteverbot)


def wgs84(e, n, lon0=15.0):
    """UTM 33N (ETRS89) -> Breite, Länge; Krüger-Reihe, Fehler unter 1 m"""
    a, f = 6378137.0, 1 / 298.257222101
    k = f / (2 - f)
    A = a / (1 + k) * (1 + k**2 / 4 + k**4 / 64)
    xi, eta = n / (0.9996 * A), (e - 500000) / (0.9996 * A)
    b = (k / 2 - 2 * k**2 / 3 + 37 * k**3 / 96, k**2 / 48 + k**3 / 15, 17 * k**3 / 480)
    x = xi - sum(c * math.sin(2 * j * xi) * math.cosh(2 * j * eta) for j, c in enumerate(b, 1))
    y = eta - sum(c * math.cos(2 * j * xi) * math.sinh(2 * j * eta) for j, c in enumerate(b, 1))
    chi = math.asin(math.sin(x) / math.cosh(y))
    d = (2 * k - 2 * k**2 / 3 - 2 * k**3, 7 * k**2 / 3 - 8 * k**3 / 5, 56 * k**3 / 15)
    lat = chi + sum(c * math.sin(2 * j * chi) for j, c in enumerate(d, 1))
    return math.degrees(lat), lon0 + math.degrees(math.atan2(math.sinh(y), math.cos(x)))


def simplify(p, tol=4.0):
    """Douglas-Peucker in Metern (UTM)"""
    if len(p) < 3:
        return p
    (ax, ay), (bx, by) = p[0], p[-1]
    L = math.hypot(bx - ax, by - ay)
    d = [abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / L if L else math.hypot(x - ax, y - ay) for x, y in p]
    i = max(range(len(p)), key=d.__getitem__)
    return simplify(p[:i + 1], tol)[:-1] + simplify(p[i:], tol) if d[i] > tol else [p[0], p[-1]]


def text(v, n=140):
    v = re.sub(r'\s+', ' ', str(v or '')).strip()
    return v if len(v) <= n else v[:n - 1].rstrip() + '…'


def zeit(v):
    """'04.05.2026  06 Uhr' -> '2026-05-04T06'"""
    m = re.match(r'(\d\d)\.(\d\d)\.(\d{4})(?:\s+(\d\d) Uhr)?', v or '')
    return f'{m[3]}-{m[2]}-{m[1]}' + (f'T{m[4]}' if m[4] else '') if m else ''


def main():
    if len(sys.argv) > 1:
        raw = pathlib.Path(sys.argv[1]).read_bytes()
    else:
        with urllib.request.urlopen(URL, timeout=60) as r:
            raw = r.read()
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        name = next(n for n in z.namelist() if 'Sperrungen' in n and n.endswith('.geojson'))
        data = json.loads(z.read(name).decode('utf-8-sig'))
    if '25833' not in json.dumps(data.get('crs')):
        sys.exit('Unerwartetes Koordinatensystem')
    stamp, items = '', {}
    for f in data['features']:
        p, g = f['properties'], f.get('geometry') or {}
        stamp = max(stamp, p.get('time_stamp') or '')
        if p.get('Strassenklasse') == 'A' or p.get('Sperrung_Art') not in ARTEN:
            continue
        if g.get('type') != 'LineString':
            sys.exit(f'Unbekannte Geometrie {g.get("type")}: {p.get("ID")}')  # nie still weglassen, sonst fehlt eine Sperrung
        line = [[round(c, 5) for c in wgs84(*q)] for q in simplify([tuple(q[:2]) for q in g['coordinates']])]
        if not all(49.9 < a < 52 and 11.5 < b < 15.5 for a, b in line):
            sys.exit(f'Koordinate ausserhalb Sachsens: {p.get("ID")}')
        it = dict(id=str(p.get('ID') or ''), art=p['Sperrung_Art'], was=text(p.get('Sperrung_Art_Klartext')), kl=p.get('Strassenklasse') or '',
                  str=text(p.get('Strasse')), ort=text(p.get('Ort')), lage=text(p.get('Ortslage')), grund=text(p.get('Sperrung_Grund')),
                  von=zeit(p.get('Sperrung_von')), bis=zeit(p.get('Sperrung_bis')))
        key = json.dumps(it, sort_keys=True)  # eine Maßnahme, mehrere Teilstücke
        lines = items.setdefault(key, {**it, 'lines': []})['lines']
        if line not in lines and line[::-1] not in lines:
            lines.append(line)
    if len(items) < 50:
        sys.exit(f'Nur {len(items)} Einträge, alte Datei bleibt')
    if not re.match(r'\d{8}', stamp):
        sys.exit('Stand der Daten fehlt')
    stand = f'{stamp[:4]}-{stamp[4:6]}-{stamp[6:8]}'
    out = {'stand': stand, 'quelle': 'Landesamt für Straßenbau und Verkehr des Landes Sachsen, Baustelleninformationssystem Sachsen (dl-de/by-2-0, Daten bearbeitet)', 'items': list(items.values())}
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{len(items)} Maßnahmen, Stand {stand}, {OUT.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
