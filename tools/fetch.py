import json, sys, time, urllib.request, urllib.parse
OUT = sys.argv[1]
URL = "https://maps.mail.ru/osm/tools/overpass/api/interpreter"
SN = 'area["ISO3166-2"="DE-SN"][admin_level=4]->.s;'
BB = '(49.85,11.4,52.0,15.4)'  # Sachsen + Grenzband
Q = {
 "poi": SN + '''(
  nwr["amenity"="hospital"](area.s);
  nwr["emergency"~"^(emergency_ward_entrance|ambulance_station|landing_site)$"](area.s);
  nwr["amenity"~"^(fire_station|nursing_home|police|school)$"](area.s);
  nwr["social_facility"="nursing_home"](area.s);
  nwr["aeroway"="helipad"](area.s);
  node["highway"~"^(emergency_access_point|motorway_junction)$"](area.s);
  nwr["railway"="station"](area.s);
 );''',
 "border": '''(
  nwr["amenity"="hospital"]%s;
  nwr["emergency"="emergency_ward_entrance"]%s;
  nwr["aeroway"="helipad"]%s;
 );''' % (BB, BB, BB),
 "places": SN + 'node["place"~"^(city|town|village|suburb|quarter|hamlet)$"]["name"](area.s);',
}
for name, body in Q.items():
    q = "[out:json][timeout:300];" + body + "out center tags;"
    for attempt in range(4):
        try:
            data = urllib.parse.urlencode({"data": q}).encode()
            with urllib.request.urlopen(urllib.request.Request(URL, data=data), timeout=400) as r:
                txt = r.read()
            j = json.loads(txt)
            open(f"{OUT}/{name}.json", "wb").write(txt)
            print(name, len(j["elements"])); break
        except Exception as e:
            print(name, "retry", attempt, e); time.sleep(10)
