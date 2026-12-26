# Sicherheitsprüfung RD Anfahrt 3 (23.12.2026)

Ergebnis: Kein Weg gefunden, fremden Code einzuschleusen oder private Daten abzugreifen. Dreizehn Mängel behoben, offene Punkte unten.
Geprüft in Chromium (iPhone-Größe) mit simuliertem GPS und simulierten Antworten von Claude und Autobahn. **Nicht geprüft: Safari und echtes iPhone.**

## Behoben (nachgestellt, geändert; Ausnahmen genannt)
| Schwere | Befund | Lösung |
|---|---|---|
| hoch | Eine Sicherungsdatei konnte das Navigationsziel einer Klinik beliebig weit verschieben (Test: München) | `catalog.target()` nimmt Markierungen nur innerhalb des Klinikplans |
| hoch | Nach Rückkehr aus Google Maps galt der alte Standort ohne Hinweis weiter, also evtl. falsche „nächste Notaufnahme“ | Ab 2 min im Hintergrund wird neu gemessen, bis dahin steht „Standort von 13:53 Uhr“ an Start und Ziel |
| hoch | Klinik ohne allgemeine Notaufnahme zeigte die Zufahrt „Notaufnahme“ ohne Warnung (Zwickau, Werdauer Straße, seit April 2026 zu) | Zielansicht nennt zuerst „Keine allgemeine Notaufnahme verzeichnet“ |
| hoch | Uniklinikum Leipzig: Navigation führte zur Kopfklinik statt zur Zentralen Notfallaufnahme (Paul-List-Straße); ein unbelegter Punkt „Notaufnahme-Zufahrt“ lag 1,2 km entfernt in der Riebeckstraße | allgemeine Notaufnahme steht bei mehreren Eingängen zuerst, Punkt entfernt, Test ergänzt |
| mittel | Grober Standort (mehrere km daneben) sah wie ein genauer aus | Hinweis „nur ungefähr (±3,2 km)“ ab 500 m |
| mittel | Zielansicht nannte höchstens zwei Sperrungen und verschwieg einseitige | „n weitere Sperrungen“ und „Eine Richtung gesperrt“ |
| mittel | Nach dem Sperren blieben Namen und Lage eigener Orte in der verdeckten Startliste, im Suchfeld und in `app.mapPoints` | Startliste wird sofort geleert |
| mittel | „Von hier starten“ ab eigenem Ort und offene Dialoge überstanden das Sperren (im Code gefunden, nur der Zustand danach getestet) | Startpunkt entfällt, Dialoge schließen |
| mittel | Name eigener Orte im Fenstertitel, damit im Klartext im Browser-Verlauf | Titel „Eigener Ort“ |
| niedrig | Koordinaten einer Langdruck-Stelle in `history.state` | nur noch im Arbeitsspeicher |
| niedrig | Abgelaufene Prüfungen (grob: Startort, Uhrzeit) blieben in localStorage | beim Start gelöscht (nur Code und Tests) |
| niedrig | Google-Weblink ohne `noopener`; Minuten auf der Karte ohne „ca.“ | ergänzt |
| niedrig | `sperrungen.py` ließ unbekannte Geometrien still weg und prüfte das Datum nicht (kommt im heutigen Datensatz nicht vor) | bricht ab, die alte Datei bleibt, die App meldet nach 48 h „unvollständig“ |

## Offen
| Schwere | Befund | Zuständig |
|---|---|---|
| erledigt | Ohne API-Key heißt das Ergebnis jetzt „Amtlich nichts gemeldet, Prüfung unvollständig“, mit Info-Zeichen statt Haken | main |
| erledigt | Klinikplan: Zwickau ohne Route, Rabenstein „nur Kinder“, Herzzentrum Leipzig „nur Herz“ (Daten nachgesehen, nicht im Bild) | klinikplaene |
| erledigt | Eingangspunkte ohne belegte allgemeine Notaufnahme (Zwickau, Rabenstein, Robert-Koch-Klinikum) sind aus `points.json` entfernt, Katalogtests grün | katalog |
| niedrig | e2e `ort` und `v2` scheitern am Klick auf Knöpfe, auch schon im Stand vor dieser Prüfung; `bedienung` meldet den Griff mit 28 px Höhe | tests |
| Restrisiko | Die Angaben zu Notaufnahmen stützen sich vor allem auf den Krankenhausplan 2024. Teil III von 2026 (Notfallstufen) nicht gefunden. Neue Schließungen merkt die App nicht selbst | main |
| Restrisiko | Eine einzige `script`-Lücke auf derselben Domain (v1, v2) könnte auch v3-Daten lesen: gemeinsame Origin bei GitHub Pages | hinnehmen |

## Geprüft ohne Befund
- **Einschleusung:** Angriffstexte in Importdatei (über die echte Dateiauswahl), Claude-Antwort, Autobahn, Sperrungen, Zielen, Orten, Plänen, Suche und URL. Nichts ausgeführt, `javascript:` und `data:` nie als Link. Import übernimmt weder fremden API-Key noch ungültige Kennungen.
- **Datenabfluss:** Netzmitschnitt ohne genaue Position, eigene Namen, Notizen. Fremde Hosts nur `verkehr.autobahn.de` und `api.anthropic.com`, ohne Referer. An Claude nur 2 Nachkommastellen. Key nur im Header; nicht in Diagnose oder localStorage. Eigene Daten in localStorage, sessionStorage, IndexedDB und Cache-Adressen nicht im Klartext.
- **Sperren:** aus elf Zuständen heraus, zweiter Tab sperrt mit, Auto-Sperre nach 31 min mit eingefrorener Uhr. Beschädigter Tresor: klare Meldung, Navigation geht weiter, nichts überschrieben. Übernahme aus v2 lässt `rd.`/`rd2.` unverändert.
- **CSP:** auf das Nötige verengt, ohne `blob:`, ohne wasm. Einzige Lockerung: `style-src 'unsafe-inline'` (style-Attribute). Karte bildgleich zur weiteren Fassung; Worker, Check, Klinikplan, Offline-Paket und Kaltstart ohne Netz ohne Verstoß. Fremde Adressen werden blockiert. Schutz gegen Einbetten in fremde Seiten geht bei GitHub Pages nicht (braucht einen HTTP-Header).
- **Lieferkette:** MapLibre 6.23.1 gleich dem npm-Paket bis auf die entfernte sourceMappingURL-Zeile. pmtiles 4.5.0 mit fflate 0.8.4 byte-gleich nachgebaut (esbuild 0.28.2). Lizenzen liegen bei.
- **Workflow (nur gelesen):** nur `contents` und `pages: write`, beide gebraucht; keine fremden Eingaben in der Shell. Lauf auf GitHub ungetestet.
- **„frei“:** nur mit Websuche, Quellen, berechneter Route und ohne Warnung.

Die Dateiliste in `sw.js` muss vor dem Veröffentlichen neu erzeugt werden (`tools/sw_manifest.py`).
