#!/usr/bin/env python3
"""Gemeindegrenzen für die Ortsangabe: OSM -> data/gemeinden.json

  osmium tags-filter sachsen.osm.pbf r/boundary=administrative -o grenzen.osm.pbf
  python3 -I v4/tools/gemeinden.py grenzen.osm.pbf        danach tools/streets.py neu laufen lassen (nutzt dieselben Grenzen)

Warum: „Friedewald-Kötzschenbroda“ statt „Radebeul-Kötzschenbroda“ – nur aus den nächsten Ortspunkten lässt sich die Gemeinde nicht
bestimmen. Der Standort wird so an die Leitstelle durchgesagt, also muss die Gemeinde stimmen.

Inhalt: Gemeinden (admin_level 8) und kreisfreie Städte (Stufe 6 ohne Gemeinde darin), soweit sie im Auszug vollständig sind
(Sachsen und der deutsche Rand). Alle Flächen werden gemeinsam vereinfacht (TOL), damit zwischen Nachbarn weder Lücken noch
Überlappungen entstehen.

gemeinden.json: {v: 1, date, q: Raster in Grad, g: [[name, [ring, …]], …]}
  ring = [lat, lon, dlat, dlon, …] in Rastereinheiten, erster Punkt absolut, weitere als Differenz; der Ring schließt sich selbst.
  Außen- und Innenringe (Enklaven) stehen gleichberechtigt: Ein Punkt liegt in der Gemeinde, wenn er in ungerade vielen Ringen liegt.
Braucht pyosmium und shapely ≥ 2.1 (GEOS ≥ 3.12).
"""
import json, sys
from collections import defaultdict
from datetime import date
from pathlib import Path
import osmium
import shapely
from shapely.geometry import shape

OUT = Path(__file__).resolve().parents[1] / "data" / "gemeinden.json"
TOL = 0.0012        # Flächenmaß der Vereinfachung in Grad. Gemessen: Grenze weicht höchstens 65 m ab, 0,5 % der Fläche Sachsens wechseln die Gemeinde
Q = 1e-4            # Raster der Datei, rund 7–11 m


def read(pbf):
    geo, lv = osmium.geom.GeoJSONFactory(), defaultdict(list)
    for o in osmium.FileProcessor(pbf).with_areas().with_filter(osmium.filter.KeyFilter("boundary")):
        if not o.is_area() or o.tags.get("boundary") != "administrative" or o.tags.get("admin_level") not in ("6", "8"): continue
        name = (o.tags.get("name:de") or o.tags.get("name") or "").split(" - ")[0].strip()
        if not name: continue
        try: g = shape(json.loads(geo.create_multipolygon(o)))
        except RuntimeError: continue
        lv[o.tags["admin_level"]].append((name, g))
    # Kreisfreie Stadt = Stufe 6 ohne Gemeinde darin; ein Landkreis ist kein Ort
    inner = set(shapely.STRtree([g for _, g in lv["6"]]).query([g.representative_point() for _, g in lv["8"]], predicate="intersects")[1].tolist())
    return lv["8"] + [x for i, x in enumerate(lv["6"]) if i not in inner]


def main(pbf):
    munis = read(pbf)
    geoms = [g for _, g in munis]
    # Einzelne Überlappungen in OSM (wenige Hektar): dem zweiten Nachbarn lassen, sonst lässt sich nicht gemeinsam vereinfachen
    for i, j in zip(*shapely.STRtree(geoms).query(geoms, predicate="overlaps")):
        if i < j and geoms[i].intersection(geoms[j]).area > 0:
            print(f"Überlappung {munis[i][0]} / {munis[j][0]}: {geoms[i].intersection(geoms[j]).area * 7800:.2f} km² → {munis[j][0]}")
            geoms[i] = geoms[i].difference(geoms[j])
    if shapely.coverage_is_valid(geoms):
        simple = shapely.coverage_simplify(geoms, TOL)
        how = "gemeinsam vereinfacht"
    else:   # Überlappungen in den Rohdaten: jede Fläche für sich, dafür feiner
        simple = [g.simplify(TOL / 3, preserve_topology=True) for g in geoms]
        how = "einzeln vereinfacht (Rohdaten überlappen)"
    out, pts = [], 0
    for (name, _), g in zip(munis, simple):
        rings = []
        for poly in getattr(g, "geoms", [g]):
            for ring in [poly.exterior, *poly.interiors]:
                c = [(round(y / Q), round(x / Q)) for x, y in ring.coords[:-1]]
                c = [p for i, p in enumerate(c) if p != c[i - 1]]
                if len(c) < 3: continue
                flat = [c[0][0], c[0][1]]
                for a, b in zip(c, c[1:]): flat += [b[0] - a[0], b[1] - a[1]]
                rings.append(flat); pts += len(c)
        if rings: out.append([name, rings])
    out.sort(key=lambda g: g[0])
    OUT.write_text(json.dumps({"v": 1, "date": date.today().isoformat(), "q": Q, "g": out}, ensure_ascii=False, separators=(",", ":")))
    print(f"{len(out)} Gemeinden, {pts} Punkte, {how}, {OUT.stat().st_size / 1e3:.0f} kB")


if __name__ == "__main__":
    main(sys.argv[1])
