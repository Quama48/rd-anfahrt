import json, sys, time, urllib.request, urllib.parse
OUT=sys.argv[1]; URL="https://maps.mail.ru/osm/tools/overpass/api/interpreter"
def q(body):
    for a in range(6):
        try:
            d=urllib.parse.urlencode({"data":"[out:json][timeout:180];"+body}).encode()
            return json.loads(urllib.request.urlopen(urllib.request.Request(URL,data=d),timeout=300).read())
        except Exception as e: print("retry",a,e,flush=True); time.sleep(12)
ids=[e["type"][0]+str(e["id"]) for e in json.load(open(f"{OUT}/kh_area.json"))["elements"]]+["n2993631443"]
T={"n":"node","w":"way","r":"relation"}
for i in ids:
    sel=f'{T[i[0]]}({i[1:]})'
    body=f'{sel}->.h;.h out geom;(.h;.h >;)->.hh;'
    # Umfeld: 180 m um Gelände
    body+=f'(way(around.h:180)["highway"];node(around.h:200)["entrance"];node(around.h:250)["emergency"];nwr(around.h:250)["emergency"];way(around.h:60)["building"];node(around.h:200)["barrier"];nwr(around.h:250)["aeroway"="helipad"];nwr(around.h:150)["amenity"="parking"];node(around.h:250)["highway"="emergency_access_point"];)->.a;.a out geom tags;'
    j=q(body); json.dump(j,open(f"{OUT}/kh/{i}.json","w")); print(i,len(j["elements"]),flush=True); time.sleep(2)
