# Klinik-Steckbriefe: Widersprüche und Hinweise

Erzeugt von `tools/profile.py` am 26.12.2026 aus `a.json`. Nicht von Hand ändern: Entscheidungen gehören nach `entscheid.json` (gleiches Format wie a/b, gewinnt immer).

98 Häuser mit Steckbrief, 14 Quellen, 3 Dubletten zusammengelegt, 9 Einträge gestrichen, 7 neue Häuser.

## Abdeckung je Bedarf

- Notaufnahme: 53
- Schlaganfall: 22
- Thrombektomie: 0
- Herz (Katheter 24 h): 0
- Herz (Katheter, 24 h nicht belegt): 21
- Trauma: 0
- Kind: 24
- Geburt: 30
- Psychiatrie: 24
- Neurochirurgie: 8
- Verbrennung: 1

## Widersprüche zwischen den Recherchen (0)

Bis zur Entscheidung gilt der vorsichtige Wert in der letzten Spalte (bei der Notaufnahme bleibt damit der bisherige Stand aus `er.json`).

Keine.

## Notaufnahme: Änderungen gegenüber dem bisherigen Stand (5)

- Robert-Koch-Klinikum, Leipzig (`w1125403263`): bisher unbekannt, jetzt nein
- Krankenhaus Küchwald, Chemnitz (`w164779980`): bisher unbekannt, jetzt nein
- Klinikum Oberlausitzer Bergland, Ebersbach-Neugersdorf (`w189403676`): bisher ja, jetzt nein
- DRK Krankenhaus Chemnitz-Rabenstein, Chemnitz (`w32611814`): bisher nein, jetzt ja
- Waldkrankenhaus Bad Düben, Bad Düben (`w901111331`): bisher unbekannt, jetzt nein

## Notaufnahme in Sachsen weiter ungeklärt (0)

Keine.

## Dubletten (3)

- zusammengelegt (885 m, a): `w105573449` (Klinik für Hautkrankheiten und Allergologie in Plauen) → a: `w199053738` (Helios Vogtland-Klinikum Plauen; Hautklinik ist Teil des Helios Vogtland-Klinikums Plauen (Plan-Nr. 104, Leistungsgruppe Haut dort), Kartenobjekt 0,9 km entfernt.)
- zusammengelegt (1125 m, a): `w402966423` (Universitätsklinikum Leipzig) → a: `w402967441` (Universitätsklinikum Leipzig; Beide Universitätsklinikum Leipzig; der Plan führt einen Standort. Das zweite Kartenobjekt liegt 1,1 km entfernt (Psychiatrie, Humangenetik, Palliativmedizin), hat laut OSM keine Notaufnahme.)
- zusammengelegt (264 m, a): `w97413348` (Frauen- und Kinderklinik) → a: `w23035602` (Klinikum Flemmingstraße; Derselbe Campus Flemmingstraße 2/4 (0,26 km), derselbe Planstandort. Geburtensaal Flemmingstraße 4, Haus C, steht in der Anmerkung. Küchwald (w164779980) NICHT zusammenlegen: dort liegt die Kardiologie.) Beide haben einen Klinikplan; es gilt der des behaltenen Eintrags.

## Aus der Zielliste genommen (kein Krankenhaus) (9)

- `n11740220453` (Krankenhaus Meißen, Meißen) – a: namenloser Kartenpunkt Ossietzkystraße 15 in Meißen; was dort ist, ließ sich nicht klären – Vorschlag: aus der Klinikliste nehmen.
- `n1197225482` (Helios Gesundheitszentrum Dippoldiswalde, Dippoldiswalde) – a: Dippoldiswalde: nur noch ambulantes Gesundheitszentrum – Vorschlag: aus der Klinikliste nehmen.
- `n3221701651` (Deutsches Rotes Kreuz Hainichen, Hainichen) – a: DRK-Punkt in Hainichen, kein Krankenhaus im Plan – Vorschlag: aus der Klinikliste nehmen.
- `n390962250` (Poliklinik Bergstadt Schneeberg, Schneeberg) – a: MVZ, kein Krankenhaus – Vorschlag: aus der Klinikliste nehmen.
- `w1092857813` (Ärztehaus Riesa - Am Kutzschenstein, Riesa) – a: Ärztehaus (OSM healthcare=centre) – Vorschlag: aus der Klinikliste nehmen.
- `w224483704` (Tagesklinik für Psychiatrie und Psychotherapie, Riesa) – a: Tagesklinik Psychiatrie Riesa (gehört zu Hubertusburg) – Vorschlag: aus der Klinikliste nehmen.
- `w224483705` (Tagesklinik für Kinder- und Jugendpsychiatrie, Riesa) – a: Tagesklinik Kinder- und Jugendpsychiatrie Riesa (gehört zu Hubertusburg) – Vorschlag: aus der Klinikliste nehmen.
- `w653704690` (Tagesklinik für Kinder- und Jugendpsychiatrie und -psychotherapie, Plauen) – a: Tagesklinik Kinder- und Jugendpsychiatrie Plauen (gehört zu SKH Rodewisch) – Vorschlag: aus der Klinikliste nehmen.
- `w903569329` (Klinik Adorf, Adorf/Vogtland) – a: Adorf: nur noch ambulantes Gesundheitszentrum – Vorschlag: aus der Klinikliste nehmen.

## Neue Häuser (fehlten in der Zielliste) (7)

- `k5085012955` Klinikum Chemnitz, Dresdner Straße (Psychiatrie), Chemnitz · Dresdner Straße 178, 09131 Chemnitz · Sachsen
- `k5097013462` Klinik am Tharandter Wald, Halsbrücke · Herzogswalder Straße 1, 09633 Halsbrücke · Sachsen
- `k5105813778` Herzzentrum Dresden, Dresden · Fetscherstraße 76, 01307 Dresden · Sachsen
- `k5128713539` ELBLAND Rehabilitations- und Präventionsklinik Großenhain, Großenhain · Am Bobersberg 4, 01558 Großenhain · Sachsen
- `k5095413754` Kinder- und Jugendklinik KLINIK BAVARIA Kreischa/Zscheckwitz, Kreischa · Zscheckwitz 1-3, 01731 Kreischa · Sachsen
- `k5122012330` Sana Klinikum Zwenkau, Zwenkau · Pestalozzistraße 9, 04442 Zwenkau · Sachsen
- `k5134912647` Michels Neurologisches Rehabilitationszentrum Leipzig, Bennewitz · Muldentalweg 1, 04828 Bennewitz · Sachsen

## Entschieden über entscheid.json (0)

Keine.

## Verworfen oder nicht verwertbar (0)

Keine.

## Hinweise (0)

Keine.

## Nur von einer Recherche belegt (übernommen) (0)

Keine.

## Offen laut Recherche a (8)

- Chemnitz: Kardiologie samt Herzkatheter steht jetzt bei Küchwald (w164779980), nicht bei Flemmingstraße. Ob ein Herznotfall mit dem Rettungsdienst direkt dorthin oder zur Zentralen Notaufnahme soll, sagt die Seite nicht ausdrücklich (Notfall-Cardio-Hotline 0172 3772436). Falls Datei b die Chest Pain Unit bei w23035602 führt: auf Küchwald umhängen.
- Zwickau, Werdauer Straße (w41399504): Der Plan führt dort Neurologie und Stroke Unit, der Träger nennt beides in der Karl-Keil-Straße und dort die einzige Notaufnahme. Deshalb bei Werdauer Straße weggelassen.
- Bad Düben (w901111331): er=false, weil keine Notfallstufe und Fachklinik für Orthopädie; das Haus selbst nennt eine Notaufnahme rund um die Uhr (PDF zuletzt geändert 10.11.2022).
- St. Carolus Görlitz (w1287359050): er=false nach Plan; die geprüften Seiten des Hauses erwähnen keine Notaufnahme, bestätigen die Schließung aber auch nicht.
- Schwerbrandverletzte: Uniklinika Dresden und Leipzig nur Kinder und Jugendliche (Plan 2026 Teil I, Abschnitt 6.3, PDF-Seite 38). Das Schema kennt nur „auch Kinder“, deshalb dort kein caps.brand, sondern Anmerkung.
- Traumazentren: Der Plan nennt keine DGU-Stufe, deshalb kein caps.trauma; Stufen kommen aus Datei b.
- Herz: Der Plan belegt interventionelle Kardiologie, aber keine 24-Stunden-Bereitschaft; überall lvl „pci“.
- Meißen, Ossietzkystraße 15 (n11740220453): Einrichtung nicht identifiziert.
