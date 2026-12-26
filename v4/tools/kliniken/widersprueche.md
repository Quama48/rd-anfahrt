# Klinik-Steckbriefe: Widersprüche und Hinweise

Erzeugt von `tools/profile.py` am 26.12.2026 aus `a.json`, `b.json` und `entscheid.json`. Nicht von Hand ändern: Entscheidungen gehören nach `entscheid.json` (gleiches Format wie a/b, gewinnt immer).

121 Häuser mit Steckbrief, 189 Quellen, 3 Dubletten zusammengelegt, 9 Einträge gestrichen, 7 neue Häuser.

## Abdeckung je Bedarf

- Notaufnahme: 53
- Schlaganfall (Stroke Unit): 30
- Schlaganfall (nur Telemedizin, zählt nicht): 18
- Thrombektomie: 12
- Herz (Katheter 24 h): 32
- Herz (Katheter, 24 h nicht belegt): 5
- Trauma: 45
- Kind: 24
- Geburt: 41
- Psychiatrie: 24
- Neurochirurgie: 8
- Verbrennung: 5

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

## Entschieden über entscheid.json (63)

- DRK Krankenhaus Chemnitz-Rabenstein, Chemnitz (`w32611814`): anm ersetzt
- Diakomed, Hartmannsdorf (`n146511946`): anm ersetzt
- Elblandklinikum Meißen, Meißen (`w776357436`): anm ersetzt
- Erzgebirgsklinikum Annaberg, Annaberg-Buchholz (`w133196882`): anm ersetzt
- Evangelisches Diakonissenkrankenhaus Leipzig, Leipzig (`w400738359`): anm ersetzt
- HELIOS Klinik Leisnig, Leisnig (`w265966761`): anm ersetzt
- Helios Klinikum Aue, Aue-Bad Schlema (`w44687805`): anm ersetzt
- Helios Vogtland-Klinikum Plauen, Plauen (`w199053738`): anm ersetzt
- Herzzentrum Leipzig, Leipzig (`w573225357`): anm ersetzt
- Klinik Eilenburg, Eilenburg (`w397312810`): anm ersetzt
- Klinikum Döbeln, Döbeln (`w324754549`): anm ersetzt
- Klinikum Flemmingstraße, Chemnitz (`w23035602`): anm ersetzt
- Klinikum Oberlausitzer Bergland, Ebersbach-Neugersdorf (`w189403676`): tel ersetzt
- Klinikum Oberlausitzer Bergland, Ebersbach-Neugersdorf (`w189403676`): anm ersetzt
- Klinikum Oberlausitzer Bergland, Zittau (`w74130654`): anm ersetzt
- Klinikum Weißer Hirsch, Dresden (`w209237561`): anm ersetzt
- Krankenhaus Bischofswerda, Bischofswerda (`w37030783`): anm ersetzt
- Krankenhaus Küchwald, Chemnitz (`w164779980`): anm ersetzt
- Krankenhaus St. Joseph-Stift, Dresden (`w232633239`): anm ersetzt
- Kreiskrankenhaus Delitzsch, Delitzsch (`w43137382`): anm ersetzt
- Kreiskrankenhaus Torgau „J. Kentmann“, Torgau (`w18117043`): anm ersetzt
- Kreiskrankenhaus Zschopau, Zschopau (`w42807680`): anm ersetzt
- Oberlausitz-Kliniken, Bautzen (`w162129467`): anm ersetzt
- Pleißental-Klinik, Werdau (`w627275751`): anm ersetzt
- St. Johannes Krankenhaus, Kamenz (`w290598921`): anm ersetzt
- Städtisches Klinikum St. Georg, Leipzig (`r5333051`): anm ersetzt
- Universitätsklinikum Carl Gustav Carus, Dresden (`r6205279`): tel ersetzt
- Universitätsklinikum Carl Gustav Carus, Dresden (`r6205279`): anm ersetzt
- Universitätsklinikum Leipzig, Leipzig (`w402967441`): tel ersetzt
- Universitätsklinikum Leipzig, Leipzig (`w402967441`): anm ersetzt
- Waldkrankenhaus Bad Düben, Bad Düben (`w901111331`): anm ersetzt
- Sana Kliniken Niederlausitz,  (`w26480964`): anm ersetzt
- Medizinische Universität Lausitz – Carl Thiem, Cottbus (`w131823815`): anm ersetzt
- BG Klinikum Bergmannstrost Halle (Saale), Halle (Saale) (`w24733974`): anm ersetzt
- Universitätsklinikum Halle (Saale), Halle (Saale) (`w26383640`): anm ersetzt
- Christliches Klinikum Halle (Saale) - Standort Dölau, Halle (Saale) (`w184130233`): anm ersetzt
- Städtisches Klinikum Dessau - Standort Auenweg, Dessau-Roßlau (`w686464216`): anm ersetzt
- Ev. Krankenhaus Paul Gerhardt Stift, Wittenberg (`w143475661`): anm ersetzt
- SRH Klinikum Zeitz, Zeitz (`w87442055`): anm ersetzt
- Diakomed, Hartmannsdorf (`n146511946`): stroke = `telesu` (Recherche: b: tele)
- Diakonissenkrankenhaus, Dresden (`r5378217`): geburt = `schwerpunkt` (Recherche: a: klinik, b: schwerpunkt)
- St. Elisabeth-Krankenhaus, Leipzig (`w1199902953`): geburt = `schwerpunkt` (Recherche: a: klinik, b: schwerpunkt)
- Sana Klinikum Borna, Borna (`w124086076`): geburt = `schwerpunkt` (Recherche: a: pnz2, b: schwerpunkt)
- Erzgebirgsklinikum Annaberg, Annaberg-Buchholz (`w133196882`): herz = `pci24` (Recherche: a: pci, b: pci)
- Erzgebirgsklinikum Annaberg, Annaberg-Buchholz (`w133196882`): geburt = `klinik` (Recherche: a: schwerpunkt, b: klinik)
- Klinikum Pirna, Pirna (`w1353805061`): trauma = `ltz` (Recherche: nichts)
- Ev. Krankenhaus Paul Gerhardt Stift, Wittenberg (`w143475661`): herz = `pci` (Recherche: b: pci24)
- Ev. Krankenhaus Paul Gerhardt Stift, Wittenberg (`w143475661`): trauma = `entfernt` (Recherche: b: ltz)
- Oberlausitz-Kliniken, Bautzen (`w162129467`): stroke = `tele` (Recherche: a: ja, b: tele)
- Kreiskrankenhaus Torgau „J. Kentmann“, Torgau (`w18117043`): trauma = `ltz` (Recherche: b: rtz)
- Christliches Klinikum Halle (Saale) - Standort Dölau, Halle (Saale) (`w184130233`): stroke = `ueberregional` (Recherche: b: ueberregional)
- Klinikum Oberlausitzer Bergland, Ebersbach-Neugersdorf (`w189403676`): stroke = `entfernt` (Recherche: b: tele)
- Klinikum Altenburger Land, Altenburg (`w206817866`): stroke = `ueberregional +tx` (Recherche: b: ueberregional)
- Krankenhaus St. Joseph-Stift, Dresden (`w232633239`): geburt = `schwerpunkt` (Recherche: a: klinik, b: schwerpunkt)
- Rudolf Virchow Klinikum Glauchau, Glauchau (`w233304989`): geburt = `klinik` (Recherche: a: schwerpunkt, b: klinik)
- Sana Kliniken Niederlausitz,  (`w26480964`): herz = `pci24 +cpu` (Recherche: b: pci)
- Klinikum Döbeln, Döbeln (`w324754549`): herz = `pci` (Recherche: a: pci, b: pci24)
- Krankenhaus Bischofswerda, Bischofswerda (`w37030783`): trauma = `entfernt` (Recherche: b: ltz)
- Pleißental-Klinik, Werdau (`w627275751`): geburt = `schwerpunkt` (Recherche: a: klinik, b: schwerpunkt)
- SRH Wald-Klinikum Gera, Gera (`w706095879`): stroke = `ueberregional +tx` (Recherche: b: ueberregional)
- SRH Wald-Klinikum Gera, Gera (`w706095879`): herz = `pci24` (Recherche: nichts)
- Klinikum Oberlausitzer Bergland, Zittau (`w74130654`): herz = `pci` (Recherche: a: pci, b: pci24)
- SRH Klinikum Zeitz, Zeitz (`w87442055`): trauma = `entfernt` (Recherche: b: ltz)

## Verworfen oder nicht verwertbar (0)

Keine.

## Anmerkungen prüfen (über entscheid.json kürzen oder streichen) (0)

Keine.

## Hinweise (0)

Keine.

## Nur von einer Recherche belegt (übernommen; a = Krankenhausplan und b = Fachregister ergänzen sich) (82)

- Klinikum Chemnitz, Dresdner Straße (Psychiatrie), Chemnitz (`k5085012955`): psych = ja nur a
- Herzzentrum Dresden, Dresden (`k5105813778`): herz = pci24 nur b (sonst „pci“); herz.cpu nur b
- Diakomed, Hartmannsdorf (`n146511946`): trauma = ltz nur b
- Klinikum Fichtelgebirge (Haus Marktredwitz), Marktredwitz (`n1606659673`): herz = pci24 nur b
- Diakonie Kliniken Zschadraß, Colditz (`n4774412743`): psych = ja nur a
- Sächsisches Krankenhaus Altscherbitz, Schkeuditz (`r12256066`): stroke = regional nur b (sonst „ja“); psych = ja nur a
- Lausitzer Seenland Klinikum, Hoyerswerda (`r2405092`): stroke = regional nur b (sonst „ja“); herz = pci24 nur b (sonst „pci“); kind = klinik nur a
- Städtisches Klinikum St. Georg, Leipzig (`r5333051`): stroke = ueberregional nur b (sonst „ja“); stroke.tx nur b; herz = pci24 nur b (sonst „pci“); herz.cpu nur b; trauma = uetz nur b; kind.zna nur b; neurochir = ja nur a
- Diakonissenkrankenhaus, Dresden (`r5378217`): trauma = ltz nur b
- Universitätsklinikum Carl Gustav Carus, Dresden (`r6205279`): stroke = ueberregional nur b (sonst „ja“); stroke.tx nur b; trauma = uetz nur b; kind.zna nur b; kind.its nur b; psych = ja nur a; neurochir = ja nur a; brand = kinder nur b
- Asklepios-ASB Klinik Radeberg, Radeberg (`r7128679`): stroke = tele nur b
- Sächsisches Krankenhaus für Psychiatrie und Neurologie Rodewisch, Rodewisch (`r8145155`): stroke = ja nur a; psych = ja nur a
- Asklepios Klinik Sebnitz, Sebnitz (`w1147445163`): stroke = tele nur b
- Kliniken Erlabrunn, Breitenbrunn/Erzgeb. (`w1149816910`): trauma = ltz nur b
- St. Elisabeth-Krankenhaus, Leipzig (`w1199902953`): trauma = ltz nur b
- Städtisches Klinikum Görlitz, Görlitz (`w120408509`): stroke = regional nur b (sonst „ja“); herz = pci24 nur b (sonst „pci“); trauma = rtz nur b; kind = klinik nur a; psych = ja nur a; neurochir = ja nur a
- Sana Klinikum Borna, Borna (`w124086076`): stroke = ueberregional nur b (sonst „ja“); stroke.tx nur b; herz = pci24 nur b (sonst „pci“); herz.cpu nur b; trauma = rtz nur b; kind.zna nur b
- Klinik Köthen, Köthen (`w129102425`): herz = pci24 nur b
- Medizinische Universität Lausitz – Carl Thiem, Cottbus (`w131823815`): stroke = ueberregional nur b; herz = pci24 nur b; trauma = uetz nur b; geburt = pnz1 nur b
- Erzgebirgsklinikum Annaberg, Annaberg-Buchholz (`w133196882`): stroke = ja nur a; trauma = ltz nur b; kind.zna nur b; psych = ja nur a
- Klinikum Pirna, Pirna (`w1353805061`): stroke = tele nur b; herz = pci24 nur b (sonst „pci“); kind.zna nur b; psych = ja nur a
- Fachkrankenhaus Bethanien Hochweitzschen – Zentrum für Psychosoziale Medizin, Großweitzschen (`w1382275066`): psych = ja nur a
- Ev. Krankenhaus Paul Gerhardt Stift, Wittenberg (`w143475661`): geburt = schwerpunkt nur b
- Fachkrankenhaus Hubertusburg, Wermsdorf (`w151344935`): stroke = regional nur b (sonst „ja“); psych = ja nur a
- Kreiskrankenhaus Weißwasser, Weißwasser/O.L. (`w1550424508`): stroke = tele nur b
- Oberlausitz-Kliniken, Bautzen (`w162129467`): herz = pci24 nur b (sonst „pci“); trauma = rtz nur b; kind.zna nur b
- Heinrich-Braun-Klinikum, Standort Karl-Keil-Straße, Zwickau (`w162613711`): stroke = ueberregional nur b (sonst „ja“); stroke.tx nur b; herz = pci24 nur b (sonst „pci“); herz.cpu nur b; trauma = uetz nur b; psych = ja nur a; neurochir = ja nur a
- Krankenhaus Küchwald, Chemnitz (`w164779980`): herz = pci24 nur b (sonst „pci“)
- Kreiskrankenhaus Torgau „J. Kentmann“, Torgau (`w18117043`): stroke = tele nur b; kind.zna nur b
- Christliches Klinikum Halle (Saale) - Standort Dölau, Halle (Saale) (`w184130233`): herz = pci24 nur b
- St.-Marien-Krankenhaus Dresden, Dresden (`w19090800`): stroke = ja nur a; psych = ja nur a
- Klinik Weißenfels, Weißenfels (`w194815022`): herz = pci24 nur b
- Krankenhaus Lauchhammer, Lauchhammer (`w194999002`): geburt = schwerpunkt nur b
- Landkreis Mittweida Krankenhaus, Mittweida (`w196967433`): trauma = ltz nur b; kind.zna nur b
- Helios Vogtland-Klinikum Plauen, Plauen (`w199053738`): stroke = regional nur b (sonst „ja“); herz = pci24 nur b (sonst „pci“); herz.cpu nur b; trauma = rtz nur b; kind = klinik nur a; psych = ja nur a; neurochir = ja nur a
- Zeisigwaldkliniken Bethanien Chemnitz, Chemnitz (`w205402586`): trauma = ltz nur b
- Klinikum Altenburger Land, Altenburg (`w206817866`): trauma = rtz nur b; geburt = schwerpunkt nur b
- Klinikum Weißer Hirsch, Dresden (`w209237561`): psych = ja nur a
- Klinikum Flemmingstraße, Chemnitz (`w23035602`): stroke.tx nur b; trauma = uetz nur b; kind.zna nur b; neurochir = ja nur a
- Krankenhaus St. Joseph-Stift, Dresden (`w232633239`): stroke = tele nur b
- Rudolf Virchow Klinikum Glauchau, Glauchau (`w233304989`): stroke = ja nur a; trauma = ltz nur b; kind = klinik nur a; psych = ja nur a
- Städtisches Klinikum Dresden-Friedrichstadt, Dresden (`w23411134`): stroke = ueberregional nur b (sonst „ja“); stroke.tx nur b; herz = pci24 nur b (sonst „pci“); herz.cpu nur b; trauma = uetz nur b; psych = ja nur a; neurochir = ja nur a
- BG Klinikum Bergmannstrost Halle (Saale), Halle (Saale) (`w24733974`): stroke = ueberregional nur b; trauma = uetz nur b; brand = zentrum nur b
- Kreiskrankenhaus Greiz, Greiz (`w25323416`): herz = pci24 nur b
- Universitätsklinikum Halle (Saale), Halle (Saale) (`w26383640`): stroke = ueberregional nur b; herz = pci24 nur b; trauma = uetz nur b; geburt = pnz1 nur b; brand = kinder nur b
- Sana Kliniken Niederlausitz,  (`w26480964`): stroke = regional nur b; trauma = rtz nur b
- HELIOS Klinik Leisnig, Leisnig (`w265966761`): stroke = tele nur b
- Goitzsche Klinikum, Bitterfeld-Wolfen (`w26735250`): herz = pci24 nur b; trauma = rtz nur b; geburt = schwerpunkt nur b
- St. Johannes Krankenhaus, Kamenz (`w290598921`): stroke = tele nur b; trauma = ltz nur b
- Helios Weißeritztal-Kliniken Klinikum Freital, Freital (`w298578620`): stroke = tele nur b; trauma = rtz nur b
- Christliches Klinikum Halle (Saale) - Standort St. Elisabeth, Halle (Saale) (`w303956275`): herz = pci24 nur b; geburt = pnz1 nur b
- Klinikum Döbeln, Döbeln (`w324754549`): trauma = ltz nur b
- DRK Krankenhaus Chemnitz-Rabenstein, Chemnitz (`w32611814`): kind = klinik nur a
- Kreiskrankenhaus Freiberg, Freiberg (`w357141688`): stroke = regional nur b (sonst „ja“); herz = pci24 nur b (sonst „pci“); trauma = rtz nur b; kind = klinik nur a
- Städtisches Klinikum Dresden-Neustadt, Dresden (`w364588888`): trauma = rtz nur b; kind.zna nur b
- Krankenhaus Bischofswerda, Bischofswerda (`w37030783`): stroke = tele nur b
- Klinik Eilenburg, Eilenburg (`w397312810`): stroke = tele nur b
- Evangelisches Diakonissenkrankenhaus Leipzig, Leipzig (`w400738359`): trauma = ltz nur b
- Klinikum Obergöltzsch, Rodewisch (`w400767601`): trauma = ltz nur b; kind = klinik nur a
- Universitätsklinikum Leipzig, Leipzig (`w402967441`): stroke = ueberregional nur b (sonst „ja“); stroke.tx nur b; herz = pci24 nur b (sonst „pci“); herz.cpu nur b; trauma = uetz nur b; kind.zna nur b; kind.its nur b; psych = ja nur a; neurochir = ja nur a; brand = kinder nur b
- Sächsisches Krankenhaus Arnsdorf, Arnsdorf (`w422279813`): stroke = regional nur b (sonst „ja“); psych = ja nur a
- Kreiskrankenhaus Zschopau, Zschopau (`w42807680`): stroke = ja nur a; trauma = ltz nur b; psych = ja nur a
- Kreiskrankenhaus Delitzsch, Delitzsch (`w43137382`): stroke = tele nur b; trauma = ltz nur b
- Helios Klinikum Aue, Aue-Bad Schlema (`w44687805`): stroke = regional nur b (sonst „ja“); herz = pci24 nur b (sonst „pci“); herz.cpu nur b; trauma = rtz nur b; kind = klinik nur a; psych = ja nur a
- Collm Klinik Oschatz, Oschatz (`w449382601`): stroke = tele nur b
- Elblandklinikum Radebeul, Radebeul (`w478312798`): trauma = ltz nur b; psych = ja nur a
- Sächsisches Krankenhaus Großschweidnitz, Großschweidnitz (`w50280094`): psych = ja nur a
- Krankenhaus Emmaus Niesky, Niesky (`w530231569`): stroke = tele nur b
- Kliniken Hochfranken - Klinik Naila, Naila (`w536390909`): herz = pci24 nur b
- Sana Klinikum Hof, Hof (`w573158881`): stroke = regional nur b; herz = pci24 nur b; geburt = schwerpunkt nur b
- Herzzentrum Leipzig, Leipzig (`w573225357`): herz = pci24 nur b (sonst „pci“); herz.cpu nur b
- Helios Park-Klinikum Leipzig, Leipzig (`w573225362`): trauma = ltz nur b; psych = ja nur a
- Pleißental-Klinik, Werdau (`w627275751`): trauma = ltz nur b
- Asklepios Fachklinikum Wiesen, Wildenfels (`w656871513`): psych = ja nur a
- Städtisches Klinikum Dessau - Standort Auenweg, Dessau-Roßlau (`w686464216`): herz = pci24 nur b; trauma = uetz nur b; geburt = pnz2 nur b
- SRH Wald-Klinikum Gera, Gera (`w706095879`): trauma = rtz nur b; geburt = pnz2 nur b
- Klinikum Oberlausitzer Bergland, Zittau (`w74130654`): stroke = tele nur b; trauma = ltz nur b; kind = klinik nur a
- Elblandklinikum Meißen, Meißen (`w776357436`): stroke = regional nur b (sonst „ja“); trauma = ltz nur b; kind = klinik nur a
- Sana Klinikum Grimma, Grimma (`w779049608`): stroke = tele nur b
- Elblandklinikum Riesa, Riesa (`w81148433`): herz = pci24 nur b (sonst „pci“); trauma = rtz nur b; kind = klinik nur a
- Sana Klinikum Wurzen, Wurzen (`w89058781`): stroke = tele nur b; kind = klinik nur a
- Carl-von-Basedow-Klinikum, Merseburg (`w989866000`): herz = pci24 nur b; trauma = ltz nur b; geburt = schwerpunkt nur b

## Offen laut Recherche a (8)

- Chemnitz: Kardiologie samt Herzkatheter steht jetzt bei Küchwald (w164779980), nicht bei Flemmingstraße. Ob ein Herznotfall mit dem Rettungsdienst direkt dorthin oder zur Zentralen Notaufnahme soll, sagt die Seite nicht ausdrücklich (Notfall-Cardio-Hotline 0172 3772436). Falls Datei b die Chest Pain Unit bei w23035602 führt: auf Küchwald umhängen.
- Zwickau, Werdauer Straße (w41399504): Der Plan führt dort Neurologie und Stroke Unit, der Träger nennt beides in der Karl-Keil-Straße und dort die einzige Notaufnahme. Deshalb bei Werdauer Straße weggelassen.
- Bad Düben (w901111331): er=false, weil keine Notfallstufe und Fachklinik für Orthopädie; das Haus selbst nennt eine Notaufnahme rund um die Uhr (PDF zuletzt geändert 10.11.2022).
- St. Carolus Görlitz (w1287359050): er=false nach Plan; die geprüften Seiten des Hauses erwähnen keine Notaufnahme, bestätigen die Schließung aber auch nicht.
- Schwerbrandverletzte: Uniklinika Dresden und Leipzig nur Kinder und Jugendliche (Plan 2026 Teil I, Abschnitt 6.3, PDF-Seite 38). Das Schema kennt nur „auch Kinder“, deshalb dort kein caps.brand, sondern Anmerkung.
- Traumazentren: Der Plan nennt keine DGU-Stufe, deshalb kein caps.trauma; Stufen kommen aus Datei b.
- Herz: Der Plan belegt interventionelle Kardiologie, aber keine 24-Stunden-Bereitschaft; überall lvl „pci“.
- Meißen, Ossietzkystraße 15 (n11740220453): Einrichtung nicht identifiziert.

## Offen laut Recherche b (19)

- Traumastufe: DGU-Register (traumanetzwerk-dgu.de) nicht erreichbar. Stufen stammen aus Klinikseiten, Zertifikatsangaben im Deutschen Krankenhaus-Verzeichnis (DKV) und Netzwerkberichten.
- Traumazentrum ohne belegte Stufe, deshalb nicht eingetragen: Pirna (w1353805061, DKV: TraumaNetzwerk-Zertifikat bis 05.2027), Stollberg (w358200461), Radeberg (r7128679), Hoyerswerda (r2405092), Grimma (w779049608, nur Portal kliniken.de: lokal), Marktredwitz (n1606659673, Klinikseite widersprüchlich lokal/regional), Hof (w573158881, Netzwerk Oberfranken).
- Kein Beleg für ein Traumazentrum gefunden: Wurzen, Oschatz, Leisnig, Eilenburg, Lichtenstein, Schöneck, Rabenstein, Niesky, Weißwasser, Sebnitz, Olbernhau, St. Joseph-Stift.
- Thrombektomie nicht eingetragen: Plauen (w199053738, DKV: nicht 24 h), Freital (w298578620, DKV „Ja“, aber ohne Stroke Unit unplausibel), Görlitz (w120408509, Klinikseite beschreibt das Verfahren, Durchführung im Haus unklar), Dessau (w686464216, DKV „Ja“, ohne Stroke-Zertifikat).
- Thrombektomie Uniklinikum Dresden (r6205279): Fallzahlen aus dem Qualitätsbericht 2023 belegt, 24-h-Verfügbarkeit dort nicht ausdrücklich genannt.
- Herzkatheter nicht eingetragen: Mittweida (w196967433) und Ebersbach (w189403676) stehen im DKV mit 24 h „Ja“, haben im Krankenhausplan aber keine Leistungsgruppe interventionelle Kardiologie.
- Uniklinikum Dresden (r6205279): 24-h-Herzkatheter am Haus nicht belegt; deshalb nur pci.
- Weißer Hirsch (w209237561): internistische Versorgung am 23.12.2026 beendet (https://www.klinikum-dresden.de/kliniken/weisser-hirsch/6-medizinische-klinik-kardiologie). In liste.json steht noch „nur Herz-Notfälle (CPU)“, das ist überholt.
- Weißwasser (w1550424508): perinatalzentren.org führt einen Schwerpunkt, der Krankenhausplan (Stand 01.01.2027) keine Geburtshilfe. Nicht eingetragen.
- Borna (w124086076): perinatalzentren.org Schwerpunkt, Krankenhausplan mit Leistungsgruppe Perinatalzentrum Level 2. Eingetragen ist der vorsichtigere Wert.
- Hof (w573158881): perinatalzentren.org Schwerpunkt, eigene Seite nennt einen höheren Level.
- Zschopau (w42807680): Kreißsaal laut Presse vor dem Aus; vor Veröffentlichung prüfen.
- Kinder-Intensivstation nur für Uniklinika Dresden und Leipzig eingetragen; die DKV-Angabe „Neonatologische/Pädiatrische Intensivmedizin“ unterscheidet Früh- und Kinderintensiv nicht. Chemnitz und Zwickau nennen eigene Kinderintensivmedizin, Umfang ungeprüft.
- Görlitz (w120408509): „Kinderstation / Notfallambulanz“ hat eine Nummer, eine eigene Kindernotaufnahme ist nicht eindeutig belegt.
- brand: Stufe „kinder“ (nur Kinder) wird benutzt, weil V4.md nur „auch Kinder“ kennt; tools/profile.py versteht sie.
- Nur die Zentrale gefunden, keine Nummer der Notaufnahme: Delitzsch, Eilenburg, Döbeln, Obergöltzsch, Freiberg, Torgau.
- Freital (w298578620): eine ältere Klinikseite nennt für die Notaufnahme 0351 646-7290 statt -7297.
- Schlaganfallnetz Südwestsachsen (TNS-NET): Liste der Partnerkliniken nicht gefunden, dort können Tele-Häuser fehlen.
- Tschechische und polnische Häuser nicht bearbeitet (Auftrag: nur deutsche Häuser).
