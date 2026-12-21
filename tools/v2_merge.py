"""Nach kliniken.py: Einträge auf Klinikgeländen mit Plan zusammenführen (nur v2-Daten).
Aufruf: python3 -I tools/v2_merge.py data/points.json v2/data   (Quelle = ungefilterte Punkte, z. B. aus build.py)
- Doppelte Krankenhaus-Einträge und Notaufnahme-Eingänge innerhalb eines Plan-Geländes
  werden aus points.json entfernt und in kliniken.json unter "_alias" auf die Klinik gelegt.
- Die Klinik bekommt die Namen ihrer Notaufnahme-Eingänge in die Info (für die Suche).
Mehrfach ausführbar, weil immer von der ungefilterten Quelle gelesen wird.
"""
import json, sys
src, D = sys.argv[1], sys.argv[2]
P = json.load(open(src)); K = json.load(open(f"{D}/kliniken.json"))
K.pop("_alias", None)

def norm(k, la, lo):
    b = k["bbox"]; return ((lo-b[0])/(b[2]-b[0]), (b[3]-la)/(b[3]-b[1]))
def inside(q, rings):
    c = False
    for r in rings:
        for (x1, y1), (x2, y2) in zip(r, r[1:]):
            if (y1 > q[1]) != (y2 > q[1]) and q[0] < (x2-x1)*(q[1]-y1)/(y2-y1) + x1: c = not c
    return c
def near(q, rings, tol):
    for r in rings:
        for (x1, y1), (x2, y2) in zip(r, r[1:]):
            dx, dy = x2-x1, y2-y1; t = max(0, min(1, ((q[0]-x1)*dx+(q[1]-y1)*dy)/((dx*dx+dy*dy) or 1)))
            if ((q[0]-x1-t*dx)**2 + (q[1]-y1-t*dy)**2) ** .5 < tol: return True
    return False

alias, drop = {}, set()
for kid, k in K.items():
    tol = 40 / k["m_per_img"]  # 40 m Toleranz um den Umriss
    for p in P:
        if p[0] == kid or p[1] not in ("kh", "zna") or p[0] in K: continue
        q = norm(k, p[3], p[4])
        if 0 <= q[0] <= 1 and 0 <= q[1] <= 1 and (inside(q, k["outline"]) or near(q, k["outline"], tol)):
            alias[p[0]] = kid; drop.add(p[0])
for p in P:
    k = K.get(p[0])
    if k and k["routes"]:
        names = ", ".join(dict.fromkeys(r["zna"] for r in k["routes"]))
        p[7] = " · ".join(x for x in [p[7], "Eingänge: " + names] if x)
out = [p for p in P if p[0] not in drop]
K["_alias"] = alias
json.dump(out, open(f"{D}/points.json", "w"), ensure_ascii=False, separators=(",", ":"))
json.dump(K, open(f"{D}/kliniken.json", "w"), ensure_ascii=False, separators=(",", ":"))
names = {p[0]: p[2] for p in P}
for a, kid in sorted(alias.items(), key=lambda x: x[1]): print(f"  {names[a]} ({a}) -> {K[kid]['name']}")
print(len(alias), "zusammengeführt,", len(out), "Punkte")
assert all(kid in {p[0] for p in out} for kid in K if kid != "_alias"), "Plan ohne Listeneintrag"
