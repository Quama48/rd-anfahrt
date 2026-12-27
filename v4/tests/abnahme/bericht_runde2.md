# Abnahme RD Anfahrt 4 – Runde 2, letzte Bewertung (27.12.2026)

## 1. Urteil
- **Punkte: 89,75 von 91 geprüften, hochgerechnet 99 von 100** (Runde 0: 79, Runde 1: 96). Unsicherheit etwa ±2 Punkte.
- **Veröffentlichen: ja.**
- **Grund:** N1 bis N4 sind behoben und nachgestellt. Die Warnung „Sperrung direkt am Ziel“ erschien bei 23 Kliniken und 9 Rettungswachen ab sechs Orten kein einziges Mal fälschlich. Offen sind drei Kleinigkeiten (N5, N6, P1), keine davon führt zu einem falschen Haus.

Geprüfter Stand: `781ee54` („Korrekturrunde 2 …“) auf `v4-arbeit`. Während der Prüfung kam nur `a68ae55` dazu (Readme). Im Repo habe ich nichts geändert.

## 2. N1 bis N6 → Stand

| Mangel | Stand | Was ich gesehen habe |
|---|---|---|
| N1 Ziel mitten in einem gesperrten Abschnitt ohne Hinweis | behoben | Punkt „51.11696, 13.65182“: rot „Sperrung direkt am Ziel: Jägerhofstraße, Radebeul – Die Zufahrt kann betroffen sein, vor Ort klären. · Stützwandinstandsetzung · 14.09.2026 bis 30.06.2027“. Als eigener Ort gespeichert: dieselbe Meldung in der Zielansicht. Punkt „51.09661, 13.65700“ (Kötzschenbrodaer Straße): ebenso. Winzerstraße weiter rot „Gesperrt: …“. |
| N2 Umfahrungs-Hinweis ohne Warnung zur Karten-App | behoben | „… ca. 4 min länger. Google Maps kann anders fahren: Vergleiche mit der Route hier auf der Karte.“ in Zielansicht und Punktansicht; nach Umstellen in den Einstellungen „Apple Karten kann anders fahren …“. |
| N3 Bedarfsliste der Suche rechnet zur allgemeinen Notaufnahme | behoben | „Kinderklinik“ suchen: Dresden-Neustadt 6,5 km / 13 min, gleich wie Wegweiser und Zielansicht. |
| N4 Sprachreste | fast behoben | „Letzte Prüfung, Ziel Städtisches Klinikum Dresden-Friedrichstadt:“; Überschriften „Stroke Unit: Häuser nach Fahrzeit“, „Kinderklinik: …“, „Kreißsaal: …“, „Herzkatheter: …“. Der Fehlertext nennt jetzt „bei Anthropic (console.anthropic.com)“. Im Verbrauchstext der Einstellungen steht noch „maßgeblich ist die Anthropic Console“; beides habe ich nur im Quelltext gelesen, nicht in der App ausgelöst. |
| N5 Uniklinikum Leipzig ohne Nummer der Notaufnahme | unverändert | Weiter nur „Zentrale anrufen“. Offener Punkt für den Nutzer. |
| N6 Erster Aufruf eines Ziels über die Adresszeile | nicht behoben | Neues Profil, Sicherung einlesen, loslegen, `#/detail?id=w23035602`: nach 1, 4 und 9 Sekunden weiter „Ziel nicht gefunden“; der zweite Aufruf geht. Es passiert auch ohne Sicherung: neues Profil, loslegen, erste Adresse `#/detail?id=w478312798` → „Ziel nicht gefunden“. Über Tippen in der App nicht auslösbar. |

## 3. Frischer Blick

**Fälschliche „Sperrung direkt am Ziel“?** Nein, in keinem geprüften Fall.
- Ab Radebeul: Dresden-Neustadt, Friedrichstadt, Uniklinikum, Herzzentrum, Diakonissenkrankenhaus, St. Joseph-Stift, Meißen, Pirna, Riesa, Rettungswache Radebeul.
- Ab Leipzig: Uniklinikum (auch Kindernotaufnahme über Liebigstraße), St. Georg, Diakonissenkrankenhaus, Park-Klinikum, Rettungswachen Universitätsklinikum und Mitte.
- Ab Chemnitz: Flemmingstraße, Küchwald, HBK Zwickau, Aue, DRK Rettungswache Zwickau.
- Ab Görlitz: Klinikum Görlitz, Bautzen, Zittau, zwei Rettungswachen. Ab Plauen: Vogtland-Klinikum, zwei Rettungswachen. Ab Annaberg: Erzgebirgsklinikum, Freiberg, Rettungswache Annaberg-Buchholz 2.
- Rot kam genau einmal und zu Recht: DRK Rettungswache Zwickau, „Gesperrt: Leipziger Straße, Zwickau“ (die Wache liegt 43 m neben der Sperrung, die Route muss hindurch).
- Gegenrechnung in den Daten: Keine Klinik liegt näher als 60 m an einer aktiven Vollsperrung.

**P1 – Rot und ruhiger Hinweis nennen dieselbe Sperrung (klein; Klarheit −0,25)**
- Nachstellen: „51.09655, 13.65790“ suchen (Ostende der Sperrung Kötzschenbrodaer Straße, von Radebeul aus die abgewandte Seite), „Punkt ansehen“: rot „Sperrung direkt am Ziel: Kötzschenbrodaer Straße, Radebeul“ und darunter grau „Umfährt die Sperrung Kötzschenbrodaer Straße … ca. 4 min länger“. Als eigener Ort gespeichert zeigt die Zielansicht dasselbe.
- Beide Sätze stimmen (die Route fährt außen herum, das Ziel liegt am Rand der Sperrung), zusammen lesen sie sich aber doppelt. 40 m weiter östlich steht nur noch der graue Hinweis; mitten in der Sperrung nur der rote.
- Erwartung: ein Hinweis, zum Beispiel „Sperrung direkt am Ziel, Anfahrt von Osten, ca. 4 min länger“.

Sonst ohne Befund: Wegweiser, Liste und Zielansicht für Friedrichstadt weiter 11 km / 21 min; WebKit-Prüfstand 30 von 30 grün in 75 s.

## 4. Punkte

| Kategorie | erreichbar | geprüft | vergeben | Abzüge |
|---|---|---|---|---|
| Funktion | 30 | 28 | 27,5 | N5 −0,5 |
| Klarheit und Bedienung | 25 | 23 | 22,75 | P1 −0,25 |
| Wahrheit der Aussagen | 20 | 17 | 17 | – |
| Sprache | 10 | 10 | 9,75 | N4-Rest −0,25 |
| Robustheit | 15 | 13 | 12,75 | N6 −0,25 |
| **Summe** | **100** | **91** | **89,75** | hochgerechnet 89,75 / 91 = **99** |

Die 9 nicht geprüften Punkte sind dieselben wie zuvor: echtes iPhone, echte Karten-App und Telefon, Klinikdaten außerhalb der Stichprobe, Fahrzeiten gegen echte Fahrten. Die hochgerechnete Zahl gilt nur unter der Annahme, dass diese Teile so gut sind wie die geprüften.

## 5. Offen für den Nutzer
- Uniklinikum Leipzig: Nummer der Notaufnahme am Haus bestätigen und nachtragen.
- Die iPhone-Liste aus Runde 1 (Abschnitt 8) gilt unverändert. Punkt 12 dort passt jetzt zum neuen Nachsatz: einmal vergleichen, ob die Karten-App denselben Umweg fährt wie die Karte in der App.

Belege: `/tmp/claude-0/s/720919250798/scratchpad/v4/abnahme/shots2/`, `/tmp/claude-0/s/720919250798/scratchpad/v4/abnahme/webkit-run2.log`.
