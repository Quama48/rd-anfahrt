#!/usr/bin/env python3
"""Klinikpläne für v3: Luftbild (GeoSN) + Eingänge, Zufahrten und Straßen aus OSM.

Aufruf:  python3 -I v4/tools/plans.py sachsen.osm.pbf CACHE [--list]
Liest v4/data/points.json (Kliniken) und v4/tools/plans_auswahl.txt (Ausschlüsse: Zeilen "- <id> ..."),
schreibt v4/data/plans.json und v4/data/plans/<id>.webp. Braucht osmium-tool, pyosmium, Pillow.
"""
import heapq, io, json, math, re, subprocess, sys, time, urllib.parse, urllib.request
from pathlib import Path
import osmium, shapely.geometry
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
V2, DATA = ROOT / "_alt" / "v2" / "data", ROOT / "v4" / "data"
PBF, CACHE = sys.argv[1], Path(sys.argv[2])
PUBLIC = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street",
          "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link"}
NODRIVE = {"footway", "path", "steps", "cycleway", "pedestrian", "corridor", "bridleway", "platform", "elevator",
           "construction", "proposed", "track", "razed", "abandoned"}
DIRS = ["Nord", "Nordost", "Ost", "Südost", "Süd", "Südwest", "West", "Nordwest"]
IM = dict(zip(DIRS, "Norden Nordosten Osten Südosten Süden Südwesten Westen Nordwesten".split()))
ZNA_NAME = re.compile(r"notauf|notfall(zentrum|aufnahme|ambulanz)|rettungsstelle|liegend(anfahrt|eingang|kranken|vorfahrt)|\bZNA\b", re.I)
ZNA_NOT = re.compile(r"praxis|bereitschaft|notausgang|parkplatz|hubschrauber", re.I)
SPECIAL = re.compile(r"kinder|urolog|herz|kreiß|innere|augen|psych", re.I)
GATE = {"gate": "ein Tor", "lift_gate": "eine Schranke", "swing_gate": "eine Schranke"}
BLOCK = {"bollard", "block", "chain", "jersey_barrier", "fence", "wall"}
# Von Hand geprüfte Zweifel
DOUBT = {"w23411134": "Unsicher: Laut Kartendaten geht es über den Hohenthalplatz, möglich ist auch die Zufahrt über die "
                      "Friedrichstraße. Vor Ort der Beschilderung folgen."}

# v2-Zufahrten, die bleiben, weil der Kartengrund für eine Änderung nicht eindeutig ist (Begründung in plans_auswahl.txt).
# Wert: Straßen auf dem Weg, die zusätzlich im Text stehen
KEEP = {"w364588888": {"Notfallzentrum": "", "Kindernotaufnahme": ""}, "w478312798": {"Notaufnahme": " Unterwegs eine Schranke."}}
BOTH = {"w478312798"}  # Kartendaten widersprüchlich, am 23.12.2026 vor Ort bestätigt: Zufahrt stimmt, die andere geht auch

# Geprüfte Angaben, ob es (noch) eine Notaufnahme gibt
ER = {e["id"]: e for e in json.loads(Path(__file__).with_name("er.json").read_text())}


def bearing(dx, dy): return DIRS[round((math.degrees(math.atan2(dx, dy)) + 360) % 360 / 45) % 8]
def seglen(a, b): return math.hypot(a[0] - b[0], a[1] - b[1])
def inside(p, rings):
    c = False
    for r in rings:
        for (x1, y1), (x2, y2) in zip(r, r[1:]):
            if (y1 > p[1]) != (y2 > p[1]) and p[0] < (x2 - x1) * (p[1] - y1) / (y2 - y1) + x1: c = not c
    return c
def dist_rings(p, rings):
    best = 1e9
    for r in rings:
        for a, b in zip(r, r[1:]):
            dx, dy = b[0] - a[0], b[1] - a[1]
            t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / ((dx * dx + dy * dy) or 1)))
            best = min(best, math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy))
    return best
def within(p, rings, tol): return bool(rings) and (inside(p, rings) or dist_rings(p, rings) <= tol)
def area_of(r): return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:]))) / 2


def extract(hosp):
    """Je Klinik ein kleiner Auszug (±500 m), damit der Speicher klein bleibt."""
    d = CACHE / "ex"; d.mkdir(parents=True, exist_ok=True)
    todo = [p for p in hosp if not (d / f"{p[0]}.osm.pbf").exists()]
    if not todo: return
    # Erst ein Auszug aus allen Boxen zusammen (ein Durchlauf, wenig Speicher), daraus die einzelnen
    box = lambda p: shapely.box(p[4] - .0072, p[3] - .0045, p[4] + .0072, p[3] + .0045)
    union = shapely.union_all([box(p) for p in todo])
    (d / "alle.geojson").write_text(json.dumps({"type": "Feature", "properties": {}, "geometry": shapely.geometry.mapping(union)}))
    def run(*a): subprocess.run(["osmium", "extract", *a, "--overwrite", "--no-progress"], check=True)
    run("-p", str(d / "alle.geojson"), "-s", "smart", PBF, "-o", str(d / "alle.osm.pbf"))
    # Einzeln: osmium braucht je Ausschnitt über 1 GB für die ID-Tabellen, mehrere auf einmal sprengen den Speicher
    for p in todo:
        run("-b", ",".join(f"{v:.5f}" for v in box(p).bounds), "-s", "smart", str(d / "alle.osm.pbf"), "-o", str(d / f"{p[0]}.osm.pbf"))


def read(path):
    nodes, ways, areas = {}, {}, {}
    for o in osmium.FileProcessor(str(path)).with_areas():
        if o.is_node():
            nodes[o.id] = (o.location.lat, o.location.lon, dict(o.tags) if len(o.tags) else {})
        elif o.is_way():
            ways[o.id] = ([n.ref for n in o.nodes if n.ref in nodes], dict(o.tags))
        elif o.is_area():
            key = ("w" if o.from_way() else "r") + str(o.orig_id())
            rings = [[(n.lat, n.lon) for n in r] for r in o.outer_rings()]
            if rings: areas[key] = (rings, dict(o.tags))
    return nodes, ways, areas


def campus(p, areas):
    """Gelände-Ringe (lat, lon): die Klinikfläche selbst, sonst umgebende Klinikfläche, sonst Gebäude am Punkt."""
    if p[0] in areas: return areas[p[0]][0]
    at = (p[3], p[4])
    for pick in (lambda t: t.get("amenity") == "hospital" or t.get("healthcare") == "hospital", lambda t: "building" in t):
        hit = [r for r, t in areas.values() if pick(t) and inside(at, r)]
        if hit: return min(hit, key=lambda r: sum(map(area_of, r)))
    return []


def build(p, znas, limits, old):
    hid = p[0]
    nodes, ways, areas = read(CACHE / "ex" / f"{hid}.osm.pbf")
    raw = campus(p, areas)
    pts_ll = [q for r in raw for q in r] or [(p[3], p[4])]
    lat0 = (min(q[0] for q in pts_ll) + max(q[0] for q in pts_ll)) / 2
    lon0 = (min(q[1] for q in pts_ll) + max(q[1] for q in pts_ll)) / 2
    k = math.cos(math.radians(lat0)) * 111320
    P = lambda la, lo: ((lo - lon0) * k, (la - lat0) * 110540)
    rings = [[P(*q) for q in r] for r in raw]
    me = P(p[3], p[4])
    area = rings or [[(me[0] + a, me[1] + b) for a, b in ((-60, -60), (60, -60), (60, 60), (-60, 60), (-60, -60))]]
    XY = {i: P(n[0], n[1]) for i, n in nodes.items()}

    # --- Notaufnahme: nur Belegtes, in absteigender Güte ---
    zna = []  # (name, xy, art)
    def add(name, xy, kind):
        if within(xy, area, 60) and all(seglen(xy, q[1]) >= 30 for q in zna): zna.append((name, xy, kind))
    for i, (_, _, t) in nodes.items():
        if t.get("emergency") == "emergency_ward_entrance": add(t.get("name") or "Notaufnahme", XY[i], "eingang")
    for ids, t in ways.values():
        if t.get("emergency") == "emergency_ward_entrance" and ids:
            add(t.get("name") or "Notaufnahme", XY[ids[0]], "eingang")
    for i, (_, _, t) in nodes.items():
        n = t.get("name", "")
        if ("entrance" in t or "door" in t) and ZNA_NAME.search(n) and not ZNA_NOT.search(n): add(n, XY[i], "eingang")
    for z in znas:  # zna-Punkte der Zielliste
        add("Notaufnahme" if z[2].startswith("Notaufnahme-Zufahrt") else z[2], P(z[3], z[4]), "eingang")
    if not zna:
        for i, (_, _, t) in nodes.items():
            n = t.get("name", "")
            if ZNA_NAME.search(n) and not ZNA_NOT.search(n) and "highway" not in t: add(n, XY[i], "punkt")
        for ids, t in ways.values():
            n = t.get("name", "")
            if re.match("Notaufnahme", t.get("description", "") or t.get("note", "")): n = "Notaufnahme"
            if "highway" not in t and ids and ZNA_NAME.search(n) and not ZNA_NOT.search(n):
                q = [XY[i] for i in ids]
                add(n, (sum(a for a, _ in q) / len(q), sum(b for _, b in q) / len(q)), "gebaeude")

    er = ER.get(hid, {})
    note_er = er.get("note", "") if er.get("er") is False else ""
    closed_er = bool(re.search(r"geschlossen|keine Notaufnahme|eingestellt", note_er))
    if closed_er: zna = []  # keine Route zu einer Notaufnahme, die es nicht mehr gibt
    elif note_er:  # Einschränkung steht im Eingangsnamen, sonst sieht es im Plan nach allgemeiner Notaufnahme aus
        zna = [(f"{n} ({note_er.split(' (')[0]})", xy, kind) for n, xy, kind in zna]

    # --- Wegenetz, rückwärts (Kanten zeigen vom Ziel weg); free = ohne Einbahnregeln ---
    rev, free, nstreet, streets = {}, {}, {}, []
    for ids, t in ways.values():
        hw = t.get("highway")
        if not hw or len(ids) < 2: continue
        public = hw in PUBLIC and t.get("name")
        if public: streets.append((t["name"], [XY[i] for i in ids]))
        closed = "no" in (t.get("access"), t.get("motor_vehicle"), t.get("vehicle"))
        if hw in NODRIVE or t.get("area") == "yes" or (closed and t.get("emergency") not in ("yes", "designated")): continue
        one = t.get("oneway")
        fwd = one != "-1"
        back = one == "-1" or (one not in ("yes", "1", "true") and t.get("junction") != "roundabout")
        f = 1.6 if t.get("service") == "parking_aisle" else 1.0
        for a, b in zip(ids, ids[1:]):
            d = seglen(XY[a], XY[b])
            for u, v, ok in ((a, b, fwd), (b, a, back)):  # u -> v befahrbar
                free.setdefault(v, []).append((u, d, f)); free.setdefault(u, [])
                rev.setdefault(u, []); rev.setdefault(v, [])
                if ok: rev[v].append((u, d, f))
        if public:
            for i in ids: nstreet.setdefault(i, t["name"])

    def barrier(i):
        t = nodes[i][2]; b = t.get("barrier")
        if not b or t.get("emergency") in ("yes", "designated"): return None
        if b in BLOCK and t.get("access") not in ("yes", "permissive") and t.get("motor_vehicle") != "yes": return "zu"
        return b if b in GATE else None

    def search(graph, xy):
        if not graph: return None
        near = min(seglen(XY[n], xy) for n in graph)
        if near > 120: return None
        dist, pq, prev = {}, [], {}
        for n in graph:
            g = seglen(XY[n], xy)
            if g <= near + 20 and barrier(n) != "zu": dist[n] = 2 * g; pq.append((2 * g, n))
        heapq.heapify(pq)
        while pq:
            d, n = heapq.heappop(pq)
            if d > dist[n]: continue
            if n in nstreet:
                path = [n]
                while path[-1] in prev: path.append(prev[path[-1]])
                return path
            for u, w, f in graph[n]:
                b = barrier(u)
                if b == "zu": continue
                c = d + w * f + (120 if b else 0)
                if c < dist.get(u, 1e18): dist[u] = c; prev[u] = n; heapq.heappush(pq, (c, u))

    xs = [q[0] for r in area for q in r]; ys = [q[1] for r in area for q in r]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    found = []
    for name, xy, kind in zna:
        path, wrong = search(rev, xy), False
        if path is None: path, wrong = search(free, xy), True
        if path is None: continue
        line = [XY[n] for n in path] + [xy]
        found.append({"zna": name.replace("Chirugisch", "Chirurgisch"), "street": nstreet[path[0]],
                      "side": bearing(line[0][0] - cx, line[0][1] - cy), "line": line, "xy": xy, "kind": kind, "wrong": wrong,
                      "m": round(sum(seglen(a, b) for a, b in zip(line, line[1:]))),
                      "gates": sorted({GATE[b] for n in path if (b := barrier(n)) in GATE})})
    alt = []
    for o in old["routes"] if old and hid in KEEP else []:
        if o["zna"] not in KEEP[hid]: continue
        b = old["bbox"]
        line = [P(b[3] - y * (b[3] - b[1]), b[0] + x * (b[2] - b[0])) for x, y in o["pts"]]
        for r in found:
            if seglen(r["xy"], line[-1]) < 30:
                if r["street"] != o["street"]: alt.append(dict(r))
                r.update(street=o["street"], side=o["side"], m=o["m"], line=line, wrong=False, gates=[], extra=KEEP[hid][o["zna"]])
    found.sort(key=lambda r: (0 if "liegend" in r["zna"].lower() else 2 if SPECIAL.search(r["zna"]) else 1, r["m"]))

    # --- Ausschnitt: Gelände + Routen + 70 m, mindestens 320 m; riesige Flächen um die Notaufnahme kappen ---
    bx = xs + [q[0] for r in found for q in r["line"]]; by = ys + [q[1] for r in found for q in r["line"]]
    W = max(320, max(bx) - min(bx) + 140); H = max(320, max(by) - min(by) + 140)
    mx, my = (max(bx) + min(bx)) / 2, (max(by) + min(by)) / 2
    if max(W, H) > 1000:
        W, H = min(W, 1000), min(H, 1000)
        if found: mx, my = found[0]["xy"]
    W, H = max(W, H * .7), max(H, W * .7)
    x0, x1, y0, y1 = mx - W / 2, mx + W / 2, my - H / 2, my + H / 2
    bbox = (lon0 + x0 / k, lat0 + y0 / 110540, lon0 + x1 / k, lat0 + y1 / 110540)
    N = lambda q: [round((q[0] - x0) / W, 4), round((y1 - q[1]) / H, 4)]
    inview = lambda q: x0 <= q[0] <= x1 and y0 <= q[1] <= y1

    routes = [{"zna": r["zna"], "street": r["street"], "side": r["side"], "m": r["m"], "pts": [N(q) for q in r["line"]],
               "lat": round(lat0 + r["xy"][1] / 110540, 6), "lon": round(lon0 + r["xy"][0] / k, 6), "entry": N(r["line"][0])}
              for r in found]

    adj = {}
    for name, pts in streets:
        d, best = min((dist_rings(q, area), q) for q in pts)
        if d <= 90:
            s = ["Nord", "Ost", "Süd", "West"][round((math.degrees(math.atan2(best[0] - cx, best[1] - cy)) + 360) % 360 / 90) % 4]
            if name not in adj.get(s, []): adj.setdefault(s, []).append(name)

    gates = []
    if rings:
        for ids, t in ways.values():
            hw = t.get("highway")
            if not hw or hw in NODRIVE or hw in PUBLIC: continue
            if "no" in (t.get("access"), t.get("motor_vehicle")) and t.get("emergency") not in ("yes", "designated"): continue
            for a, b in zip(ids, ids[1:]):
                a, b = XY[a], XY[b]
                if inside(a, rings) != inside(b, rings):
                    g = b if inside(a, rings) else a
                    if all(seglen(g, q) > 30 for q in gates): gates.append(g)
    gates_out = []
    for g in gates:
        d, nm = min(((min(seglen(g, q) for q in pts), n) for n, pts in streets), default=(1e9, ""))
        if inview(g): gates_out.append({"p": N(g), "street": nm if d < 80 else "", "side": bearing(g[0] - cx, g[1] - cy)})

    labels = []
    for name in dict.fromkeys(n for n, _ in streets):
        segs = [(a, b) for n2, pts in streets if n2 == name for a, b in zip(pts, pts[1:]) if inview(a) and inview(b)]
        if not segs: continue
        a, b = max(segs, key=lambda s: seglen(*s))
        if seglen(a, b) < 25: continue
        ang = math.degrees(math.atan2(-(b[1] - a[1]), b[0] - a[0]))
        if ang > 90: ang -= 180
        if ang < -90: ang += 180
        labels.append({"n": name, "p": N(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)), "a": round(ang)})

    heli = [XY[i] for i, n in nodes.items() if n[2].get("aeroway") == "helipad"]
    heli += [(sum(XY[i][0] for i in ids) / len(ids), sum(XY[i][1] for i in ids) / len(ids))
             for ids, t in ways.values() if t.get("aeroway") == "helipad" and ids]
    heli = [N(q) for q in heli if inview(q) and within(q, area, 250)]
    lim = [{"p": N(P(la, lo)), "h": h, "w": w, "n": n} for la, lo, h, w, n, *_ in limits
           if inview(P(la, lo)) and (0 < h < 3.4 or 0 < w < 3.0)]

    # --- Text ---
    text, doubt = [], False
    for r in found:
        s = f"{r['zna']}: Einfahrt über {r['street']} im {IM[r['side']]}, dann etwa {r['m']}\u00a0m über das Gelände."
        if r["gates"]: s += f" Unterwegs {' und '.join(r['gates'])}."
        s += r.get("extra", "")
        if r["wrong"]: s += " Achtung: Laut Karte führt dieser Weg gegen eine Einbahnstraße."; doubt = True
        if r["kind"] != "eingang":
            s += " Der genaue Eingang ist nicht verzeichnet, Ziel ist " + ("das so benannte Gebäude." if r["kind"] == "gebaeude" else "der so benannte Punkt.")
            doubt = True
        text.append(s)
    if not routes and not closed_er:
        text.append("Zufahrt zur Notaufnahme nicht verzeichnet. Beim ersten Besuch auf dem Luftbild markieren.")
    named = any(x["street"] for x in gates_out)  # „im Westen über X, im Nordwesten.“ läse sich wie ein abgebrochener Satz
    g = dict.fromkeys(f"im {IM[x['side']]}" + (f" über {x['street']}" if x["street"] else " (ohne Straßennamen)" if named else "")
                      for x in sorted(gates_out, key=lambda x: DIRS.index(x["side"])))
    if g: text.append("Zufahrten zum Gelände: " + ", ".join(g) + ".")
    # Einschränkungen aus der Zielliste (Krankenhausplan) gehören ganz nach oben
    note = [t for t in p[7].split(" · ") if re.search(r"Krankenhausplan|Notfälle|Notfall-|Notfallmodul|Notfallversorgung|Notaufnahme|Akutbetrieb|Spezialversorgung", t)]
    if len(p) > 9 and p[9] != 1 and note: text.insert(0, "Achtung: " + "; ".join(note) + ".")
    if hid in BOTH and alt:
        for r in alt:
            text.insert(len(found), f"Alternative: {r['zna']} auch über {r['street']} im {IM[r['side']]} erreichbar (ca. {r['m']}\u00a0m).")
    if hid in DOUBT and routes: text.insert(0, DOUBT[hid]); doubt = True

    px = 1100 / max(W, H)
    plan = {"name": p[2], "img": f"data/plans/{hid}.webp", "iw": round(W * px), "ih": round(H * px),
            "bbox": [round(v, 6) for v in bbox], "outline": [[N(q) for q in r] for r in rings], "routes": routes,
            "gates": gates_out, "labels": labels, "heli": heli, "limits": lim,
            "adj": {d: adj[d] for d in ["Nord", "Ost", "Süd", "West"] if d in adj}, "text": text,
            "src": "osm" if routes else "none", "m_per_img": round(W)}
    if doubt: plan["doubt"] = True
    on_site = lambda la, lo: within(P(la, lo), rings, 40)  # zum Zusammenlegen weiterer Einträge
    return plan, on_site


def image(hid, plan, old):
    """Luftbild holen (mit Pause, gecacht) und als WebP <= 130 KB ablegen."""
    bbox, w, h = plan["bbox"], plan["iw"], plan["ih"]
    d = CACHE / "img"; d.mkdir(parents=True, exist_ok=True)
    src = d / f"{hid}_{'_'.join(f'{v:.5f}' for v in bbox)}.jpg"
    if old and old["iw"] == w and old["ih"] == h and max(abs(a - b) for a, b in zip(old["bbox"], bbox)) < 3e-6:
        src = V2.parent / old["img"]
    if not src.exists():
        q = urllib.parse.urlencode({"SERVICE": "WMS", "VERSION": "1.3.0", "REQUEST": "GetMap", "LAYERS": "sn_dop_020", "STYLES": "",
            "CRS": "CRS:84", "BBOX": ",".join(f"{v:.6f}" for v in bbox), "WIDTH": w, "HEIGHT": h, "FORMAT": "image/jpeg"})
        for a in range(5):
            try:
                raw = urllib.request.urlopen("https://geodienste.sachsen.de/wms_geosn_dop-rgb/guest?" + q, timeout=120).read()
                if raw[:2] != b"\xff\xd8": raise RuntimeError(raw[:200])
                src.write_bytes(raw); break
            except Exception as e:
                print("  WMS neuer Versuch", e, flush=True); time.sleep(5 + 10 * a)
        else: raise SystemExit("WMS fehlgeschlagen")
        time.sleep(1.5)
    im = Image.open(src).convert("RGB")
    for quality, scale in ((72, 1), (64, 1), (55, 1), (48, 1), (55, .85), (45, .85), (40, .75)):
        out = io.BytesIO()
        im.resize((round(w * scale), round(h * scale)), Image.LANCZOS).save(out, "WEBP", quality=quality, method=6)
        if out.tell() <= 130_000: break
    (DATA / "plans" / f"{hid}.webp").write_bytes(out.getvalue())
    plan["iw"], plan["ih"] = round(w * scale), round(h * scale)


def main():
    points = json.loads((DATA / "points.json").read_text())
    old = json.loads((V2 / "kliniken.json").read_text())
    alias = old.pop("_alias", {})
    malias = json.loads((DATA / "meta.json").read_text()).get("alias", {})
    sel = Path(__file__).with_name("plans_auswahl.txt")
    skip = set(re.findall(r"^- ([nwr]\d+)", sel.read_text(), re.M)) if sel.exists() else set()
    kh = [p for p in points if p[1] == "kh" and len(p) > 8 and p[8] == 0]
    if "--list" in sys.argv:
        for p in kh: print(p[0], p[9], p[2], "|", p[5], "|", p[6], "|", p[7][:90])
        return
    hosp = [p for p in kh if p[0] not in skip]
    CACHE.mkdir(parents=True, exist_ok=True); (DATA / "plans").mkdir(exist_ok=True)
    extract(hosp)
    limits = json.loads((DATA / "limits.json").read_text())
    v2points = json.loads((V2 / "points.json").read_text())
    znas = {p[0]: p for p in v2points + points if p[1] == "zna"}.values()
    built = {}
    for p in hosp:
        built[p[0]] = build(p, [z for z in znas if abs(z[3] - p[3]) < .007 and abs(z[4] - p[4]) < .011], limits, old.get(p[0]))
    # Doppelte Häuser auf einem Gelände: v2-Plan, dann mit Zufahrt, dann größter Ausschnitt gewinnt
    order = sorted(hosp, key=lambda p: (p[0] not in old, not built[p[0]][0]["routes"],
                                        -built[p[0]][0]["m_per_img"] if built[p[0]][0]["outline"] else 0, p[0]))
    res, sites = {}, []
    for p in order:
        dup = next((kid for kid, on in sites if on(p[3], p[4])), None)
        if dup and p[0] not in old: alias[p[0]] = dup; continue
        plan, on = built[p[0]]
        res[p[0]] = plan; sites.append((p[0], on))
    for p in points + v2points:
        if p[1] in ("kh", "zna") and p[0] not in res and p[0] not in alias:
            dup = next((kid for kid, on in sites if on(p[3], p[4])), None)
            if dup: alias[p[0]] = dup
    alias = {a: malias.get(b, b) for a, b in alias.items()}
    alias = {a: b for a, b in alias.items() if b in res and a not in res}
    for n, (hid, plan) in enumerate(sorted(res.items()), 1):
        image(hid, plan, old.get(hid))
        print(n, len(res), hid, plan["name"], "|", [(r["zna"], r["street"], r["m"]) for r in plan["routes"]],
              "| ZWEIFEL" if plan.get("doubt") else "", flush=True)
    for f in (DATA / "plans").glob("*.webp"):
        if f.stem not in res: f.unlink()
    out = dict(sorted(res.items())); out["_alias"] = alias
    (DATA / "plans.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    size = sum(f.stat().st_size for f in (DATA / "plans").glob("*.webp"))
    ids = {p[0] for p in points}
    print("Pläne:", len(res), "mit Zufahrt:", sum(bool(v["routes"]) for v in res.values()),
          "Zweifel:", [v["name"] for v in res.values() if v.get("doubt")], f"Bilder {size/1e6:.1f} MB")
    print("Nicht in points.json:", [i for i in res if i not in ids])


if __name__ == "__main__":
    main()
