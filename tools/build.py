import json, math, sys, collections
RAW, OUT = sys.argv[1], sys.argv[2]
def load(n): return json.load(open(f"{RAW}/{n}.json"))["elements"]
def ll(e):
    if "lat" in e: return e["lat"], e["lon"]
    c = e.get("center"); return (c["lat"], c["lon"]) if c else (None, None)
# --- places
places=[]
for e in load("places"):
    t=e["tags"]; places.append((t["name"], t["place"], e["lat"], e["lon"]))
SETTLE={"city","town","village"}
grid=collections.defaultdict(list)
for p in places: grid[(int(p[2]*10),int(p[3]*10))].append(p)
def dist(a,b,c,d):
    R=6371; p1,p2=math.radians(a),math.radians(c); dp=p2-p1; dl=math.radians(d-b)
    return 2*R*math.asin(math.sqrt(math.sin(dp/2)**2+math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2))
def nearest(lat,lon,types,maxkm=15):
    best=(1e9,None)
    for r in range(0,4):
        for i in range(-r,r+1):
            for j in range(-r,r+1):
                if max(abs(i),abs(j))!=r: continue
                for p in grid.get((int(lat*10)+i,int(lon*10)+j),[]):
                    if p[1] in types:
                        d=dist(lat,lon,p[2],p[3])
                        if d<best[0]: best=(d,p)
        if best[1] and best[0]<r*5: break
    return best if best[0]<=maxkm else (best[0],None)
def ort(t,lat,lon):
    c=t.get("addr:city") or t.get("addr:place")
    if c: return c
    d,p=nearest(lat,lon,SETTLE); return p[0] if p else ""
def addr(t):
    s=" ".join(x for x in [t.get("addr:street") or t.get("addr:place",""), t.get("addr:housenumber","")] if x).strip()
    pc=" ".join(x for x in [t.get("addr:postcode",""), t.get("addr:city","")] if x)
    return ", ".join(x for x in [s,pc] if x)
pts={}; 
def add(e,cat,name,info="",border=False):
    lat,lon=ll(e)
    if lat is None: return
    t=e.get("tags",{})
    key=f"{e['type'][0]}{e['id']}"
    if key in pts and pts[key][1] in ("kh","zna"): return
    o = (t.get("addr:city") or "") if border else ort(t,lat,lon)
    pts[key]=[key,cat,name.strip(),round(lat,5),round(lon,5),o,addr(t),info + (" · außerhalb Sachsens" if border else "")]
hosp=[]
for e in load("p_hosp")+load("border"):
    t=e.get("tags",{})
    if t.get("amenity")=="hospital":
        lat,lon=ll(e)
        if lat is None: continue
        hosp.append((t.get("name","Krankenhaus"),lat,lon))
def near_hosp(lat,lon):
    b=min(hosp,key=lambda h:dist(lat,lon,h[1],h[2])); d=dist(lat,lon,b[1],b[2])
    return b[0] if d<0.8 else None
sn_ids=set()
for e in load("p_hosp"): sn_ids.add(e["id"])
def in_band(lat,lon):
    d,p=nearest(lat,lon,SETTLE,maxkm=30); return p is not None and d<=30
for e in load("p_hosp")+load("border"):
    t=e.get("tags",{}); lat,lon=ll(e)
    if lat is None: continue
    border = e["id"] not in sn_ids
    if border and not in_band(lat,lon): continue
    nm=t.get("name")
    if t.get("amenity")=="hospital":
        info=[]
        if t.get("emergency")=="yes": info.append("Notaufnahme")
        elif t.get("emergency")=="no": info.append("keine Notaufnahme lt. OSM")
        sp=t.get("healthcare:speciality")
        if sp: info.append(sp.replace(";",", "))
        add(e,"kh",nm or "Krankenhaus"," · ".join(info),border)
    elif t.get("emergency")=="emergency_ward_entrance":
        h=near_hosp(lat,lon); add(e,"zna",nm or (f"Notaufnahme-Zufahrt {h}" if h else "Notaufnahme-Zufahrt"),"Eingang/Zufahrt Notaufnahme",border)
    elif t.get("emergency")=="ambulance_station" and not border:
        add(e,"rw",nm or "Rettungswache")
    elif t.get("aeroway")=="helipad" or t.get("emergency")=="landing_site":
        h=near_hosp(lat,lon)
        add(e,"hub",nm or (f"Landeplatz {h}" if h else "Hubschrauber-Landeplatz"),"Klinik-Landeplatz" if h else "",border)
for e in load("p_fire"):
    t=e["tags"]; lat,lon=ll(e)
    if lat is None: continue
    if t.get("emergency")=="ambulance_station" and t.get("amenity")!="fire_station": add(e,"rw",t.get("name","Rettungswache")); continue
    add(e,"fw",t.get("name") or f"Feuerwehr {ort(t,lat,lon)}")
for e in load("p_care"):
    t=e["tags"]
    if t.get("social_facility") not in (None,"nursing_home") and t.get("amenity")!="nursing_home": continue
    add(e,"pfl",t.get("name") or "Pflegeheim")
for e in load("p_pol"):
    t=e["tags"]
    if t.get("amenity")=="police": add(e,"pol",t.get("name") or "Polizei")
for e in load("p_school"):
    t=e["tags"]
    if t.get("name"): add(e,"sch",t["name"])
for e in load("p_rail"):
    t=e["tags"]; add(e,"bhf",t.get("name","Bahnhof"))
for e in load("p_hw"):
    t=e["tags"]
    if t["highway"]=="emergency_access_point":
        ref=t.get("ref",""); add(e,"rp",(t.get("name") or "Rettungspunkt")+(f" ({ref})" if ref else ""),("Rettungspunkt "+ref) if ref else "Rettungspunkt")
    elif t.get("name") or t.get("ref"):
        nm=t.get("name",""); ref=t.get("ref","")
        add(e,"az",("AS "+nm if nm else "Anschlussstelle")+(f" ({ref})" if ref else ""))
P=sorted(pts.values(),key=lambda p:(p[1],p[2]))
ded=[]
for p in P:
    if p[1]=="az" and any(q[1]=="az" and q[2]==p[2] and dist(p[3],p[4],q[3],q[4])<3 for q in ded[-6:]): continue
    ded.append(p)
P=ded
json.dump(P,open(f"{OUT}/points.json","w"),ensure_ascii=False,separators=(",",":"))
PL=[[p[0],p[1][0],round(p[2],4),round(p[3],4)] for p in places]
json.dump(PL,open(f"{OUT}/places.json","w"),ensure_ascii=False,separators=(",",":"))
print(collections.Counter(p[1] for p in P), len(P), len(PL))
