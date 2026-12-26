# Unabhängige Prüfung der Klinikdaten

Stand 26.12.2026. Geprüft wurden `a.json` (Krankenhausplan) und `b.json` (Fachregister, Klinikseiten) gegen eine jeweils andere Quelle. Beide Dateien sind unverändert, alle Korrekturen stehen in `entscheid.json`. Angerufen wurde niemand.

Zweitquellen: Bundes-Klinik-Atlas (BKA, Datenexport 15.12.2026: Notfallstufe, Fallzahlen, Fachabteilungen, Zertifikate), Klinikseiten, Liste des TraumaNetzwerks Ostsachsen, G-BA-Notfallregelung, Kriterien der Deutschen Schlaganfall-Gesellschaft (DSG), Presse. „Bestätigt“ heißt: zweite Quelle gefunden. Eine Klinikseite ist unabhängig vom Register, aber eine Selbstauskunft.

## 1. Einfach belegte Angaben

| Prüfpunkt | geprüft | bestätigt | falsch | nicht entscheidbar |
|---|---|---|---|---|
| Traumazentrum und Stufe | 47 | 43 | 0 | 4 (Torgau nur die Stufe; Bischofswerda, Wittenberg, Zeitz) |
| Herzkatheter 24 h (`pci24`) | 32 | 29 | 1 (Zittau) | 2 (Döbeln, Wittenberg) |
| Tele-Schlaganfall-Häuser | 20 | 7 | 1 (Ebersbach) | 12 |
| Thrombektomie (`tx`) | 11 | 10 | 0 | 1 (Dölau) |
| Kindernotaufnahme (`zna`) | 11 | 11 | 0 | 0 |
| Brandverletzte | 5 | 4 | 0 | 1 (UK Halle, nur DGV-Liste) |

Wie stark die Bestätigung ist:

- **Trauma:** Das DGU-Register war nicht erreichbar. Bei Diakomed, Delitzsch, Döbeln, Annaberg, Erlabrunn, Diakonissen Leipzig, Mittweida, Obergöltzsch und Bethanien Chemnitz ist die Teilnahme am Netzwerk zweitbestätigt, die Stufe steht nur auf der Klinikseite. Borna (regional) ist nur durch Verzeichnis-Selbstauskunft und Stellenanzeige des Trägers belegt, Mitgliedschaft bestätigt. Die Ostsachsen-Liste kann einige Jahre alt sein.
- **Herzkatheter:** 17 Häuser über das Zertifikat „Chest Pain Unit“ (verlangt 24-h-Katheter), die übrigen über die eigene Seite oder über Notfallstufe 2/3 (die G-BA-Regel verlangt dort jederzeit verfügbare PCI). Bei Hoyerswerda, Dölau, Hof, Köthen und Weißenfels trägt nur diese Regel, keine Aussage des Hauses.
- **Thrombektomie:** Friedrichstadt, UKD, UKL, St. Georg, Borna und Chemnitz über Klinik- oder Pressetext. Zwickau, Cottbus, Bergmannstrost und UK Halle nur mittelbar: Die DSG verlangt von überregionalen Stroke Units mindestens 50 Thrombektomien im Jahr (früher 35).
- **Tele:** Bestätigt sind Zittau, Weißwasser, Niesky, Kamenz, Bautzen, Bischofswerda und Diakomed. Nur aus der Netzliste bekannt: Sebnitz, Radeberg, Freital, Pirna, St. Joseph-Stift, Wurzen, Grimma, Leisnig, Torgau, Oschatz, Delitzsch, Eilenburg. Folgenlos, weil `tele` kein Ziel mehr ist.

## 2. Widersprüche

| Haus | Ergebnis |
|---|---|
| Borna, Geburt | Plan Level 2, Register Schwerpunkt. Level 2 nur in älteren Zusatzquellen: bleibt `schwerpunkt` |
| Zwickau, Werdauer Straße | Notaufnahme seit 10.04.2026, Neurologie II seit 20.04.2026 in der Karl-Keil-Straße (Stadt Zwickau, Klinikum). Plan ist hier überholt, a richtig |
| Chemnitz, Herz | Herzkatheter und Chest Pain Unit am Küchwald, Notaufnahme Flemmingstraße. a und b richtig |
| Elisabeth Leipzig, Diakonissen Dresden, Geburt | Eigene Seite nennt perinatalen Schwerpunkt: `schwerpunkt` |
| St. Joseph-Stift, Werdau, Annaberg, Glauchau, Geburt | Schwerpunkt nicht sicher: vorsichtiger Wert `klinik` |
| Bautzen, Stroke Unit | Plan ja, Haus nennt nur Telemedizin, BKA ohne Stroke-Unit-Fälle: `tele` |

## 3. Veränderungen 2026

- **Kamenz:** Kreißsaal schließt Ende 2026 (Klinikseite). Richtig nicht eingetragen.
- **Zschopau:** Kreißsaal schließt Mitte 2027 (Freie Presse 09.10.2026, kma). Bis dahin offen, bleibt mit Hinweis. Danach streichen.
- **Weißwasser:** keine Geburtshilfe im Plan, 5 Geburten im BKA. Richtig nicht eingetragen.
- **St. Carolus Görlitz:** Notaufnahme seit 01.10.2026 geschlossen (bibliomedmanager.de). Richtig `false`.
- **Ebersbach:** Intensivstation und Herzkatheter seit Mitte August 2026 geschlossen, keine Notaufnahme.
- **Weißer Hirsch, Schkeuditz:** keine Notaufnahme, richtig `false`.
- **Annaberg:** Herzkatheter seit 01.11.2026 rund um die Uhr.

## 4. Notaufnahme ja/nein

Die 12 Abweichungen aus a.md: 7 bestätigt (Rabenstein ja; Frauen-/Kinderklinik Chemnitz, Küchwald, Ebersbach, Robert-Koch Leipzig, Bad Düben, Dippoldiswalde nein). 5 nicht zweitbestätigt, aber plausibel und nicht im Plan (Hautklinik Plauen, drei Tageskliniken, Ärztehaus Riesa; alle nein). Bei Bad Düben nennt ein PDF des Hauses von 2022 noch eine Notaufnahme, der BKA keine Notfallstufe.
Stichprobe 15 (Startwert 20261226, `random.Random(20261226).sample`): 15 bestätigt. Zusätzlich St. Carolus, Zwickau Werdauer Straße, Schkeuditz: 3 bestätigt.

## 5. Telefonnummern

UKL (4 Nummern), Zentralen Delitzsch und Eilenburg: 6 von 6 bestätigt. Stichprobe 30 (Startwert 20261226): 30 von 30 auf der Website des Trägers wiedergefunden, zum Teil auf derselben Website wie die Erstquelle. Ob dort jemand abnimmt, ist nicht geprüft.

## 6. Weitere Stichproben (Startwert 20261226)

| Angabe | geprüft | bestätigt | nicht entscheidbar |
|---|---|---|---|
| Stroke-Stufe | 10 | 8 | 2 (Leisnig, St. Joseph-Stift: nur `tele`) |
| Geburt-Stufe | 10 | 7 | 3 (Borna, Werdau, St. Joseph-Stift: Kreißsaal sicher, Stufe strittig) |
| Kinderklinik | 10 | 10 | 0 |
| Psychiatrie | 10 | 10 | 0 |
| Neurochirurgie | 8 (alle) | 8 | 0 |

Zschopau, Stroke Unit: Plan und die Seite der Anästhesie nennen sie, der BKA zählt nur 43 Fälle, kein DSG-Zertifikat. Formal zweifach belegt, bleibt `ja` mit Hinweis. Das ist die schwächste Stroke-Angabe im Bestand.

## Alle Abweichungen (umgesetzt in entscheid.json)

| Haus | Angabe | Befund | Zweite Quelle | Empfehlung |
|---|---|---|---|---|
| Zittau | Herz 24 h | falsch: Beleg gilt für Ebersbach, Labor dort zu | https://klinikum-oberlausitzer-bergland.de/leistungen/klinik-fuer-innere-medizin-1/ | ändern auf `pci` |
| Ebersbach | Tele-Schlaganfall, Nummer „Notaufnahme“ | falsch: keine Notaufnahme mehr | https://klinikum-oberlausitzer-bergland.de/leistungen/notfallaufnahme/ | entfernen |
| Döbeln | Herz 24 h | nur Selbstauskunft, Stufe 1 | https://klinikum-doebeln.de/unsere-leistungen/kliniken/internistische-klinik/ | ändern auf `pci` |
| Wittenberg | Herz 24 h | nur Selbstauskunft, Stufe 1 | keine gefunden | ändern auf `pci` |
| Wittenberg, Zeitz | Trauma lokal | nur ein Netzwerkbericht | keine gefunden | entfernen |
| Bischofswerda | Trauma lokal | nur Klinikseite, fehlt in der Netzwerkliste | https://leiteinrichtung-tnw-os.de/netzwerkpartner/ | entfernen |
| Torgau | Trauma regional | Klinikseite regional, Verzeichnis lokal | Deutsches Krankenhaus-Verzeichnis | ändern auf `ltz` |
| Dölau | Thrombektomie | Verzeichnis: „Kooperation mit Martin-Luther-Universität“ | https://www.deutsches-krankenhaus-verzeichnis.de/app/portrait/41801d951be637bc/ausstattung | `tx` entfernen |
| Bautzen | Stroke Unit | siehe Abschnitt 2 | https://www.sos-net.de/das-netzwerk/struktur/sos-telenet-mit-kooperationskliniken | ändern auf `tele` |
| St. Joseph-Stift, Werdau, Annaberg, Glauchau, Borna, Elisabeth, Diakonissen Dresden | Geburt-Stufe | siehe Abschnitt 2 | siehe Abschnitt 2 | festgelegt |
| Diakomed | Tele | DSG-zertifizierte Tele-Stroke-Unit bis 16.09.2028, 198 Fälle | https://www.dsg-info.de/stroke-units-neurovaskulaere-netzwerke/ | ändern auf `telesu` |
| Annaberg | Herz | 24 h seit 01.11.2026 | https://www.erzgebirgsklinikum.de/haus/annaberg/kliniken/klinik-fuer-innere-medizin-i/ | ändern auf `pci24` |
| Senftenberg | Herz | 24-h-Team und Chest Pain Unit | https://www.sana.de/niederlausitz/herzwochen-2026 | ändern auf `pci24` |
| Pirna | Trauma fehlte | Netzwerkliste, BKA-Zertifikat | https://leiteinrichtung-tnw-os.de/netzwerkpartner/ | ergänzt `ltz` |
| Gera | Herz 24 h, Thrombektomie fehlten | Klinikseiten, Stufe 3, DSG | https://www.waldklinikumgera.de/fachbereiche-praxen/zentren/stroke-unit/ | ergänzt |
| Altenburg | Thrombektomie fehlte | „rund um die Uhr“ laut Klinikseite, DSG | https://www.klinikum-altenburgerland.de/medizin-und-pflege/kliniken-altenburg/Klinik-fuer-neurologie/neurologische-intensivstation-stroke-unit.html | ergänzt |
| UKD | Nummer Kindernotaufnahme | Kinderklinik nennt 0351 458-2267, Übersichtsseite -7050 | https://www.uniklinikum-dresden.de/de/das-klinikum/kliniken-polikliniken-institute/kik/patienten-besucher/notfallnummern | ändern auf -2267 |

Bewusst nicht ergänzt, weil nur eine Quelle: Trauma Hoyerswerda, Radeberg, Sebnitz, Marktredwitz, Hof; Tele Mittweida, Obergöltzsch, Stollberg.

## Bilanz

Prüfpunkte 1, 4 und 5 (126 + 30 + 36): **192 Angaben geprüft, 165 bestätigt, 2 falsch, 25 nicht entscheidbar.** Von den 25 betreffen 7 sicherheitsrelevante Angaben, sie sind zurückgenommen oder entfernt. Die Stichproben aus Abschnitt 6 (48 geprüft, 43 bestätigt, 5 nicht entscheidbar) überschneiden sich zum Teil damit und sind nicht eingerechnet.

Nicht prüfbar oder nicht geprüft:

- DGU-Traumaregister (nicht erreichbar), aktuelle Zertifikate daher nur mittelbar.
- Ob eine Nummer besetzt ist und ob ein Haus im Moment aufnimmt.
- Telefonnummern außerhalb der Stichprobe, Fachabteilungen (`fach`), Kinder-Intensivstation (`its`), Kinderchirurgie (`chir`).
- Notaufnahmen außerhalb der Stichprobe: Alle mit `true` haben im BKA eine Notfallstufe (Ausnahme Rabenstein, dort Klinikseite), Einzelprüfung fand nicht statt.
- Tschechische und polnische Häuser.

`entscheid.json` wurde mit `profile.py` probeweise zusammengeführt (Ausgabe außerhalb des Repos): 0 Widersprüche, 0 verworfen. `data/profile.json` und `widersprueche.md` sind noch auf dem alten Stand und müssen neu erzeugt werden.
