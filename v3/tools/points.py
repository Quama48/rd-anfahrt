#!/usr/bin/env python3
"""Zielliste für v3: v2-Daten (IDs bleiben, wegen Favoriten) mit dem OSM-Auszug auffrischen.

Aufruf:  python3 -I v3/tools/points.py ziele.osm.pbf [sachsen.osm.pbf]
ziele = auf Ziele gefilterter Auszug (spart Speicher); der volle Auszug liefert Grenzen und klärt verschwundene IDs.
Braucht osmium-tool, pyosmium und shapely.
Liest v2/data/{points,kliniken}.json und schreibt v3/data/{points,places,meta}.json. Beliebig oft ausführbar.

Punkt: [id, cat, name, lat, lon, town, addr, info, außerhalb?, notaufnahme?]
  außerhalb: 0 Sachsen, 1 Deutschland außerhalb Sachsens, "XX" Ausland · notaufnahme (nur kh): 1 ja, 0 nein, null unbekannt
meta: {date, alias: {alte ID: neue ID}, gone: [gestrichene IDs]}
"""
import collections, json, math, re, subprocess, sys, tempfile
from pathlib import Path
import osmium
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[2]
V2, OUT = ROOT / "v2" / "data", ROOT / "v3" / "data"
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
        if cat == "az": return ("AS " + nm if nm else "Anschlussstelle") + (f" ({ref})" if ref else "")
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
    for e in json.loads((ROOT / "v3" / "tools" / "er.json").read_text()):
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
    proven = {e["id"] for e in json.loads((ROOT / "v3" / "tools" / "er.json").read_text())}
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
    rows.sort(key=lambda p: (p[1], p[2], p[0]))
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
    main(*sys.argv[1:3])
