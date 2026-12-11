# RD Anfahrt Sachsen

Offline-Web-App (PWA) für das iPhone: Anfahrtspunkte für den Rettungsdienst in ganz Sachsen.
Favoriten oben, danach die nächsten Punkte zum aktuellen Standort. Navigation per Google Maps,
optionaler Baustellen-Check mit Claude.

## Inhalt
- ~6.000 Punkte aus OpenStreetMap: Krankenhäuser (auch knapp hinter der Landesgrenze),
  Notaufnahme-Zufahrten, Rettungswachen, Hubschrauber-Landeplätze, Forst-Rettungspunkte,
  Pflegeheime, Autobahn-Anschlussstellen, Feuerwehr, Polizei, Schulen, Bahnhöfe.
- Eigene Punkte (Koordinaten, Google-Maps-Link oder aktueller Standort), Notizen, Favoriten.
- „Von hier sortieren“: Liste ab beliebigem Punkt sortieren (z. B. Unfallort → nächste Kliniken).
- Export/Import für Sicherung und Weitergabe an Kollegen (ohne API-Key).

## Datenschutz
- Kein Server, kein Konto, keine Statistik. Alles bleibt auf dem Gerät.
- Mit PIN: API-Key, eigene Punkte und Notizen verschlüsselt (AES-256-GCM, PBKDF2).
  Automatische Sperre nach 30 min im Hintergrund.
- Baustellen-Check sendet an Claude nur: Startbereich (Ortsname, auf ~1 km gerundet),
  Zielname (bei eigenen Punkten nur gerundeter Bereich) und Gemeinden im Korridor.
- Google Maps bekommt erst beim Tippen auf „Navigation“ das Ziel.

## Baustellen-Check
1. Amtlich & kostenlos: Autobahn GmbH (A4, A13, A14, A17, A38, A72) im 3-km-Korridor.
2. Lokale Berichte: Claude Sonnet 5.5 (Aufwand „niedrig“, max. 3 Websuchen,
   beschränkt auf 44 regionale Medien-/Behördenseiten). Sparmodus: Haiku 5.5.
- Ergebnisse werden 3 h gespeichert (erneute Abfrage gleiche Strecke = kostenlos).
- Kosten werden in den Einstellungen pro Monat geschätzt angezeigt.

## Daten aktualisieren
Die Rohdaten kommen per Overpass-API aus OpenStreetMap (© OpenStreetMap-Mitwirkende, ODbL).

Ohne Gewähr – ersetzt weder Leitstelle noch Fahrzeug-Navi.
