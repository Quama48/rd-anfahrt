#!/usr/bin/env python3
"""OSM-Auszug -> data/roads.bin (Routinggraph) + data/limits.json (Engstellen).

  python3 -I v4/tools/roads.py sachsen.osm.pbf [--cache ORDNER]
  python3 -I v4/tools/roads.py --test          nur Selbsttest auf vorhandener roads.bin

Braucht osmium-tool, pyosmium, numpy, shapely. Format: v4/ARCHITEKTUR.md.
geom: verkettete Deltas (lat, lon; 1e-5 Grad), der erste Punkt relativ zum from-Knoten; geomOff zaehlt PAARE.
Wartezeiten an Ampeln/Kreuzungen stecken in speed.
"""
import argparse, heapq, json, math, os, re, struct, subprocess, sys
from array import array
from collections import Counter, defaultdict
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
V3 = os.path.dirname(HERE)
OUT = os.path.join(V3, 'data', 'roads.bin')
LIM = os.path.join(V3, 'data', 'limits.json')
POINTS = os.path.join(V3, '..', '_alt', 'v2', 'data', 'points.json')

KX, KY = 111320 * math.cos(math.radians(51)), 111200   # m je Grad, reicht fuer Vereinfachung/Abstaende
BUFFER_KM = 15
TOL = 7            # m, Vereinfachung
STUB = 120         # m: Wohn-Sackgassen darunter entfallen, ausser ein Ziel liegt daran

CLS = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'unclassified': 5,
       'road': 5, 'residential': 6, 'living_street': 6, 'service': 7, 'pedestrian': 7}
YES = {'yes', 'permissive', 'designated', 'destination', 'delivery', 'customers', 'permit', 'official', 'public'}
NO = {'no', 'private', 'agricultural', 'forestry', 'agricultural;forestry', 'military', 'emergency'}
BLOCK = {'bollard', 'block', 'jersey_barrier', 'debris', 'log', 'planter', 'stile', 'turnstile', 'kissing_gate',
         'cycle_barrier', 'motorcycle_barrier', 'fence', 'wall', 'chain'}

# Tempo-Modell: Zeit = Laenge / (Tempo * Faktor) + Wartezeiten. Kalibriert, siehe tests/router_check.mjs
FREE = {0: 118, 1: 100, 2: 90, 3: 86, 4: 80, 5: 62, 6: 45, 7: 20}   # ausserorts, Obergrenze je Klasse
TOWN = {0: 80, 1: 50, 2: 50, 3: 50, 4: 48, 5: 40, 6: 30, 7: 15}
K = dict(fast=.89, land=.925, town=.88, signal=4.8, yield_=3.0, junction=.4, curve=.25)


def num(v):
    """'3.5 m', '3,5', 11'6\" -> Meter; 'default', 'none' ... -> None"""
    if not v:
        return None
    v = v.split(';')[0].strip().lower().replace(',', '.')
    m = re.match(r'^~?(\d+(?:\.\d+)?)\s*(m|meter)?$', v)
    if m:
        x = float(m[1])
    else:
        m = re.match(r"^(\d+)\s*(?:'|ft)\s*(\d+)?", v)
        if not m:
            return None
        x = int(m[1]) * .3048 + int(m[2] or 0) * .0254
    return x if .5 < x < 20 else None


def limits_of(t):
    h = [x for x in (num(t.get('maxheight')), num(t.get('maxheight:physical'))) if x]
    w = [x for x in (num(t.get('maxwidth')), num(t.get('maxwidth:physical'))) if x]
    return min(h, default=0), min(w, default=0)


def dm(x):
    return min(255, int(x * 10 + 1e-6))


def access(t):
    """True frei, None gesperrt/privat; speziellster Schluessel gewinnt, emergency=yes schlaegt alles."""
    if t.get('emergency') in YES:
        return True
    for k in ('motorcar', 'motor_vehicle', 'vehicle', 'access'):
        v = t.get(k)
        if v:
            return None if v in NO else True
    return True


def oneway(t):
    if t.get('oneway:emergency') == 'no':
        return 0
    v = t.get('oneway:motor_vehicle') or t.get('oneway')
    if v in ('yes', '1', 'true'):
        return 1
    if v in ('-1', 'reverse'):
        return -1
    if v is None and (t.get('junction') in ('roundabout', 'circular') or t.get('highway') == 'motorway'):
        return 1
    return 0


# ---------------------------------------------------------------- Einlesen
def read(pbf, cache):
    import osmium
    from shapely import wkb, prepare, contains_xy, STRtree
    from shapely.affinity import scale
    small = os.path.join(cache, 'roads-filter.osm.pbf')
    if not os.path.exists(small) or os.path.getmtime(small) < os.path.getmtime(pbf):
        subprocess.run(['osmium', 'tags-filter', '-O', '--no-progress', '-o', small, pbf, 'w/highway', 'n/barrier', 'n/highway',
                        'n/maxheight', 'n/maxwidth', 'wr/amenity=hospital', 'wr/healthcare=hospital', 'r/ISO3166-2=DE-SN'], check=True)
    fab = osmium.geom.WKBFactory()
    saxony, clinics = None, []
    for a in osmium.FileProcessor(small).with_areas().with_filter(osmium.filter.EntityFilter(osmium.osm.AREA)):
        t = a.tags
        if t.get('ISO3166-2') == 'DE-SN':
            saxony = wkb.loads(fab.create_multipolygon(a), hex=True)
        elif t.get('amenity') == 'hospital' or t.get('healthcare') == 'hospital':
            clinics.append(wkb.loads(fab.create_multipolygon(a), hex=True))
    if saxony is None:
        sys.exit('Grenze Sachsen nicht im Auszug')
    # In Meter strecken und puffern
    m = lambda g: scale(g, KX, KY, origin=(0, 0))
    area = m(saxony).simplify(300).buffer(BUFFER_KM * 1000)
    prepare(area)
    ntags, coord, ways = {}, {}, []
    for o in osmium.FileProcessor(small, osmium.osm.NODE | osmium.osm.WAY).with_locations():
        t = o.tags
        if o.is_node():
            if len(t):
                ntags[o.id] = {x.k: x.v for x in t}
            continue
        hw = t.get('highway')
        if hw is None:
            continue
        c = CLS.get(hw[:-5] if hw.endswith('_link') else hw)
        if c is None or t.get('area') == 'yes':
            continue
        t = {x.k: x.v for x in t}
        if not access(t):
            if c < 7 or t.get('motor_vehicle') in ('agricultural', 'forestry'):
                continue
            t['_priv'] = 1          # Klinikgelaende ist oft access=private -> spaeter entscheiden
        if hw == 'pedestrian' and t.get('emergency') not in YES and t.get('motor_vehicle') not in YES:
            continue
        if t.get('service') in ('parking_aisle', 'drive-through') and t.get('emergency') not in YES:
            continue
        ids = []
        for n in o.nodes:
            if n.location.valid() and (not ids or ids[-1] != n.ref):
                ids.append(n.ref)
                coord[n.ref] = (n.lat, n.lon)
        if len(ids) < 2:
            continue
        la, lo = coord[ids[len(ids) // 2]]
        if not contains_xy(area, lo * KX, la * KY):
            continue
        ways.append((ids, c, t))
    return ways, coord, ntags, STRtree([m(g).buffer(60) for g in clinics])


# ---------------------------------------------------------------- Service-Wege nur, wo sie zu Kliniken/Wachen fuehren
def pick_service(ways, coord, near):
    from shapely import Point
    pub = {n for ids, c, _ in ways if c < 7 for n in ids}
    svc = [w for w in ways if w[1] == 7]
    grid = defaultdict(list)
    for p in json.load(open(POINTS)):
        if p[1] in ('kh', 'zna', 'rw'):
            x, y = p[4] * KX, p[3] * KY
            grid[int(x // 100), int(y // 100)].append((x, y))
    want, adj = set(), defaultdict(list)
    for i, (ids, _, t) in enumerate(svc):
        xy = [(coord[n][1] * KX, coord[n][0] * KY) for n in ids]
        hit = t.get('emergency') in YES
        for x, y in xy:
            if hit:
                break
            gx, gy = int(x // 100), int(y // 100)
            hit = any(math.hypot(x - a, y - b) < 90 for u in (-1, 0, 1) for v in (-1, 0, 1)
                      for a, b in grid.get((gx + u, gy + v), ())) or len(near.query(Point(x, y), 'intersects')) > 0
        if hit:
            want.add(i)
        for k in range(1, len(ids)):
            d = math.dist(xy[k - 1], xy[k]) * (3 if t.get('_priv') else 1)
            adj[ids[k - 1]].append((ids[k], d, i))
            adj[ids[k]].append((ids[k - 1], d, i))
    # kuerzester Weg vom oeffentlichen Netz zu jedem gewuenschten Weg mitnehmen
    dist = {n: 0 for n in pub if n in adj}
    par, q = {}, [(0, n) for n in dist]
    while q:
        d, n = heapq.heappop(q)
        if d > dist[n] or d > 3000:
            continue
        for k, l, i in adj[n]:
            if d + l < dist.get(k, 1e9):
                dist[k] = d + l
                par[k] = (n, i)
                heapq.heappush(q, (d + l, k))
    keep = set(want)
    for i in want:
        for n in svc[i][0]:
            while n in par:
                n, j = par[n]
                keep.add(j)
    return [w for w in ways if w[1] < 7] + [svc[i] for i in sorted(keep)]


# ---------------------------------------------------------------- Tempo
def maxspeed(t):
    v = t.get('maxspeed', '')
    if v == 'none':
        return 200
    if v == 'walk' or v == 'DE:living_street':
        return 7
    m = re.match(r'^(\d+)$', v)
    if m:
        return int(m[1])
    z = v + t.get('source:maxspeed', '') + t.get('zone:traffic', '') + t.get('maxspeed:type', '')
    return 50 if 'urban' in z else 30 if 'zone30' in z or 'zone:30' in z else 0


def free_speed(c, t, urban):
    v = maxspeed(t)
    town = urban if not v else v <= 50
    if t['highway'] == 'living_street':
        return 12, True
    cap = (TOWN if town else FREE)[c]
    if town and v == 50 and c in (5, 6):
        cap = 42 if c == 5 else 36
    s = min(v or 999, cap)
    if t['highway'].endswith('_link'):
        s = min(s, 70 if c == 0 else 50)
    if t.get('junction') in ('roundabout', 'circular'):
        s = min(s, 30)
    f = t.get('surface')
    if f == 'sett':
        s = min(s, 40)
    elif f in ('cobblestone', 'unhewn_cobblestone', 'gravel', 'compacted', 'unpaved', 'ground', 'grass_paver'):
        s = min(s, 25)
    return s, town


# ---------------------------------------------------------------- Graph
def rdp(p, tol):
    """Douglas-Peucker, p = [(lat,lon)]; liefert innere Punkte"""
    if len(p) < 3:
        return []
    keep, st = [], [(0, len(p) - 1)]
    while st:
        a, b = st.pop()
        ax, ay = p[a][1] * KX, p[a][0] * KY
        dx, dy = p[b][1] * KX - ax, p[b][0] * KY - ay
        L = dx * dx + dy * dy
        best, bi = tol, -1
        for i in range(a + 1, b):
            x, y = p[i][1] * KX - ax, p[i][0] * KY - ay
            u = max(0, min(1, (x * dx + y * dy) / L)) if L else 0
            d = math.hypot(x - u * dx, y - u * dy)
            if d > best:
                best, bi = d, i
        if bi > 0:
            keep.append(bi)
            st += [(a, bi), (bi, b)]
    return [p[i] for i in sorted(keep)]


def plen(p):
    return sum(math.hypot((p[i][1] - p[i - 1][1]) * KX, (p[i][0] - p[i - 1][0]) * KY) for i in range(1, len(p)))


def pieces(ways, coord, ntags):
    """Wege an Kreuzungen, Engstellen und Pollern teilen -> [a, b, punkte, attr, einbahn, tempo-merkmale]"""
    use, blocked, nlim, top = Counter(), set(), {}, {}
    # Wohnstrassendichte je 250-m-Zelle: Ersatz fuer "innerorts", wo maxspeed fehlt
    dens = Counter()
    for ids, c, t in ways:
        for n in ids:
            use[n] += 1
            if c < top.get(n, 9):
                top[n] = c
        use[ids[0]] += 1
        use[ids[-1]] += 1
        if c == 6:
            for k in range(1, len(ids)):
                a, b = coord[ids[k - 1]], coord[ids[k]]
                dens[int(a[1] * KX // 250), int(a[0] * KY // 250)] += plen([a, b])
    for n, t in ntags.items():
        if n not in use:
            continue
        b = t.get('barrier')
        ok = t.get('emergency') in YES or any(t.get(k) in YES for k in ('motorcar', 'motor_vehicle', 'vehicle', 'access'))
        if b and not ok and ((b in BLOCK and t.get('bollard') != 'rising') or t.get('locked') == 'yes' or
                             (b in ('gate', 'swing_gate') and (t.get('motor_vehicle') or t.get('access')) == 'no')):
            blocked.add(n)
            continue
        h, w = limits_of(t)
        if (h and h < 4.5) or (w and w < 3.5):
            nlim[n] = (h, w)
    sig = {n for n, t in ntags.items() if n in use and t.get('highway') == 'traffic_signals'}
    psig = {n for n, t in ntags.items() if n in use and t.get('highway') == 'crossing' and t.get('crossing') == 'traffic_signals'}
    seen, out, clone, narrow = set(), [], -1, []

    def note(p, h, w, name, ref):
        h, w = h if h < 3.6 else 0, w if w < 3.1 else 0
        if h or w:
            narrow.append([*p, h, w, name, ref])

    for ids, c, t in ways:
        h, w = limits_of(t)
        ow = oneway(t)
        link = t['highway'].endswith('_link')
        name = t.get('name') or t.get('bridge:name') or t.get('tunnel:name') or ''
        ref = re.sub(r'\s*;\s*', ';', t.get('ref', ''))[:24] if c < 7 else ''
        p0, p1 = coord[ids[(len(ids) - 1) // 2]], coord[ids[len(ids) // 2]]
        note(((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2), h, w, name, ref)
        cuts = [i for i in range(1, len(ids)) if i == len(ids) - 1 or use[ids[i]] > 1 or ids[i] in blocked or ids[i] in nlim]
        a, s = ids[0], 0
        if a in blocked:
            a, clone = clone, clone - 1
        for i in cuts:
            b = nxt = ids[i]
            if b in blocked:         # beidseits eigener Endknoten: Stichstrassen bleiben, Durchfahrt nicht
                b, nxt, clone = clone, clone - 1, clone - 2
            pts = [coord[n] for n in ids[s:i + 1]]
            hh, ww = h, w
            for n in (ids[s], ids[i]) if i == len(ids) - 1 else (ids[s],):
                if n in nlim and n not in seen:
                    seen.add(n)
                    nh, nw = nlim[n]
                    hh, ww = min(hh or 99, nh or 99) % 99, min(ww or 99, nw or 99) % 99
                    note(coord[n], nh, nw, name, ref)
            L, mid = plen(pts), pts[len(pts) // 2]
            gx, gy = int(mid[1] * KX // 250), int(mid[0] * KY // 250)
            urban = sum(dens.get((gx + x, gy + y), 0) for x in (-1, 0, 1) for y in (-1, 0, 1)) > 900
            v, town = free_speed(c, t, urban)
            inner, ends = ids[s + 1:i], (ids[s], ids[i])
            ns = ny = nj = turn = 0
            if c:
                ns = sum(n in sig for n in inner) + .5 * sum(n in sig for n in ends) \
                    + .4 * sum(n in psig for n in inner) + .2 * sum(n in psig for n in ends)
                nj = .5 * sum(use[n] > 2 for n in ends)
                if c > 1 and not link:
                    ny = sum(top[n] < c and n not in sig for n in ends)
            if not town:
                for k in range(1, len(pts) - 1):
                    h1 = math.atan2((pts[k][0] - pts[k - 1][0]) * KY, (pts[k][1] - pts[k - 1][1]) * KX)
                    h2 = math.atan2((pts[k + 1][0] - pts[k][0]) * KY, (pts[k + 1][1] - pts[k][1]) * KX)
                    turn += abs((h2 - h1 + math.pi) % (2 * math.pi) - math.pi)
            feat = (L, v, town, ns, ny, nj, turn)
            attr = (c, name, ref, dm(hh), dm(ww))
            P, A, B = (pts[::-1], b, a) if ow < 0 else (pts, a, b)
            if A == B:       # Schleife in der Mitte teilen, sonst kann der Router sie nicht nutzen
                j = max(1, len(P) // 2)
                for x, y, q in ((A, clone, P[:j + 1]), (clone, B, P[j:])):
                    out.append([x, y, q, attr, abs(ow), (plen(q), v, town, *(z / 2 for z in feat[3:]))])
                clone -= 1
            else:
                out.append([A, B, P, attr, abs(ow), feat])
            a, s = nxt, i
    return out, narrow


def secs(f, k=K):
    L, v, town, ns, ny, nj, turn = f
    fac = k['town'] if town else k['fast'] if v > 100 else k['land']
    return max(.05, L / (v * fac / 3.6)) + ns * k['signal'] + ny * k['yield_'] + nj * k['junction'] + turn * k['curve']


def biggest(E):
    """Groesste stark verbundene Komponente (Tarjan, iterativ)"""
    idx = {}
    for e in E:
        for n in e[:2]:
            idx.setdefault(n, len(idx))
    adj = [[] for _ in idx]
    for a, b, _, _, ow, _ in E:
        adj[idx[a]].append(idx[b])
        if not ow:
            adj[idx[b]].append(idx[a])
    N = len(adj)
    num_, low, comp, st, cnt, nc = [0] * N, [0] * N, [-1] * N, [], 0, 0
    for r in range(N):
        if num_[r]:
            continue
        cnt += 1
        num_[r] = low[r] = cnt
        st.append(r)
        work = [(r, iter(adj[r]))]
        while work:
            v, it = work[-1]
            for w in it:
                if not num_[w]:
                    cnt += 1
                    num_[w] = low[w] = cnt
                    st.append(w)
                    work.append((w, iter(adj[w])))
                    break
                if comp[w] < 0:
                    low[v] = min(low[v], num_[w])
            else:
                work.pop()
                if work:
                    low[work[-1][0]] = min(low[work[-1][0]], low[v])
                if low[v] == num_[v]:
                    while True:
                        w = st.pop()
                        comp[w] = nc
                        if w == v:
                            break
                    nc += 1
    big = Counter(comp).most_common(1)[0][0]
    return [e for e in E if comp[idx[e[0]]] == big and comp[idx[e[1]]] == big]


def prune(E, stub):
    """Kurze Wohn-Sackgassen ohne Ziel weglassen (Groesse): das Einrasten trifft dann die Strasse davor."""
    g = defaultdict(list)
    for p in json.load(open(POINTS)):
        g[int(p[4] * KX // 150), int(p[3] * KY // 150)].append((p[4] * KX, p[3] * KY))
    deg = Counter(n for e in E for n in e[:2])
    out = []
    for e in E:
        if e[3][0] in (5, 6) and (deg[e[0]] == 1 or deg[e[1]] == 1) and e[5][0] < stub:
            if not any(math.hypot(x - q[1] * KX, y - q[0] * KY) < 120 for q in e[2]
                       for i in (-1, 0, 1) for j in (-1, 0, 1)
                       for x, y in g.get((int(q[1] * KX // 150) + i, int(q[0] * KY // 150) + j), ())):
                continue
        out.append(e)
    return out


def contract(E):
    """Grad-2-Knoten mit gleichen Attributen aufloesen; Zeiten addieren sich"""
    E = list(E)
    inc = defaultdict(set)
    for i, e in enumerate(E):
        inc[e[0]].add(i)
        inc[e[1]].add(i)
    for n in list(inc):
        if len(inc[n]) != 2:
            continue
        i, j = inc[n]
        x, y = E[i], E[j]
        if x[3] != y[3] or x[4] != y[4]:
            continue
        if x[1] != n:
            if x[4]:
                x, y = y, x
            else:
                x = [x[1], x[0], x[2][::-1], *x[3:]]
        if y[0] != n and not y[4]:
            y = [y[1], y[0], y[2][::-1], *y[3:]]
        if x[1] != n or y[0] != n or x[0] == y[1] or x[5][0] + y[5][0] > 25000:
            continue
        E[i] = [x[0], y[1], x[2] + y[2][1:], x[3], x[4], (x[5][0] + y[5][0], x[5][1] + y[5][1])]
        E[j] = None
        for k in (x[0], y[1]):
            inc[k].discard(j)
            inc[k].add(i)
        del inc[n]
    return [e for e in E if e]


def write(E, path):
    E.sort(key=lambda e: (round(e[2][0][0], 1), round(e[2][0][1], 1)))   # raeumlich nah = cache-freundlich
    nid, la, lo = {}, array('i'), array('i')
    for e in E:
        for n, p in ((e[0], e[2][0]), (e[1], e[2][-1])):
            if n not in nid:
                nid[n] = len(nid)
                la.append(round(p[0] * 1e5))
                lo.append(round(p[1] * 1e5))

    def table(k):
        l = [''] + [x for x, _ in Counter(e[3][k] for e in E if e[3][k]).most_common(65535)]
        return l, {x: i for i, x in enumerate(l)}
    names, ni = table(1)
    refs, ri = table(2)
    types = {'nodeLat': 'i', 'nodeLon': 'i', 'from': 'I', 'to': 'I', 'len': 'H', 'speed': 'B', 'cls': 'B', 'flags': 'B',
             'name': 'H', 'ref': 'H', 'maxh': 'B', 'maxw': 'B', 'geomOff': 'I', 'geom': 'h'}
    A = {k: array(t) for k, t in types.items()}
    A['nodeLat'], A['nodeLon'] = la, lo
    for a, b, p, (c, n, r, h, w), ow, (L, T) in E:
        i = nid[a]
        l = max(1, min(65535, round(L)))
        for k, v in (('from', i), ('to', nid[b]), ('len', l), ('speed', max(3, min(140, round(L / T * 3.6)))), ('cls', c), ('flags', ow),
                     ('name', ni.get(n, 0)), ('ref', ri.get(r, 0)), ('maxh', h), ('maxw', w), ('geomOff', len(A['geom']) // 2)):
            A[k].append(v)
        x, y = la[i], lo[i]
        for q in rdp(p, TOL):
            u, v = round(q[0] * 1e5), round(q[1] * 1e5)
            A['geom'].append(u - x)
            A['geom'].append(v - y)
            x, y = u, v
    A['geomOff'].append(len(A['geom']) // 2)
    T = {'i': 'i32', 'I': 'u32', 'H': 'u16', 'B': 'u8', 'h': 'i16'}
    head = {'v': 1, 'date': date.today().isoformat(), 'n': len(la), 'm': len(E), 'names': names, 'refs': refs, 'arrays': {}}
    body = bytearray()
    for k, a in A.items():
        head['arrays'][k] = {'type': T[a.typecode], 'off': len(body), 'len': len(a)}
        body += a.tobytes()
        body += b'\0' * (-len(body) % 4)
    h = json.dumps(head, ensure_ascii=False, separators=(',', ':')).encode()
    h += b' ' * (-len(h) % 4)
    tmp = path + '.tmp'
    with open(tmp, 'wb') as f:
        f.write(struct.pack('<I', len(h)) + h + body)
    os.replace(tmp, path)      # andere lesen mit: nie eine halbe Datei zeigen
    print(f'{path}: {os.path.getsize(path) / 1e6:.2f} MB, n={len(la)}, m={len(E)}, Geometriepunkte={len(A["geom"]) // 2}, '
          f'Kopf={len(h) / 1e6:.2f} MB, Klassen={sorted(Counter(A["cls"]).items())}')


def write_limits(L):
    out = []
    for x in sorted([round(a, 5), round(b, 5), round(h, 2), round(w, 2), n, r] for a, b, h, w, n, r in L):
        if not any(abs(o[0] - x[0]) < .0006 and abs(o[1] - x[1]) < .0009 and o[2:4] == x[2:4] for o in out[-30:]):
            out.append(x)
    with open(LIM, 'w') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('limits.json:', len(out))


# ---------------------------------------------------------------- Selbsttest
class Net:
    def __init__(s, path):
        import numpy as np
        d = open(path, 'rb').read()
        n, = struct.unpack_from('<I', d)
        s.h = json.loads(d[4:4 + n])
        ty = {'i32': '<i4', 'u32': '<u4', 'u16': '<u2', 'u8': 'u1', 'i16': '<i2'}
        s.a = a = {k: np.frombuffer(d, ty[v['type']], v['len'], 4 + n + v['off']) for k, v in s.h['arrays'].items()}
        t = a['len'] / a['speed'] * 3.6
        s.adj = [[] for _ in range(s.h['n'])]
        for i, (x, y, ti, f) in enumerate(zip(a['from'].tolist(), a['to'].tolist(), t.tolist(), a['flags'].tolist())):
            s.adj[x].append((y, ti, i))
            if not f & 1:
                s.adj[y].append((x, ti, i))

    def snap(s, lat, lon):
        d = ((s.a['nodeLat'] / 1e5 - lat) * KY) ** 2 + ((s.a['nodeLon'] / 1e5 - lon) * KX) ** 2
        return int(d.argmin())

    def route(s, a, b):
        """-> Minuten, km, Kanten"""
        dist, par, q = {a: 0}, {}, [(0, a)]
        while q:
            d, n = heapq.heappop(q)
            if n == b:
                break
            if d > dist[n]:
                continue
            for y, t, e in s.adj[n]:
                if d + t < dist.get(y, 1e18):
                    dist[y] = d + t
                    par[y] = (n, e)
                    heapq.heappush(q, (d + t, y))
        es, n = [], b
        while n != a:
            n, e = par[n]
            es.append(e)
        return dist[b] / 60, float(s.a['len'][es].sum()) / 1000, es[::-1]


# (Strecke, von, nach, Minuten, km) nach OSRM, Dezember 2026
TESTS = [
    ('Leipzig – Zwickau', (51.3397, 12.3731), (50.7189, 12.4964), 79, 96.6),
    ('Plauen – Annaberg', (50.4973, 12.1378), (50.5803, 13.0022), 71, 87.3),
    ('Bautzen – Pirna', (51.1814, 14.4242), (50.9622, 13.9405), 56, 64.4),
    ('Riesa – Torgau', (51.308, 13.2939), (51.5603, 12.9967), 46, 40.6),
    ('Freiberg – Chemnitz', (50.9119, 13.3428), (50.8323, 12.9253), 42, 36.0),
    ('Dresden Zentrum – Klotzsche', (51.0504, 13.7373), (51.124, 13.733), 17, 11.1),
    ('Leipzig Plagwitz – Nordost', (51.32, 12.306), (51.37, 12.43), 22, 12.8),
]


def selftest(path):
    net = Net(path)
    d = net.a['geomOff']
    assert len(d) == net.h['m'] + 1 and d[-1] * 2 == len(net.a['geom']) and net.a['speed'].min() > 0
    bad = 0
    for name, a, b, m0, k0 in TESTS:
        m, k, _ = net.route(net.snap(*a), net.snap(*b))
        ok = abs(m / m0 - 1) < .2 and abs(k / k0 - 1) < .2
        bad += not ok
        print(f'{"ok    " if ok else "FALSCH"} {name}: {m:.0f} min ({m0}), {k:.0f} km ({k0})')
    return bad


def main():
    p = argparse.ArgumentParser()
    p.add_argument('pbf', nargs='?')
    p.add_argument('--cache', default='/tmp')
    p.add_argument('--test', action='store_true')
    a = p.parse_args()
    if not a.test:
        if not a.pbf:
            p.error('pbf fehlt')
        os.makedirs(a.cache, exist_ok=True)
        ways, coord, ntags, near = read(a.pbf, a.cache)
        print('Wege', len(ways))
        E, narrow = pieces(pick_service(ways, coord, near), coord, ntags)
        print('Stuecke', len(E))
        E = biggest(E)
        for e in E:
            e[5] = (e[5][0], secs(e[5]))
        E = contract(prune(prune(E, STUB), STUB))
        write(E, OUT)
        write_limits(narrow)
    sys.exit(selftest(OUT))


if __name__ == '__main__':
    main()
