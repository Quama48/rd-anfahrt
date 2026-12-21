import json, re, sys, collections
RAW, OUT = sys.argv[1], sys.argv[2]
def num(v):
    if not v: return None
    v=v.strip().lower().replace(",",".")
    if v in ("none","default","no_sign","no_indications","unsigned"): return None
    m=re.match(r"^(\d+(?:\.\d+)?)\s*(m)?$", v)
    if m: return float(m.group(1))
    m=re.match(r"^(\d+)'\s*(\d+)?\"?$", v)  # Fuß/Zoll
    if m: return round(int(m.group(1))*0.3048+int(m.group(2) or 0)*0.0254,2)
    return None
L=[]; bad=collections.Counter()
for e in json.load(open(f"{RAW}/limits.json"))["elements"]:
    t=e.get("tags",{}); lat=e.get("lat") or e.get("center",{}).get("lat"); lon=e.get("lon") or e.get("center",{}).get("lon")
    if lat is None: continue
    if t.get("highway") in ("footway","cycleway","path","steps","pedestrian","bridleway","platform"): continue
    if t.get("service") in ("parking_aisle","driveway","drive-through") or t.get("amenity")=="parking" or t.get("parking") or t.get("building"): continue
    if re.search(r"garage|parkhaus|parkdeck|parkplatz|tankstelle|waschanlage", (t.get("name","")+t.get("description","")).lower()): continue
    if t.get("access") in ("no","private") or t.get("motor_vehicle") in ("no","private") : continue
    h=num(t.get("maxheight")); w=num(t.get("maxwidth"))
    if t.get("maxheight") and h is None: bad[t.get("maxheight")]+=1
    if (h and h<3.6) or (w and w<3.2):
        nm=t.get("name") or t.get("bridge:name") or t.get("tunnel:name") or ""
        kind="Brücke/Unterführung" if (t.get("tunnel") or t.get("covered") or t.get("bridge")) else ("Schranke/Tor" if t.get("barrier") else "Straße")
        L.append([round(lat,5),round(lon,5),h or 0,w or 0,nm,t.get("ref",""),kind])
# Duplikate (benachbarte Wegsegmente) zusammenfassen
L.sort(); out=[]
for x in L:
    if out and abs(out[-1][0]-x[0])<0.0006 and abs(out[-1][1]-x[1])<0.0009 and out[-1][2]==x[2] and out[-1][3]==x[3]: continue
    out.append(x)
json.dump(out,open(f"{OUT}/limits.json","w"),ensure_ascii=False,separators=(",",":"))
print(len(out), "h<3.2:",sum(1 for x in out if 0<x[2]<3.2), "w<2.9:",sum(1 for x in out if 0<x[3]<2.9), "unparsed:",bad.most_common(8))
