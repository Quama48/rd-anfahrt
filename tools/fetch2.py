import json, sys, time, urllib.request, urllib.parse
OUT = sys.argv[1]
URL = "https://maps.mail.ru/osm/tools/overpass/api/interpreter"
SN = 'area["ISO3166-2"="DE-SN"][admin_level=4]->.s;'
parts = {
 "p_hosp": 'nwr["amenity"="hospital"](area.s);nwr["emergency"~"^(emergency_ward_entrance|ambulance_station|landing_site)$"](area.s);nwr["aeroway"="helipad"](area.s);',
 "p_fire": 'nwr["amenity"="fire_station"](area.s);',
 "p_care": 'nwr["amenity"="nursing_home"](area.s);nwr["social_facility"="nursing_home"](area.s);',
 "p_pol": 'nwr["amenity"="police"](area.s);',
 "p_school": 'nwr["amenity"="school"](area.s);',
 "p_hw": 'node["highway"~"^(emergency_access_point|motorway_junction)$"](area.s);',
 "p_rail": 'nwr["railway"="station"](area.s);',
}
for name, body in parts.items():
    q = "[out:json][timeout:300];" + SN + "(" + body + ");out center tags;"
    for attempt in range(5):
        try:
            data = urllib.parse.urlencode({"data": q}).encode()
            with urllib.request.urlopen(urllib.request.Request(URL, data=data), timeout=400) as r:
                txt = r.read()
            j = json.loads(txt); open(f"{OUT}/{name}.json", "wb").write(txt)
            print(name, len(j["elements"]), flush=True); break
        except Exception as e:
            print(name, "retry", attempt, e, flush=True); time.sleep(15)
