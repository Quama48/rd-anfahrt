# RD Anfahrt Sachsen

**Aktuell ist Version 4:** https://quama48.github.io/rd-anfahrt/v4/ (Code in `v4/`).
Version 3 (`v3/`), Version 2 (`v2/`) und Version 1 (Wurzel) bleiben online. Der Text ab „Inhalt“ beschreibt Version 1.

## Version 4
Leitidee: „Das richtige Haus, die richtige Tür.“ Alles aus Version 3, dazu:
- **Bedarf:** Notaufnahme, Schlaganfall, Herz, Trauma, Kind, Geburt, Psychiatrie und weitere Fächer. Der gelbe Wegweiser zeigt das nächste
  Haus, das dafür laut Quellen ausgestattet ist. Grundlage: Krankenhausplan Sachsen 2026 (Stand 1.1.2027) und Fachverzeichnisse,
  unabhängig gegengelesen; Quellen und Entscheidungen in `v4/tools/kliniken/`.
- **Klinik-Steckbrief** mit Stufen, Quellen, Stand und Anrufen-Knöpfen. Übersicht ohne Gewähr, die Zuweisung macht die Leitstelle.
- **Meine Wache**, **Mein Standort** (Koordinaten in drei Schreibweisen), **Straßen- und Ortssuche offline** (ohne Hausnummern).
- **Amtliche Vollsperrungen werden umfahren** (bei höchstens 48 h alten Sperrdaten) und in der Zielansicht genannt.
- Übernahme aus Version 3 mit einem Tipp im selben Browser, sonst über die Exportdatei.
- Plan und Schnittstellen `v4/V4.md`, Tests `bash v4/tests/run.sh`, Prüfstand mit Safari-Technik `bash v4/tests/webkit/run.sh`,
  Abnahmeberichte `v4/tests/abnahme/`. Nach jeder Änderung an Dateien der App: `python3 v4/tools/sw_manifest.py`.
- Die amtlichen Sperrungen holt `.github/workflows/sperrungen.yml` täglich für Version 3 und 4.

## Version 3
- Eigene Offline-Karte und eigener Offline-Router: ungefähre Fahrzeiten auf der Straße statt Luftlinie.
- Klinikpläne für ganz Sachsen, belegte Zufahrten zur Notaufnahme eingezeichnet, unsichere als solche markiert.
- Private Daten (eigene Orte, Notizen, Markierungen, API-Key) verschlüsselt auf dem Gerät, auf Wunsch mit PIN oder Face ID.
- Baustellen-Check aus Autobahn GmbH, amtlichen Sperrungen des Freistaats und optional Claude.
- Die amtlichen Sperrungen holt `.github/workflows/sperrungen.yml` täglich.
- Bauplan `v3/ARCHITEKTUR.md`, Gestaltung `v3/DESIGN.md`, Daten neu bauen `v3/tools/README.md`,
  Tests `bash v3/tests/run.sh`, Sicherheit `v3/tests/SICHERHEIT.md`.
- Nach jeder Änderung an Dateien der App: `python3 v3/tools/sw_manifest.py`.

Offline-Web-App (PWA) für das iPhone: Anfahrtspunkte für den Rettungsdienst in ganz Sachsen.
Favoriten oben, danach die nächsten Punkte zum aktuellen Standort. Navigation per Google Maps,
optionaler Baustellen-Check mit Claude.

## Inhalt
- ~6.000 Punkte aus OpenStreetMap: Krankenhäuser (auch knapp hinter der Landesgrenze),
  Notaufnahme-Zufahrten, Rettungswachen, Hubschrauber-Landeplätze, Forst-Rettungspunkte,
  Pflegeheime, Autobahn-Anschlussstellen, Feuerwehr, Polizei, Schulen, Bahnhöfe.
- Eigene Punkte (Koordinaten, Google-Maps-Link oder aktueller Standort), Notizen, Favoriten.
- „Von hier sortieren“: Liste ab beliebigem Punkt sortieren (z. B. Unfallort → nächste Kliniken).
- Export/Import für Sicherung und Weitergabe an Kollegen (ohne API-Key).

## Datenschutz
- Kein Server, kein Konto, keine Statistik. Alles bleibt auf dem Gerät.
- Mit PIN: API-Key, eigene Punkte und Notizen verschlüsselt (AES-256-GCM, PBKDF2).
  Automatische Sperre nach 30 min im Hintergrund.
- Baustellen-Check sendet an Claude nur: Startbereich (Ortsname, auf ~1 km gerundet),
  Zielname (bei eigenen Punkten nur gerundeter Bereich) und Gemeinden im Korridor.
- Google Maps bekommt erst beim Tippen auf „Navigation“ das Ziel.

## Baustellen-Check
1. Amtlich & kostenlos: Autobahn GmbH (A4, A13, A14, A17, A38, A72) im 3-km-Korridor.
2. Lokale Berichte: Claude Sonnet 5.5 (Aufwand „niedrig“, max. 3 Websuchen,
   beschränkt auf 44 regionale Medien-/Behördenseiten). Sparmodus: Haiku 5.5.
- Ergebnisse werden 3 h gespeichert (erneute Abfrage gleiche Strecke = kostenlos).
- Kosten werden in den Einstellungen pro Monat geschätzt angezeigt.

## Daten aktualisieren
Die Rohdaten kommen per Overpass-API aus OpenStreetMap (© OpenStreetMap-Mitwirkende, ODbL).

Ohne Gewähr – ersetzt weder Leitstelle noch Fahrzeug-Navi.

## Neu in 1.1
- **Fahrzeugmaße** (Standard RTW 3,05 m hoch, 2,70 m breit inkl. Spiegel, änderbar): Engstellen aus OSM
  (Brücken, Unterführungen, Breitenbeschränkungen) als Kategorie „Engstelle“ und im Baustellen-Check;
  Claude meldet zusätzlich Fahrbahnverengungen in Baustellen.
- **Klinik-Pläne** (Dresden + Landkreis Sächsische Schweiz-Osterzgebirge, 14 Kliniken): Luftbild
  (© GeoSN, dl-de/by-2-0), Notaufnahme-Zufahrt aus OSM mit berechnetem Weg ab öffentlicher Straße,
  Zufahrten zum Gelände, Straßen ringsum nach Himmelsrichtung. Einmalig berechnet, offline gespeichert.
  Eigene Markierung der Notaufnahme per Tipp aufs Luftbild (verschlüsselt, exportierbar).
- Entwicklung mit den Skills Ponytail (MIT) und Impeccable (Apache 2.0) in `.claude/skills`.
