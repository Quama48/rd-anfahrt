# Recherche b: Fachregister und Telefonnummern

Abruf aller Quellen am 26.12.2026. Daten in `b.json`, dort steht zu jeder Angabe die Quelle (Schlüssel aus `quellen` oder URL). Was nicht belegt war, fehlt und steht unter `offen`.

## Vorgehen

Register zuerst, dann Klinikseite, dann Deutsches Krankenhaus-Verzeichnis (DKV, Berichtsjahr 2024). Der Krankenhausplan Sachsen 2026 Teil III (Stand 01.01.2027) diente als Gegenprobe. Zahlen gelten für Sachsen, dahinter die deutschen Nachbarhäuser.

## Stand je Register

| Register | Quelle | Sachsen | Nachbarn |
|---|---|---|---|
| Schlaganfall | DSG-Liste (01.12.2026), SOS-TeleNET, TESSA | 36: 6 überregional, 9 regional, 20 tele, 1 ohne Zertifikat (Chemnitz) | 8 |
| Thrombektomie | DKV „24 h: Ja“; Chemnitz: Klinikseite; Uniklinikum Dresden: Qualitätsbericht 2023 | 7 | 4 |
| Trauma | Klinikseiten, DKV-Zertifikate, TNW Sachsen-Anhalt | 36: 6 überregional, 10 regional, 20 lokal | 11 |
| Herz | DKV-Ausstattung, DGK-Liste der Chest Pain Units (13.11.2026) | 21: 18 mit 24-h-Katheter, 3 ohne Beleg für 24 h; 10 Chest Pain Units | 15 |
| Geburt | perinatalzentren.org, sonst Krankenhausplan | 30: 3 Level 1, 4 Level 2, 19 Schwerpunkt, 4 Geburtsklinik | 11 |
| Kinder | Klinikseiten, Krankenhausplan | 12, davon 11 mit eigener Kindernotaufnahme | – |
| Verbrennung | DGV-Liste | 3, davon 2 nur für Kinder | 2, davon 1 nur für Kinder |

## Zweifel

- **DGU-Register nicht erreichbar.** Die Traumastufen sind Selbstauskünfte der Häuser oder Netzwerkangaben, teils älter (Diakonissenkrankenhaus Dresden: Flyer 2017, Zertifikat laut DKV bis 01.2028). Häuser ohne belegte Stufe fehlen, das heißt nicht „kein Traumazentrum“.
- **24-h-Herzkatheter** beruht meist auf der DKV-Selbstauskunft für 2024. Aue, Plauen, Pirna bestätigen es auf der eigenen Seite.
- **Chemnitz:** Das DKV führt Flemmingstraße und Küchwald gemeinsam. Katheter und Chest Pain Unit stehen hier bei Küchwald, weil die Klinikseite sie dort verortet.
- **Universitätsklinikum Leipzig:** Seite nicht direkt abrufbar. Telefonnummern und Kindernotaufnahme nur aus Suchmaschinen-Auszügen. Gleiches gilt für die Zentralen Delitzsch und Eilenburg. Vor Nutzung gegenprüfen.
- **perinatalzentren.org** ist Selbsteinstufung. Bei Weißwasser und Borna widerspricht der Krankenhausplan (siehe `offen`).
- **Ändert sich gerade:** Weißer Hirsch ohne Innere Medizin seit 23.12.2026; Geburtshilfe Kamenz schließt zum Jahresende 2026; Zschopau laut Presse gefährdet.
- **Abweichung vom Format:** `brand.lvl = "kinder"` für Zentren, die nur Kinder aufnehmen. `tools/profile.py` kennt den Wert.
- **Telefon:** Die Nummern wurden maschinell in den gespeicherten Seiten- und Verzeichnistexten wiedergefunden (nicht je zitierter Seite getrennt), die Helios-Nummern durch zweiten Abruf bestätigt. Ausnahme: Universitätsklinikum Leipzig, Notaufnahme und Kreißsaal. Angerufen wurde niemand.
