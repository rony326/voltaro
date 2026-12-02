# Leitungsführung mit Hindernissen

Entwurf vom 02.12.2026, freigegeben am 02.12.2026 (Weg A).

## Anlass

Bildschirmfoto vom 02.12.2026: Die Leitung von −1T2 `1+` (Anschluss zeigt nach unten) zum Miniserver `+24V` (liegt höher, Anschluss zeigt nach oben) läuft zuerst durch den Kasten des Netzteils nach oben und dann auf seiner Oberkante entlang.

Ursache: Die selbsttätige Führung (`route` in `shared/src/geometry.ts`) kennt keine Hindernisse. Bei zwei senkrechten Anschlüssen legt sie das waagrechte Stück auf halbe Höhe zwischen beide Enden, auch wenn das hinter einem Anschluss liegt oder durch ein Symbol führt. Leitungen ohne Zwischenpunkte werden bei jedem Zeichnen neu so berechnet.

## Ziele, Nichtziele, Fehlschläge

- **Ziele:** Eine neue Leitung verlässt jeden Anschluss zuerst in seiner Richtung (mindestens 2,5 mm). Sie führt nicht durch Symbole, nicht auf Rahmen, Schienen oder anderen Leitungen entlang, hat möglichst wenige Knicke und bleibt im 2,5-mm-Raster. Mehrpolige Leitungen laufen weiter parallel im Polabstand.
- **Nichtziele:** Bestehende Leitungen umlegen, ein Autorouter für ganze Seiten, Kreuzungen ganz vermeiden (Kreuzen ist erlaubt, nur teurer).
- **Fehlschlag, auch wenn es technisch läuft:** Bestehende Pläne oder freigegebene Revisionen sehen anders aus; zwei Benutzer sehen dieselbe Leitung verschieden; Ziehen einer Leitung ruckelt (Messung mit `scripts/measure-wires.ts`).

## Ansätze

| Weg | Vorgehen | Abwägung |
|---|---|---|
| **A (empfohlen)** | Die Führung wird beim Zeichnen **einmal** berechnet und als Zwischenpunkte gespeichert, mit Merker «selbsttätig». Bestehende Leitungen ohne Merker behalten die heutige Führung. | Bestand und Revisionen bleiben gleich, alle sehen dasselbe, kein Rechenaufwand beim Zeichnen der Seite. Braucht ein neues Feld (Schemaversion 11). |
| B | Die Führung wird wie heute bei jedem Zeichnen berechnet, nur klüger. | Ohne Schemaänderung, aber **alle** bestehenden Leitungen und freigegebenen Revisionen ändern ihr Aussehen; eine Leitung springt, wenn jemand nebenan ein Symbol setzt. Verworfen. |
| C | Nur die Regel «zuerst in Anschlussrichtung» in `route` ergänzen, ohne Hindernisse. | Klein, behebt das Bild vom 02.12., ändert aber ebenfalls Bestand und Revisionen und weicht Symbolen weiterhin nicht aus. Verworfen. |

## Gestaltung (Weg A)

### Suche

- Neue Funktion `findRoute` in `shared/src/routing.ts` (kein DOM, kein Node): Suche nach dem günstigsten rechtwinkligen Weg (A*) im 2,5-mm-Raster, begrenzt auf ein Fenster um beide Enden und die Zwischenpunkte (plus 20 mm Rand, höchstens das Zeichenfeld).
- **Kosten:** Länge, dazu je Knick ein Zuschlag (etwa wie 10 mm Weg) und je Kreuzung mit einer Leitung ein Zuschlag (etwa wie 5 mm).
- **Gesperrt:** jedes Symbol samt Rand (Umriss aus `scene.ts`), Kennzeichen, Kenndaten, Anschlussnamen und freie Texte, fremde Anschlüsse und Verbindungspunkte; Entlanglaufen auf Leitungen, Schienen, Symbolrahmen und Blattrahmen. Kreuzen von Leitungen und Schienen ist erlaubt, Abbiegen auf ihnen nicht (sähe wie ein Abzweig aus).
- **Anschlüsse:** Der erste und letzte Schritt geht in Anschlussrichtung, mindestens 2,5 mm. Schienen- und Leitungsabgriffe haben keine Richtung.
- **Einfache Führung zuerst:** Genügt der Weg der bisherigen Führung (`route`) allen Regeln, bleibt er (gewohntes Bild, Z-Form mit dem Querstück auf halber Höhe); gesucht wird nur, wo er gegen eine Regel verstösst. Ergänzt bei der Umsetzung, weil die Suche bei gleichen Kosten sonst andere, ungewohnte Formen wählt.
- **Kein Weg gefunden** (zugebaut oder Fenster zu klein): Rückfall auf die heutige Führung, damit Zeichnen nie scheitert.
- Gleiche Eingaben geben immer denselben Weg (feste Reihenfolge bei Gleichstand).

### Speichern

- Das Ergebnis landet in den bestehenden Zwischenpunkten `via`. Neues Feld `routed: 'auto' | null` an der Verbindung: `auto` heisst «von der Suche gesetzt», fehlt es, gelten die Punkte als von Hand gesetzt bzw. die Leitung als heutige Führung.
- Schemaversion 10 → 11, Migration ohne Umformung, Testdatei `fixtures/v10.voltaro`. Ältere Programmstände behalten das Feld (lockeres Schema) und zeigen die Leitung mit ihren Zwischenpunkten richtig an. `MIN_CLIENT_SCHEMA` bleibt.

### Wann gesucht wird

- Beim Zeichnen einer Leitung (auch in der Vorschau am Zeiger) und für jedes Paar beim mehrpoligen Verbinden (das erste Paar wird gesucht, die übrigen laufen wie heute parallel dazu; versperrt das einen Pol, wird dieser einzeln gesucht).
- Klickt der Benutzer selbst Zwischenpunkte, verbindet die Suche nur die Abschnitte dazwischen.
- **Verschieben von Symbolen:** Leitungen mit `routed: 'auto'`, die am verschobenen Symbol hängen, werden im selben Befehl neu gesucht. Von Hand geführte Leitungen bleiben wie heute.
- Wer ein Teilstück zieht, macht die Leitung zu einer von Hand geführten (`routed` fällt weg).
- «Verlauf zurücksetzen» sucht neu und setzt `routed: 'auto'`. Das ist auch der Weg, eine bestehende Leitung auf die neue Führung umzustellen.

### Leistung

Die Suche läuft nur beim Zeichnen und Verschieben, nicht beim Darstellen der Seite. Messung mit `scripts/measure-wires.ts` (Ziehschritte auf einer Seite mit 200 Leitungen) vor und nach der Änderung; Ziel: Median unter 16 ms je Ziehschritt.

## Prüfung

- Test: Das Bild vom 02.12. (Netzteil unten an Miniserver oben) führt aussen um das Netzteil herum, nie durch einen Kasten.
- Test: Jeder Weg beginnt und endet in Anschlussrichtung, liegt im Raster, läuft nicht auf einer anderen Leitung oder Schiene entlang.
- Test: Bestehende Leitung ohne `routed` zeichnet gleich wie vorher (Beispielprojekt Bild für Bild unverändert).
- Test: Verschieben eines Symbols sucht nur `auto`-Leitungen neu; von Hand geführte behalten ihre Punkte.
- Test: mehrpolig parallel im Polabstand, ohne Überdeckung (bestehender Test über alle Bibliotheken).
- Migration v10 → v11 mit Testdatei.
- Bild zur Abnahme: Bildschirmfoto-Fall vorher/nachher.

## Entscheide des Auftraggebers (02.12.2026)

1. Weg A: ja.
2. `auto`-Leitungen werden beim Verschieben eines Symbols neu gesucht: ja (ebenso beim Drehen und Spiegeln).
3. Kennzeichen und Kenndaten dürfen **nicht** überquert werden: Sie gelten wie Anschlussnamen und freie Texte als Hindernis.

Dazu: Auf dem Bildschirmfoto waren +24V und GND kein Kurzschluss, sondern zwei Leitungen übereinander.
