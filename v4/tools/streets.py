#!/usr/bin/env python3
"""Straßennamen für die Offline-Suche: OSM-Auszug -> data/streets.bin (ohne Hausnummern).

  python3 -I v4/tools/streets.py strassen.osm.pbf
  strassen = Auszug mit allen highway-Wegen (Sachsen + Rand):   osmium tags-filter sachsen.osm.pbf w/highway -o strassen.osm.pbf
  Vorher tools/gemeinden.py laufen lassen: Die Orte kommen aus data/gemeinden.json und data/places.json.

Warum eine eigene Datei: Das Routing-Netz (roads.bin) lässt kurze Wohn-Sackgassen, Fußgängerzonen und die meisten benannten
Zufahrten weg. Gemessen am 26.12.2026: Es kennt 94,0 % der benannten Wohn- und Durchgangsstraßen (je Ort gezählt), 57 % der
benannten Zufahrten, 50 % der Fußgängerzonen. Im Einsatz zählt gerade die kleine Sackgasse.

Ein Eintrag je Straße und Ort: Wege gleichen Namens in derselben Gemeinde, die höchstens LINK Meter auseinanderliegen, sind eine
Straße. Der Punkt liegt auf der Straße, nahe ihrer Mitte. Ort und Ortsteil nach derselben Regel wie catalog.areaLabel
(Gemeindegrenze, dazu der nächste Ortspunkt derselben Gemeinde bis 2 km; außerhalb der Grenzen der nächste Ort dort), damit
Straßentreffer und „Mein Standort“ denselben Ort nennen.

streets.bin (Little Endian, Aufbau wie roads.bin): u32 headerLen, JSON-Header (mit Leerzeichen auf 4 Byte aufgefüllt), dann Arrays.
  Header {v:1, date, n, lat0, lon0, qlat, qlon, names:[…], towns:[…], arrays:{…}}        names sortiert; towns[0] = ''
  count u16 (je Name): Die Straßen stehen in der Reihenfolge der Namen hintereinander
  lat, lon u16: Breite = lat0 + lat·qlat, Länge = lon0 + lon·qlon (Raster rund 5 m, Ziel ≤ 2 MB)
  town, sub u16 (Index in towns: Ort und Ortsteil, 0 = keiner) · kind u8 (0 Straße, 1 Zufahrt/Fußgängerzone, 2 Wald-/Feldweg)
Braucht pyosmium und numpy.
"""
import json, math, struct, sys
from array import array
from collections import defaultdict
from datetime import date
from pathlib import Path
import numpy as np
import osmium

OUT = Path(__file__).resolve().parents[1] / "data"
KIND = {**{k: 0 for k in ("motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "road",
                          "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link")},
        "service": 1, "pedestrian": 1, "track": 2}
LINK = 400          # m: so weit dürfen Stücke einer Straße auseinanderliegen (Kreisel, Brücke mit eigenem Namen)
STEP = 120          # m: Abstand der Stützpunkte
SHORT = 200         # m: kürzere Reste neben einer längeren gleichnamigen Straße (Ortsgrenze) sind kein eigener Treffer
KY = 111.2


def nearest(lat, lon, plat, plon, max_km):
    """Index des nächsten Orts je Punkt, -1 wenn weiter als max_km (Luftlinie wie im Katalog)"""
    out = np.full(len(lat), -1, np.int32)
    for i in range(0, len(lat), 2000):
        a, o = lat[i:i + 2000, None], lon[i:i + 2000, None]
        d = np.hypot((a - plat[None, :]) * KY, (o - plon[None, :]) * KY * np.cos(np.radians(a)))
        j = d.argmin(1)
        out[i:i + 2000] = np.where(d[np.arange(len(j)), j] <= max_km, j, -1)
    return out


def borders():
    """data/gemeinden.json → [(name, [ring (n×2: lat, lon)…], bbox)]"""
    d = json.loads((OUT / "gemeinden.json").read_text())
    out = []
    for name, rings in d["g"]:
        rs = [np.cumsum(np.array(r, np.int64).reshape(-1, 2), axis=0) * d["q"] for r in rings]
        allp = np.concatenate(rs)
        out.append((name, rs, (allp[:, 0].min(), allp[:, 1].min(), allp[:, 0].max(), allp[:, 1].max())))
    return out


def muni_of(munis, lat, lon):
    """Index der Gemeinde je Punkt (-1 = keine); ungerade Zahl von Ringen = innen, wie im Katalog"""
    out = np.full(len(lat), -1, np.int32)
    for k, (_, rings, (s, w, n, e)) in enumerate(munis):
        idx = np.nonzero((lat >= s) & (lat <= n) & (lon >= w) & (lon <= e) & (out < 0))[0]
        if not len(idx): continue
        y, x, inside = lat[idx], lon[idx], np.zeros(len(idx), bool)
        for r in rings:
            y1, x1, y2, x2 = r[:, 0], r[:, 1], np.roll(r[:, 0], 1), np.roll(r[:, 1], 1)
            for a in range(0, len(r), 400):      # in Stücken, sonst wird die Matrix bei Großstädten zu groß
                sl = slice(a, a + 400)
                cross = ((y1[sl][None] > y[:, None]) != (y2[sl][None] > y[:, None])) & \
                        (x[:, None] < (x2[sl] - x1[sl])[None] * (y[:, None] - y1[sl][None]) / np.where(y2[sl] == y1[sl], 1, y2[sl] - y1[sl])[None] + x1[sl][None])
                inside ^= (cross.sum(1) % 2).astype(bool)
        out[idx[inside]] = k
    return out


def read(pbf):
    """Benannte Wege: name, kind, Länge, Stützpunkte (flach)"""
    names, kinds, length, off, pts = [], array("B"), array("f"), array("I", [0]), array("d")
    for o in osmium.FileProcessor(pbf).with_locations().with_filter(osmium.filter.KeyFilter("highway")):
        if not o.is_way(): continue
        t = o.tags
        kind, name = KIND.get(t.get("highway")), (t.get("name") or "").strip()
        if kind is None or not name: continue        # auch Flächen (Wendeplatz, Platz): Der Name zählt
        p = [(n.location.lat, n.location.lon) for n in o.nodes if n.location.valid()]
        if len(p) < 2: continue
        kx = KY * math.cos(math.radians(p[0][0]))
        total, last, keep = 0.0, 0.0, [p[0]]
        for a, b in zip(p, p[1:]):
            total += math.hypot((a[0] - b[0]) * KY, (a[1] - b[1]) * kx) * 1000
            if total - last >= STEP: keep.append(b); last = total
        if keep[-1] != p[-1]: keep.append(p[-1])
        names.append(name); kinds.append(kind); length.append(total)
        for la, lo in keep: pts.extend((la, lo))
        off.append(len(pts) // 2)
    return names, np.frombuffer(kinds, np.uint8), np.frombuffer(length, np.float32), np.frombuffer(off, np.uint32), np.frombuffer(pts, np.float64).reshape(-1, 2)


def clusters(ways, off, pts):
    """Wege (Indizes) → Gruppen, deren Stützpunkte höchstens LINK Meter auseinanderliegen"""
    if len(ways) == 1: return [ways]
    parent = list(range(len(ways)))
    def find(x):
        while parent[x] != x: parent[x] = parent[parent[x]]; x = parent[x]
        return x
    cy = LINK / 1000 / KY
    cx = cy / math.cos(math.radians(pts[off[ways[0]]][0]))
    grid = defaultdict(list)
    for k, w in enumerate(ways):
        for la, lo in pts[off[w]:off[w + 1]]: grid[(int(la / cy), int(lo / cx))].append((k, la, lo))
    for (i, j), cell in grid.items():
        for di in (0, 1):
            for dj in (-1, 0, 1):
                if di == 0 and dj < 0: continue
                other = cell if (di, dj) == (0, 0) else grid.get((i + di, j + dj))
                if not other: continue
                for k, la, lo in cell:
                    for k2, la2, lo2 in other:
                        if k != k2 and find(k) != find(k2) and math.hypot((la - la2) * KY, (lo - lo2) * KY * math.cos(math.radians(la))) * 1000 <= LINK:
                            parent[find(k)] = find(k2)
    groups = defaultdict(list)
    for k, w in enumerate(ways): groups[find(k)].append(w)
    return list(groups.values())


def main(pbf):
    places = json.loads((OUT / "places.json").read_text())
    munis = borders()
    print(len(munis), "Gemeinden")
    towns, tix = [""], {}
    def town(name):
        name = name.split(" - ")[0]
        if name not in tix: tix[name] = len(towns); towns.append(name)
        return tix[name]
    arr = lambda ps, k: np.array([p[k] for p in ps], np.float64)
    of_place = muni_of(munis, arr(places, 2), arr(places, 3))
    # Außerhalb der Grenzen zählt nur ein Ort, der ebenfalls außerhalb liegt (catalog.areaLabel)
    big = [p for p, g in zip(places, of_place) if p[1] in "ctv" and g < 0]
    small = [(p, int(g)) for p, g in zip(places, of_place) if p[1] in "tvhsq" and g >= 0]
    names, kinds, length, off, pts = read(pbf)
    print(len(names), "benannte Wege,", len(pts), "Stützpunkte")
    mid = np.array([pts[(off[w] + off[w + 1]) // 2] for w in range(len(names))])
    def town_of(lat, lon):
        """Je Punkt (Gemeinde-Index oder -1, Ort als Index in towns): Gemeinde, sonst nächster Ort außerhalb, sonst 0"""
        m, near = muni_of(munis, lat, lon), nearest(lat, lon, arr(big, 2), arr(big, 3), 12)
        return m, [town(munis[i][0]) if i >= 0 else town(big[j][0]) if j >= 0 else 0 for i, j in zip(m.tolist(), near.tolist())]
    way_muni, of_way = town_of(mid[:, 0], mid[:, 1])

    groups = defaultdict(list)                      # (name, Gemeinde oder Ort) → Wege
    for w, name in enumerate(names): groups[(name, int(way_muni[w]), of_way[w])].append(w)
    streets = defaultdict(list)                     # name → [(lat, lon, ort, kind, länge, punkte)]
    for (name, _, t), ways in groups.items():
        for c in clusters(ways, off, pts):
            P = np.concatenate([pts[off[w]:off[w + 1]] for w in c])
            L = np.array([length[w] for w in c])
            # Mitte: längengewichteter Schwerpunkt, dann der nächste Stützpunkt, der kein Ende eines Wegs ist (Kreuzung)
            centre = np.average(np.array([pts[off[w]:off[w + 1]].mean(0) for w in c]), axis=0, weights=np.maximum(L, 1))
            inner = np.concatenate([pts[off[w] + 1:off[w + 1] - 1] if off[w + 1] - off[w] > 2 else pts[off[w]:off[w + 1]].mean(0, keepdims=True) for w in c])
            d = np.hypot((inner[:, 0] - centre[0]) * KY, (inner[:, 1] - centre[1]) * KY * math.cos(math.radians(centre[0])))
            la, lo = inner[d.argmin()]
            streets[name].append([float(la), float(lo), t, int(min(kinds[w] for w in c)), float(L.sum()), P])
    total = sum(len(v) for v in streets.values())
    # Kurze Reste an der Ortsgrenze: gehören zur längeren Nachbarin gleichen Namens
    for name, lst in streets.items():
        if len(lst) < 2: continue
        drop = set()
        for i, s in enumerate(lst):
            if s[4] >= SHORT: continue
            for j, o in enumerate(lst):
                if i == j or j in drop or o[4] <= s[4]: continue
                d = np.hypot((s[5][:, None, 0] - o[5][None, :, 0]) * KY, (s[5][:, None, 1] - o[5][None, :, 1]) * KY * math.cos(math.radians(s[0])))
                if d.min() * 1000 <= LINK: drop.add(i); break
        streets[name] = [s for i, s in enumerate(lst) if i not in drop]
    rows = [(name, s) for name in sorted(streets) for s in sorted(streets[name], key=lambda s: (s[0], s[1]))]
    print(total, "Straßen, nach Zusammenlegen an Ortsgrenzen", len(rows), "·", len(streets), "Namen")

    lat = np.array([s[0] for _, s in rows]); lon = np.array([s[1] for _, s in rows])
    # Ort am Punkt selbst (nicht am Weg, der die Gruppe gebildet hat) und Ortsteil: nächster Ortspunkt derselben Gemeinde bis 2 km.
    # Ist das der Kernort, bleibt der Ortsteil leer.
    m, t_town = town_of(lat, lon)
    t_sub = [0] * len(rows)
    by_muni = defaultdict(list)
    for p, g in small: by_muni[g].append(p)
    for g in set(m.tolist()) - {-1}:
        idx, ps = np.nonzero(m == g)[0], by_muni.get(g)
        if not ps: continue
        for i, j in zip(idx.tolist(), nearest(lat[idx], lon[idx], arr(ps, 2), arr(ps, 3), 2).tolist()):
            sub, name = ps[j][0].split(" - ")[0] if j >= 0 else "", munis[g][0]
            if sub and not name.startswith(sub): t_sub[i] = town(sub)
    name_list = sorted(streets)
    lat0, lon0 = math.floor(lat.min() * 100) / 100, math.floor(lon.min() * 100) / 100
    # Raster so fein, wie 16 Bit hergeben (auf 1e-5° gerundet, damit der Leser dieselbe Zahl hat)
    qlat, qlon = (math.ceil((v.max() - v0) / 65535 * 1e5 + 1e-9) / 1e5 for v, v0 in ((lat, lat0), (lon, lon0)))
    A = {
        "count": ("H", [len(streets[name]) for name in name_list]),
        "lat": ("H", [round((v - lat0) / qlat) for v in lat]), "lon": ("H", [round((v - lon0) / qlon) for v in lon]),
        "town": ("H", t_town), "sub": ("H", t_sub),
        "kind": ("B", [s[3] for _, s in rows]),
    }
    assert len(towns) < 65536
    T = {"I": "u32", "i": "i32", "H": "u16", "B": "u8"}
    head = {"v": 1, "date": date.today().isoformat(), "n": len(rows), "lat0": lat0, "lon0": lon0, "qlat": qlat, "qlon": qlon,
            "names": name_list, "towns": towns, "arrays": {}}
    body = b""
    for k, (code, v) in A.items():
        head["arrays"][k] = {"type": T[code], "off": len(body), "len": len(v)}
        body += struct.pack(f"<{len(v)}{code}", *v)
        body += b"\0" * (-len(body) % 4)
    h = json.dumps(head, ensure_ascii=False, separators=(",", ":")).encode()
    h += b" " * (-len(h) % 4)
    (OUT / "streets.bin").write_bytes(struct.pack("<I", len(h)) + h + body)
    print(f"streets.bin: {(len(h) + len(body) + 4) / 1e6:.2f} MB (Kopf {len(h) / 1e6:.2f}), Raster {qlat * 111200:.1f} × {qlon * 70000:.1f} m, Arten:",
          np.bincount([s[3] for _, s in rows]).tolist(), len(towns) - 1, "Orte, größte Zahl je Name", max(A["count"][1]))


if __name__ == "__main__":
    main(sys.argv[1])
