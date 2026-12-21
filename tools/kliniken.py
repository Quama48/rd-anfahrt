"""Einmalige Aufbereitung: Klinik-Pläne (Luftbild GeoSN + OSM-Overlay + Zufahrtsbeschreibung)."""
import json, math, sys, heapq, glob, os, urllib.request, urllib.parse, time
RAW, OUT = sys.argv[1], sys.argv[2]
os.makedirs(f"{OUT}/kh", exist_ok=True)
SKIP = {"w331065566", "n2993631443"}  # Duplikat St. Joseph-Stift; Haupteingang Freital (kein eigenes Klinikum)
PUBLIC = {"motorway","trunk","primary","secondary","tertiary","unclassified","residential","living_street",
          "motorway_link","trunk_link","primary_link","secondary_link","tertiary_link"}
NODRIVE = {"footway","path","steps","cycleway","pedestrian","corridor","bridleway","platform","elevator","construction","proposed"}
DIRS = ["Nord","Nordost","Ost","Südost","Süd","Südwest","West","Nordwest"]
LIMITS = json.load(open(f"{OUT}/limits.json"))

def proj(lat0, lon0):
    k = math.cos(math.radians(lat0)) * 111320
    return lambda la, lo: ((lo - lon0) * k, (la - lat0) * 110540)
def bearing(dx, dy): return DIRS[round((math.degrees(math.atan2(dx, dy)) + 360) % 360 / 45) % 8]
def seglen(a, b): return math.hypot(a[0]-b[0], a[1]-b[1])
def stitch(ways):
    """Außenringe aus Way-Geometrien zusammensetzen."""
    segs = [list(w) for w in ways if len(w) > 1]; rings = []
    while segs:
        r = segs.pop(0)
        changed = True
        while changed and r[0] != r[-1]:
            changed = False
            for s in segs:
                if s[0] == r[-1]: r += s[1:]
                elif s[-1] == r[-1]: r += s[::-1][1:]
                elif s[-1] == r[0]: r = s[:-1] + r
                elif s[0] == r[0]: r = s[::-1][:-1] + r
                else: continue
                segs.remove(s); changed = True; break
        rings.append(r)
    return rings
def inside(p, rings):
    c = False
    for r in rings:
        for i in range(len(r) - 1):
            (x1, y1), (x2, y2) = r[i], r[i+1]
            if (y1 > p[1]) != (y2 > p[1]) and p[0] < (x2-x1)*(p[1]-y1)/(y2-y1) + x1: c = not c
    return c
def dist_to_rings(p, rings):
    best = 1e9
    for r in rings:
        for i in range(len(r) - 1):
            a, b = r[i], r[i+1]; dx, dy = b[0]-a[0], b[1]-a[1]
            t = max(0, min(1, ((p[0]-a[0])*dx + (p[1]-a[1])*dy) / ((dx*dx + dy*dy) or 1)))
            best = min(best, math.hypot(p[0]-a[0]-t*dx, p[1]-a[1]-t*dy))
    return best

def wms(bbox, w, h, path):
    if os.path.exists(path): return
    q = urllib.parse.urlencode({"SERVICE":"WMS","VERSION":"1.3.0","REQUEST":"GetMap","LAYERS":"sn_dop_020","STYLES":"",
        "CRS":"CRS:84","BBOX":",".join(f"{v:.6f}" for v in bbox),"WIDTH":w,"HEIGHT":h,"FORMAT":"image/jpeg"})
    for a in range(4):
        try:
            d = urllib.request.urlopen("https://geodienste.sachsen.de/wms_geosn_dop-rgb/guest?" + q, timeout=120).read()
            if d[:2] != b"\xff\xd8": raise RuntimeError(d[:200])
            from PIL import Image; import io
            Image.open(io.BytesIO(d)).convert("RGB").save(path, "JPEG", quality=70, optimize=True, progressive=True); return
        except Exception as e: print("  wms retry", e); time.sleep(5)
    raise SystemExit("WMS fehlgeschlagen")

res = {}
for f in sorted(glob.glob(f"{RAW}/kh/*.json")):
    hid = os.path.basename(f)[:-5]
    if hid in SKIP: continue
    els = json.load(open(f))["elements"]
    h = els[0]; t = h.get("tags", {})
    # Gelände-Geometrie (lat/lon)
    if h["type"] == "way": ways = [[(g["lat"], g["lon"]) for g in h["geometry"]]]
    elif h["type"] == "relation": ways = [[(g["lat"], g["lon"]) for g in m["geometry"]] for m in h["members"] if m.get("role") == "outer" and "geometry" in m]
    else: ways = []
    if ways:
        lats = [p[0] for w in ways for p in w]; lons = [p[1] for w in ways for p in w]
        lat0, lon0 = (min(lats)+max(lats))/2, (min(lons)+max(lons))/2
    else: lat0, lon0 = h["lat"], h["lon"]
    P = proj(lat0, lon0)
    rings = [[P(*p) for p in r] for r in stitch(ways)] if ways else [[(-60,-60),(60,-60),(60,60),(-60,60),(-60,-60)]]
    # Bildausschnitt: Gelände + 70 m Rand, mind. 320 m, Seitenverhältnis begrenzt
    xs = [p[0] for r in rings for p in r]; ys = [p[1] for r in rings for p in r]
    W = max(320, max(xs)-min(xs)+140); H = max(320, max(ys)-min(ys)+140)
    W, H = max(W, H*0.7), max(H, W*0.7)
    cx, cy = (max(xs)+min(xs))/2, (max(ys)+min(ys))/2
    x0, x1, y0, y1 = cx-W/2, cx+W/2, cy-H/2, cy+H/2
    k = math.cos(math.radians(lat0)) * 111320
    bbox = (lon0 + x0/k, lat0 + y0/110540, lon0 + x1/k, lat0 + y1/110540)
    px = 1100 / max(W, H); iw, ih = round(W*px), round(H*px)
    wms(bbox, iw, ih, f"{OUT}/kh/{hid}.jpg")
    N = lambda p: [round((p[0]-x0)/W, 4), round((y1-p[1])/H, 4)]  # normiert 0..1, Norden oben
    inview = lambda p: x0 <= p[0] <= x1 and y0 <= p[1] <= y1

    # Wegenetz
    graph, ncoord, nstreet = {}, {}, {}
    streets = []
    for e in els[1:]:
        tg = e.get("tags", {})
        if e["type"] != "way" or "highway" not in tg or "geometry" not in e: continue
        hw = tg["highway"]
        pts = [P(g["lat"], g["lon"]) for g in e["geometry"]]
        if hw in PUBLIC and tg.get("name"): streets.append((tg["name"], pts))
        if hw in NODRIVE or tg.get("access") == "no" or tg.get("motor_vehicle") == "no": continue
        keys = [(round(g["lat"], 7), round(g["lon"], 7)) for g in e["geometry"]]  # gemeinsame Knoten = gleiche Koordinate
        for i, n in enumerate(keys):
            ncoord[n] = pts[i]
            if hw in PUBLIC and tg.get("name"): nstreet[n] = tg["name"]
            if i:
                a, b = keys[i-1], n; d = seglen(pts[i-1], pts[i])
                graph.setdefault(a, []).append((b, d)); graph.setdefault(b, []).append((a, d))
    # Notaufnahme-Eingänge aus OSM
    zna = []
    for e in els[1:]:
        tg = e.get("tags", {})
        if tg.get("emergency") == "emergency_ward_entrance" and "lat" in e:
            p = P(e["lat"], e["lon"])
            if inside(p, rings) or dist_to_rings(p, rings) < 60: zna.append((tg.get("name") or "Notaufnahme", p, e["lat"], e["lon"]))
    # Weg von der Notaufnahme zur nächsten öffentlichen Straße (Dijkstra)
    routes = []
    for name, p, la, lo in zna:
        if not graph: break
        start = min(graph, key=lambda n: seglen(ncoord[n], p))
        dist, prev, pq, goal = {start: 0}, {}, [(0, start)], None
        while pq:
            d, n = heapq.heappop(pq)
            if d > dist.get(n, 1e18): continue
            if n in nstreet: goal = n; break
            for m, w in graph.get(n, []):
                if d + w < dist.get(m, 1e18): dist[m] = d + w; prev[m] = n; heapq.heappush(pq, (d + w, m))
        if goal is None: continue
        path = [goal]
        while path[-1] != start: path.append(prev[path[-1]])
        pts = [ncoord[n] for n in path] + [p]
        gate = ncoord[goal]
        side = bearing(gate[0]-cx, gate[1]-cy)
        routes.append({"zna": name, "street": nstreet[goal], "side": side, "m": round(dist[goal] + seglen(ncoord[start], p)),
                       "pts": [N(q) for q in pts], "lat": round(la, 6), "lon": round(lo, 6), "entry": N(gate)})
    routes.sort(key=lambda r: (0 if "liegend" in r["zna"].lower() else 1 if any(w in r["zna"].lower() for w in ("notauf","notfall")) else 2, r["m"]))
    # Angrenzende Straßen nach Himmelsrichtung
    adj = {}
    for name, pts in streets:
        dmin, best = 1e9, None
        for q in pts:
            d = dist_to_rings(q, rings)
            if d < dmin: dmin, best = d, q
        if dmin <= 90:
            s = ["Nord","Ost","Süd","West"][round((math.degrees(math.atan2(best[0]-cx, best[1]-cy)) + 360) % 360 / 90) % 4]
            if name not in adj.get(s, []): adj.setdefault(s, []).append(name)
    # Zufahrten aufs Gelände: Fahrwege, die die Geländegrenze kreuzen
    gates = []
    for e in els[1:]:
        tg = e.get("tags", {})
        if e["type"] != "way" or tg.get("highway") in NODRIVE or "highway" not in tg or tg.get("highway") in PUBLIC or "geometry" not in e: continue
        pts = [P(g["lat"], g["lon"]) for g in e["geometry"]]
        for a, b in zip(pts, pts[1:]):
            if inside(a, rings) != inside(b, rings):
                g = b if inside(a, rings) else a
                if all(seglen(g, q) > 30 for q in gates): gates.append(g)
    gates_out = []
    for g in gates:
        near = min(streets, key=lambda s: min(seglen(g, q) for q in s[1]), default=None)
        nm = near[0] if near and min(seglen(g, q) for q in near[1]) < 80 else ""
        if inview(g): gates_out.append({"p": N(g), "street": nm, "side": bearing(g[0]-cx, g[1]-cy)})
    # Straßenbeschriftung: längstes sichtbares Teilstück
    labels = []
    for name, pts in streets:
        vis = [q for q in pts if inview(q)]
        if len(vis) < 2 or any(l["n"] == name for l in labels): continue
        a, b = max(zip(vis, vis[1:]), key=lambda s: seglen(*s))
        if seglen(a, b) < 25: continue
        ang = math.degrees(math.atan2(-(b[1]-a[1]), b[0]-a[0]))
        if ang > 90: ang -= 180
        if ang < -90: ang += 180
        labels.append({"n": name, "p": N(((a[0]+b[0])/2, (a[1]+b[1])/2)), "a": round(ang)})
    heli = [N(P(e.get("lat") or e["center"]["lat"], e.get("lon") or e["center"]["lon"])) for e in els[1:]
            if e.get("tags", {}).get("aeroway") == "helipad" and ("lat" in e or "center" in e)]
    heli = [q for q in heli if 0 <= q[0] <= 1 and 0 <= q[1] <= 1]
    lim = []
    for la, lo, hh, ww, nm, ref, kind in LIMITS:
        q = P(la, lo)
        if inview(q) and ((0 < hh < 3.4) or (0 < ww < 3.0)): lim.append({"p": N(q), "h": hh, "w": ww, "n": nm})
    # Text
    lines = []
    if routes:
        for r in routes:
            lines.append(f"{r["zna"]}: Einfahrt über {r["street"]} ({r["side"]}seite des Geländes), danach ca. {r['m']} m über das Gelände.")
    else:
        lines.append("Notaufnahme-Zufahrt in den Kartendaten nicht verzeichnet – bitte beim ersten Besuch auf dem Luftbild markieren.")
    if gates_out:
        lines.append("Zufahrten zum Gelände: " + "; ".join(sorted({f"{g['side']}" + (f" von {g['street']}" if g['street'] else "") for g in gates_out})) + ".")
    res[hid] = {"name": t.get("name", "Krankenhaus"), "img": f"data/kh/{hid}.jpg", "iw": iw, "ih": ih,
                "bbox": [round(v, 6) for v in bbox], "outline": [[N(q) for q in r] for r in rings],
                "routes": routes, "gates": gates_out, "labels": labels, "heli": heli, "limits": lim,
                "adj": {d: adj[d] for d in ["Nord","Ost","Süd","West"] if d in adj}, "text": lines, "src": "osm" if routes else "none",
                "m_per_img": round(W)}
    print(hid, res[hid]["name"], "| ZNA:", [(r["street"], r["side"], r["m"]) for r in routes], "| Tore:", len(gates_out), "| Engst.:", len(lim))
json.dump(res, open(f"{OUT}/kliniken.json", "w"), ensure_ascii=False, separators=(",", ":"))
