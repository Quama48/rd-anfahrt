# Abnahme RD Anfahrt 4 – Runde 1 nach den Korrekturen (27.12.2026)

## 1. Urteil
- **Punkte: 87 von 91 geprüften, hochgerechnet 96 von 100** (Runde 0: 72 von 91, hochgerechnet 79). Unsicherheit etwa ±2 Punkte.
- **Veröffentlichen: ja.** N1 und N2 sind klein und sollten bald behoben werden, halten die Veröffentlichung aber nicht auf.
- **Wichtigster Grund:** Alle 15 alten Mängel sind behoben, die beiden gefährlichen (Suche „Schlaganfall“, rote Meldung mit Klinikname) vollständig. Die neue Umfahrung amtlicher Sperrungen ist in Wegweiser, Listen und Zielansicht stimmig und sagt ehrlich, wenn die Sperrdaten alt sind oder fehlen. Offen bleibt eine Lücke bei Zielen mitten in einem gesperrten Abschnitt (N1).

Geprüfter Stand: Die Arbeitskopie war sauber, Kopf ist `115e3cc`. Einen Commit „Korrekturrunde 1 abgeschlossen“ gibt es nicht; begonnen habe ich auf `c24a7c3` („Zwischenstand“). Um 23:40 UTC kam während der Prüfung `115e3cc` dazu (nur `js/ui/spot.js`, `sw.js` und Tests). Die Punktansicht habe ich danach neu geprüft; N1 beschreibt den Stand `115e3cc`. Im Repo habe ich nichts geändert.

## 2. Alter Mangel → Stand

| Mangel | Stand | Was ich gesehen habe |
|---|---|---|
| M1 Suche „Schlaganfall“ zeigt Häuser ohne Stroke Unit | behoben | „Schlaganfall“ und „Stroke“ liefern „Häuser für Schlaganfall, nach Fahrzeit“: Friedrichstadt, St.-Marien, Meißen, Uniklinikum, je mit Stufe. „Kreißsaal“ und „kreissaal“ liefern Dresden-Neustadt zuerst. Auch „Herzinfarkt“, „Trauma“, „Kinderklinik“, „Psychiatrie“, „Augen“, „HNO“, „Verbrennung“ geprüft. |
| M2 Rote Meldung „Sperrung gemeldet + Klinikname“ | behoben | Der alte Wortlaut kommt nirgends mehr vor. Rot über dem Wegweiser erscheint nur für das Haus im Wegweiser und nennt die Straße („Straße gesperrt auf dem Weg: Kötzschenbrodaer Straße, Radebeul“); gesehen mit künstlich gealterten Sperrdaten, bei „Notaufnahme“ (Radebeul) verschwindet es. Die letzte Prüfung steht neutral unten („Letzte Prüfung, Weg zu …“). In Leipzig, Chemnitz, Görlitz, Plauen, Annaberg keine Reste. Die 60-Minuten-Grenze greift erst beim nächsten Neuzeichnen (mit vorgestellter Uhr geprüft). |
| M3 Querformat: Einstellungen nicht erreichbar | behoben | 844×390: Liste als linke Spalte, Einstellungen und Ortung frei, Wegweiser und „Navigieren“ ganz sichtbar. |
| M4 St. Joseph-Stift Versorgungsstufe | behoben | „Perinataler Schwerpunkt“ in Steckbrief und Liste; ebenso Pleißental-Klinik Werdau (beides laut perinatalzentren.org). |
| M5 Arbeitsnotizen im Steckbrief | behoben | Uniklinikum Leipzig ohne Notiz und nur noch mit „Zentrale anrufen“. Flemmingstraße und Küchwald mit je einer Anmerkung. Alle 53 Anmerkungen der Daten nach Arbeitsvermerken durchsucht: keine mehr. |
| M6 Unklare Zeilen in der Stroke-Liste | behoben | „Stroke Unit, Zertifikat nicht belegt · keine Notaufnahme · 14 km“; Wegweiser „Zufahrt unsicher, über Hohenthalplatz“. |
| M7 Wegweiser springt nach „Navigieren“ sofort zurück | behoben | Geht die Karten-App nicht auf, bleibt „Nächste Stroke Unit“ stehen, ein zweiter Tipp führt zum selben Haus. Rücksprung nach echtem Verlassen nur mit nachgestelltem Hintergrund-Signal gesehen. Der Erststart fragt „Navigation mit: Google Maps / Apple Karten“; Apple Karten gewählt, Navigation ging zu maps.apple.com. |
| M8 Orte und Autobahn in der Suche | behoben | „Moritzburg“, „Wahnsdorf“, „Zwönitz“, „Bautzen“ zeigen „Orte … Ortsmitte“ zuerst. „A4“, „A 4“, „A13“ zeigen „Anschlüsse A 4, nach Fahrzeit“. |
| M9 Doppelte Einträge | behoben | „Rettungswache Coswig“ und „Universitätsklinikum Dresden, Landeplatz“ je einmal. In den Daten kein gleichnamiger Eintrag derselben Art mehr innerhalb von 300 m. |
| M10 Sprache | behoben | „1 Eintrag übersprungen“; neuer Satz statt „Danach kannst du Claude fragen“; Amtstexte ausgeschrieben, Dezimalkomma; „im Nordwesten (ohne Straßennamen)“; „Claude-Schlüssel“, „Eigene Internetseiten“; Erststart „Sicherung oder ältere Daten einlesen“. Reste siehe N4. |
| M11 Baustellen-Check ohne Netz | behoben | „Kein Netz: Autobahn-Meldungen sind von 00:40 Uhr, neuere fehlen.“ Bei Autobahn-Baustellen nur noch die eigene Fahrtrichtung. |
| M12 Zwei Zeiten für dieselbe Tür | behoben | Bedarf „Kind“, Dresden-Neustadt: Wegweiser 13 min, Zielansicht 13 min. Rest siehe N3. |
| M13 Gesperrter Tresor ohne Hinweis | behoben | Zeile „Eigene Orte und Wache gesperrt – Zum Entsperren tippen“; nach PIN erscheint „Zur Wache“ wieder. |
| M14 Trauma zeigt lokales Zentrum | behoben | Direkt unter dem Wegweiser „Höhere Stufe: Regionales Traumazentrum“ und „Höchste Stufe: Überregionales Traumazentrum“; auch in Görlitz, Plauen, Annaberg. |
| M15 Enter im Suchfeld | behoben | Enter öffnet den obersten Treffer; ohne Treffer passiert nichts. |

## 3. Neue Funktion: Sperrungen umfahren
- **Stimmig:** Friedrichstadt ab Radebeul überall 11 km / ca. 21 min (Wegweiser, Liste, Bedarfsliste der Suche, Zielansicht, eigener Ort an derselben Stelle, Punktansicht). Zielansicht: „Umfährt die Sperrung Kötzschenbrodaer Straße – Radebeul, bis 30.04.2027 · ca. 4 min länger“. Die Route auf der Karte weicht sichtbar aus. Kein Springen der Zeit beim Start (erst Luftlinie, dann gleich 21 min).
- **Mehrere Sperrungen:** „Umfährt 2 Sperrungen · … · zusammen ca. 4 min länger“.
- **Rot, wenn es nicht anders geht:** Ziel an der gesperrten Kreuzung Winzerstraße/Gradsteg: Punktansicht und Zielansicht zeigen rot „Gesperrt: Winzerstraße, Radebeul · Kreuzung Gradsteg · Kanalbau … bis 25.03.2027“, die Prüfung „Straße auf der Strecke gesperrt“.
- **Alte Sperrdaten** (Uhr auf 30.12. gestellt, Daten vom 26.12.): Zeiten wie ohne Umfahrung (18 min), Zielansicht rot „Gesperrt: Kötzschenbrodaer Straße, Radebeul“, Prüfung sagt „Amtliche Sperrungen des Freistaats sind alt (Stand 26.12.2026). Die Route umfährt deshalb keine Sperrungen.“
- **Fehlende Sperrdaten** (Datei beim Erststart blockiert): 18 min, Prüfung sagt „Amtliche Sperrungen des Freistaats konnten nicht geladen werden.“
- **Ohne Netz mit frischem Offline-Paket:** Umfahrung und Hinweis bleiben, 21 min.
- Schwächen: N1 und N2.

## 4. Neue Mängel

**N1 – Ziel mitten in einem gesperrten Abschnitt: kein Hinweis (mittel; Wahrheit −1, Klarheit −0,5)**
- Fundort: Punktansicht und Zielansicht eines eigenen Orts.
- Nachstellen: „51.11696, 13.65182“ suchen (Mitte der Vollsperrung Jägerhofstraße, Radebeul, bis 30.06.2027), „Punkt ansehen“: ca. 6 min, 2,6 km, kein Wort zur Sperrung. Als Ort speichern: Zielansicht und Prüfung nennen die Sperrung ebenfalls nicht. Gleiches Bild bei „51.09661, 13.65700“ (Mitte der Sperrung Kötzschenbrodaer Straße). Bei der Winzerstraße (Kreuzung gesperrt) kommt dagegen Rot.
- Vor `115e3cc` zeigte die Punktansicht für den Jägerhof-Punkt noch rot „Gesperrt: Jägerhofstraße“, die Zielansicht nichts; jetzt schweigen beide.
- Erwartung: Liegt das Ziel in einem gesperrten Abschnitt, steht das da („Ziel liegt in der Sperrung …, Zufahrt vor Ort klären“). In Runde 0 hätte die App hier gewarnt.

**N2 – „Umfährt die Sperrung“ sagt nicht, dass die Karten-App anders fahren kann (klein bis mittel; Klarheit −1)**
- Fundort: Zielansicht und Punktansicht, grauer Hinweis.
- Die Navigation übergibt nur das Ziel; Google Maps oder Apple Karten wählen den Weg selbst. Der ruhige Satz liest sich, als führe „Navigieren“ um die Sperrung herum. „Google Maps kann anders fahren“ steht erst weit unten bei der Prüfung. Der Engstellen-Hinweis macht es richtig („Google Maps kennt deine Maße nicht: Vergleiche mit der Route hier auf der Karte“).
- Erwartung: derselbe Nachsatz beim Sperrungs-Hinweis.

**N3 – Bedarfsliste der Suche rechnet zur allgemeinen Notaufnahme (klein; Wahrheit −0,25)**
- „Kinderklinik“ suchen: Dresden-Neustadt 6,4 km / 12 min; Wegweiser und Zielansicht bei Bedarf „Kind“: 6,5 km / 13 min (Kindernotaufnahme).

**N4 – Sprachreste (klein; Sprache −0,5)**
- „Letzte Prüfung, Weg zu Städtisches Klinikum Dresden-Friedrichstadt:“ (Fall stimmt nicht), „Häuser für Kind“, „Häuser für Herz“.
- Fehlertext mit „Anthropic Console“.

**N5 – Uniklinikum Leipzig ohne Nummer der Notaufnahme (klein; Funktion −0,5)**
- Nur noch „Zentrale anrufen 0341 97-109“. Das ist ehrlich, aber beim größten Haus in Leipzig fehlt damit der direkte Anruf. Nummer am Haus bestätigen und wieder aufnehmen.

**N6 – Erster Aufruf eines Ziels über die Adresszeile nach dem Einlesen einer Sicherung (klein; Robustheit −0,25)**
- Neues Profil, beim Erststart Sicherung einlesen, loslegen, dann `#/detail?id=w23035602` in die Adresszeile: „Ziel nicht gefunden“. Zweiter Versuch geht. Über Tippen in der App nicht auslösbar.

Beobachtung ohne Abzug: Die automatische Streckenprüfung läuft nicht, wenn eine Zielansicht direkt geladen wird (Neuladen auf der Zielseite); dann steht „Strecke prüfen“ da.

## 5. Punkte je Kategorie

| Kategorie | erreichbar | geprüft | vergeben | Abzüge |
|---|---|---|---|---|
| Funktion | 30 | 28 | 27,5 | N5 −0,5 |
| Klarheit und Bedienung | 25 | 23 | 21,5 | N2 −1, N1 −0,5 |
| Wahrheit der Aussagen | 20 | 17 | 15,75 | N1 −1, N3 −0,25 |
| Sprache | 10 | 10 | 9,5 | N4 −0,5 |
| Robustheit | 15 | 13 | 12,75 | N6 −0,25 |
| **Summe** | **100** | **91** | **87** | hochgerechnet 87 / 91 = **96** |

Die 9 nicht geprüften Punkte sind dieselben wie in Runde 0 (echtes iPhone, echte Karten-App und Telefon, Klinikdaten außerhalb der Stichprobe, Fahrzeiten gegen echte Fahrten).

## 6. Erneut geprüft, ohne Befund
- Bedarf an sechs Orten (Radebeul, Leipzig, Chemnitz, Görlitz, Plauen, Annaberg) und alle 15 Einträge unter „Mehr“.
- Übernahme aus Version 3 („1 eigener Ort, 2 Notizen, 1 Favorit“), Einlesen einer Sicherung, kaputte Datei, eingeschleustes HTML.
- PIN setzen, sperren, entsperren; Klinikplan markieren; eigenen Ort anlegen und löschen; Fahrzeugmaße (ungültige Werte abgelehnt, 3,60 m führt zu „Umfahrung wegen Engstelle“); Darstellung umschalten.
- Ohne Netz: Start, Bedarf, Zielansicht, Prüfung.
- Standort abgelehnt, Berlin, schnelles Hin und Her, Rücksprung des Bedarfs nach 10 min (nachgestellt).
- Datenschutz: wie in Runde 0. An Anthropic geht nur der auf etwa 1 km gerundete Bereich, kein Name, keine Notiz, kein Suchtext, kein Bedarf (Protokoll `net-r7.json`).
- WebKit-Prüfstand: 30 von 30 grün in 80 s.
- Tempo: Wegweiser nach 0,7 bis 0,9 s, bei vierfach gebremstem Prozessor nach 1,8 bis 2,0 s.
- Hell und dunkel, 390×844, 844×390: nichts abgeschnitten oder überlappend.

## 7. Nicht geprüft
- Wie in Runde 0: echter Claude-Schlüssel, Teilen-Menü, echter Anruf, automatisches Sperren nach 30 min, veröffentlichte Seite, alle 121 Steckbriefe, Fahrzeiten gegen einen Routendienst.
- Neu: „Sperrung einer Fahrtrichtung“ (Hinweis „Eine Richtung gesperrt“) habe ich nicht ausgelöst. Ob der tägliche Lauf, der die Sperrdaten erneuert (`.github/workflows/sperrungen.yml`, 04:17 UTC), auf der veröffentlichten Seite wirklich läuft, kann ich hier nicht sehen. Ohne ihn schaltet sich die Umfahrung nach 48 Stunden von selbst ab; die App sagt das dann in der Prüfung.
- Interne Mittel beim Vorbereiten: vorgestellte Uhr für alte Sperrdaten und die 60-Minuten-Grenze, nachgestelltes Hintergrund-Signal, blockierte Sperrdatei, Sprung per Adresse zu einzelnen Zielen.

## 8. Liste für den Nutzer: nur am iPhone zu prüfen
1. Erststart: Karten-App wählen, dann erster Tipp auf Gelb. Öffnet sich die gewählte App? Bei Google Maps ohne installierte App: Kommt der Hinweis mit „Im Browser öffnen“?
2. Nach der Rückkehr aus der Karten-App: Steht der Bedarf wieder auf „Notaufnahme“? Wenn die App nicht aufging: Bleibt er stehen?
3. Zum Home-Bildschirm hinzufügen, Flugmodus, kalt starten.
4. Face ID oder Code, PIN-Feld mit Zifferntastatur, Zeile „Eigene Orte und Wache gesperrt“ antippen.
5. „Anrufen“ wählt die richtige Nummer.
6. Teilen-Menü, „Exportieren“ in „Dateien“, „Sicherung oder ältere Daten einlesen“.
7. Liste ziehen, Bedarfstasten wischen, Karte schieben und kneifen, Karte gedrückt halten.
8. Querformat in der Halterung: Liste links, Karte rechts.
9. Lesbarkeit nachts und in der Sonne, hell und dunkel.
10. 10 min im Hintergrund: Bedarf zurück auf Notaufnahme. 30 min: Tresor zu.
11. Nach zwei bis drei Tagen in einer Zielansicht nachsehen, ob unter „Amtliche Sperrungen: Stand …“ ein aktuelles Datum steht.
12. Eine Strecke, die du kennst, mit Sperrung: Fährt Google Maps oder Apple Karten denselben Umweg wie die Karte in der App?

## 9. Klinik-Angaben, die sich geändert haben
| Haus | Angabe jetzt | Quelle | Ergebnis |
|---|---|---|---|
| St. Joseph-Stift Dresden | Perinataler Schwerpunkt | perinatalzentren.org | stimmt |
| Pleißental-Klinik Werdau | Perinataler Schwerpunkt | perinatalzentren.org | stimmt |
| Universitätsklinikum Dresden | Chirurgische Notaufnahme 0351 458-7050, Internistische 0351 458-2221, Kindernotaufnahme 458-2267, Kreißsaal 458-2365 | uniklinikum-dresden.de | stimmt |
| Universitätsklinikum Leipzig | nur Zentrale 0341 97-109 | – | ehrlich, aber dünn (N5) |
| Klinikum Weißer Hirsch | „Innere Medizin und Kardiologie seit 23.12.2026 nicht mehr am Standort: Herznotfälle hier nicht mehr anfahren“, keine Notaufnahme | nicht gegengeprüft | in der App in sich stimmig |

Die übrigen Angaben aus der Stichprobe von Runde 0 sind unverändert (siehe `bericht_runde0.md`, Abschnitt 7).

Belege: Bildschirmfotos unter `/tmp/claude-0/s/720919250798/scratchpad/v4/abnahme/shots1/`, WebKit-Lauf `/tmp/claude-0/s/720919250798/scratchpad/v4/abnahme/webkit-run1.log`.
