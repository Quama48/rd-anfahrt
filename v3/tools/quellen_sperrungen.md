# Amtliche Sperrungen in Sachsen: Quellen, Lizenz, Aktualisierung

Geprüft am 23.12.2026.

## Verwendet: Baustelleninformationssystem Sachsen
- Inhalt: Sperrungen ab einem Tag Dauer auf Autobahnen, Bundes-, Staats- und Kreisstraßen, Gemeindestraßen nur soweit erfasst. Keine Tagesbaustellen. Mit Linienverlauf, Zeitraum und Grund.
- Datei: <https://www.list.smwa.sachsen.de/gdi/download/baustelleninfo/Baustelleninfo_Sachsen_geojson.zip> (am 23.12. um 04:02 Uhr erzeugt)
- Kein `Access-Control-Allow-Origin`: Der Browser darf sie nicht direkt laden. Deshalb `tools/sperrungen.py` → `data/sperrungen.json` (ohne Autobahn, ohne Halteverbote, Linien auf 4 m vereinfacht).

### Lizenz: was wo steht
| Fundstelle | Aussage |
|---|---|
| Seite des Anbieters (LASuV): <https://www.baustellen.sachsen.de/baustellendaten-dienste-3997.html> | „Die Daten können frei verwendet werden. Für die erforderliche Namensnennung ist ‚Landesamt für Straßenbau und Verkehr des Landes Sachsen, Baustelleninformationssystem Sachsen‘ zu nutzen.“ Haftung für Aktualität, Richtigkeit und Vollständigkeit ausgeschlossen. Unten: „Dieses Werk ist lizenziert unter einer Creative Commons Namensnennung 4.0 International Lizenz.“ |
| GovData-Metadaten „Sperrungen und Umleitungen (SPERRINFOSYS)“, Herausgeber LISt GmbH, Datensatz `ca03fef4-0e1d-46f9-8f36-a29512bd22e2`: <https://www.govdata.de/ckan/api/3/action/package_search?q=SPERRINFOSYS> | Lizenz der GeoJSON-Datei: `http://dcat-ap.de/def/licenses/dl-by-de/2.0`, Quellenvermerk „Quelle: Baustelleninformationssystem Freistaat Sachsen“ |
| Lizenztext dl-de/by-2-0: <https://www.govdata.de/dl-de/by-2-0> | Vervielfältigen, verändern, weitergeben und in Anwendungen einbinden erlaubt, auch kommerziell. Pflicht: Bereitsteller, Vermerk mit Verweis auf den Lizenztext, Verweis auf den Datensatz, Hinweis auf Änderungen |

Offen: Anbieterseite (CC BY 4.0) und GovData (dl-de/by-2-0) nennen verschiedene Lizenzen. Beide erlauben die Nutzung mit Namensnennung; eine Klärung beim LASuV liegt nicht vor.

Vermerk in der App: `check.QUELLE` (Wortlaut des Anbieters, dl-de/by-2-0, „Daten bearbeitet“), verlinkt auf `check.QUELLE_URL`; der Lizenztext ist auf <https://www.govdata.de/dl-de/by-2-0>.

## Aktualisieren
Von Hand: `python3 v3/tools/sperrungen.py`, danach veröffentlichen. Älter als 48 h: Die App zeigt die Einträge weiter, nennt den Stand und meldet die Prüfung als unvollständig.

Täglich automatisch: `.github/workflows/sperrungen.yml` führt `tools/sperrungen.py` aus und schreibt nur bei Änderungen einen Commit (Entscheidung des Nutzers vom 23.12.2026). Läuft erst, wenn v3 veröffentlicht ist; der erste Lauf ist noch zu testen, auch ob der Download von GitHub-Servern aus klappt. Schlägt ein Lauf fehl, bleibt die alte Datei, und nach 48 h gilt wieder die Regel oben.

## Geprüft, nicht verwendet
- **WMS Baustellen** (`https://geodienste.sachsen.de/wms_list_baustellen/guest`): CORS erlaubt, GetFeatureInfo liefert GeoJSON, aber mit `geometry: null`. Ohne Lage kein Abgleich mit der Route; eine Abfrage entlang der Route würde die Strecke verraten.
- **Stadt Leipzig, Verkehrsraumeinschränkungen** (`https://geodienste.leipzig.de/l3/OpenData/wfs`, laut GovData dl-de/by-2-0): liefert GeoJSON, aber ohne CORS-Freigabe. Punkte, viele davon ohne Angabe zur Sperrart.
- **Dresden**: kein Datensatz zu Baustellen gefunden. Dresdner Sperrungen (z. B. Carolabrücke) stehen im Landessystem.
- **Mobilithek**: „Arbeitsstellen längerer Dauer …“ sind laut Anbieterseite dieselben Landesdaten; Abruf dort nicht geprüft.
- **WFS des Landes**: laut Meldung vom Februar 2026 angekündigt, unter `wfs_list_baustellen` nicht vorhanden.
