# Datenpipeline von RD Anfahrt 4

Läuft nur beim Aktualisieren der Daten, nie auf dem iPhone. Ergebnisse landen in `v4/data/` und werden mit ausgeliefert.

Braucht: `osmium-tool`, Python 3 mit `pyosmium` (osmium), `shapely`, `numpy`. Rohdaten gehören nicht ins Repo.

## Reihenfolge

1. **Rohdaten:** `germany.osm.pbf` laden (Geofabrik) und Sachsen + ca. 15 km ausschneiden → `sachsen.osm.pbf`.
   Nach Polen und Tschechien enthält ein reiner Deutschland-Auszug keine Straßen: dort endet das Netz an der Grenze.
2. **Straßennetz:** `sachsen.osm.pbf` → `data/roads.bin` (Format in `../ARCHITEKTUR.md`).
3. **Grundkarte:** `sachsen.osm.pbf` → `data/map.pmtiles`.
4. **Ziele:** Kliniken, Wachen, Engstellen → `data/*.json`.
5. **Klinikpläne:** Luftbilder und Eingänge → Plandaten und Bilder (Internet nötig).
6. **Prüfen:** `node v4/tests/router_check.mjs` (nur das Format: `--synth`).
7. **Gemeindegrenzen** (für die Ortsangabe „Radebeul-Kötzschenbroda“): `osmium tags-filter sachsen.osm.pbf r/boundary=administrative -o grenzen.osm.pbf`,
   dann `python3 -I v4/tools/gemeinden.py grenzen.osm.pbf` → `data/gemeinden.json`.
8. **Straßennamen** (Offline-Straßensuche): `osmium tags-filter sachsen.osm.pbf w/highway -o strassen.osm.pbf`,
   dann `python3 -I v4/tools/streets.py strassen.osm.pbf` → `data/streets.bin`. Braucht 4 (Orte) und 7.
9. **Klinik-Steckbriefe:** `python3 -I v4/tools/profile.py` führt die Recherche in `tools/kliniken/{a,b}.json` und die Entscheidungen in
   `tools/kliniken/entscheid.json` zu `data/profile.json` zusammen; Widersprüche stehen danach in `tools/kliniken/widersprueche.md`.
   Format und Regeln stehen im Kopf von `profile.py`. Braucht 4. `tools/sachsen_grenze.json` ist die vereinfachte Landesgrenze (aus OSM).
10. **Offline-Liste:** nach jeder Änderung an `data/` `python3 v4/tools/sw_manifest.py`.

Schritte 2 bis 5 sind voneinander unabhängig, 6 braucht 2 und 4.

## Quellen und Lizenzen

| Daten | Quelle | Lizenz | Pflichtangabe in der App |
|---|---|---|---|
| Straßen, Straßennamen, Gemeindegrenzen, Karte, Orte, Eingänge, Engstellen | OpenStreetMap | ODbL 1.0 | „© OpenStreetMap-Mitwirkende“ mit Link auf openstreetmap.org/copyright |
| Luftbilder Sachsen | GeoSN (Landesamt für Geobasisinformation Sachsen) | dl-de/by-2-0 | „GeoSN, dl-de/by-2-0“; bei Veränderung Hinweis darauf |
| Vergleichs-Fahrzeiten im Test | OSRM-Demo-Server (OSM-Daten), einmalig 23.12.2026 | ODbL 1.0 | nur im Test |

| Klinik-Steckbriefe (Fähigkeiten, Notfallstufe, Telefon) | Krankenhausplan Sachsen, Fachregister, Klinikseiten: je Angabe in `data/profile.json` (`quellen`) | Tatsachenangaben mit Quelle | Quelle und Stand im Steckbrief, „ohne Gewähr“ |

`roads.bin`, `streets.bin`, `gemeinden.json`, `map.pmtiles` und die OSM-basierten JSON-Dateien sind abgeleitete Datenbanken und stehen damit selbst unter ODbL 1.0.

Fahrzeiten sind Schätzungen aus Straßenklasse und Tempo, ohne Verkehr und ohne Sondersignal.
