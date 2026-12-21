import json, sys, time, urllib.request, urllib.parse
OUT=sys.argv[1]; URL="https://maps.mail.ru/osm/tools/overpass/api/interpreter"
def q(name, body):
    for a in range(5):
        try:
            d=urllib.parse.urlencode({"data":"[out:json][timeout:300];"+body}).encode()
            t=urllib.request.urlopen(urllib.request.Request(URL,data=d),timeout=400).read()
            j=json.loads(t); open(f"{OUT}/{name}.json","wb").write(t); print(name,len(j["elements"]),flush=True); return
        except Exception as e: print(name,"retry",a,e,flush=True); time.sleep(15)
AR='area["boundary"="administrative"]["admin_level"="6"]["name"~"^(Dresden|Landkreis Sächsische Schweiz-Osterzgebirge|Sächsische Schweiz-Osterzgebirge)$"]->.k;'
q("kh_area", AR+'nwr["amenity"="hospital"](area.k);out center tags;')
SN='area["ISO3166-2"="DE-SN"][admin_level=4]->.s;'
q("limits", SN+'(way["maxheight"](area.s);node["maxheight"](area.s);way["maxwidth"](area.s);node["maxwidth"](area.s););out center tags;')
