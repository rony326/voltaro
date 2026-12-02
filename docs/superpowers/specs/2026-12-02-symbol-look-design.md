# Symbol-Look kompakt und mittig im Pfad

Entwurf vom 02.12.2026. Vergleichsbild: Artefakt «Symbol-Look kompakt» (Variante B gewählt).

## Anlass

Der Auftraggeber findet das Schema unruhig: Die Symbole sind unterschiedlich gross und gezeichnet, und mehrpolige Geräte stehen nicht mittig im Pfad. Heute liegt der erste Pol im Einfügepunkt, und «Spalte mittig» legt den Anschluss ganz links in die Pfadmitte (`columnOffset`, `page.ts`). Einpolige Symbole sehen darum sauber aus, mehrpolige stehen nach rechts versetzt, und Leitungen zum Netzteil laufen mit Knicken.

Ziel: Alle Symbole haben einen einheitlichen, kompakteren Look. Jedes Symbol steht mittig im Pfad, und die Pole übereinanderliegender Geräte stehen genau untereinander.

## Entscheide des Auftraggebers

1. **Feste Plätze je Leiter**, gemessen ab Pfadmitte: L1 −5, L2 0, L3 +5, N +10, PE +15 mm. Drehstromgeräte stehen damit genau mittig, mit N und PE wachsen sie nach rechts. Einpolige Symbole: L auf der Mitte; 1P+N: L 0, N +5. («das passt so»)
2. **Look B «Kompakt»**: Schaltgeräte 10 mm hoch (Anschlüsse bei ±5 mm), Auslöser-Kästchen beim LS bleiben, Kenndaten unter dem Kennzeichen; Gerätekasten 12,5 mm hoch, Netzanschlüsse auf den festen Plätzen, Anschlussnamen innen; Klemmen im Block 5 × 5 mm.
3. **Umfang** («passt»):
   - Grundbibliothek (`library.ts`): neu nach B.
   - Klemmenblöcke (`BLOCK_BOX`): neu nach B.
   - Einfache Gerätekästen (`deviceBox` ohne `groups`: Netzteile und Zähler, DMX4ALL, Waveshare, LOGO!, KNX, WAGO-Schemasymbole): neu nach B.
   - Loxone: Aussehen nach dem Muster bleibt, nur mittig in den Pfad.
   - WAGO-Fronten (`wago-view:`): unverändert, masshaltig.
   - Importierte QElectroTech- und SVG-Symbole: unverändert.
4. **Weg 1**: Das Symbol gibt seine Pfadmitte selbst an (neues Feld `pathX`). Verworfen: Mitte aus Anschlussnamen ableiten (rät falsch bei LOGO!, DMX, WAGO), Liste «neuer» Symbole im Code (unsauber, für Importe nicht steuerbar).

## Ansätze

| Weg | Vorgehen | Abwägung |
|---|---|---|
| **1 (gewählt)** | Feld `pathX` im Symbol; «Spalte mittig» richtet sich danach, alte Symbole wie bisher | Eindeutig, gilt für alle Familien und später für eigene Symbole; braucht Schemaversion 10 |
| 2 | Mitte aus Anschlussnamen (L1, 1, 3 …) | Ohne Schemaänderung, aber falsch bei fremden Namen |
| 3 | Neue Symbole am Einfügepunkt ausrichten, «neu» per Liste | Ohne Feld, aber Liste im Code und für Importe nicht steuerbar |

## Ziele, Nichtziele, Fehlschläge

- **Ziele:** einheitliche Masse und Strichführung, Pole übereinander, Symbole mittig, gerade Leitungen von Schutzorgan zu Gerät oder Klemmen.
- **Nichtziele:** Umstellen gesetzter Symbole («Symbol aktualisieren»), neue Symbole, Prüfung gegen IEC 60617, Änderungen am Loxone-Muster oder an den WAGO-Fronten.
- **Fehlschlag, auch wenn es technisch läuft:** Bestehende Projekte oder freigegebene Revisionen sehen anders aus oder verlieren Leitungen; Anschlusskennungen ändern sich (Kanalzuordnung, Netzliste und Klemmenplan hängen daran); Kenndaten oder Kennzeichen überdecken Leitungen.

## Gestaltung

### Masse (gemeinsames Stilmodul)

Neues Modul `shared/src/symbol-style.ts` mit allen Massen, damit alle Familien aus einem Guss sind und spätere Anpassungen an einer Stelle geschehen:

- Polabstand 5 mm (`P`, wie `BLOCK_PITCH` und `RAIL_PITCH`), feste Plätze `SLOT = { L1: -500, L2: 0, L3: 500, N: 1000, PE: 1500 }`.
- Schaltglieder (Kontakte, LS, FI, FI/LS, Sicherungen, Taster, Schalter, Spulen, Überspannungsableiter, Hauptkontakte, Hauptschalter, Überlastrelais, Kanalkontakt): Anschlüsse bei y = ±5 mm.
- Grössere Geräte (Motoren, Frequenzumrichter, Transformator, Meldeleuchte, Sensor, Switch, Netzteil der Grundbibliothek, Motorschutzschalter): Anschlüsse bei ±7,5 mm, wo das Bild es zulässt, sonst ±10 mm (heute ±10 bis ±12,5).
- Gerätekasten: 12,5 mm hoch, wenn nur oben und unten Anschlüsse liegen; mit seitlichen Anschlüssen so hoch wie nötig im 5-mm-Raster. Breite = Anschlussreihe + 2,5 mm je Seite, mindestens so breit, dass der Gerätename (1,8 mm) passt.
- Linienbreite wie heute (0,35 mm). Kennzeichen 3 mm wie bisher, links des ersten Pols; Kenndaten darunter (heutige Darstellung aus `placementShapes`).

### Pfadmitte und Pollage

- Grundsymbole: Einfügepunkt = Pfadmitte, `pathX = 0`. Pole auf den festen Plätzen (3P: −5/0/+5; 3P+N: −5/0/+5/+10; 1P: 0; 1P+N und FI 2-polig: 0/+5). Überspannungsableiter: PE unten mittig unter den Polen wie heute, auf 2,5-mm-Raster.
- Einfache Gerätekästen: Besteht die obere Reihe nur aus Netzleiternamen, liegen die Anschlüsse auf festen Plätzen: dreiphasig (`L1`, `L2`, `L3`, `N`, `PE`) wie oben, einphasig (`L`, `N`, `PE`) bei 0, +5 und +10 mm wie 1P+N. Sonst steht die Reihe mittig. Die untere Reihe steht mittig. `pathX = 0`, der Kasten umschliesst beide Reihen.
- Loxone (`groups`): Zeichnung unverändert, nur `pathX` = waagrechte Mitte des Kastens (Annahme des Entwurfs, siehe unten).
- Klemmenblöcke: Das Kästchen wird 5 × 5 mm, Anschlüsse am Rand (±2,5 mm). Beim Setzen eines Blocks gilt: Beginnt er mit einem Netzleiternamen, liegt jede Klemme mit Netzleiternamen auf ihrem Platz; sonst steht der Block mittig.

### Schema und Ausrichtung

- `symbolSchema` erhält `pathX: z.number().int().optional()` (1/100 mm, auf 250 gerundet). `SCHEMA_VERSION` 9 → 10, Migration ohne Umformung, Testdatei `packages/shared/test/fixtures/v9.voltaro`. Ältere Programmstände ignorieren das Feld (Zod entfernt Unbekanntes) und richten wie bisher aus; `MIN_CLIENT_SCHEMA` bleibt.
- `columnOffset` (`page.ts`): Trägt mindestens eine Darstellung ein `pathX`, gilt der kleinste umgerechnete Wert (`pos` + gedrehtes und gespiegeltes `[pathX, 0]`); sonst die bisherige Regel. Für Blöcke liefert `terminal-blocks.ts` den Versatz nach der Regel oben.
- Symbolformat (`docs/symbolformat.md`) und PLAN §9 nennen `pathX`; das Bearbeiten eigener Symbole bietet das Feld nicht an (nicht Teil dieser Arbeit).

### Versionen und Bestand

- Jedes geänderte Symbol erhält `version + 1` (Grundbibliothek mit `v2` dann 3, sonst 2; Gerätekästen je Familie). Anschlusskennungen (`pin.id`) und -namen bleiben unverändert; nur Lage und Zeichnung ändern sich.
- Gesetzte Symbole behalten ihre eingefrorene Kopie (`id@version`) und ihre bisherige Ausrichtung. Freigegebene Revisionen bleiben unverändert.
- Beispielprojekt neu erzeugen (`scripts/make-example.ts`), Symbolverzeichnis und PDF zeichnen automatisch aus `scene.ts`.

## Prüfung

- Test: Jedes Grundsymbol und jeder einfache Gerätekasten hat `pathX`; Pole mit Netzleiternamen bzw. 1/3/5 liegen auf den festen Plätzen; Anschlüsse im 2,5-mm-Raster; Schaltglieder bei ±5 mm.
- Test: Anschlusskennungen jedes geänderten Symbols gleich wie in der Vorversion (Vergleich mit der alten Bibliothek aus dem Repo-Stand vor der Arbeit, als Testdaten festgehalten).
- Test: `columnOffset` mit und ohne `pathX`, gedreht und gespiegelt; Klemmenblock L1–PE und ein Block 1–4.
- Test: Migration v9 → v10 lädt die Testdatei unverändert.
- Leistung (`scripts/make-large.ts`) unverändert.
- Bild der umgezeichneten Familien zur Abnahme (wie beim Polabstand), dazu das Schema vom Bildschirmfoto neu gezeichnet.

## Dem Umsetzer überlassen

- Genaue Zeichnung der einzelnen Symbole in den genannten Massen, solange das Bild dem Vergleich B entspricht.
- Reihenfolge der Familien und Aufteilung in Commits.

## Annahmen des Entwurfs (vom Auftraggeber zu prüfen)

- Loxone-Pfadmitte = Mitte des Kastens, nicht Mitte der Anschlussreihe (die Reihen beginnen nach Muster 5 mm vom Rand).
- Einphasige Gerätekästen: `L` auf der Mitte, `N` +5, `PE` +10 mm (wie 1P+N, nicht auf den Drehstromplätzen).
- Anschlussnamen werden weiterhin von der Szene gezeichnet; ihre Grösse bleibt.

## Umgesetzt

Umgesetzt am 02.12.2026 auf dem Zweig `symbol-look`. Während der Umsetzung entschieden (dem Auftraggeber bei der Abnahme zu zeigen):

- **Gerätekästen, Reihe nur aus `N`/`PE` oder mit doppelten Namen:** steht mittig. Die festen Plätze gelten nur, wenn die Reihe aus verschiedenen Netzleiternamen mit mindestens einem Aussenleiter besteht; sonst läge kein Leiter auf der Pfadmitte (`N PE` dreiphasig auf +10/+15 mm) bzw. zwei Anschlüsse auf demselben Platz.
- **Gerätekästen, seitliche Anschlüsse:** 2,5 mm vor dem Rand, der erste 7,5 mm unter der Oberkante, weitere je 5 mm darunter; der Kasten wächst dafür in Schritten von 5 mm (ein seitlicher Anschluss: 12,5 mm hoch).
- **Überspannungsableiter:** PE mittig unter den Polen (wie bisher, auf 2,5-mm-Raster), nicht auf dem PE-Platz +15 mm.
- **Motor dreiphasig:** PE als seitlicher Anschluss rechts bei x = +10 mm (nicht +15 mm), auf halber Höhe.
- **Sensor (3-Leiter):** `BN` und `BU` auf der Pfadmitte (oben bzw. unten), `BK` bei +5 mm.
- **Motor einphasig:** `U1` und `U2` bei 0 und +5 mm.
- **Switch:** `+` und `−` bei 0 und +5 mm.
- **Klemmenblock:** Ein Block mit `L2` zuerst ergab die Pfadmitte `-0`; jetzt 0. Die Grundlinie des Verwendungszwecks liegt unter dem 5-mm-Kästchen wie früher unter dem 7,5-mm-Kästchen 4,25 mm unter dem Kästchen; gesetzte Kästchen der Version 1 behalten ihre Lage.
- **Kennzeichen:** bleibt 3 mm wie bisher, für alle Symbole, auch alte (nicht 2,5 mm wie oben zuerst geplant).
- **Loxone:** Die Kastenmitte allein (bei allen Geräten 0) legte bei den meisten Geräten alle Anschlüsse 2,5 mm neben das Polraster. Jetzt ist `pathX` die Stelle im 5-mm-Raster der Anschlüsse oben und unten, die der Kastenmitte am nächsten liegt (bei Gleichstand die linke, also höchstens 2,5 mm daneben). Liegen obere und untere Reihe in verschiedenem Raster (12 Geräte, etwa RS485 Extension), gilt die Reihe mit mehr Anschlüssen, bei Gleichstand die obere. Ohne Anschlüsse oben und unten bleibt die Kastenmitte. Zeichnung und Anschlüsse unverändert (Version 4).

Versionen: Grundbibliothek je Symbol `version + 1`, Klemmenkasten 2, Gerätekästen Weidmüller, Waveshare, Siemens, KNX, WAGO-Schema 2, DMX4ALL 3, Loxone 4; WAGO-Fronten unverändert.

Abnahmebilder: `2026-12-02-symbol-look.png` (Schema vom Bildschirmfoto mit den neuen Symbolen) und `2026-12-02-symbol-look-symbole.png` (alle umgezeichneten Grundsymbole, rote Linie = Pfadmitte). Das Beispielprojekt ist mit den neuen Symbolen und mittigen Pfaden neu erzeugt.
