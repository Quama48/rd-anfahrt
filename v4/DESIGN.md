# RD Anfahrt 4 – Gestaltung „Wegweisung bei Nacht“
Leitidee: **Die App ist ein Wegweiser.** Genau ein gelbes Element pro Ansicht, geformt wie der deutsche Pfeilwegweiser (Zeichen 415, Spitze nach rechts): Tipp darauf = losfahren. Alles andere bleibt ruhig: Linien, Text, Karte.

## 1 Farbrollen (`css/tokens.css`) – dunkel über `prefers-color-scheme` UND `:root[data-theme=dark|light]`
| Token | Dunkel | Hell | Zweck |
|---|---|---|---|
| `--bg` | #0B1A1C · oklch(.205 .021 207) | #E4EBE8 · oklch(.934 .008 169) | Karte/hinter allem |
| `--surface` | #102326 · oklch(.241 .025 209) | #FAFCFB · oklch(.989 .002 165) | Sheet |
| `--raised` | #1A3236 · oklch(.299 .031 209) | #EAF0EE · oklch(.950 .007 174) | Feld, gedrückt, sekundärer Knopf |
| `--line` | #355257 | #C3D0CD | Trennlinien (nur Deko) |
| `--control` | #789A9F | #5F7372 | Umrandung bedienbarer Felder (≥ 3:1) |
| `--ink` | #EEF5F3 (14,7:1) | #0F1F21 (16,5:1) | Text |
| `--muted` | #A3BAB9 (8,0:1) | #4A5F60 (6,6:1) | Nebentext, auch Platzhalter |
| `--gelb` / `--auf-gelb` | #FFC800 / #14120A (12,1:1) | gleich | Navigieren; aktive Route |
| `--rot` / `--auf-rot` | #D3202B / #FFF (5,2:1) | #C4161F / #FFF (6,0:1) | Fläche Notaufnahme/Sperrung |
| `--rot-text` | #FF8A80 (7,1:1) | #B3121B (6,8:1) | Text/Icon in Rot |
| `--blau` / `--auf-blau` | #1457B8 / #FFF (6,8:1) | gleich | nur Autobahn |
| `--ok` | #7AD6A0 (9,3:1) | #17693C (6,5:1) | „frei“, gespeichert |

Kontraste gegen `--surface`. **Gelb nie als Text oder Linie auf Hell** (1,5:1): dort `--ink`. Aktive Auswahl (Pille, Schalter, Raste) = invertiert `--ink`-Fläche mit `--surface`-Text, nicht Gelb. Fokus: 3 px `--ink`, 2 px Abstand; auf Gelb innen `--auf-gelb`. Hinweis (Baustelle) ist neutral mit Icon, nicht orange.
Karte: eigener Standort `--ink`-Pfeil mit `--surface`-Rand; Route dunkel Gelb 6 px mit #14120A-Kontur, hell Gelb mit **schwarzer** Kontur (2 px je Seite); Notaufnahme rotes Quadrat mit Ecken 4 px; übrige Punkte neutral.

## 2 Schrift
Barlow (400/500/600/700), Barlow Semi Condensed (600/700) für Zahlen, Schilder, Wegweiser. `font-variant-numeric: tabular-nums`.
| Token | px / Zeile / Schnitt | Für |
|---|---|---|
| `--f-zeit-xl` | 64 / 0,9 / SC 700 | Fahrzeit im Ziel und Wegweiser |
| `--f-zeit` | 28 / 1 / SC 700 | Fahrzeit in Listenzeile |
| `--f-titel` | 26 / 1,15 / 700 | Zielname, Ansichtstitel (max. 3 Zeilen, nie abschneiden) |
| `--f-abschnitt` | 19 / 1,25 / 600 | Abschnitt |
| `--f-text` | 17 / 1,45 / 400 (Namen 600) | Standard, Eingaben (kein iOS-Zoom) |
| `--f-klein` | 15 / 1,4 / 500 | Nebentext; kleiner nur im Straßenschild |
Größen in rem. Keine Großbuchstaben-Label, keine Zeile über dem Titel. Einzige Ausnahme: die Kopfzeile im großen Wegweiser (§4), weil er Verschiedenes bedeuten kann.

## 3 Maße
Raster 4: `--s1…--s8` = 4 8 12 16 20 24 32 48. Seitenrand 16 (Sheet), Abschnittsabstand 32 oben / 12 unten. Radius `--r` 14, klein `--r-s` 6 (Schild), Pille 999. Tippfläche `--tap` 48, `--tap-nav` 64. Bewegung `--t` 200 ms, Sheet 260 ms, `cubic-bezier(.2,.8,.2,1)`. Schatten nur unter dem Sheet, eine weiche Stufe. Safe-Areas immer.

## 4 Bauteile (Klassen in `css/ui.css`)
- **Wegweiser `.wegweiser`** (Button): gelbe Fläche mit Pfeilspitze rechts (`clip-path: polygon`, Spitze 26 px), innen 2-px-Linie in `--auf-gelb` 4 px vom Rand wie beim echten Schild. Gedrückt: 2 % kleiner + etwas dunkler. Zwei Größen:
  `.wegweiser` 64 hoch, „Navigieren“ 22/SC 700 links, Navi-Icon davor · `.wegweiser.gross` (Start): Name + Zufahrt links, Zahl 64 rechts vor der Spitze; ohne Notaufnahme-Marke, sonst bricht der Name. **Kopfzeile `.wofuer`** 15/600 über dem Namen sagt immer, wofür das Schild gilt („Nächste Notaufnahme“, „Nächste Stroke Unit“; `NEEDS[].sign`), auch im Vorlesenamen zuerst. Unter dem Namen bei Bedarf ≠ Notaufnahme die Stufe, dann die Zufahrt.
- **Knopf `.btn`** 48 hoch, `--raised`, Text 600, Icon 22 links. `.btn.linie` nur Umrandung `--control`. `.btn.stark` (Speichern) `--ink`-Fläche. `.btn.rot` nur Löschen, als Text. `.btn.icon` 48×48. Es gibt keinen gelben `.btn`.
- **Fahrzeit `.zeit`** `<span class="zeit"><i>ca.</i><b>18</b><i>min</i></span>`; `.zeit.xl`. „ca.“ und Einheit 15 px, Grundlinie gemeinsam. Unbekannt: Luftlinie „12 km“ + „Luftlinie“, nie Pseudo-Minuten.
- **Straßenschild `.schild[data-art=A|B|S|K]`** 24 hoch, SC 700 15 px: A = blau, weiße Schrift, weiße Innenlinie, seitlich leicht gespitzt (Sechseck) · B = gelb, schwarze Schrift + schwarzer Rand, 4 px Radius · S/K = weiß, schwarz, schwarzer Rand. In hell und dunkel identisch.
- **Notaufnahme-Marke `.na`** rotes Quadrat 32 px, Radius 6, weißes Kreuz-/Zugang-Icon.
- **Listenzeile `.zeile`** min 64, Raster `Icon 32 | Name 600 + Nebentext | .zeit`; Linie darunter ab Text eingerückt; ganze Zeile tippbar, kein Pfeil rechts. Keine Kartenkästen um Zeilen.
- **Pille `.pille`** 44 sichtbar / 48 tippbar, Umrandung `--control`, Icon + Mehrzahl; aktiv `aria-pressed=true` → `--ink`-Fläche. Reihe wischt seitlich bis zum Rand.
- **Bedarfsreihe `.pillen.bedarf`** unter der Suche: reine Textpillen aus `NEEDS`, genau eine aktiv, am Ende „Mehr“ (Dialog `.modal.auswahl`, Knöpfe zweispaltig, „Abbrechen“ über die volle Breite). Ein dort gewählter Bedarf steht gleich hinter „Notaufnahme“, damit die aktive Pille ohne Wischen zu sehen ist. Gibt es nur einen Bedarf, fehlt die Reihe.
- **Zeile mit eigenem Knopf** (Start, „Zur Wache“): links die Zeile (öffnet das Ziel), rechts `.btn.icon.linie` 48×48 mit Navi-Symbol (fährt los). Nie gelb: Gelb gehört dem Wegweiser.
- **Banner `.banner`** Tönung `--raised`, Radius 14, Icon oben links, Satz + höchstens eine Aktion. `.banner.sperrung` = volle `--rot`-Fläche, weiß. Nie Farbbalken an einer Seite.
- **Feld `.feld`** Label 15/600 darüber, Eingabe 52 hoch, `--raised` + 1,5 px `--control`, Fehlertext darunter `--rot-text` mit Icon. Suche `.suche` 56 hoch, Pille, Lupe links, Löschen-X rechts.
- **Schalter `.schalter`**, **Segment `.segment`** (Hell/Dunkel/System), aktiv `--ink`.
- **Sheet** `--surface`, oben Radius 20, Griff 40×5 `--control` in 28 hoher Greifzone. peek nach Inhalt, höchstens 66 % (Start: Suche, Bedarf, Wegweiser, „Ziel ansehen“, dazu „Höhere Stufe“/„Näher, aber“), half 55 %, full bis 12 px unter Safe-Area. ≥ 900 px und am Handy quer (Höhe ≤ 500, Breite ≥ 560): linke Spalte höchstens 420, ohne Griff, volle Höhe, Linie rechts.
- **Leer/Laden/Fehler**: Text + eine Aktion; Laden als ruhige `--raised`-Balken in Endgröße (`.skelett`), keine Spinner-Orgien.

## 5 Ansichten
**Start** – `peek` zeigt alles für den Ernstfall:
```
[ Karte, Knöpfe rechts: Standort, Ebenen; ⚙ oben rechts ]
──────── Griff ────────
( ⌕ Klinik, Ort, Straße ohne Nr.       )
(Notaufnahme)( Schlaganfall )( Herz )( Trauma … Mehr )   wischt seitlich
╔ gelber Wegweiser ══════════════════╗╲
║ Nächste Stroke Unit                ║ ╲
║ Klinikum Friedrichstadt      ca.18 ║ ▶   Tipp = Google Maps
║ Stroke Unit, regional          min ║╱
║ über Hohenthalplatz                ║
╚════════════════════════════════════╝
( Ziel ansehen )                               .btn.linie, volle Breite
Höhere Stufe: …          Trauma: nächstes Haus höherer Stufe
Näher, aber …            nur falls ein näheres Haus unsicher ist
──────── bis hier peek ────────
zwei bis drei weitere Häuser   Zeilen mit Stufe und Fahrzeit
Zur Wache   ca. 24 min  [➤]     nur wenn festgelegt und Tresor offen
Eigene Orte und Wache gesperrt  bei gesperrtem Tresor immer, egal ob es eine Wache gibt
Mein Standort   Straße, Ort
Favoriten   Zeilen, fehlt ganz wenn leer
( Kliniken )( Rettungswachen )( Pflegeheime )( + Ort )  Pillen
In der Nähe    Zeilen nach Fahrzeit
```
Bedarf ≠ Notaufnahme: Die Karte zeigt von den Kliniken nur die passenden. Er wird nie gespeichert und springt nach dem Start einer Navigation und nach 10 min im Hintergrund auf Notaufnahme zurück. Kein Haus in Reichweite: Banner statt Wegweiser, mit „Nächste Notaufnahme zeigen“.
**Rot über dem Wegweiser** nur, wenn der Weg von hier zu genau diesem Haus durch eine Vollsperrung führt oder das Fahrzeug nicht durchpasst; die Straße steht im Text, nie die Klinik als Subjekt („Klinik gesperrt“ hieße abgemeldet). Die letzte Prüfung eines anderen Ziels steht neutral unten („Letzte Prüfung, Weg zu …: Straße gesperrt“), höchstens 60 min und nur im selben Startbereich.
Voll offenes Sheet verdeckt die Knöpfe auf der Karte: „Einstellungen“ steht dann neben der Suche.
Suche aktiv: Sheet `full`, Wegweiser/Favoriten weg, nur Treffer in den Gruppen „Ziele“, „Orte“, „Straßen“ (fünf, dann „Mehr Straßen“); was am besten zur Eingabe passt, steht oben. Enter öffnet den obersten Treffer. Ist die Eingabe ein Bedarf („Schlaganfall“), stehen nur die passenden Häuser da, mit Stufe je Zeile, Überschrift „Häuser für Schlaganfall, nach Fahrzeit“. Stehen Orte oder Straßen darunter, zeigt die Zielliste sechs Treffer und „Mehr Ziele“. Keine Hausnummern: Platzhalter und Leertext sagen es vorher, bei getippter Nummer steht es über den Straßen. Kein Verlauf. Eingefügte Koordinaten: Ort, Wegweiser „Navigieren“, „Punkt ansehen“. Ohne GPS: statt Wegweiser Banner „Standort fehlt“ + „Standort erlauben“ / „Startpunkt wählen“. Mit `ref`: Zeile „Start: Freiberg ✕“ über dem Wegweiser.
**Punkt auf der Karte** (`spot`) – half, Karte zeigt Route und Marke. Titel = Straße, sonst nächste Straße („Nahe …“ ab 60 m); Fahrzeit, km, Schilder; Ort; Sperrung/Engstelle nur falls vorhanden; Zeilen „Von hier aus suchen“, „Als Ort speichern“, „Koordinaten kopieren“; klebend der Wegweiser. Nichts davon steht in URL, Verlauf oder Fenstertitel; nach einem Neuladen ist der Punkt weg und die Ansicht sagt das.
**Mein Standort** (`here`) – half, Karte auf den Standort. Straße in `--f-titel`, Ort in `--f-abschnitt`, Genauigkeit und Uhrzeit der Messung, dann drei Zeilen (Dezimalgrad, Grad und Minuten, UTM): Wert SC 700 22 px, ganze Zeile kopiert. Kein gelbes Element, hier fährt niemand los. Die Zahlen ändern sich erst nach echter Bewegung oder deutlich besserer Messung, damit man sie in Ruhe durchsagen kann. Auch über Tipp auf die eigene Standortmarke.
**Ziel** – half; Karte zeigt Route:
```
‹  Notaufnahme Flemmingstraße                    ☆
ca. 18 min   12,4 km   [A 4] [B 173]
Zufahrt über Bürgerstraße, Ostseite
{ Banner Sperrung / Engstelle 3,60 m, nur falls vorhanden }
( ☎ Notaufnahme anrufen      0351 458 0 )      .btn.linie je Nummer, die zum Bedarf passende zuerst
Ausstattung
{ ✓ Kinderklinik · passt zu „Kind“ }            nur bei gewähltem Bedarf, einzige Fläche im Steckbrief
Notaufnahme mit Stufe · Fähigkeiten             Zeilen mit Linie, Name 600, Stufe/Einschränkung klein
Weitere Fachabteilungen · Hinweis · Ohne Gewähr, Stand · Quellen (aufklappbar)
Eingänge (Zeilen) · Klinikplan (Bild volle Breite, 3:2, tippbar)
Baustellen auf der Route · Notiz · Mehr (Apple Karten, Meine Wache, Koordinaten, Von hier starten, In Claude fragen)
═ klebend unten: gelber Wegweiser „Navigieren“ ═▶
```
Steckbrief: immer erst Zeit, Zufahrt, Warnungen. Drei Antworten auf den Bedarf: Haken in `--ok` (belegt), Warnzeichen (nur eingeschränkt, z. B. Herzkatheter ohne belegte 24 h), Kreis mit Strich („Trauma: in den Quellen nicht belegt“ + Leitstelle fragen). Nie „kann das nicht“: Eine Lücke in den Quellen ist kein Beleg. Nichts davon rot. Ohne Steckbrief: „Keine Angaben zur Ausstattung“. Ein Eingang (`zna`) verweist auf das Haus dahinter. Ist das Ziel die eigene Wache, steht „Deine Wache“ als erste Zeile unter der Fahrzeit. Nach „Navigieren“ gilt wieder der Bedarf Notaufnahme.
**Klinikplan** – randlos auf schwarzem Grund, oben ‹ + Name, unten Leiste mit nummerierten Eingängen (Pillen), „Markieren“; Marken: rot = Notaufnahme, `--ink` = sonst, gelb = Fahrweg. Luftbild nie einfärben.
**Ort anlegen** – half, Karte bleibt sichtbar mit Nadel; erst Lage (Karte/GPS/Link als Segment), dann Name, Kategorie, Notiz; klebend `.btn.stark` „Ort speichern“.
**Einstellungen** – full, Abschnitte mit Zeilen: Fahrzeug (Höhe/Breite groß in SC), Darstellung, Navigation, Offline-Stand, Schutz (PIN/Face ID), Baustellen-Check, Sichern & Übernehmen, Über. Kein Untermenü außer nötig.
**Erststart** – eine Seite im Sheet über der echten Karte: „Schnell zur richtigen Zufahrt.“, Fahrzeughöhe/-breite, Knopf `.btn.stark` „Standort erlauben und loslegen“, darüber „Aus Version 3 übernehmen“ (sonst 2, sonst 1) nur wenn vorhanden. Vom Home-Bildschirm gestartet und nichts gefunden: Banner, dass jede Version dort eigenen Speicher hat und nur die Exportdatei hilft. Kein Karussell.

## 6 Text
Du, kurz, Verben auf Knöpfen. Fehler: was ist los + was tun. „ca.“ vor jeder Fahrzeit. „Zufahrt unbekannt“, „Prüfung unvollständig“.

## 7 Tresor in der Oberfläche (von manager-plattform, gilt für Erststart, Einstellungen, Ziel, Ort anlegen)
- `vault.status` `broken` (`vault.problem`: key|data|version|storage): verständlich melden. `reset()` nur nach Bestätigung, mit dem Satz: alte Daten bleiben verschlüsselt liegen. `open` + Problem `missing`: „Der Browser hat deine Daten gelöscht“, Import anbieten.
- Änderungen liefern true/false. Bei false Fehler zeigen, nie „Gespeichert“.
- War v2 oder v3 mit PIN geschützt: nach `importLegacy(…)` aktiv eine PIN anbieten (der Claude-Schlüssel wäre sonst schwächer geschützt).
- Erststart UND Einstellungen: „Exportdatei aus Version 3 oder 2 einlesen“ mit kurzer Anleitung, immer sichtbar (iOS trennt evtl. den Speicher, `legacy()` findet dann nichts). Im Erststart unauffällig unter dem Hauptknopf.
- `enableBio`/`unlockBio` direkt im Klick aufrufen, kein `await` davor. Beim Sperren Felder, Notizen, Markierungen und eigene Orte sofort aus offenen Ansichten entfernen; „Navigieren“ zu öffentlichen Zielen bleibt.
