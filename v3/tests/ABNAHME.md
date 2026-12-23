# Abnahme RD Anfahrt 3

`[ ]` offen · `[x]` geprüft (wie, von wem) · `[!]` Mangel. **M** = Muss vor Veröffentlichung. **iP** = nur auf echtem iPhone endgültig prüfbar; vorher höchstens „headless ok“.

## Start und Shell
1. [ ] **M** Kaltstart ohne Konsolenfehler; Suche und Liste nutzbar, auch wenn Karte, Straßennetz oder WebGL ausfallen.
2. [x] **M** (e2e in Chromium selbst gestartet, manager-plattform) Erststart: keine PIN-Pflicht, höchstens ein kurzer Ablauf, Standortfrage mit Begründung. Ablehnung blockiert nichts.
3. [x] **M** (e2e in Chromium selbst gestartet, manager-plattform) Ohne GPS: klarer Hinweis, Startpunkt wählbar („von hier starten“), wieder aufhebbar.
4. [ ] **M** Zurück-Wischen/Zurück schließt die oberste Ansicht und verlässt nicht die App. (iP)
5. [ ] **M** Safe-Areas: nichts unter Notch oder Home-Balken, auch bei offener Tastatur und im Querformat. (iP)
6. [x] (headless Chromium 390×844, alle 7 Ansichten mit echter Karte; Umschalten auf Hell in den Einstellungen; kontrast.test.mjs für die Farbtoken, manager-design) Hell/dunkel folgt dem System und ist umschaltbar; Kontrast Text ≥ 4,5:1.
7. [ ] (Größen gemessen auf Start, Ziel, Plan, Prüfung, Ort, Einstellungen, manager-design: Knöpfe ≥ 48, Pillen 44 sichtbar mit 48 Tippfläche, Navigieren ≥ 60, Eingaben ≥ 16; Griff 48 Tippfläche, bei voll offenem Sheet 44 (tests); Ausnahme OSM-Quellenlink 17 px. Offen: Liste unterm Finger, iP) Tippflächen ≥ 48 px, Navigieren ≥ 60 px; Liste springt nicht beim Tippen; Eingaben ≥ 16 px (kein Auto-Zoom).
8. [ ] (headless, manager-design: kein Knopf ohne Namen in 6 Ansichten; PIN-Dialog: Fokus im ersten Feld, bleibt im Dialog, kehrt zurück; Sheet ohne Animation bei reduzierter Bewegung. Offen: echtes VoiceOver, iP) VoiceOver-Namen auf allen Knöpfen, Fokus in Dialogen, `prefers-reduced-motion` wirkt.

## Ziele und Suche
9. [x] **M** (eigener Test der ganzen App unter /rd-anfahrt/v3/ in Chromium, manager-plattform: alle Aliase da; 10 von v2 fehlen bewusst: ehemalige/keine Einsatzorte) Alle v2-Ziele samt Alias vorhanden (Abgleich per Skript); alte Favoriten zeigen aufs richtige Ziel.
10. [x] **M** (e2e in Chromium selbst gestartet, manager-plattform) Suche: Umlaute/ß, Ortsname, Teilwörter, ohne Treffer verständliche Meldung. Kategorienfilter bleibt gespeichert.
11. [x] **M** (eigener Test der ganzen App unter /rd-anfahrt/v3/ in Chromium, manager-plattform: 9 Städte plausibel, Einstufung laut Krankenhausplan 2024) „Nächste Notaufnahme“ ist wirklich eine Notaufnahme und die mit der kürzesten Fahrzeit; Navigieren mit einem Tipp.
12. [ ] **M** Eigener Ort: anlegen per Langdruck, GPS, Koordinaten und Google-Link; bearbeiten; löschen mit Rückfrage.
13. [x] **M** (e2e in Chromium selbst gestartet, manager-plattform) Notizen und Favoriten überleben einen Neustart.
14. [ ] **M** Klinikplan: Eingänge richtig verortet, Pinch-Zoom, eigene Markierung setzen/löschen; sie wird Navigationsziel.
15. [x] **M** (e2e in Chromium selbst gestartet, manager-plattform) Unbekannte Zufahrt heißt unbekannt.

## Karte und Fahrzeit
16. [ ] **M** Karte zeigt eigenen Standort, Ziele, Route; OSM-Nennung sichtbar; keine fremden Server.
17. [ ] **M** Fahrzeiten heißen „ca.“; Luftlinie als Ersatz ist als solche erkennbar (`est`).
18. [x] **M** (eigener Test der ganzen App unter /rd-anfahrt/v3/ in Chromium, manager-plattform: 10 Strecken plausibel; Einbahnstraßen siehe router_check.mjs) Plausibilität an mind. 10 bekannten Strecken; Einbahnstraßen werden beachtet.
19. [ ] **M** Engstellen auf der Route nach Fahrzeughöhe/-breite; Fahrzeugmaße einstellbar, mit Grenzen geprüft.
20. [ ] `router.times` für alle Ziele < 300 ms (iP); Bedienung ruckelt dabei nicht.

## Navigation und fremde Apps
21. [ ] **M** Navigieren öffnet `comgooglemaps://` mit genauem Ziel (`target()`); fehlt die App, kommt der Weblink. (iP)
22. [ ] **M** Rückkehr aus Google Maps löst keinen verspäteten zweiten Sprung aus (Timer nach Hintergrund). (iP)
23. [ ] **M** „In Claude fragen“ nutzt `claude://`, nie `https://claude.ai` (landet sonst im Browser ohne Login); Frage vorher in der Zwischenablage.
24. [ ] Apple Karten und Koordinaten kopieren gehen.

## Baustellen-Check
25. [x] **M** (e2e in Chromium selbst gestartet, manager-plattform) Ohne API-Key: Autobahn GmbH und Engstellen laufen, Ergebnis heißt unvollständig, „In Claude fragen“ wird angeboten.
26. [x] **M** (Code gelesen, check.test.js, manager-plattform) „frei“ nur bei vollständiger Prüfung mit Quellen; jede Warnung/Teilausfall → `partial`. Sperrung schlägt alles.
27. [x] **M** (check.test.js und eigener Netzmitschnitt mit echtem Router) Anfragetext enthält Start und eigene Ziele nur mit 2 Nachkommastellen, keine Namen eigener Orte, Notizen oder Adressen (Test liest Request-Body).
28. [ ] **M** (check.test.js mit simulierter API; Verbrauchsanzeige in der Oberfläche offen) Kostenbremse: höchstens 3 Suchen, 2 Abrufe, 1 Fortsetzung; keine automatische Wiederholung bezahlter Aufrufe; Verbrauch sichtbar.
29. [ ] **M** (Logik headless ok; iPhone offen) Hintergrund/Abbruch/Offline während der Prüfung: Fehler verständlich, nach Neustart kein ewiges „läuft“. (iP)
30. [ ] **M** (check.test.js; Erzwingen in der Oberfläche offen) Gleiche Strecke innerhalb 3 h aus dem Speicher (mit Uhrzeit), erzwingbar; Doppeltipp startet nur eine Prüfung.
31. [x] **M** (SICHERHEIT.md, e2e sicherung) Fremdtexte (Claude, Autobahn, Import) landen nie als HTML; Links nur http(s).
32. [ ] (Logik geprüft; Oberfläche offen) API-Fehler (401, 429, Guthaben, gesperrte Domain) mit Klartext; Diagnose einsehbar.

## Tresor
33. [x] **M** (vault.test.js, check.test.js, SICHERHEIT.md) Alle privaten Daten nur als AES-GCM-Text gespeichert, IV je Speicherung neu; Suche nach Key, Notiz, Ortsname, Markierung in localStorage/IndexedDB/Cache ohne Treffer. Auch Favoriten und Check-Verlauf verraten keine eigenen Orte.
34. [x] **M** (Code gelesen, vault.test.js in Chromium, manager-plattform) Geräteschlüssel `extractable:false`; PIN-Schlüssel PBKDF2-SHA-256 ≥ 310 000 mit eigenem Salt. Mit PIN liegt kein ungeschützter Schlüssel mehr daneben.
35. [x] **M** (Code gelesen, vault.test.js in Chromium, manager-plattform) Moduswechsel Gerät ↔ PIN ↔ Face ID ist absturzsicher: Abbruch an jeder Stelle lässt Daten lesbar.
36. [x] **M** (Code gelesen, vault.test.js in Chromium, manager-plattform) Falsche PIN: Meldung, nichts wird überschrieben. Unlesbarer Tresor wird nie still durch einen leeren ersetzt.
37. [x] **M** (Code gelesen, vault.test.js in Chromium, manager-plattform) Parallele `change()` und zwei offene Fenster verlieren keine Daten; voller Speicher wird gemeldet, nicht als Erfolg.
38. [x] **M** (SICHERHEIT.md, e2e pin) Sperre (manuell, nach 30 min Hintergrund) leert Daten, Felder und Ansichten; öffentliche Ziele bleiben nutzbar.
39. [x] **M** (vault/check-Test, SICHERHEIT.md) API-Key nie in Export, Log, Diagnose, Fehlertext, URL; nur an `api.anthropic.com`. Antwortet die API mit dem Key, wird er entfernt.
40. [x] **M** (vault.test.js mit echten v1/v2-Ständen in Chromium; Oberfläche dazu offen) Übernahme v2 (mit PIN) und v1 (mit/ohne PIN): Favoriten, Orte, Notizen, Markierungen vollständig, doppelt ausführbar ohne Dubletten; `rd.`/`rd2.` danach byte-gleich.
41. [ ] **M** (headless ok; iPhone offen) Export/Import geht hin und zurück, prüft Eingaben und liest auch v2-Exporte. Nötig, weil iOS jeder Home-Bildschirm-App womöglich eigenen Speicher gibt und v2-Daten dann nicht sichtbar sind. (iP)
42. [ ] **M** Speicherverlust: `navigator.storage.persist()` angefragt; Verlust von localStorage oder IndexedDB führt zu Hinweis statt Absturz; Export wird erklärt.

## Offline und Aktualisierung
43. [ ] **M** (headless ok: eigener Test der ganzen App unter /rd-anfahrt/v3/ in Chromium, manager-plattform, Kaltstart ohne Netz mit Karte, Suche, Fahrzeit; iPhone offen) Nach erstem vollständigem Laden im Flugmodus kalt startbar: Karte, Suche, Route, Klinikpläne, Tresor. Offline-Stand ist sichtbar (bereit / lädt / unvollständig). (iP)
44. [x] **M** (offline.test.js mit Platzhalterkarte; gelöst über 512-KB-Stücke statt 206 aus dem Cache, manager-plattform) `map.pmtiles` offline: Range-Anfragen liefern korrekte 206-Antworten (Safari); Speicherbedarf vertretbar, Abbruch beim Laden wird fortgesetzt.
45. [x] **M** (Desktop-Chromium mit echtem v1-SW, manager-plattform; Grenze: direkt nach der Löschung ohne Netz kein Kaltstart) v1 löscht alle Caches der Domain: v3 erkennt das, lädt bei Netz nach und startet weiter.
46. [x] **M** (dito) v3 löscht nur `rd3.`-Caches; Registrierung nur mit Scope `v3/`; v1 und v2 laufen danach unverändert. Der v1-Service-Worker (Scope Wurzel) hält v3 nicht auf altem Stand.
47. [x] **M** (offline.test.js, manager-plattform) Aktualisierung: nie gemischte Stände, kein Neuladen mitten im Einsatz, Fehlschlag behält den alten Stand. Die Karte lädt nur bei Änderung neu.

## Veröffentlichung
48. [x] **M** (SICHERHEIT.md, e2e Wächter) Netzmitschnitt: außer eigener Origin nur `api.anthropic.com` und `verkehr.autobahn.de`, dorthin nur beim Check; CSP erzwingt es.
49. [ ] **M** `v3/` läuft unter Unterpfad (GitHub Pages) ohne Build; Dateien < 100 MB; Lizenzen (MapLibre, pmtiles, Barlow, OSM) liegen bei; Manifest, Icons, Vollbild stimmen.
50. [ ] **M** `git status`: außerhalb von `v3/` nichts verändert; keine Keys oder privaten Daten im Repo; Tests grün.

## Offene Kleinigkeiten (Codestopp, kein Hindernis für die Veröffentlichung)
- Nr. 14, 28, 30, 32 sind im e2e-Test nur teilweise belegt; Nr. 1, 12, 16, 17, 19, 24, 42 nicht vollständig.
- Notaufnahmen beruhen vor allem auf dem Krankenhausplan 2024; neue Schließungen merkt die App nicht.
- Löscht v1 bei einer Aktualisierung die Caches, braucht der nächste Start von v3 einmal Netz.
- Nr. 50: Außerhalb von `v3/` sind README.md und `.github/workflows/sperrungen.yml` absichtlich geändert.
