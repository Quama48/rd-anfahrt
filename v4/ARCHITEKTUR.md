# RD Anfahrt 3 – Bauplan (gilt für alle im Team)

## Idee
Rettungsdienst Sachsen, iPhone, oft nachts, einhändig, mit Handschuhen, unter Zeitdruck. **Karte zuerst.** App auf → du siehst dich,
die nächste Notaufnahme und die Fahrzeit → ein Tipp → Google Maps führt dich zur richtigen Zufahrt. Alles außer dem Baustellen-Check geht offline.

Neu gegenüber v2: Offline-Vektorkarte, **geschätzte Fahrzeit auf echtem Straßennetz statt Luftlinie**, Engstellen und Baustellen auf der
*tatsächlichen* Route, Klinikpläne für möglichst alle sächsischen Kliniken, keine PIN-Pflicht mehr (Geräteschlüssel, PIN/Face ID freiwillig).

v2 (`../v2/`) ist Referenz für Fachlogik und Daten, nicht für Aussehen oder Aufbau. Abschreiben erlaubt, wo es gut ist.

## Feste Grenzen (nur diese)
1. `../v2/`, `../data`, `../app.js` usw. (v1, v2) werden **nicht verändert**. Alles Neue liegt in `v3/`. localStorage-Präfix `rd3.`,
   IndexedDB `rd3`, Cache-Präfix `rd3.`. Schlüssel `rd.`/`rd2.` nur lesen (Übernahme), nie schreiben (gleiche Origin!).
2. Genaue Position, eigene Orte, Notizen und Namen verlassen das Gerät nie. Ausnahme: Ziel-Link an die Karten-App. An Claude geht nur
   ~1 km gerundet (2 Nachkommastellen) + Ortsnamen/Straßennummern. Keine CDNs, Tracker oder fremde Kachelserver zur Laufzeit.
3. API-Key nur im Tresor (`vault.js`), nie in Logs, Export oder Fehlermeldungen.
4. Nichts erfinden: Fahrzeiten heißen „ca.“, unbekannte Zufahrten heißen unbekannt, unvollständige Prüfung heißt unvollständig.
5. Kein Build-Schritt beim Ausliefern: GitHub Pages liefert `v3/` direkt. Native ES-Module. Bibliotheken nur lokal in `vendor/`
   (vorgesehen: MapLibre GL, pmtiles) samt Lizenzdatei.

Alles andere ist frei. Wer etwas Besseres sieht, macht es und sagt es dem Manager.

## Look: „Wegweisung bei Nacht“
Deutsche Straßenbeschilderung als Welt, nicht als Deko: retroreflektierendes **Gelb** ist DIE Aktionsfarbe (schwarze Schrift auf Gelb: Navigieren),
Karte in tiefem, leicht grünlich-blauem Nachtton, **Rot** ausschließlich für Notaufnahme und Sperrung, **Blau** nur für Autobahn.
Straßennummern als echte Schilder (A = blaues Sechseck-/Rechteckschild, B = gelb mit schwarzem Rand, S/K = weiß). Fahrzeit ist die größte Zahl auf
jeder Karte. Schrift: Barlow + Barlow Semi Condensed (OFL, lokal als woff2, DIN-verwandt), Ziffern tabellarisch. Hell und dunkel gleichwertig, Standard: System.
Keine Glas-Effekte, keine Verläufe, keine Karten-in-Karten, keine Emojis. Ecken 14 px / Pillen, Linien statt Schatten.
Bewegung kurz (≤ 260 ms), `prefers-reduced-motion` achten. Tippflächen ≥ 48 px, Navigieren ≥ 60 px.
Text: Deutsch, du, kurz.

## Bedienung
- Vollbild-Karte, darüber ein **Bottom-Sheet** mit 3 Rasten (`peek`, `half`, `full`), Suchfeld unten in Daumennähe im Sheet.
  Ab 900 px Breite: Sheet als linke Spalte.
- **Start (home):** Suchfeld · Karte „Nächste Notaufnahme“ mit Fahrzeit und direktem Navigieren · Favoriten · Kategorien · nach Fahrzeit sortierte Liste.
- **Ziel (detail):** Route auf der Karte, Fahrzeit/Kilometer, Zufahrt („über Fürstenstraße, Ostseite“), klebender Knopf „Navigieren“, Eingänge, Klinikplan
  (Luftbild, groß), Baustellen/Engstellen auf der Route, Notiz, Mehr (Apple Karten, Koordinaten, von hier starten, in Claude fragen).
- **Weitere:** Klinikplan-Vollbild (Pinch-Zoom, markieren), Ort anlegen (Langdruck auf Karte!, GPS, Koordinaten/Google-Link), Einstellungen, kurzer Erststart.

## Dateien und Schnittstellen
Alle Module: ES-Module, JSDoc für Exporte, deutsche Kommentare nur fürs Warum. `core/` und `data/cats.js` sind fertig (Hauptthread) – lesen, nutzen, bei Bedarf ergänzen, nicht umbauen.

```
v3/index.html, js/main.js            Shell, Start            (ui-shell)
v3/css/tokens.css base.css ui.css    Designsystem            (design-system)  Views legen eigene css/<view>.css an
v3/js/core/{geo,dom,state}.js        fertig
v3/js/data/cats.js                   fertig: Kategorien
v3/js/data/catalog.js                Ziele, Suche, Orte      (katalog)
v3/js/data/vault.js                  Tresor, Import/Export, Übernahme v2 (tresor)
v3/js/route/{router,router.worker}.js  Fahrzeiten, Routen   (router)
v3/js/map/map.js, map/style.js       MapLibre-Karte          (karte)
v3/js/check/{check,claude,autobahn}.js  Baustellen-Check     (check)
v3/js/ui/{shell,home,detail,plan,place,settings,welcome,check-view}.js  Ansichten
v3/js/ui/icons.js                    icon(name)              (icons)
v3/sw.js, js/core/offline.js         Offline                 (offline)
v3/tools/*                           Datenpipeline (Python)
v3/tests/*                           Playwright + node --test
```

**Punkt** (`Point`): `{id, cat, name, lat, lon, town, addr, info, own:boolean, outside:boolean, plan:boolean}`

```js
// data/catalog.js
await catalog.load()                      // points, places; Pläne/Engstellen nachladen
catalog.get(id) -> Point|undefined        // kennt Aliase und eigene Orte
catalog.query({q, cats, origin, times, limit}) -> [{point, km, min, est}]  // sortiert: Fahrzeit falls times, sonst Luftlinie
catalog.plan(id) -> Promise<Plan|null>    // Plan-Format wie v2/data/kliniken.json, img relativ zu v3/
catalog.target(id) -> {lat,lon,label,street?,side?,mine?}  // eigene Markierung > Notaufnahme-Route > Punkt
catalog.areaLabel(lat,lon) ; catalog.townsAlong(coords, maxKm) -> string[] ; catalog.limits() -> [...]
// route/router.js  (Worker dahinter)
await router.ready                        // false wenn Netz fehlt/kaputt -> Aufrufer nutzen Luftlinie
router.times({lat,lon}, points) -> Promise<Map<id,{km,min}>>   // ein Dijkstra für alle, Ziel < 300 ms iPhone
router.route(from, to, {vh,vw}) -> Promise<{km,min,coords:[[lat,lon]…],refs:['A 4','B 173'],limits:[{h,w,name,lat,lon,bad}],avoided:boolean}|null>
// map/map.js
createMap(el) -> {setUser(pos), setPoints(list), select(id|null), showRoute(coords|null, opts), showWorks(list), fly({lat,lon,zoom}), fit(coords),
                  setPadding({top,bottom,left}), on('point'|'longpress'|'move', fn), setTheme('light'|'dark'), available:boolean}
// data/vault.js  – AES-GCM, Schlüssel: nicht exportierbarer Geräteschlüssel (IndexedDB) ODER PIN (PBKDF2) ODER Face ID (WebAuthn PRF, wenn vorhanden)
await vault.open() ; vault.status -> 'open'|'locked' ; vault.mode -> 'device'|'pin'|'pin+bio'
vault.data -> {own:[], notes:{}, marks:{}, favs:[], apiKey:''} (nur lesen) ; await vault.change(d => {...})  // speichert, löst Event 'vault' aus
vault.setPin(pin) removePin() unlock(pin) unlockBio() enableBio() lock()
vault.exportData() importData(json) ; vault.legacy() -> {v1:bool,v2:bool,needsPin} ; vault.importLegacy('v2', pin)
// check/check.js
check.run(point, {force}) ; check.get(point) -> Rec|null ; check.level(rec) -> 'running'|'frei'|'hinweise'|'sperrung'|'partial'
check.question(point) -> string ; check.openInClaude(point) ; check.works() -> Autobahn-Meldungen für die Karte
// ui/shell.js – Ansichten registrieren sich; Navigation über history (Zurück-Wischen funktioniert)
view(name, {mount(el, params) -> unmount?, snap:'half', title}) ; go(name, params) ; back() ; sheet.snap('peek'|'half'|'full') ; app.map
modal({title, body, actions}) -> Promise ; confirm(...) ; toast(...) (aus core/dom.js)
```

**Zustand** (`core/state.js`): `state.pos, gps, ref, settings, online, times` + `set({...})` + `on(['pos'], fn)`. `origin()` = ref || pos.

**roads.bin** (Little Endian): `u32 headerLen`, JSON-Header (UTF-8, mit Leerzeichen auf 4 Byte aufgefüllt), dann Arrays (je 4-Byte-ausgerichtet, `off` relativ zum Datenbeginn nach dem Header).
Header `{v:1, date, n, m, names:[…], refs:[…], arrays:{nodeLat:{type:'i32',off,len}, …}}`. Arrays: `nodeLat,nodeLon` i32 (1e-5°) · `from,to` u32 · `len` u16 (m) ·
`speed` u8 (realistische km/h) · `cls` u8 (0 motorway,1 trunk,2 primary,3 secondary,4 tertiary,5 unclassified,6 residential/living,7 service zu Kliniken; Links = Klasse der Straße) ·
`flags` u8 (1 = nur from→to befahrbar) · `name,ref` u16 (0 = leer) · `maxh,maxw` u8 (dm, 0 = keine) · `geomOff` u32 (m+1) · `geom` i16-Paare (Delta lat,lon 1e-5°, verkettet: erster Punkt ab from-Knoten, jeder weitere ab Vorgänger; `geomOff` zählt Paare; ohne Start-/Endknoten).
Gebiet: Sachsen + ca. 15 km. Ziel ≤ 8 MB roh.

**map.pmtiles**: Sachsen + ca. 15 km, eigene schlanke Vektorkacheln z5–z13 (z14 wenn Platz), Ziel ≤ 40 MB. Layer: `water, green, urban, roads(cls,ref,name,bridge,tunnel), rail, border, places(name,rank), buildings(nur höchste Stufe, optional)`.

## Zusammenarbeit
- Drei Manager: **manager-design**, **manager-karte**, **manager-plattform**. Manager prüfen, integrieren, entscheiden bei Unklarheit. Nur eigene Dateien ändern;
  für fremde Dateien den Besitzer per `SendMessage` bitten (Namen oben in Klammern). Kurz schreiben, nicht aufeinander warten: gegen die Schnittstelle bauen, notfalls mit Stub.
- **Kein git commit/push, keine Branches, kein git stash/checkout/reset** – das macht der Hauptthread. Alle arbeiten im selben Ordner.
- Zwischendateien nach `/tmp/claude-0/s/720919250798/scratchpad/<dein-name>/`, nicht ins Repo.
- Testserver: läuft bereits auf `http://localhost:8765/` (Repo-Wurzel) → `http://localhost:8765/v3/`. Nicht beenden. Playwright ist da (`require('playwright')`), WebGL headless mit
  `args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']`. 4 Kerne für alle: Browser immer schließen, keine Endlosschleifen.
- Wenig Code, der ganz funktioniert, schlägt viel Code. Sichtbares immer als Screenshot (390×844, hell und dunkel) selbst ansehen.
- Fertig heißt: ausprobiert. Schlussmeldung an den eigenen Manager (SendMessage) in ≤ 12 Zeilen: was steht, was nicht, was offen ist.
