# RD Anfahrt Sachsen

**Online ist nur Version 4:** https://quama48.github.io/rd-anfahrt/v4/ (Code in `v4/`).
Die Versionen 1 bis 3 sind seit dem 27.12.2026 offline. Ihre alten Adressen leiten auf Version 4 um, ihr Stand liegt im Zweig `archiv`.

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
- Die amtlichen Sperrungen holt `.github/workflows/sperrungen.yml` täglich.
- Tests, die alte Stände brauchen (Übernahme aus Version 2 und 3), erwarten das Archiv unter `_alt/`: `git worktree add _alt archiv`.

## Datenschutz
Kein Server, kein Konto, keine Statistik. Standort, Suchtexte, eigene Orte, Notizen und der gewählte Bedarf bleiben auf dem Gerät.
Nach außen geht nur: das Ziel an die Karten-App auf Tipp, eine allgemeine Abfrage an die Autobahn GmbH und, nur mit eingetragenem
Claude-Schlüssel, ein auf etwa 1 km gerundeter Bereich an Anthropic.

Daten: © OpenStreetMap-Mitwirkende (ODbL), Luftbilder GeoSN (dl-de/by-2-0), Sperrungen Landesamt für Straßenbau und Verkehr Sachsen
(dl-de/by-2-0), Klinikangaben siehe `v4/tools/kliniken/`. Ohne Gewähr – ersetzt weder Leitstelle noch Fahrzeug-Navi.
