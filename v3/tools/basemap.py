#!/usr/bin/env python3
"""Teilt den OSM-Export in Kachel-Layer: filtern, zusammenfassen, generalisieren.

Aufruf: basemap.py <auszug.osm.pbf> <arbeitsordner>   (siehe basemap.sh)
Ergebnis: <arbeit>/z/<von>-<bis>/<layer>.geojsonseq (ein Ordner je Zoombereich:
tippecanoe 2.49 verwirft Objekte, wenn minzoom am einzelnen Objekt steht)
"""
import json
import math
import os
import sys
from collections import defaultdict

import osmium
import shapely
from shapely.geometry import LineString, Point, mapping, shape
from shapely.ops import linemerge, polygonize, unary_union
from shapely.prepared import prep

PBF, WORK = sys.argv[1], sys.argv[2]
KY = 111320.0
KX = KY * math.cos(math.radians(51.0))  # flache Näherung reicht für Flächen/Vereinfachung
SCALE = (KX, KY)
BUFFER_M = 15000
CELL_M = 20000

CLS = {"motorway": 0, "trunk": 1, "primary": 2, "secondary": 3, "tertiary": 4,
       "unclassified": 5, "road": 5, "residential": 6, "living_street": 6, "service": 7}
CLS_Z = [5, 7, 8, 9, 10, 11, 12, 13]
BIG_RIVERS = ("Elbe", "Mulde", "Neiße", "Spree", "Pleiße", "Weiße Elster", "Schwarze Elster", "Saale")


def to_m(g):
    return shapely.transform(g, lambda c: c * SCALE)


def to_deg(g):
    return shapely.transform(g, lambda c: c / SCALE)


class Borders(osmium.SimpleHandler):
    """Mitgliedswege der Grenzrelationen: Staat (2) und Land Sachsen (4)."""
    def __init__(self):
        super().__init__()
        self.ways = {}
        self.sachsen = set()

    def relation(self, r):
        t = r.tags
        if t.get("boundary") != "administrative":
            return
        lvl = t.get("admin_level")
        sn = lvl == "4" and t.get("name") == "Sachsen"
        if lvl != "2" and not sn:
            return
        for m in r.members:
            if m.type == "w":
                self.ways[m.ref] = min(int(lvl), self.ways.get(m.ref, 9))
                if sn:
                    self.sachsen.add(m.ref)


class BorderWays(osmium.SimpleHandler):
    def __init__(self, wanted):
        super().__init__()
        self.wanted = wanted
        self.geo = {}

    def way(self, w):
        if w.id in self.wanted:
            pts = [(n.lon * KX, n.lat * KY) for n in w.nodes if n.location.valid()]
            if len(pts) > 1:
                self.geo[w.id] = LineString(pts)


def read_borders():
    b = Borders()
    b.apply_file(PBF)
    w = BorderWays(b.ways)
    w.apply_file(PBF, locations=True)
    sachsen = unary_union(list(polygonize(unary_union([g for i, g in w.geo.items() if i in b.sachsen]))))
    if sachsen.is_empty:
        sys.exit("Sachsen-Grenze nicht gefunden/unvollständig")
    return sachsen, [(w.geo[i], b.ways[i]) for i in w.geo]


class Out:
    def __init__(self):
        self.files = {}
        self.n = defaultdict(int)

    def add(self, layer, geom_m, props, zmin, zmax=13):
        """Geometrie (Meter) in die Zoom-Läufe schreiben, die der Bereich berührt."""
        if geom_m.is_empty:
            return
        gj = mapping(shapely.set_precision(to_deg(geom_m), 1e-6))
        if not gj.get("coordinates"):
            return
        for run, lo, hi in (("low", 5, 11), ("high", 12, 13)):
            a, z = max(zmin, lo), min(zmax, hi)
            if a > z:
                continue
            p = dict(props)
            if run == "low" and layer == "roads":
                p.pop("name", None)
            f = self.files.get((a, z, layer))
            if not f:
                os.makedirs(f"{WORK}/z/{a}-{z}", exist_ok=True)
                f = self.files[a, z, layer] = open(f"{WORK}/z/{a}-{z}/{layer}.geojsonseq", "w")
            f.write(json.dumps({"type": "Feature",
                                "properties": p, "geometry": gj}, ensure_ascii=False,
                               separators=(",", ":")) + "\n")
            self.n[layer] += 1


def lines_of(g):
    return [p for p in shapely.get_parts(g) if p.geom_type == "LineString"]


def merge(segs, directed):
    if len(segs) == 1:
        return segs
    return lines_of(linemerge(shapely.multilinestrings(segs), directed=directed))


def polys_of(g):
    return [p for p in shapely.get_parts(g) if p.geom_type == "Polygon" and not p.is_empty]


def generalize(out, layer, polys, bands, clip):
    """bands: (zmin, zmax, Schließradius m, Vereinfachung m, Mindestfläche m²)"""
    # Rasterweise vereinigen: eine einzige Union über ganz Sachsen sprengt den Speicher.
    cells = defaultdict(list)
    arr = shapely.simplify(polys, 8)
    b = shapely.bounds(arr)
    for p, x0, y0, x1, y1 in zip(arr, *b.T):
        if not math.isnan(x0):
            cells[int((x0 + x1) / 2 // CELL_M), int((y0 + y1) / 2 // CELL_M)].append(p)
    for part in cells.values():
        _generalize(out, layer, shapely.union_all(part), bands, clip)


def _generalize(out, layer, base, bands, clip):
    for zmin, zmax, r, tol, amin in bands:
        g = base
        if r:
            g = shapely.buffer(shapely.buffer(g, r, quad_segs=1, join_style="mitre"), -r,
                               quad_segs=1, join_style="mitre")
        for p in polys_of(g):
            if p.area < amin:
                continue
            holes = [h for h in p.interiors if shapely.Polygon(h).area >= amin]
            p = shapely.make_valid(shapely.simplify(shapely.Polygon(p.exterior, holes), tol))
            for q in polys_of(p):
                if not clip.contains(q):
                    for c in polys_of(q.intersection(clip.context)):
                        out.add(layer, c, {}, zmin, zmax)
                else:
                    out.add(layer, q, {}, zmin, zmax)


def place_rank(t):
    kind = t.get("place")
    try:
        pop = int(t.get("population", "0").replace(".", "").split(";")[0])
    except ValueError:
        pop = 0
    if kind == "city":
        return 1 if pop >= 100000 else 2
    if kind == "town":
        return 2 if pop >= 20000 else 3
    return {"village": 4, "suburb": 5, "quarter": 5, "hamlet": 5}[kind]


def place_name(t):
    name = t.get("name", "")
    # Zweisprachige Lausitz-Namen: nur der deutsche Teil.
    for sep in (" - ", " – ", " / "):
        if sep in name:
            return t.get("name:de") or name.split(sep)[0]
    return name


def main():
    sachsen, borders = read_borders()
    area = sachsen.buffer(BUFFER_M, quad_segs=4).simplify(1000)
    clip = prep(area)
    out = Out()

    roads = defaultdict(list)
    named = defaultdict(list)
    rail = defaultdict(list)
    water, green, urban = [], [], []

    with open(f"{WORK}/layers.geojsonseq", encoding="utf-8") as f:
        for line in f:
            ft = json.loads(line)
            t, gj = ft["properties"], ft["geometry"]
            kind = gj["type"]
            if kind == "Point":
                if t.get("place") in ("city", "town", "village", "suburb", "quarter", "hamlet") and t.get("name"):
                    g = to_m(shape(gj))
                    if clip.contains(g):
                        rank = place_rank(t)
                        z = {1: 5, 2: 7, 3: 9, 4: 11, 5: 12}[rank]
                        if t["place"] == "hamlet":
                            z = 13
                        out.add("places", g, {"name": place_name(t), "rank": rank}, z)
                continue
            if kind == "LineString":
                hw = t.get("highway")
                if hw:
                    base = hw.removesuffix("_link")
                    if base not in CLS or t.get("area") == "yes":
                        continue
                    if hw == "service" and (t.get("service") in ("parking_aisle", "driveway", "drive-through")
                                            or t.get("access") in ("private", "no")):
                        continue
                    g = to_m(shape(gj))
                    if not clip.intersects(g):
                        continue
                    cls = CLS[base]
                    one = t.get("oneway") in ("yes", "1", "-1") or base == "motorway" \
                        or t.get("junction") == "roundabout"
                    if t.get("oneway") == "-1":
                        g = shapely.reverse(g)
                    if t.get("oneway") == "no":
                        one = False
                    attr = (("cls", cls),
                            ("ref", t.get("ref", "").replace("; ", ";")),
                            ("oneway", int(one)),
                            ("bridge", int(t.get("bridge", "no") != "no")),
                            ("tunnel", int(t.get("tunnel", "no") != "no")))
                    link = hw.endswith("_link")
                    roads[attr, link].append(g)
                    named[attr, t.get("name", ""), link].append(g)
                elif t.get("railway") in ("rail", "narrow_gauge"):
                    if t.get("service"):
                        continue
                    g = to_m(shape(gj))
                    if clip.intersects(g):
                        z = 8 if t.get("usage") == "main" else 10
                        rail[z, int(t.get("tunnel", "no") != "no")].append(g)
                elif t.get("waterway") in ("river", "canal"):
                    g = to_m(shape(gj))
                    if clip.intersects(g) and t.get("tunnel", "no") == "no":
                        name = t.get("name", "")
                        big = any(r in name for r in BIG_RIVERS)
                        water.append(("line", 6 if big else 9 if t["waterway"] == "river" else 11, g))
                continue
            if kind not in ("Polygon", "MultiPolygon"):
                continue
            nat, lu = t.get("natural"), t.get("landuse")
            if nat == "water" or t.get("waterway") == "riverbank" or lu in ("reservoir", "basin"):
                dest = None
            elif nat == "wood" or lu == "forest":
                dest = green
            elif lu in ("residential", "commercial", "industrial", "retail"):
                dest = urban
            else:
                continue
            g = shapely.make_valid(to_m(shape(gj)))
            if not clip.intersects(g):
                continue
            if dest is None:
                water.extend(("area", 0, p) for p in polys_of(g))
            else:
                dest.extend(polys_of(g))
    print("gelesen", len(roads), len(water), len(green), len(urban), flush=True)

    # Straßen: unterhalb z12 ohne Namen zusammengefasst, ab z12 je Name.
    def road(attr, link, segs, name, zlo, zhi):
        p = {k: v for k, v in attr if v != "" and (k == "cls" or v)}
        if name:
            p["name"] = name
        cls = p["cls"]
        z = max(CLS_Z[cls], 10) if link else CLS_Z[cls]
        if max(z, zlo) > zhi:
            return
        for g in merge(segs, bool(p.get("oneway"))):
            for part in ([g] if clip.contains(g) else lines_of(g.intersection(area))):
                out.add("roads", part, p, max(z, zlo), zhi)

    for (attr, link), segs in sorted(roads.items(), key=lambda kv: -dict(kv[0][0])["cls"]):
        road(attr, link, segs, "", 5, 11)
    for (attr, name, link), segs in sorted(named.items(), key=lambda kv: -dict(kv[0][0])["cls"]):
        road(attr, link, segs, name, 12, 13)

    for (z, tunnel), segs in rail.items():
        for g in merge(segs, False):
            out.add("rail", g, {"tunnel": 1} if tunnel else {}, z)

    rivers = defaultdict(list)
    lakes = []
    for kind, z, g in water:
        (rivers[z] if kind == "line" else lakes).append(g)
    for z, segs in rivers.items():
        for g in merge(segs, False):
            out.add("water", g, {}, z)
    generalize(out, "water", lakes,
               [(7, 8, 0, 120, 4e5), (9, 10, 0, 50, 8e4), (11, 11, 0, 20, 1.5e4), (12, 13, 0, 4, 1500)], clip)
    print("wasser fertig", flush=True)
    generalize(out, "green", green,
               [(7, 8, 250, 250, 3e6), (9, 10, 100, 90, 5e5), (11, 11, 40, 35, 8e4), (12, 13, 0, 10, 1e4)], clip)
    print("wald fertig", flush=True)
    generalize(out, "urban", urban,
               [(7, 8, 250, 200, 1.5e6), (9, 10, 120, 80, 2e5), (11, 11, 60, 30, 4e4), (12, 13, 30, 8, 3000)], clip)
    print("siedlung fertig", flush=True)

    for g, lvl in borders:
        if clip.intersects(g):
            out.add("border", g if clip.contains(g) else g.intersection(area), {"lvl": lvl}, 5)
    for f in out.files.values():
        f.close()
    print(dict(out.n))


main()
