# Klinik-Steckbriefe, Teil a: Krankenhausplan Sachsen (Stand 26.12.2026)

Hauptquelle `khp`: Krankenhausplan des Freistaates Sachsen 2026, Teil III – Einzelangaben, Stand 1. Januar 2027
(https://www.gesunde.sachsen.de/download/KHP_2026_Teil_III.pdf; PDF-Seite = gedruckte Seite). Er ersetzt den Plan 2024, aus dem die bisherigen App-Angaben stammen.
Der Plan gibt die Notfallstufe „nachrichtlich auf Basis Budgetvereinbarung“ an. Er tritt am 1.1.2027 in Kraft.

## Übersetzung
- `er: true` nur bei allgemeiner Notfallstufe 1, 2 oder 3 am Standort. Nur Module (Schlaganfall, Brustschmerz, psychiatrische Einrichtung, planerische Festlegung) oder „keine Teilnahme“ → `false`. Häuser außerhalb des Plans → `false`.
- Leistungsgruppen (nur Hauptabteilung „HA“): 54 → `stroke ja`; 11 → `herz pci`, mit 21 `chir`; 46 → `kind klinik`, mit 15 `chir`; 44 → `pnz1`; 45 → `pnz2`; 42+43 mit 46 am Standort → `schwerpunkt`; 42 sonst → `klinik`; 52 → `neurochir`.
- LG 43 „Perinataler Schwerpunkt“ hat jede Geburtsklinik, auch ohne Kinderklinik. Deshalb zählt sie nur zusammen mit LG 46.
- `psych` nur bei vollstationären Betten „Psychiatrie und Psychotherapie“; reine Tagesplätze (St. Georg Eutritzsch und Grünau) und Psychosomatik (Erlabrunn) nicht.
- `fach`: 35 augen, 36 haut, 37 mkg, 38 uro, 39 gyn, 50 hno, 53 neuro, 21 herzchir, 15 kinderchir, 18 gefaess. Gefäßchirurgie nur mit LG 18 (Bauchaorta); LG 20 allein kann auch Katheterbehandlung sein. Belegabteilungen stehen in `anm`. Reine Neuro-Frühreha-Häuser bekommen kein `neuro`.
- LG 46 bei Herzzentrum Leipzig (Kinderherz) und Kleinwachau (Epilepsie) ist keine allgemeine Kinderklinik und wurde weggelassen.
- Kein `caps.trauma`: Der Plan nennt sechs „Traumazentren“ ohne DGU-Stufe (Vermerk in `anm`).
- Zusatzfelder über das Schema hinaus: `er_q`, `fach_q` (Quellen), `plan` (Plan-Nr., Standort, Seiten, Notfallzeilen), `ort_q` (Herkunft der Koordinaten), `er_hinweis_q`. `behalten: null` heißt: kein Krankenhaus, streichen.

## Abweichungen zur bisherigen App (Notaufnahme)
| Haus | bisher | neu | Beleg |
|---|---|---|---|
| DRK Krankenhaus Chemnitz-Rabenstein, Chemnitz (`w32611814`) | nein | ja | Plan S. 4, 5; https://rab.drk-khs.de/notfall/ |
| Frauen- und Kinderklinik, Chemnitz (`w97413348`) | ungeklärt | nein | https://www.klinikumchemnitz.de/kliniken-bereiche/kliniken/zentrale-notaufnahme/ |
| Helios Gesundheitszentrum Dippoldiswalde, Dippoldiswalde (`n1197225482`) | ungeklärt | nein | nicht im Plan; https://www.helios-gesundheit.de/standorte-angebote/kliniken/weisseritztal/aktuelles/unsere-haeuser/klinik-dippoldiswalde/ |
| Klinik für Hautkrankheiten und Allergologie in Plauen, Plauen (`w105573449`) | ungeklärt | nein | nicht im Plan |
| Klinikum Oberlausitzer Bergland, Ebersbach-Neugersdorf (`w189403676`) | ja | nein | Plan S. 47, 48; https://klinikum-oberlausitzer-bergland.de/leistungen/notfallaufnahme/ |
| Krankenhaus Küchwald, Chemnitz (`w164779980`) | ungeklärt | nein | https://www.klinikumchemnitz.de/kliniken-bereiche/kliniken/zentrale-notaufnahme/ |
| Robert-Koch-Klinikum, Leipzig (`w1125403263`) | ungeklärt | nein | Plan S. 66, 67; https://www.sanktgeorg.de/artikel/veraendertes-medizinisches-versorgungsangebot-in-gruenau-631.html |
| Tagesklinik für Kinder- und Jugendpsychiatrie, Riesa (`w224483705`) | ungeklärt | nein | nicht im Plan |
| Tagesklinik für Kinder- und Jugendpsychiatrie und -psychotherapie, Plauen (`w653704690`) | ungeklärt | nein | nicht im Plan |
| Tagesklinik für Psychiatrie und Psychotherapie, Riesa (`w224483704`) | ungeklärt | nein | nicht im Plan |
| Waldkrankenhaus Bad Düben, Bad Düben (`w901111331`) | ungeklärt | nein | Plan S. 77, 78 |
| Ärztehaus Riesa - Am Kutzschenstein, Riesa (`w1092857813`) | ungeklärt | nein | nicht im Plan |

## Wichtige Einzelfälle
- **Chemnitz:** Der Plan führt Flemmingstraße und Küchwald als einen Standort. Die Kardiologie mit Herzkatheter und Chest Pain Unit liegt seit November 2025 vollständig am Küchwald, Bürgerstraße 2 (Medieninformation des Sozialministeriums vom 29.1.2026, https://www.medienservice.sachsen.de/medien/news/1094532/download_pdf). `herz` steht deshalb bei `w164779980`. Zentrale Notaufnahme ist Flemmingstraße 2. Die Klinikseite nennt für Kammertachykardien ein Team rund um die Uhr; als Beleg für `pci24` ist mir das zu indirekt.
- **Zwickau:** Der Plan führt Stroke Unit und Neurologie auch an der Werdauer Straße (S. 24). Der Träger nennt beides nur an der Karl-Keil-Straße; die Notaufnahme Werdauer Straße endete laut Suchtreffer zur Freien Presse im April 2026 (Artikel selbst nicht lesbar). Dort daher nichts eingetragen.
- **Ebersbach:** Akutambulanz nur Mo–Fr 8–18 Uhr (Trägerseite). Keine Notaufnahme mehr.
- **Rabenstein:** Stufe 1 im neuen Plan; Trägerseite: „versorgt alle ambulanten und stationären Notfälle rund um die Uhr“.
- **Bad Düben:** Orthopädische Fachklinik ohne Notfallstufe, nennt selbst eine Notaufnahme rund um die Uhr. `er: false`, Widerspruch in `anm`.
- **Hubertusburg:** Notaufnahme nur für Neurologie und Psychiatrie (Trägerseite). `er: false`, `stroke` und `psych` gesetzt.
- **Adorf:** seit 1.10.2025 alles Stationäre in Schöneck. **Grünau:** stationäres Angebot im Januar 2025 nach Eutritzsch verlegt; der Plan führt dort nur Tagesplätze.
- **Zwenkau:** Der Träger nennt nur die Notaufnahme in Borna.
- **Schwerbrandverletzte:** Erwachsene nur St. Georg Leipzig; Uniklinika Dresden und Leipzig nur Kinder und Jugendliche (Plan 2026 Teil I, Abschnitt 6.3, PDF-Seite 38).
- **Neue Einträge:** sieben. Der achte Planstandort ohne Listeneintrag (Außenstelle des Heinrich-Braun-Klinikums in Glauchau: Kinderklinik) liegt im Rudolf-Virchow-Klinikum und steht dort. Adresse von Zscheckwitz stammt aus einem Klinikverzeichnis, Großenhain und Bennewitz nur aus OpenStreetMap.

## Offen und Zweifel
- Chemnitz: Kardiologie samt Herzkatheter steht jetzt bei Küchwald (w164779980), nicht bei Flemmingstraße. Ob ein Herznotfall mit dem Rettungsdienst direkt dorthin oder zur Zentralen Notaufnahme soll, sagt die Seite nicht ausdrücklich (Notfall-Cardio-Hotline 0172 3772436). Falls Datei b die Chest Pain Unit bei w23035602 führt: auf Küchwald umhängen.
- Zwickau, Werdauer Straße (w41399504): Der Plan führt dort Neurologie und Stroke Unit, der Träger nennt beides in der Karl-Keil-Straße und dort die einzige Notaufnahme. Deshalb bei Werdauer Straße weggelassen.
- Bad Düben (w901111331): er=false, weil keine Notfallstufe und Fachklinik für Orthopädie; das Haus selbst nennt eine Notaufnahme rund um die Uhr (PDF zuletzt geändert 10.11.2022).
- St. Carolus Görlitz (w1287359050): er=false nach Plan; die geprüften Seiten des Hauses erwähnen keine Notaufnahme, bestätigen die Schließung aber auch nicht.
- Schwerbrandverletzte: Uniklinika Dresden und Leipzig nur Kinder und Jugendliche (Plan 2026 Teil I, Abschnitt 6.3, PDF-Seite 38). Das Schema kennt nur „auch Kinder“, deshalb dort kein caps.brand, sondern Anmerkung.
- Traumazentren: Der Plan nennt keine DGU-Stufe, deshalb kein caps.trauma; Stufen kommen aus Datei b.
- Herz: Der Plan belegt interventionelle Kardiologie, aber keine 24-Stunden-Bereitschaft; überall lvl „pci“.
- Meißen, Ossietzkystraße 15 (n11740220453): Einrichtung nicht identifiziert.

## Prüfung
Das PDF wurde mit einem zweiten, unabhängigen Leseskript (`pdftotext -layout`) neu ausgelesen und für alle Planhäuser mit `a.json` verglichen (Notfallstufe bei Häusern mit einem Standort, Fähigkeiten, Fächer). Übrig blieben nur die oben genannten gewollten Abweichungen. Dabei fiel ein Fehler auf und wurde behoben: Bei 15 Häusern fehlte das Modul „Notfallversorgung Kinder“ in der Anmerkung.
Die Rohzeilen aus dem PDF habe ich für 16 Plan-Nummern durchgesehen: 101, 102, 106, 113, 118, 143, 201, 205, 207, 224, 228, 302, 304, 312, 319, 320. Darin sind alle Planhäuser mit geänderter Notaufnahme-Angabe enthalten.

## Fundstellen
| Haus | Plan-Nr. | Seiten | Stufe | Fähigkeiten |
|---|---|---|---|---|
| Asklepios Fachklinik Hohwald, Neustadt in Sachsen | 242 | 60–61 | – | – |
| Asklepios Fachklinikum Wiesen, Wildenfels | 145 | 28–29 | – | psych ja |
| Asklepios Klinik Sebnitz, Sebnitz | 241 | 59–60 | 1 | – |
| Asklepios-ASB Klinik Radeberg, Radeberg | 218 | 40 | 1 | – |
| Collm Klinik Oschatz, Oschatz | 329 | 79–80 | 1 | – |
| DRK Krankenhaus Chemnitz-Rabenstein, Chemnitz | 102 | 4–5 | 1 | kind klinik, geburt schwerpunkt |
| DRK Krankenhaus Lichtenstein, Lichtenstein/Sachsen | 124 | 26–27 | 1 | – |
| Diakomed, Hartmannsdorf | 115 | 11–12 | 1 | – |
| Diakonie Kliniken Zschadraß, Colditz | 322 | 75 | – | psych ja |
| Diakonissenkrankenhaus, Dresden | 205 | 35–36 | 1 | geburt klinik |
| Elblandklinikum Meißen, Meißen | 230 | 52–53 | 1 | stroke ja, kind klinik, geburt schwerpunkt |
| Elblandklinikum Radebeul, Radebeul | 217 | 51–52 | 1 | psych ja |
| Elblandklinikum Riesa, Riesa | 240 | 54–55 | 2 | herz pci, kind klinik, geburt schwerpunkt |
| Epilepsiezentrum Kleinwachau, Radeberg | 251 | 43–44 | – | – |
| Erzgebirgsklinikum Annaberg, Annaberg-Buchholz | 109 | 6–7 | 1 | stroke ja, herz pci, kind klinik, geburt schwerpunkt, psych ja |
| Erzgebirgsklinikum Haus Stollberg, Stollberg | 138 | 10 | 1 | – |
| Erzgebirgsklinikum gGmbH Haus Olbernhau, Olbernhau | 127 | 8–9 | 1 | – |
| Evangelisches Diakonissenkrankenhaus Leipzig, Leipzig | 310 | 71–72 | 1 | – |
| Fachkliniken für Geriatrie Radeburg, Radeburg | 253 | 55–56 | – | – |
| Fachkrankenhaus Bethanien Hochweitzschen – Zentrum für Psychosoziale Medizin, Großweitzschen | 316 | 17 | – | psych ja |
| Fachkrankenhaus Coswig, Coswig | 232 | 53–54 | – | – |
| Fachkrankenhaus Hubertusburg, Wermsdorf | 330 | 80–81 | – | stroke ja, psych ja |
| Frauen- und Kinderklinik, Chemnitz | 101 | 1–3 | – | – |
| HELIOS Klinik Leisnig, Leisnig | 314 | 15–16 | 1 | – |
| Heinrich-Braun-Klinikum Standort Kirchberg, Kirchberg | 106 | 24 | – | – |
| Heinrich-Braun-Klinikum, Standort Karl-Keil-Straße, Zwickau | 106 | 22–24 | 3 | stroke ja, herz pci, kind klinik, geburt pnz2, psych ja, neurochir ja |
| Heinrich-Braun-Klinikum, Standort Werdauer Straße, Zwickau | 106 | 24 | – | – |
| Helios Klinikum Aue, Aue-Bad Schlema | 110 | 7–8 | 3 | stroke ja, herz pci, kind klinik, geburt pnz2, psych ja |
| Helios Park-Klinikum Leipzig, Leipzig | 304 | 67–69 | 1 | psych ja |
| Helios Vogtland-Klinikum Plauen, Plauen | 104 | 17–19 | 3 | stroke ja, herz pci, kind klinik, geburt schwerpunkt, psych ja, neurochir ja |
| Helios Weißeritztal-Kliniken Klinikum Freital, Freital | 221 | 56–57 | 1 | – |
| Herzzentrum Leipzig, Leipzig | 305 | 69–70 | – | herz pci |
| Klinik Bavaria Kreischa, Kreischa | 222 | 57–58 | – | – |
| Klinik Eilenburg, Eilenburg | 313 | 77 | 1 | geburt klinik |
| Klinik Schkeuditz, Schkeuditz | 323 | 78 | – | – |
| Klinik Schöneck, Schöneck/Vogtl. | 125 | 21–22 | 1 | – |
| Kliniken Erlabrunn, Breitenbrunn/Erzgeb. | 135 | 9–10 | 1 | – |
| Klinikum Döbeln, Döbeln | 315 | 16–17 | 1 | herz pci |
| Klinikum Flemmingstraße, Chemnitz | 101 | 1–3 | 3 | stroke ja, kind klinik, geburt pnz1, neurochir ja |
| Klinikum Obergöltzsch, Rodewisch | 112 | 19–20 | 1 | kind klinik, geburt schwerpunkt |
| Klinikum Oberlausitzer Bergland, Ebersbach-Neugersdorf | 228 | 47–48 | – | – |
| Klinikum Oberlausitzer Bergland, Zittau | 228 | 47 | 1 | herz pci, kind klinik, geburt schwerpunkt |
| Klinikum Pirna, Pirna | 235 | 58–59 | 2 | herz pci, kind klinik, geburt schwerpunkt, psych ja |
| Klinikum Weißer Hirsch, Dresden | 202 | 34 | – | psych ja |
| Krankenhaus Bethanien Plauen, Plauen | 105 | 19 | – | – |
| Krankenhaus Bischofswerda, Bischofswerda | 214 | 39–40 | 1 | – |
| Krankenhaus Emmaus Niesky, Niesky | 246 | 50–51 | 1 | – |
| Krankenhaus Küchwald, Chemnitz | 101 | 1–3 | – | herz pci |
| Krankenhaus St. Joseph-Stift, Dresden | 206 | 36–37 | 1 | geburt klinik |
| Kreiskrankenhaus Delitzsch, Delitzsch | 313 | 76–77 | 1 | – |
| Kreiskrankenhaus Freiberg, Freiberg | 118 | 12–13 | 2 | stroke ja, herz pci, kind klinik, geburt schwerpunkt |
| Kreiskrankenhaus Torgau „J. Kentmann“, Torgau | 331 | 81–82 | 1 | kind klinik, geburt schwerpunkt |
| Kreiskrankenhaus Weißwasser, Weißwasser/O.L. | 243 | 49–50 | 1 | – |
| Kreiskrankenhaus Zschopau, Zschopau | 143 | 10–11 | 1 | stroke ja, geburt klinik, psych ja |
| Landkreis Mittweida Krankenhaus, Mittweida | 122 | 13–14 | 1 | kind klinik, geburt schwerpunkt |
| Lausitzer Seenland Klinikum, Hoyerswerda | 224 | 41–43 | 2 | stroke ja, herz pci, kind klinik, geburt schwerpunkt |
| Malteser Krankenhaus Sankt Carolus, Görlitz | 210 | 46 | – | – |
| Oberlausitz-Kliniken, Bautzen | 212 | 38–39 | 2 | stroke ja, herz pci, kind klinik, geburt schwerpunkt |
| Orthopädisches Zentrum Martin-Ulbrich-Haus, Rothenburg/Oberlausitz | 234 | 49 | – | – |
| Pleißental-Klinik, Werdau | 141 | 27–28 | 1 | geburt klinik |
| Robert-Koch-Klinikum, Leipzig | 302 | 66–67 | – | – |
| Rudolf Virchow Klinikum Glauchau, Glauchau | 120 | 25–26 | 1 | stroke ja, kind klinik, geburt schwerpunkt, psych ja |
| Sana Klinikum Borna, Borna | 312 | 72–73 | 2 | stroke ja, herz pci, kind klinik, geburt pnz2 |
| Sana Klinikum Grimma, Grimma | 320 | 74 | 1 | – |
| Sana Klinikum Wurzen, Wurzen | 320 | 74–75 | 1 | kind klinik, geburt schwerpunkt |
| St. Elisabeth-Krankenhaus, Leipzig | 309 | 70–71 | 1 | geburt klinik |
| St. Johannes Krankenhaus, Kamenz | 226 | 43 | 1 | – |
| St.-Marien-Krankenhaus Dresden, Dresden | 207 | 37–38 | – | stroke ja, psych ja |
| Städtisches Klinikum Dresden-Friedrichstadt, Dresden | 202 | 32–33 | 3 | stroke ja, herz pci, psych ja, neurochir ja |
| Städtisches Klinikum Dresden-Neustadt, Dresden | 202 | 33–34 | 1 | herz pci, kind klinik, geburt pnz2 |
| Städtisches Klinikum Görlitz, Görlitz | 209 | 44–46 | 3 | stroke ja, herz pci, kind klinik, geburt schwerpunkt, psych ja, neurochir ja |
| Städtisches Klinikum St. Georg, Leipzig | 302 | 65–66 | 3 | stroke ja, herz pci, kind klinik, geburt pnz2, neurochir ja, brand zentrum |
| Sächsisches Krankenhaus Altscherbitz, Schkeuditz | 328 | 78–79 | – | stroke ja, psych ja |
| Sächsisches Krankenhaus Arnsdorf, Arnsdorf | 220 | 40–41 | – | stroke ja, psych ja |
| Sächsisches Krankenhaus Großschweidnitz, Großschweidnitz | 229 | 48–49 | – | psych ja |
| Sächsisches Krankenhaus für Psychiatrie und Neurologie Rodewisch, Rodewisch | 113 | 20–21 | – | stroke ja, psych ja |
| Universitätsklinikum Carl Gustav Carus, Dresden | 201 | 29–31 | 3 | stroke ja, herz pci, kind klinik, geburt pnz1, psych ja, neurochir ja |
| Universitätsklinikum Leipzig, Leipzig | 301 | 62–65 | 3 | stroke ja, herz pci, kind klinik, geburt pnz1, psych ja, neurochir ja |
| VITREA Klinik Schloss Pulsnitz, Pulsnitz | 252 | 44 | – | – |
| Waldkrankenhaus Bad Düben, Bad Düben | 319 | 77–78 | – | – |
| Zeisigwaldkliniken Bethanien Chemnitz, Chemnitz | 103 | 5–6 | 1 | – |
| Klinikum Chemnitz, Dresdner Straße (Psychiatrie), Chemnitz | 101 | 3–4 | – | psych ja |
| Klinik am Tharandter Wald, Halsbrücke | 146 | 14–15 | – | – |
| Herzzentrum Dresden, Dresden | 204 | 34–35 | – | herz pci |
| ELBLAND Rehabilitations- und Präventionsklinik Großenhain, Großenhain | 223 | 52 | – | – |
| Kinder- und Jugendklinik KLINIK BAVARIA Kreischa/Zscheckwitz, Kreischa | 245 | 61–62 | – | – |
| Sana Klinikum Zwenkau, Zwenkau | 312 | 73–74 | – | – |
| Michels Neurologisches Rehabilitationszentrum Leipzig, Bennewitz | 334 | 75–76 | – | – |
