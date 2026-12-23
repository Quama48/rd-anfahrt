# Datenpipeline von RD Anfahrt 3

Läuft nur beim Aktualisieren der Daten, nie auf dem iPhone. Ergebnisse landen in `v3/data/` und werden mit ausgeliefert.

Braucht: `osmium-tool`, Python 3 mit `pyosmium` (osmium), `shapely`, `numpy`. Rohdaten gehören nicht ins Repo.

## Reihenfolge

1. **Rohdaten:** `germany.osm.pbf` laden (Geofabrik) und Sachsen + ca. 15 km ausschneiden → `sachsen.osm.pbf`.
   Nach Polen und Tschechien enthält ein reiner Deutschland-Auszug keine Straßen: dort endet das Netz an der Grenze.
2. **Straßennetz:** `sachsen.osm.pbf` → `data/roads.bin` (Format in `../ARCHITEKTUR.md`).
3. **Grundkarte:** `sachsen.osm.pbf` → `data/map.pmtiles`.
4. **Ziele:** Kliniken, Wachen, Engstellen → `data/*.json`.
5. **Klinikpläne:** Luftbilder und Eingänge → Plandaten und Bilder (Internet nötig).
6. **Prüfen:** `node v3/tests/router_check.mjs` (nur das Format: `--synth`).

Schritte 2 bis 5 sind voneinander unabhängig, 6 braucht 2 und 4.

## Quellen und Lizenzen

| Daten | Quelle | Lizenz | Pflichtangabe in der App |
|---|---|---|---|
| Straßen, Karte, Orte, Eingänge, Engstellen | OpenStreetMap | ODbL 1.0 | „© OpenStreetMap-Mitwirkende“ mit Link auf openstreetmap.org/copyright |
| Luftbilder Sachsen | GeoSN (Landesamt für Geobasisinformation Sachsen) | dl-de/by-2-0 | „GeoSN, dl-de/by-2-0“; bei Veränderung Hinweis darauf |
| Vergleichs-Fahrzeiten im Test | OSRM-Demo-Server (OSM-Daten), einmalig 23.12.2026 | ODbL 1.0 | nur im Test |

`roads.bin`, `map.pmtiles` und die OSM-basierten JSON-Dateien sind abgeleitete Datenbanken und stehen damit selbst unter ODbL 1.0.

Fahrzeiten sind Schätzungen aus Straßenklasse und Tempo, ohne Verkehr und ohne Sondersignal.
