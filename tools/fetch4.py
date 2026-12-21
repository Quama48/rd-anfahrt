import json, sys, time, urllib.request, urllib.parse
OUT=sys.argv[1]; URL="https://maps.mail.ru/osm/tools/overpass/api/interpreter"
def q(body):
    for a in range(6):
        try:
            d=urllib.parse.urlencode({"data":"[out:json][timeout:180];"+body}).encode()
            return json.loads(urllib.request.urlopen(urllib.request.Request(URL,data=d),timeout=300).read())
        except Exception as e: print("retry",a,e,flush=True); time.sleep(12)
# Dippoldiswalde suchen
j=q('nwr["name"~"Weißeritztal-Kliniken|Klinikum Dippoldiswalde|Krankenhaus Dippoldiswalde"];out center tags;')
for e in j["elements"]: print("dipps?", e["type"][0]+str(e["id"]), e["tags"].get("name"), e["tags"].get("amenity"), e["tags"].get("healthcare"), e.get("center"))
