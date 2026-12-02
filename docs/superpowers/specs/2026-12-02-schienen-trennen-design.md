# Schienen auftrennen (kurzer Entwurf)

Stand: 03.12.2026, umgesetzt, wartet auf Abnahme (Entwurf vom 02.12.2026). Weg A vom Auftraggeber am 02.12.2026 gewählt.

## Absicht

Schienen setzen sich auf Folgeseiten desselben Schranks selbsttätig fort, sobald sie dasselbe Potenzial tragen. Mit zwei
24-V-Netzteilen im Schrank sind es aber zwei getrennte Kreise. Man muss einen Strang vom Rest lösen können, ohne beim
Platzieren des Schienensatzes im Voraus daran zu denken. [A]

## Ziele

1. Eine bestehende Schiene lässt sich in den Eigenschaften einem **neuen** Potenzial zuweisen (heute nur bestehende). [A]
2. Wahlweise nimmt der Befehl alle gleichnamigen Schienen dieses Strangs auf den folgenden Seiten desselben Schranks mit. [V]
3. Fortsetzungspfeile, Verweise, Netzliste und Klemmenplan folgen ohne Zusatzarbeit, weil sie das Potenzial auswerten. [V]

## Nicht-Ziele

- Zwei getrennte Netze mit demselben sichtbaren Namen (Weg B, Schienengruppe neben dem Potenzial). Die Prüfung meldet gleichnamige Potenziale weiterhin.
- Zusammenführen und Löschen von Potenzialen (bleibt offen, Abschnitt 12, «Schienen»).
- Ändern von Leitungen mit von Hand gesetztem Potenzial: Sie behalten ihr Potenzial.

## Anti-Ziel

Ein Abgriff hängt nach dem Trennen an einer Schiene mit anderem Potenzial als seine Leitung, ohne dass es auffällt.
Abgriffe gehören der Schiene (`junctions.railId`) und wandern mit; Leitungen ohne eigenes Potenzial übernehmen es aus dem
Netz, Leitungen mit eigenem Potenzial bleiben stehen und lösen bei Widerspruch die bestehende Prüfung aus. [V]

## Randbedingungen

- Keine Schemaänderung: `rails.potentialId` und `createPotential` gibt es schon. Rein ergänzend.
- Befehl in `shared/src/rails.ts` (Besitzer der Schienenbefehle), Texte in `shared/src/texts.ts`, Undo als geprüfter Umkehrbefehl.
- Der Befehl berührt Index- und Seitendokumente; wie `placeRailSet` erst alles prüfen, dann schreiben, Sperren (`ctx.guard`) je Seitendokument beachten.
- Freigegebene Revisionen und gesperrte Schränke ändern sich nicht.

## Ansätze

- **A (gewählt):** neues Potenzial anlegen, Schiene(n) umhängen. Klein, ohne Schemaänderung. Potenzial wird beim Trennen sichtbar benannt.
- **B:** Schienengruppe neben dem Potenzial, beide Netze heissen gleich. Schemaänderung, Eingriffe in Fortsetzung, Netzliste, Klemmenplan und Prüfung; Verweise wie «24V DC → 13.1» blieben mehrdeutig. Verworfen.

## Entwurf

- `splitRailPotential({ indexDoc, pageDoc, later }, ctx, railId, name)` (`later`: Seitendokumente der späteren Stromlaufplan-Seiten; die eigene Seite wird ignoriert):
  - legt ein Potenzial mit dem gewünschten Namen an und übernimmt Linienart, Abgriffart und Farbe des bisherigen (Entscheid: so sieht das zweite Netzteil zuerst gleich aus; Farbe lässt sich danach ändern). [V]
  - hängt die gewählte Schiene daran. Mit `later`: auch alle Schienen mit dem bisherigen Potenzial auf späteren Seiten **desselben Schranks**. Der Name ist vorbelegt mit dem bisherigen plus Zähler (`24V DC 2`) und frei änderbar; ein schon lebendes gleichnamiges Potenzial wird wie beim Schienensatz **nicht** still verwendet, sondern der Befehl lehnt mit Hinweis ab. [V]
- Oberfläche: In `RailDetails` (Eigenschaften der Schiene) Feld «Name des neuen Potenzials», zwei Knöpfe «Nur diese Schiene abtrennen» und «Ab hier für alle folgenden Seiten abtrennen». Sichtbar nur mit Schreibrecht. Die Folgeseiten werden erst beim Klick auf «Ab hier …» geöffnet (nicht schon beim Wählen der Schiene); bis alle geladen sind, erscheint «Folgeseiten werden geladen …», dann läuft der Befehl einmal. Eine Namensänderung oder ein Wechsel der Auswahl bricht das Warten ab.
- Hinweis bei «Schienen der Vorseite übernehmen»: nicht nötig, die Kopie übernimmt das bisherige Potenzial der Vorseite; wer dort getrennt hat, hat auch dort das neue.

## Dem Bauenden überlassen

Genaue Beschriftung der Knöpfe, Platz im Eigenschaftenfeld, Reihenfolge der Seiten über `railPages` bzw. die Seitenfolge des Schranks.

## Prüfung (Tests)

Zuerst fehlschlagend: (1) Trennen einer Schiene ändert nur deren Potenzial, Fortsetzung der Nachbarseite entfällt; (2) «ab hier» nimmt Folgeseiten des Schranks mit, nicht Seiten anderer Schränke und nicht die Vorseiten; (3) Abgriffe folgen; (4) gleichnamiges Potenzial wird abgelehnt; (5) Undo stellt den alten Stand her; (6) gesperrter Schrank und Rolle ohne Schreibrecht ändern nichts.
