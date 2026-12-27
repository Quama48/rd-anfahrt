# Abnahme RD Anfahrt 4 – Bericht des unabhängigen Prüfers (26.12.2026)

## 1. Urteil
- **Punkte: 72 von 91 geprüften, hochgerechnet 79 von 100.** Die Schwelle von 95 ist nicht erreicht.
- **Veröffentlichen: ja, nach Behebung von M1, M2, M3, M4 und M5.** So wie es ist: nein.
- **Wichtigster Grund:** Der Kern (Bedarf wählen, gelber Wegweiser, Steckbrief, Offline, Tresor, Übernahme) arbeitet zuverlässig und die Klinikdaten hielten der Stichprobe stand. Aber zwei Stellen können einen Anfänger zum falschen Haus oder zur falschen Annahme führen: Die Suche nach „Schlaganfall“ zeigt genau die Häuser ohne Stroke Unit (M1), und die rote Meldung „Sperrung gemeldet + Klinikname“ liest sich wie eine gesperrte Klinik und bleibt stundenlang stehen (M2).

## 2. Punkte je Kategorie

| Kategorie | erreichbar | geprüft | vergeben | Abzüge |
|---|---|---|---|---|
| Funktion | 30 | 28 | 24 | M1 −2, M8 −1, M7 −0,5, M9 −0,5 |
| Klarheit und Bedienung | 25 | 23 | 16,5 | M2 −3, M6 −1, M7 −1, M11 −0,5, M13 −0,5, M14 −0,5 |
| Wahrheit der Aussagen | 20 | 17 | 13 | M1 −1,5, M4 −1, M5 −1, M12 −0,5 |
| Sprache | 10 | 10 | 8 | M10 −1,5, M5 −0,5 |
| Robustheit | 15 | 13 | 10,5 | M3 −2, M15 −0,5 |
| **Summe** | **100** | **91** | **72** | hochgerechnet 72 / 91 = **79** |

Nicht geprüfte Punkte (9): echte Übergabe an Karten-App, Telefon und Teilen-Menü (Funktion 2); Einhand-Bedienung und Lesbarkeit am echten Gerät bei Nacht (Klarheit 2); der Teil der Klinikdaten außerhalb der Stichprobe und Fahrzeiten gegen echte Fahrten (Wahrheit 3); iOS-Eigenheiten wie Hintergrund, Speicherbereinigung, Home-Bildschirm (Robustheit 2).

## 3. Mängel, schwerste zuerst

**M1 – Suche „Schlaganfall“ zeigt die Häuser ohne Stroke Unit (schwer; Funktion −2, Wahrheit −1,5)**
- Fundort: Start, Suchfeld.
- Nachstellen: Standort Radebeul, „Schlaganfall“ eintippen. Treffer: St. Joseph-Stift, Freital, Radeberg, Pirna, Bischofswerda, Kamenz, Bautzen … Die Zeile sagt nur „Klinik · Dresden · 12 km“. Im Steckbrief von St. Joseph-Stift steht dann „Schlaganfall-Telemedizin, keine eigene Stroke Unit“. Friedrichstadt, Uniklinikum und Meißen (die Stroke Units) fehlen in der Liste. Der Treffer entsteht offenbar über genau diesen Verneinungstext.
- Gleiche Schwäche bei „Kreißsaal“ / „kreissaal“: St. Joseph-Stift, danach Glauchau mit 100 km; Dresden-Neustadt (12 min, nächster Kreißsaal laut Bedarf „Geburt“) fehlt. „Stroke“ und „herzkatheter“ liefern dagegen die richtigen Häuser.
- Erwartung: Wörter, die einem Bedarf entsprechen, führen zur selben Liste wie die Bedarfstaste, oder die Suche schlägt die Taste vor. Verneinende Steckbrieftexte dürfen keinen Treffer auslösen.

**M2 – Rote Meldung „Sperrung gemeldet“ mit Klinikname auf dem Start (mittel bis schwer; Klarheit −3)**
- Fundort: Start, zwischen Bedarfstasten und gelbem Wegweiser.
- Nachstellen: Irgendein Ziel ansehen oder ansteuern, dessen Route eine Sperrung berührt (ab Radebeul trifft das wegen der Kötzschenbrodaer Straße bis 30.04.2027 fast jedes Dresdner Ziel). Zurück zum Start: rot „Sperrung gemeldet / Städtisches Klinikum Dresden-Friedrichstadt“, direkt darüber gelb „Nächste Notaufnahme / Elblandklinikum Radebeul“.
- Drei Probleme: (a) Im Rettungsdienst heißt „Klinik gesperrt“ abgemeldet; der Text nennt nur die Klinik, nicht die Straße. (b) Die Meldung gehört zum zuletzt angesehenen Ziel, nicht zum Haus im Wegweiser. (c) Sie bleibt bis zu 3 Stunden, auch nach Neuladen und Ortswechsel: In Leipzig, Chemnitz, Görlitz, Plauen und Annaberg stand weiter „Sperrung gemeldet / Städtisches Klinikum Dresden-Friedrichstadt“. Schon das bloße Ansehen eines Ziels löst sie aus.
- Erwartung: Wortlaut „Straße gesperrt auf dem Weg zu …“ mit Straßenname; nur zeigen, solange Start und Ziel noch passen, am besten nur für das Haus im Wegweiser; sonst an die untere Stelle wie die anderen Hinweise.

**M3 – Querformat: Einstellungen nicht erreichbar (mittel; Robustheit −2)**
- Fundort: Start, 844×390.
- Nachstellen: Gerät quer. Der Knopf „Zu meinem Standort“ liegt deckungsgleich auf „Einstellungen“ (beide bei x 784, y 12 bzw. 17); ein Tipp löst die Ortung aus. Bei ganz geöffneter Liste liegt der Knopf unter der Liste. Damit sind Einstellungen, Tresor-Entsperren über die Einstellungen, Export und Kartenwahl im Querformat nicht zu erreichen. Mit roter Meldung ist außerdem der gelbe Wegweiser am unteren Rand angeschnitten (Name und Zeit lesbar, Zufahrt nicht).
- Erwartung: Beide Knöpfe nebeneinander, Wegweiser ganz sichtbar.

**M4 – St. Joseph-Stift Dresden: Versorgungsstufe Geburt zu niedrig angegeben (mittel; Wahrheit −1)**
- Fundort: Steckbrief und Bedarf „Geburt“ („kein Perinatalzentrum“), Anmerkung „Geburtshilfe ohne Kinderklinik im Haus“.
- Quelle: perinatalzentren.org, Standortliste (dieselbe Quelle, die die App nennt): „Perinataler Schwerpunkt“. Das Diakonissenkrankenhaus mit gleicher Stufe ist richtig bezeichnet.
- Erwartung: „Perinataler Schwerpunkt“. Kein gefährlicher Fehler (zu wenig, nicht zu viel), aber eine falsche Angabe.

**M5 – Arbeitsnotizen der Recherche im Steckbrief, doppelt zusammengefügt (mittel; Wahrheit −1, Sprache −0,5)**
- Fundort: Steckbrief Universitätsklinikum Leipzig: „… Telefonnummern und Kinder-Notaufnahme nur über Suchmaschinen-Auszüge der Klinikseite gelesen (Seite nicht direkt abrufbar), vor Nutzung gegenprüfen“. Darüber stehen vier Anrufen-Knöpfe ohne jede Einschränkung.
- Fundort: Klinikum Flemmingstraße und Krankenhaus Küchwald: zwei fast gleiche Anmerkungen hintereinander, mit „ / “ verbunden (Standort Küchwald und Kreißsaal jeweils zweimal erklärt).
- Erwartung: Entweder die Nummern prüfen und die Notiz streichen, oder die unsicheren Nummern nicht als Knopf anbieten. Anmerkungen je Haus einmal, in einem Satz.

**M6 – Stroke-Liste: unklare Zeilen (klein bis mittel; Klarheit −1)**
- „St.-Marien-Krankenhaus Dresden – Zertifikat nicht belegt · 15 km“ steht als zweitnächstes Haus unter „Nächste Stroke Unit“. Die Zeile sagt weder „Stroke Unit“ noch „keine Notaufnahme“ (das steht erst im Steckbrief; nur das graue Symbol deutet es an).
- Im Wegweiser: „über Hohenthalplatz, unsicher“. Was unsicher ist, bleibt offen; gemeint ist die Zufahrt.
- Erwartung: „Stroke Unit ohne Zertifikat · keine Notaufnahme“ bzw. „Zufahrt unsicher“.

**M7 – Nach „Navigieren“ zeigt der Wegweiser sofort ein anderes Haus; Google Maps ist Vorgabe (klein; Funktion −0,5, Klarheit −1)**
- Nachstellen: Bedarf „Schlaganfall“, auf Gelb tippen. Geht die Karten-App nicht auf, erscheint oben „Google Maps hat sich nicht geöffnet“. Gleichzeitig steht unten schon wieder „Nächste Notaufnahme / Elblandklinikum Radebeul“. Wer den Hinweis schließt und noch einmal auf Gelb tippt, fährt nach Radebeul statt zur Stroke Unit.
- Auf einem iPhone ohne Google Maps trifft das den ersten Einsatz; der Erststart fragt nicht nach der Karten-App.
- Erwartung: Bedarf erst zurücksetzen, wenn die App wirklich verlassen wurde; beim Erststart Apple Karten oder Google Maps wählen lassen.

**M8 – Suche nach Orten und Autobahn (klein; Funktion −1)**
- Das Suchfeld verspricht „Klinik, Ort, Straße“. Ein Ort selbst ist kein Treffer: „Moritzburg“ und „Zwönitz“ liefern zuerst den Bahnhof, „Wahnsdorf“ nur Feuerwehr und Straßen. „A4“ findet nichts, „A 4“ liefert Schulen und einen Rettungspunkt.
- Erwartung: Ortsmitte als Treffer, Anschlussstellen über die Autobahnnummer.

**M9 – Doppelte Einträge (klein; Funktion −0,5)**
- „Rettungswache Coswig“ zweimal (beide 5,1 km), „Universitätsklinikum Dresden, Landeplatz“ zweimal, „Landeplatz Universitätsklinikum Halle“ zweimal, „Notaufnahme-Zufahrt Frauen- und Kinderklinik Chemnitz“ zweimal. Bei den Kliniken selbst habe ich keine Dubletten mehr gefunden.

**M10 – Sprache (klein; Sprache −1,5)**
- „1 Einträge übersprungen“ (Import).
- „Meldungen von Gemeinden und Medien sind nicht dabei. Danach kannst du Claude fragen.“ – „Danach“ ohne Bezug.
- Amtstexte ungefiltert: „0.6 km hinter AK Chemnitz“ (Punkt statt Komma), „FBE“, „RiFa Görlitz“, „AW-Leitung i.A. SEDD“.
- „Zufahrten zum Gelände: im Westen über Many-Jost-Weg, im Nordwesten.“ – Satz bricht ab (Elblandklinikum Meißen).
- „API-Key“, „Key speichern“, „Domains“ in den Einstellungen sind Software-Wörter.
- Erststart: „Exportdatei aus Version 3 oder 2 einlesen“, obwohl dieselbe Stelle auch Sicherungen aus Version 4 annimmt.

**M11 – Baustellen-Check ohne Netz sagt nicht, dass das Netz fehlt (klein; Klarheit −0,5)**
- Nachstellen: Offline, Ziel Elblandklinikum Meißen, „Strecke prüfen“. Ergebnis: „Amtliche Hinweise, Prüfung unvollständig“, darunter nur eine Engstelle. Kein Wort, dass Autobahn-Meldungen nicht geladen werden konnten oder alt sind.
- Nebenbei: Bei Autobahn-Baustellen werden beide Fahrtrichtungen gelistet, auch die Gegenrichtung.

**M12 – Zwei Zeiten für dieselbe Tür (klein; Wahrheit −0,5)**
- Bedarf „Kind“, Dresden-Neustadt: Wegweiser „ca. 12 min, über Kopernikusstraße“, Zielansicht „ca. 13 min, 6,5 km, Kindernotaufnahme“. Navigiert wird in beiden Fällen zur Kindernotaufnahme (51.090991, 13.709670).

**M13 – Gesperrter Tresor: Start sagt nichts (klein; Klarheit −0,5)**
- Mit PIN und nach Neuladen fehlt die Zeile „Zur Wache“ auf dem Start ohne Hinweis. Dass der Tresor zu ist, steht nur unter „Eigene Orte“ und in den Einstellungen.

**M14 – „Trauma“ zeigt groß das nächste lokale Traumazentrum (klein; Klarheit −0,5)**
- Ab Radebeul: gelb „Nächstes Traumazentrum / Elblandklinikum Radebeul“, Stufe „Lokales Traumazentrum“ in kleiner Schrift. Das überregionale Zentrum steht zwei Zeilen tiefer. Bei „Herz“ löst die App das besser („Näher, aber 24 h nicht belegt“). Für einen Anfänger wäre ein ebenso deutlicher Satz bei Trauma hilfreich.

**M15 – Tastatur am Rechner (klein; Robustheit −0,5)**
- Enter im Suchfeld nimmt nur den Fokus weg, statt zum ersten Treffer zu springen. Tab-Reihenfolge, Dialog-Fokus und Escape sind in Ordnung.

Beobachtung ohne Abzug: Einstellungen zeigen nach dem Laden „44 MB von 44 MB · Speicher belegt: 3,9 MB“. Das widerspricht sich, kann aber am Testbrowser liegen.

## 4. Was gut ist
- Start bis Wegweiser in unter 1 s (bei vierfach gebremstem Prozessor 1,8 s). Ein Tipp auf Gelb übergibt das richtige Ziel.
- Über dem Hausnamen steht immer der Bedarf („Nächste Stroke Unit“). Schnelles Hin-und-her-Tippen brachte Taste und Wegweiser nie auseinander. Rücksprung auf Notaufnahme nach Navigation gesehen, nach 10 min im Hintergrund mit nachgestellter Uhr gesehen.
- Ehrliche Einschränkungen: „Zertifikat nicht belegt“, „Näher, aber 24 h nicht belegt“, „Zufahrt unbekannt“, „kein Haus in Reichweite … Frag die Leitstelle“, „Außerhalb des Gebiets“.
- Steckbrief mit Quelle je Angabe; alle sechs geprüften Quellen-Links erreichbar.
- Engstellen: Bei 3,60 m Fahrzeughöhe plant die App um („Umfahrung wegen Engstelle“, 28 statt 26 min nach Meißen).
- Koordinaten in drei Schreibweisen stimmen mit meiner eigenen Rechnung überein (33U 404982 5662311).
- Ohne Netz gingen Start, Bedarf, Zielansicht, Luftbild-Klinikplan, Straßensuche und Standort.
- Übernahme aus Version 3 mit und ohne PIN, falsche PIN, kaputte und fremde Datei, eingeschleustes HTML: alles sauber behandelt.
- Datenschutz im Netzwerkprotokoll bestätigt (siehe Abschnitt 7).
- WebKit-Prüfstand: 30 von 30 Schritten grün in 71 s (WebKitGTK 2.52.6, nicht iOS).

## 5. Nicht geprüft und warum
- Echte Claude-Prüfung mit gültigem API-Key: nur die Anfrage abgefangen und mit einer erfundenen Antwort beantwortet.
- Teilen-Menü: im Testbrowser nicht vorhanden; gesehen wurde der Ersatz „Link kopiert“.
- Anrufen: nur der Link (`tel:+49…`) geprüft, kein Anruf.
- Rücksprung des Bedarfs nach 10 min: nur mit vorgestellter Uhr und nachgestelltem Hintergrund-Signal (internes Mittel). Automatisches Sperren nach 30 min: nicht geprüft.
- Veröffentlichte Seite: nur `localhost:8765` geprüft.
- Klinikdaten: Stichprobe von 20 Häusern mit rund 45 Angaben, nicht alle 121 Steckbriefe. Traumastufen von Dresden-Neustadt und Diakonissenkrankenhaus sowie die Nummern von Görlitz und der Kreißsaal St. Joseph-Stift ließen sich nicht bestätigen (auch nicht widerlegen). Greiz nicht geprüft.
- Fahrzeiten: nur auf Plausibilität, nicht gegen einen Routendienst.
- Kontraste: angesehen, nicht gemessen. Fokusrahmen am gelben Wegweiser nicht geklärt.
- Aktualisierung auf eine neue Version, Import aus Version 2, Kneifen zum Zoomen.
- Interne Mittel beim Vorbereiten: Sprung per Adresse zu einzelnen Zielen, Art „Notaufnahme“ im Auswahlfeld per Skript gesetzt, Scrollen langer Listen per Skript nach echtem Hochziehen.

## 6. Liste für den Nutzer: nur am iPhone zu prüfen
1. Erster Tipp auf Gelb: Öffnet sich die Karten-App? Ohne Google Maps: Erscheint der Hinweis, oder meldet Safari „Adresse ungültig“? Danach in den Einstellungen auf Apple Karten stellen und noch einmal.
2. Zum Home-Bildschirm hinzufügen, Flugmodus an, App kalt starten.
3. Face ID oder Code beim Entsperren; PIN-Feld mit Zifferntastatur; Tastatur verdeckt weder PIN-Feld noch „Speichern“.
4. „Anrufen“ wählt die richtige Nummer.
5. Teilen-Menü und „Exportieren“ (Datei landet in „Dateien“), danach „Importieren“.
6. Liste mit dem Daumen hochziehen und herunterziehen, Bedarfstasten seitlich wischen, Karte schieben und kneifen, Karte gedrückt halten für einen neuen Ort.
7. Lesbarkeit nachts bei geringer Helligkeit, hell und dunkel; Gelb und Rot in der Sonne.
8. Querformat in der Halterung (siehe M3).
9. App 10 min im Hintergrund lassen: Steht der Bedarf wieder auf Notaufnahme? Nach 30 min: Ist der Tresor zu?
10. „In Claude fragen“ öffnet die Claude-App mit dem Text.
11. Standort ablehnen und später in den iOS-Einstellungen wieder erlauben.

## 7. Geprüfte Klinik-Angaben

| Haus | Angabe in der App | Quelle | Ergebnis |
|---|---|---|---|
| Städt. Klinikum Dresden-Friedrichstadt | Stroke Unit, überregional | klinikum-dresden.de, Flyer Stroke Unit 2025 | stimmt |
| dito | Thrombektomie | klinikum-dresden.de, Standardablauf Schlaganfallbehandlung | stimmt |
| dito | Psychiatrie | TU Dresden Partnerseite; Stadt Dresden, Zuständigkeiten Akutkliniken | stimmt |
| dito | Notaufnahme 0351 480-1552 | Notfallkarte der Stadt Dresden 08/2023 | stimmt |
| Klinikum Flemmingstraße, Chemnitz | Stroke Unit am Standort, Thrombektomie, „Zertifikat nicht belegt“ | Wegweiser Klinikum Chemnitz 10/2024; Workshop Neurothrombektomie | stimmt, vorsichtig formuliert |
| dito | Notaufnahme 0371 333-35500 | klinikumchemnitz.de, Notfallnummern | stimmt |
| dito | Perinatalzentrum Level 1 | perinatalzentren.org | stimmt |
| Krankenhaus Küchwald, Chemnitz | keine allgemeine Notaufnahme; Herzkatheter rund um die Uhr, Chest Pain Unit | klinikumchemnitz.de, Notfallnummern und Nothilfe-Broschüre | stimmt |
| Städt. Klinikum Dresden-Neustadt | Perinatalzentrum Level 2 | perinatalzentren.org | stimmt |
| dito | Kindernotaufnahme 0351 856-2580; Notaufnahme 856-2380; Basisnotfallversorgung | Notfallkarte Dresden; Flyer Notfallzentrum; Pressemitteilung 02/2024 | stimmt |
| dito | Regionales Traumazentrum | Jahresbericht TraumaNetzwerk Ostsachsen 2022 nennt nur die Partnerschaft | nicht bestätigt |
| Klinikum St. Georg, Leipzig | Perinatalzentrum Level 2 | perinatalzentren.org; Einladung Kolloquium 2026 | stimmt |
| Helios Vogtland-Klinikum Plauen | Perinataler Schwerpunkt | perinatalzentren.org | stimmt |
| dito | Notaufnahme 03741 49-13822 | helios-gesundheit.de | stimmt |
| Universitätsklinikum Dresden | Kindernotaufnahme 0351 458-2267, Kreißsaal 458-2365, Level 1 | uniklinikum-dresden.de; perinatalzentren.org | stimmt |
| dito | Notaufnahme 0351 458-7050 | uniklinikum-dresden.de/de/notaufnahme | stimmt für die chirurgische Notaufnahme (Haus 32); die internistische (458-2221) fehlt |
| Universitätsklinikum Leipzig | Perinatalzentrum Level 1 | perinatalzentren.org | stimmt; Telefonnummern laut eigener Notiz der App ungeprüft (M5) |
| Herzzentrum Dresden | keine allgemeine Notaufnahme; Brustschmerzzentrum 0351 450-1414 | sana.de/herzzentrum-dresden/notfall | stimmt |
| Erzgebirgsklinikum Annaberg | Herzkatheter rund um die Uhr seit 01.11.2026; Stroke Unit ohne Zertifikat | erzgebirgsklinikum.de | stimmt |
| Elblandklinikum Radebeul | Lokales Traumazentrum; Notaufnahme 0351 833-3390 | elblandkliniken.de | stimmt |
| Städt. Klinikum Görlitz | Regionales Traumazentrum; Perinataler Schwerpunkt | klinikum-goerlitz.de; perinatalzentren.org | stimmt; Telefonnummern nicht bestätigt |
| St. Joseph-Stift Dresden | Notaufnahme 0351 4440-2329 | Notfallkarte Dresden | stimmt |
| dito | „kein Perinatalzentrum“ | perinatalzentren.org: Perinataler Schwerpunkt | **falsch (M4)** |
| Diakonissenkrankenhaus Dresden | Perinataler Schwerpunkt | perinatalzentren.org | stimmt |
| HBK Zwickau, Helios Aue | Perinatalzentrum Level 2 | perinatalzentren.org | stimmt |
| Rabenstein, Borna, Mittweida, Zittau, Bautzen, Hoyerswerda, Rodewisch, St. Elisabeth Leipzig | Perinataler Schwerpunkt | perinatalzentren.org | stimmt |

Fahrzeiten und Orte (Plausibilität, ohne Sondersignal): Radebeul–Uniklinikum Dresden 13 km / 26 min; Radebeul–Meißen 16 km / 26 min; Radebeul–Chemnitz 76 km / 59 min; Leipzig Thomaskirchhof–Uniklinikum 6 min; Chemnitz Zentrum–Flemmingstraße 10 min; Görlitz–Bautzen 48 km / 40 min; Görlitz–Dresden 111 km / 1:18 h; Plauen–Hof 32 km / 33 min; Annaberg–Aue 28 km / 31 min. Alles im erwartbaren Rahmen, Annaberg–Aue eher knapp. Ortsangaben („Am Gottesacker, Radebeul-Niederlößnitz“, „Thomaskirchhof, Leipzig-Zentrum“, „Struvestraße, Görlitz“) passen zu den gesetzten Koordinaten.

Datenschutz im Netzwerkprotokoll (Datei `net-p6.json`): Position 51.104437 / 13.642816, eigener Ort „Patient Schmidt privat“ mit Notiz, Suchtext, Bedarf „Herz“. Nach außen gingen nur: Autobahn GmbH (je Autobahn eine allgemeine Abfrage, ohne Ort), api.anthropic.com mit „Bereich Radebeul-Kötzschenbroda (ca. 51.10, 13.64, ±1 km)“ und beim privaten Ziel ebenfalls nur der gerundete Bereich, die Karten-App mit dem Ziel auf Tipp, „In Claude fragen“ mit demselben gerundeten Text auf Tipp. Kein Name, keine Notiz, kein Suchtext, kein Bedarf, keine genaue Position. Ohne API-Key ging nichts an Anthropic.

Belege: Bildschirmfotos unter `/tmp/claude-0/s/720919250798/scratchpad/v4/abnahme/shots/`, WebKit-Lauf unter `/tmp/claude-0/s/720919250798/scratchpad/v4/abnahme/webkit-run.log`.
