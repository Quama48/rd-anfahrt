#!/usr/bin/env python3
"""Zielliste für v3: v2-Daten (IDs bleiben, wegen Favoriten) mit dem OSM-Auszug auffrischen.

Aufruf:  python3 -I v4/tools/points.py ziele.osm.pbf [sachsen.osm.pbf]
         python3 -I v4/tools/points.py --nachtrag ziele.osm.pbf sachsen.osm.pbf
ziele = auf Ziele gefilterter Auszug (spart Speicher); der volle Auszug liefert Grenzen und klärt verschwundene IDs.
Braucht osmium-tool, pyosmium und shapely.
Liest v2/data/{points,kliniken}.json und schreibt v4/data/{points,places,meta}.json. Beliebig oft ausführbar.
--nachtrag wendet nur die beiden letzten Schritte (Doppeleinträge, Straße an den Anschlussstellen) auf die vorhandenen
v4/data/{points,meta}.json an, ohne die Ziele neu aus OSM zu lesen. Ebenfalls beliebig oft ausführbar.

Punkt: [id, cat, name, lat, lon, town, addr, info, außerhalb?, notaufnahme?]
  außerhalb: 0 Sachsen, 1 Deutschland außerhalb Sachsens, "XX" Ausland · notaufnahme (nur kh): 1 ja, 0 nein, null unbekannt
  info bei Anschlussstellen (az): die Straße, an der sie liegt („A 4“, „B 172a“), sonst leer
meta: {date, alias: {alte ID: neue ID}, gone: [gestrichene IDs]}

Doppeleinträge: Gleiche Kategorie, gleicher Name und nah beieinander ist für den Nutzer ein Ziel. Ursachen: Gebäude und Punkt getrennt
erfasst, namenlose Objekte, die erst hier denselben Namen bekommen („Rettungswache Coswig“), mehrere Landeflächen oder Eingänge
eines Hauses. Die gestrichene ID wird Alias (Favoriten und Notizen bleiben gültig). Krankenhäuser legt tools/profile.py zusammen.
"""
import unicodedata
import collections, json, math, re, subprocess, sys, tempfile
from pathlib import Path
import osmium
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[2]
V2, OUT = ROOT / "_alt" / "v2" / "data", ROOT / "v4" / "data"
KEYS = ("amenity", "healthcare", "emergency", "aeroway", "social_facility", "highway", "railway", "place", "boundary",
        "disused:amenity", "abandoned:amenity", "was:amenity", "construction:amenity", "disused:healthcare", "disused:emergency")
FACH = {"psychiatry": "Psychiatrie", "orthopaedics": "Orthopädie", "orthopedic_surgery": "Orthopädie", "surgery": "Chirurgie",
    "abdominal_surgery": "Bauchchirurgie", "trauma_surgery": "Unfallchirurgie", "trauma": "Unfallchirurgie", "gynaecology": "Gynäkologie",
    "maternity": "Geburtshilfe", "internal": "Innere Medizin", "intensive": "Intensivmedizin", "emergency": "Notfallmedizin",
    "paediatrics": "Kinderheilkunde", "child_psychiatry": "Kinderpsychiatrie", "neurology": "Neurologie", "neurosurgery": "Neurochirurgie",
    "general": "Allgemeinmedizin", "family_medicine": "Allgemeinmedizin", "cardiology": "Kardiologie", "radiology": "Radiologie",
    "ophthalmology": "Augenheilkunde", "anaesthetics": "Anästhesie", "oncology": "Onkologie", "forensic": "Forensik", "dialysis": "Dialyse",
    "otolaryngology": "HNO", "urology": "Urologie", "geriatrics": "Geriatrie", "proctology": "Proktologie", "speech_therapy": "Logopädie",
    "pulmonology": "Lungenheilkunde", "dermatology": "Dermatologie", "chiropractic": "Chiropraktik", "human_genetics": "Humangenetik",
    "accident_insurance_consultant": "Durchgangsarzt", "abortion": ""}
FOREIGN = re.compile(r"nemocnice|szpital|léčeb|lázně|zakład|pečovatel|ośrodek|pogotowie|centrum medyczne|územní|hospic v |rehos", re.I)
CLOSED = re.compile(r"^\s*(ehemalig|ehem\.)|\((ehem|ehemals|ehemalig|geschlossen|stillgelegt)|\bgeschlossen\b|\bbaufläche\b|\(im bau\)", re.I)
NOT_ER = re.compile(r"bergwacht|selbsthilfe", re.I)
HOSPITAL = re.compile(r"krankenhaus|klinik|klinikum|hospital|herzzentrum", re.I)
NOT_HOSPITAL = re.compile(r"ehemal|\balte[sr]?\b|museum|apotheke|verwaltung|schule|akademie|tagesklinik|tierklinik|zahnklinik|wohn|kita|parkhaus|küche|technik|haus [0-9a-z]\b|gebäude|station|labor|institut|pathologie|kapelle|mvz|praxis", re.I)
GENERIC = {"pfl": "Pflegeheim", "kh": "Krankenhaus", "rw": "Rettungswache", "fw": "Feuerwehr", "pol": "Polizei", "hub": "Hubschrauber-Landeplatz"}


def meters(a, b, c, d):
    return math.hypot((a - c) * 110540, (b - d) * 111320 * math.cos(math.radians(a)))


# ---------- Doppeleinträge ----------
# Abstand in Metern, bis zu dem gleichnamige Einträge einer Kategorie als ein Ziel gelten
SAME = {"hub": 500}
SAME_DEFAULT = 300
# Bei diesen Kategorien genügt auf engstem Raum auch ein Name, der im anderen ganz enthalten ist („Rettungswache Riesa“ / „… Riesa-Mitte“)
PART, PART_M = ("rw", "fw", "pol"), 30
FILL = {"freiwillige", "ff", "e", "v", "ev", "ggmbh", "gmbh"}


def name_key(name):
    s = unicodedata.normalize("NFD", name.lower().replace("ß", "ss"))
    return tuple(w for w in re.sub(r"[^a-z0-9]+", " ", "".join(c for c in s if not unicodedata.combining(c))).split() if w not in FILL)


def doubles(rows, tags=None, old=()):
    """Gleichnamige Einträge derselben Kategorie in der Nähe zusammenlegen. → (rows, {gestrichene ID: behaltene ID})
    tags: id → OSM-Merkmale (entscheidet, welcher Eintrag bleibt) · old: IDs, die es schon in v2 gab (bleiben eher)"""
    tags, old = tags or {}, set(old)
    grid = collections.defaultdict(list)
    for p in rows:
        if p[1] not in ("kh", "az"): grid[(p[1], int(p[3] * 100), int(p[4] * 70))].append(p)
    parent = {}

    def find(x):
        while parent.get(x, x) != x: parent[x] = parent.get(parent[x], parent[x]); x = parent[x]
        return x
    keys = {p[0]: name_key(p[2]) for cell in grid.values() for p in cell}
    for (cat, i, j), cell in grid.items():
        for p in cell:
            for a in range(i - 1, i + 2):
                for b in range(j - 1, j + 2):
                    for q in grid.get((cat, a, b), ()):
                        if q[0] <= p[0]: continue
                        d, x, y = meters(p[3], p[4], q[3], q[4]), keys[p[0]], keys[q[0]]
                        part = cat in PART and d <= PART_M and min(len(x), len(y)) >= 2 and (set(x) <= set(y) or set(y) <= set(x))
                        if x and (x == y and d <= SAME.get(cat, SAME_DEFAULT) or part): parent[find(q[0])] = find(p[0])
    groups = collections.defaultdict(list)
    for p in rows:
        if p[0] in keys: groups[find(p[0])].append(p)

    def worth(p):
        t = tags.get(p[0], {})
        return (
            # Landeplatz: der eigentliche vor Reserve- und Wiesenplatz · Eingang: der für den Rettungsdienst
            not re.search(r"reserve|ersatz", t.get("description", ""), re.I) and t.get("emergency") != "landing_site" if p[1] == "hub" else True,
            t.get("emergency_ward_entrance") == "rescue_service" if p[1] == "zna" else True,
            bool(p[6]), p[0] in old, "nwr".index(p[0][0]), -int(p[0][1:]))
    alias, drop = {}, set()
    for g in groups.values():
        if len(g) < 2: continue
        keep = max(g, key=worth)
        keep[2] = max((p[2] for p in g), key=lambda n: (len(name_key(n)), n == keep[2]))    # der genauere Name
        for p in g:
            if p is keep: continue
            alias[p[0]] = keep[0]; drop.add(p[0])
            for k in (5, 6):
                if not keep[k] and p[k]: keep[k] = p[k]
    return [p for p in rows if p[0] not in drop], alias


# ---------- Anschlussstellen ----------
def roads(pbf, ids):
    """Knoten-ID der Anschlussstelle → Straße, auf der sie liegt („A 4“). Liest nur die Fernstraßen aus dem Auszug."""
    rank = {"motorway": 0, "trunk": 1, "primary": 2, "secondary": 3, "motorway_link": 4, "trunk_link": 5}
    want, best = {int(i[1:]) for i in ids if i[0] == "n"}, {}
    with tempfile.TemporaryDirectory() as tmp:
        part = f"{tmp}/fern.osm.pbf"
        subprocess.run(["osmium", "tags-filter", "-R", pbf, "w/highway=" + ",".join(rank), "-o", part], check=True)
        for w in osmium.FileProcessor(part, osmium.osm.WAY):
            ref = w.tags.get("ref", "").split(";")[0].strip()
            if not re.match(r"[A-Z] \d+[a-z]?$", ref): continue
            for n in w.nodes:
                r = (rank[w.tags["highway"]], ref)
                if n.ref in want and r < best.get(n.ref, (9, "")): best[n.ref] = r
    return {f"n{i}": r[1] for i, r in best.items()}


def junction_name(nm, ref):
    """„AS Wilsdruff (77a)“; Kreuze, Dreiecke und Rastanlagen heißen schon selbst, was sie sind"""
    own = re.match(r"(Dreieck|Kreuz|Rastplatz|Raststätte|Rasthof|Parkplatz)\b", nm) or re.search(r"\b(Kreuz|Dreieck)$", nm)
    return (nm if own else "AS " + nm if nm else "Anschlussstelle") + (f" ({ref})" if ref else "")


def finish(rows, alias, full, tags=None, old=()):
    """Letzte Schritte, auch für --nachtrag: Doppeleinträge zusammenlegen, Straße an die Anschlussstellen schreiben."""
    rows, merged = doubles(rows, tags, old)
    for a, b in list(alias.items()):
        if b in merged: alias[a] = merged[b]
    alias.update(merged)
    road = roads(full, [p[0] for p in rows if p[1] == "az"])
    for p in rows:
        if p[1] != "az": continue
        p[7] = road.get(p[0], "")
        m = re.match(r"AS (.*?)(?: \(([^)]*)\))?$", p[2])
        if m: p[2] = junction_name(m[1], m[2])
    rows.sort(key=lambda p: (p[1], p[2], p[0]))
    return rows, merged


def nachtrag(pbf, full):
    rows = json.loads((OUT / "points.json").read_text())
    meta = json.loads((OUT / "meta.json").read_text())
    ids = {p[0] for p in rows}
    tags = {}
    for o in osmium.FileProcessor(pbf):
        k = o.type_str() + str(o.id)
        if k in ids: tags[k] = dict(o.tags)
    old = {p[0] for p in json.loads((V2 / "points.json").read_text())}
    rows, merged = finish(rows, meta.setdefault("alias", {}), full, tags, old)
    dump = lambda n, d: (OUT / n).write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")))
    dump("points.json", rows); dump("meta.json", meta)
    by = collections.Counter(next(p[1] for p in rows if p[0] == b) for b in merged.values())
    print(len(rows), "Punkte,", len(merged), "Doppeleinträge zusammengelegt:", dict(by))
    print(collections.Counter(p[7] for p in rows if p[1] == "az"))
    return merged


def category(t):
    a, e = t.get("amenity"), t.get("emergency")
    if a == "hospital": return "kh"
    if e == "emergency_ward_entrance": return "zna"
    if e == "ambulance_station" and a != "fire_station": return "rw"
    if t.get("highway") == "emergency_access_point" or e == "access_point": return "rp"
    if t.get("aeroway") == "helipad" or e == "landing_site": return "hub"
    if a == "fire_station": return "fw"
    if a == "nursing_home" or t.get("social_facility") == "nursing_home" or (a == "social_facility" and t.get("social_facility") is None and "pflege" in t.get("name", "").lower()): return "pfl"
    if a == "police": return "pol"
    if a == "school" and t.get("name"): return "sch"
    if t.get("railway") in ("station", "halt") and t.get("station") not in ("subway", "miniature") and t.get("usage") != "tourism": return "bhf" if t.get("railway") == "station" else None
    if t.get("highway") == "motorway_junction" and (t.get("name") or t.get("ref")): return "az"


def closed(t):
    if any(k.startswith(p) for k in t for p in ("disused:amenity", "abandoned:amenity", "was:amenity", "disused:healthcare", "disused:emergency", "construction:amenity")) and not category(t): return True
    if t.get("disused") == "yes" or t.get("abandoned") == "yes": return True
    # Rettungspunkte heißen oft nach etwas Ehemaligem („Ehemalige Böhmische Mühle“): Name zählt dort nicht
    return category(t) != "rp" and bool(CLOSED.search(t.get("name", "")))


def buildings(pbf):
    """Häuser, die nur als building=hospital erfasst sind (z. B. Torgau)."""
    f = osmium.filter.TagFilter(("building", "hospital"))
    out = {}
    for o in osmium.FileProcessor(pbf).with_locations().with_filter(f):
        t = dict(o.tags)
        name = t.get("name", "")
        if o.is_area() and o.from_way() or o.is_relation() or category(t) or closed(t) or not HOSPITAL.search(name) or NOT_HOSPITAL.search(name): continue
        pts = [(o.location.lat, o.location.lon)] if o.is_node() else [(n.location.lat, n.location.lon) for n in o.nodes if n.location.valid()]
        if pts:
            la, lo = [p[0] for p in pts], [p[1] for p in pts]
            out[f"{o.type_str()}{o.id}"] = (t, (min(la) + max(la)) / 2, (min(lo) + max(lo)) / 2)
    return out


def read(pbf):
    """id → (tags, lat, lon); dazu Orte und Gemeindegrenzen."""
    objs, places, bounds, saxony = {}, [], [], None
    keys = osmium.filter.KeyFilter(*KEYS)
    geo = osmium.geom.GeoJSONFactory()
    fp = osmium.FileProcessor(pbf).with_areas(osmium.filter.KeyFilter(*KEYS)).with_filter(keys)
    for o in fp:
        t = dict(o.tags)
        if o.is_node():
            if t.get("place") in ("city", "town", "village", "suburb", "quarter", "hamlet") and t.get("name"):
                places.append([t.get("name:de") or t["name"], t["place"][0], round(o.location.lat, 4), round(o.location.lon, 4)])
            objs[f"n{o.id}"] = (t, o.location.lat, o.location.lon)
        elif o.is_way():
            pts = [(n.location.lat, n.location.lon) for n in o.nodes if n.location.valid()]
            if pts:
                la, lo = [p[0] for p in pts], [p[1] for p in pts]
                objs[f"w{o.id}"] = (t, (min(la) + max(la)) / 2, (min(lo) + max(lo)) / 2)
        elif o.is_area():
            admin = t.get("boundary") == "administrative" and t.get("admin_level") in ("4", "6", "8")
            if not admin and o.from_way(): continue
            try: g = shape(json.loads(geo.create_multipolygon(o)))
            except RuntimeError: continue
            if admin:
                if t.get("ISO3166-2") == "DE-SN": saxony = g
                elif t["admin_level"] in ("6", "8"):
                    bounds.append((t.get("name:de") or t.get("name", ""), g, int(t["admin_level"])))
            if not o.from_way():
                w, s, e, n = g.bounds
                objs[f"r{o.orig_id()}"] = (t, (s + n) / 2, (w + e) / 2)
    return objs, places, bounds, saxony


def main(pbf, full=None):
    full = full or pbf
    old = json.loads((V2 / "points.json").read_text())
    kl = json.loads((V2 / "kliniken.json").read_text())
    alias = dict(kl.pop("_alias", {}))
    objs, places, bounds, saxony = read(pbf)
    if saxony is None:  # Ziel-Auszug ohne Grenzen: aus dem vollen holen
        with tempfile.TemporaryDirectory() as tmp:
            g = f"{tmp}/grenzen.osm.pbf"
            subprocess.run(["osmium", "tags-filter", full, "r/boundary=administrative", "-o", g], check=True)
            _, _, bounds, saxony = read(g)
    assert saxony is not None and len(objs) > 10000, "Auszug unvollständig"
    tree = STRtree([b[1] for b in bounds])

    def town_of(lat, lon):
        hit = tree.query(Point(lon, lat), predicate="intersects")
        # Gemeinde vor Kreis: Stufe 6 zählt nur für kreisfreie Städte, wo es keine Stufe 8 gibt
        return max((bounds[int(i)] for i in hit), key=lambda b: b[2])[0] if len(hit) else ""

    # Alte IDs, die der Schlüsselfilter nicht geliefert hat: gelöscht oder nur umgetaggt?
    lost = {p[0] for p in old if p[0] not in objs}
    still = {}
    for o in osmium.FileProcessor(full):
        k = o.type_str() + str(o.id)
        if k in lost: still[k] = dict(o.tags)

    def address(t):
        s = " ".join(x for x in [t.get("addr:street") or t.get("addr:place", ""), t.get("addr:housenumber", "")] if x)
        c = " ".join(x for x in [t.get("addr:postcode", ""), t.get("addr:city", "")] if x)
        return ", ".join(x for x in [s, c] if x)

    def fresh_name(cat, t, lat, lon):
        nm, ref = (t.get("name:de") if t.get("name:de") and cat != "kh" else t.get("name", "")).strip(), t.get("ref", "")
        if cat == "rp":
            nm = nm or "Rettungspunkt"
            return nm if not ref or ref in nm else f"{nm} ({ref})"
        if cat == "az": return junction_name(nm, ref)
        if cat == "bhf": return nm or "Bahnhof"
        return nm

    stats, gone, out = collections.Counter(), [], {}
    outside = {}
    for p in old:
        pid, cat, name, lat, lon, town, addr, info = p
        parts = [x for x in info.split(" · ") if x]
        ext = "außerhalb Sachsens" in parts or not saxony.contains(Point(lon, lat))
        flag = "XX" if ext and FOREIGN.search(name) else 1 if ext else 0
        er = (1 if "Notaufnahme" in parts else 0 if "keine Notaufnahme lt. OSM" in parts else None) if cat == "kh" else None
        t = None
        if pid in objs:
            t, la, lo = objs[pid]
            if pid not in kl and (closed(t) or (cat == "zna" and NOT_ER.search(t.get("name", "")))):
                gone.append(pid); stats["weg: geschlossen/falsch"] += 1; continue
            if category(t) == cat:
                lat, lon = round(la, 5), round(lo, 5)
                name = fresh_name(cat, t, lat, lon) or name
                addr = address(t) or addr
                if cat == "kh": er = {"yes": 1, "no": 0}.get(t.get("emergency"), er)
            else: t = None
        elif not ext:
            if pid not in still or (pid not in kl and closed(still[pid])):
                gone.append(pid); stats["weg: in OSM gelöscht/aufgegeben"] += 1; continue
        elif CLOSED.search(name):
            gone.append(pid); stats["weg: geschlossen/falsch"] += 1; continue
        if not ext:
            town = (t or {}).get("addr:city") or town_of(lat, lon) or town
        out[pid] = [pid, cat, name, lat, lon, town, addr, info]
        outside[pid] = (flag, er)

    def campus(lat, lon):
        for kid, k in kl.items():
            b = k["bbox"]
            if b[0] <= lon <= b[2] and b[1] <= lat <= b[3]: return kid

    grid = collections.defaultdict(list)
    cell = lambda la, lo: (int(la * 100), int(lo * 70))
    for p in out.values(): grid[cell(p[3], p[4])].append(p)

    def neighbours(lat, lon, r=1):
        i, j = cell(lat, lon)
        return [p for a in range(i - r, i + r + 1) for b in range(j - r, j + r + 1) for p in grid.get((a, b), [])]

    # Neues aus OSM
    order = sorted(objs.items(), key=lambda kv: (category(kv[1][0]) != "kh", kv[0][0] != "w", kv[0]))
    for pid, (t, lat, lon) in order:
        cat = category(t)
        if not cat or pid in out or pid in alias or pid in gone or closed(t) or not saxony.contains(Point(lon, lat)): continue
        if cat == "zna" and NOT_ER.search(t.get("name", "")): continue
        if cat in ("kh", "zna") and (kid := campus(lat, lon)) and cat == "kh": continue
        if cat == "pfl" and re.search(r"pflegedienst|krankenpflege|ambulant", t.get("name", ""), re.I): continue
        lat, lon = round(lat, 5), round(lon, 5)
        name = fresh_name(cat, t, lat, lon)
        dup = next((q for q in neighbours(lat, lon, 4 if cat == "az" else 1) if q[1] == cat and (
            (cat == "az" and q[2] == name and meters(lat, lon, q[3], q[4]) < 3000) or
            (cat not in ("az", "rp", "zna") and meters(lat, lon, q[3], q[4]) < (60 if name and q[2] != name else 300) and (not name or name == q[2] or meters(lat, lon, q[3], q[4]) < 60)) or
            (cat in ("rp", "zna") and meters(lat, lon, q[3], q[4]) < 15))), None)
        if dup: continue
        if cat == "zna" and not name:
            h = min((q for q in neighbours(lat, lon) if q[1] == "kh"), key=lambda q: meters(lat, lon, q[3], q[4]), default=None)
            name = "Notaufnahme-Zufahrt" + (f" {h[2]}" if h and meters(lat, lon, h[3], h[4]) < 800 else "")
        info, er = "", None
        if cat == "kh":
            er = {"yes": 1, "no": 0}.get(t.get("emergency"))
            sp = [FACH.get(w.strip().lower(), w.strip()) for w in t.get("healthcare:speciality", "").split(";")]
            info = " · ".join(x for x in [{1: "Notaufnahme", 0: "keine Notaufnahme lt. OSM"}.get(er, ""), ", ".join(dict.fromkeys(filter(None, sp)))] if x)
        elif cat == "rp": info = "Rettungspunkt " + t["ref"] if t.get("ref") else "Rettungspunkt"
        elif cat == "zna": info = "Eingang/Zufahrt Notaufnahme"
        p = [pid, cat, name, lat, lon, t.get("addr:city") or town_of(lat, lon), address(t), info]
        out[pid] = p; outside[pid] = (0, er); grid[cell(lat, lon)].append(p)
        stats["neu: " + cat] += 1

    for pid, (t, lat, lon) in sorted(buildings(pbf).items()):
        if pid in out or pid in alias or pid in gone or not saxony.contains(Point(lon, lat)) or campus(lat, lon): continue
        lat, lon = round(lat, 5), round(lon, 5)
        if any(q[1] == "kh" and meters(lat, lon, q[3], q[4]) < 500 for q in neighbours(lat, lon, 2)): continue
        er = {"yes": 1, "no": 0}.get(t.get("emergency"))
        p = [pid, "kh", t["name"], lat, lon, t.get("addr:city") or town_of(lat, lon), address(t), ""]
        out[pid] = p; outside[pid] = (0, er); grid[cell(lat, lon)].append(p)
        stats["neu: kh (nur Gebäude)"] += 1
        print("Gebäude:", pid, p[2], p[5])

    # Belege aus er.json: Krankenhausplan Sachsen u. a. gehen dem OSM-Merkmal vor
    for e in json.loads((ROOT / "v4" / "tools" / "er.json").read_text()):
        pid, er = e["id"], None if e["er"] is None else int(e["er"])
        if "dup" in e:
            if pid in out and e["dup"] in out: del out[pid]; alias[pid] = e["dup"]
            continue
        if pid not in out:
            if not e.get("add") or pid not in objs: continue
            t, lat, lon = objs[pid]
            out[pid] = [pid, "kh", t.get("name", ""), round(lat, 5), round(lon, 5), t.get("addr:city") or town_of(lat, lon), address(t), ""]
            stats["neu: kh (er.json)"] += 1
        p = out[pid]
        p[1], p[2] = "kh", e.get("name", p[2])
        parts = [x for x in p[7].split(" · ") if x and x not in ("Notaufnahme", "keine Notaufnahme lt. OSM")]
        p[7] = " · ".join([x for x in [{1: "Notaufnahme"}.get(er), e.get("note")] if x] + parts)
        outside[pid] = (outside.get(pid, (0, None))[0], er)

    # In Sachsen gilt „Notaufnahme“ nur mit Beleg: eine falsch behauptete ist der schlimmste Fehler
    proven = {e["id"] for e in json.loads((ROOT / "v4" / "tools" / "er.json").read_text())}
    for pid, p in out.items():
        flag, er = outside[pid]
        if p[1] == "kh" and not flag and er == 1 and pid not in proven:
            outside[pid] = (flag, None)
            p[7] = " · ".join(x for x in p[7].split(" · ") if x != "Notaufnahme")
            print("ohne Beleg:", pid, p[2])

    # Ein Eingang an einem Haus ohne belegte Notaufnahme stünde rot auf der Karte: auf das Haus umleiten
    for pid, p in list(out.items()):
        if p[1] != "zna" or outside[pid][0]: continue
        by = [q for q in out.values() if q[1] == "kh" and meters(p[3], p[4], q[3], q[4]) < 400]
        proven_near = any(q[1] == "kh" and outside[q[0]][1] == 1 and meters(p[3], p[4], q[3], q[4]) < 600 for q in out.values())
        if by and not proven_near:
            alias[pid] = min(by, key=lambda q: meters(p[3], p[4], q[3], q[4]))[0]
            del out[pid]
            print("Eingang ohne Notaufnahme entfernt:", pid, p[2])

    # Ersetzte Objekte (Knoten → Fläche usw.): alte ID auf den Nachfolger legen
    was = {p[0]: p for p in old}
    for pid in list(gone):
        _, cat, name, lat, lon = was[pid][:5]
        near = [q for q in neighbours(lat, lon, 2) if q[1] == cat and meters(lat, lon, q[3], q[4]) < 150 and (q[2] == name or meters(lat, lon, q[3], q[4]) < 40)]
        if near:
            alias[pid] = min(near, key=lambda q: meters(lat, lon, q[3], q[4]))[0]
            gone.remove(pid)
    # Alias-Ziele, die es nicht mehr gibt
    for a, b in list(alias.items()):
        b = alias.get(b, b)
        if b in out: alias[a] = b
        else: del alias[a]; gone.append(a)

    # Generische Namen mit Straße oder Ort unterscheidbar machen
    for p in out.values():
        pid, cat, name, lat, lon, town, addr = p[:7]
        g = GENERIC.get(cat)
        if not (name == "" or (g and name in (g, "Seniorenheim", "Altenheim", "Altenpflegeheim", "Seniorenpflegeheim", "Freiwillige Feuerwehr", "Polizeistandort", "Deutsches Rotes Kreuz")) or (cat == "bhf" and name == "Bahnhof")): continue
        base = name or g or "Ziel"
        t = objs.get(pid, ({},))[0]
        street = addr.split(",")[0] if addr and not re.match(r"\d{5}", addr) else ""
        op = t.get("operator", "")
        if cat == "rp": continue
        where = street or town
        p[2] = f"{op} {town}".strip() if op and len(op) < 40 and cat in ("pfl", "kh", "rw") and not street else f"{base} {where}".strip()
        stats["Name ergänzt"] += 1

    rows = []
    for p in out.values():
        flag, er = outside[p[0]]
        rows.append(p + ([flag, er] if p[1] == "kh" else [flag] if flag else []))
    rows, merged = finish(rows, alias, full, {k: v[0] for k, v in objs.items()}, {p[0] for p in old})
    stats["Doppeleinträge zusammengelegt"] = len(merged)
    date = osmium.io.Reader(full).header().get("osmosis_replication_timestamp", "")[:10]
    date = ".".join(reversed(date.split("-"))) if date else json.loads((V2 / "meta.json").read_text())["date"]
    OUT.mkdir(parents=True, exist_ok=True)
    dump = lambda n, d: (OUT / n).write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")))
    dump("points.json", rows)
    dump("places.json", places)
    dump("meta.json", {"date": date, "alias": alias, "gone": sorted(set(gone))})
    print(date, len(rows), "Punkte,", len(places), "Orte,", len(alias), "Alias,", len(gone), "gestrichen")
    print(dict(collections.Counter(p[1] for p in rows)))
    for k, v in sorted(stats.items()): print(f"  {k}: {v}")


if __name__ == "__main__":
    if sys.argv[1:2] == ["--nachtrag"]: nachtrag(*sys.argv[2:4])
    else: main(*sys.argv[1:3])
