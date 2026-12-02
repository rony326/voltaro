# Symbolformat Version 1

Ein Symbol ist ein JSON-Objekt. Massgebend ist das Schema `symbolSchema` in `packages/shared/src/symbols.ts`.

| Feld | Inhalt |
|---|---|
| `format` | `1` |
| `id` | `bibliothek:name`, nur `a–z`, `0–9`, `-` |
| `version` | Ganze Zahl ab 1. Jede Änderung eines veröffentlichten Symbols erhöht sie |
| `name`, `category` | Anzeige und Suche |
| `letter` | Vorgeschlagener Kennbuchstabe; leer = kein Betriebsmittel |
| `geometry` | Liste von Formen |
| `pins` | `id`, `name`, `x`, `y`, `dir` (`up`/`right`/`down`/`left`), `required` |
| `pathX` | Optional, ganze Zahl im 2,5-mm-Raster (Vielfache von 250): x-Stelle, die «Spalte mittig» in die Pfadmitte legt |
| `tagAt` | Lage (`at`) und Ausrichtung (`anchor`) des Kennzeichens |
| `source`, `license`, `author` | Herkunft, Pflicht |
| `review` | `unverified` oder `verified` |

**Koordinaten:** ganze Zahlen in 1/100 mm, y nach unten, Ursprung = Einfügepunkt. Anschlüsse liegen im Raster von 250 (2,5 mm).

**Formen** (`t`):

- `line`: `pts`, optional `closed`, `fill`, `dash`, `w` (Linienbreite, Standard 35), `color`
- `circle`: `c`, `r`, optional `fill`, `color`
- `arc`: `c`, `r`, `from`, `to` in Grad, im Uhrzeigersinn ab der x-Achse
- `text`: `at` (Grundlinie), `text`, `size`, `anchor`, optional `vertical`, `color`

**Farbe:** `color` ist optional und nur als `#rrggbb` (Kleinbuchstaben) erlaubt; ohne Angabe schwarz. Eine Farbe gilt für Strich und Füllung. Das Schwarzweiss-PDF zeichnet alles schwarz. Eingeführt mit Schemaversion 9 (Migration ohne Umformung, Testdatei `packages/shared/test/fixtures/v8.voltaro`); Programmstände vor Version 9 lesen Symbole mit Farbe weiterhin und zeichnen sie schwarz.

**Pfadmitte (`pathX`):** Die x-Stelle des Symbols, die in der Mitte des Strompfads (der Spalte) liegt; das Symbol wird so verschoben, dass sie auf die Pfadmitte fällt. Ohne Angabe bleibt die Lage, wie sie ist. Der Wert liegt auf den festen Plätzen des 2,5-mm-Rasters (Vielfache von 250). Eingeführt mit Schemaversion 10 (Migration ohne Umformung, Testdatei `packages/shared/test/fixtures/v9.voltaro`); ältere Programmstände ignorieren das Feld. Das Bestandsabbild der Symbole vor der Umstellung liegt in `packages/shared/test/fixtures/symbols-before-look.json` (erzeugt mit `scripts/symbols-snapshot.ts`).

Rohes SVG ist nicht Teil des Formats. Drehen und Spiegeln: zuerst an der senkrechten Achse spiegeln, dann im Uhrzeigersinn drehen; Texte bleiben aufrecht, senkrechte (`vertical`, von unten nach oben gelesen) bleiben senkrecht. Beim Spiegeln wechselt nur bei waagrechten Texten `start` mit `end`. Ausnahme: Bei `pinLabels: none` drehen die Texte mit.

**Im Projekt:** Beim ersten Platzieren wird das Symbol unter `id@version` ins Strukturdokument kopiert. Spätere Änderungen der Bibliothek verändern bestehende Pläne nicht.

**Funktion:** steckt im Bibliotheksteil der Kennung (`…-coil:`, `…-contact:`, `…-terminal:`, `…-link:`, `…-view:`). `view` ist eine Ansicht ohne elektrische Bedeutung (Front) und nie Hauptdarstellung neben einem Schemasymbol. Eingebaute Symbole tragen ihre Funktion in `FUNCTIONS` (`symbols.ts`). Loxone- und DMX4ALL-Gerätekästen (`loxone:…`, `dmx4all:…`, `isChannelCarrier`) wirken wie eine Spule: Sie führen das Gerät an und tragen den Kontaktspiegel der Kanalkontakte (`basis:kanalkontakt`, Funktion Kontakt). Die Kanäle leitet `channels.ts` aus den Anschlussnamen ab (Loxone: `Qn.1`/`Qn.2`, `In`, `AIn` bzw. `AIn +`/`AIn -`, `AQn`, `Dim n`; Nano- und RGBW-Geräte je Symbol. DMX4ALL: `n.1`/`n.2` als «Relais n», `INn`, `ANALOGn`, `OUTn` je nach Gerät Dimmer- oder Analogausgang, `LEDn`, `PWMn`, Farbklemmen (R, G, B, W), DMX-Gruppen mit Vorsatz an Splittern, Mergern und Playern (`DMX+` vor `DMX-`); Regeln in `channels.ts`, Abschnitt 13 von `PLAN.md`). Nur Kanalträger bieten Kanäle an; ein anderes Gerät mit Namen wie `Q1.1` (Siemens LOGO!) nicht, weil es keinen Spiegel trägt. Die Zuordnung der Nano-Kanäle ist eigene Wahl und nicht gegengeprüft: Nano IO Air Q1 = `L'.1`/`L'.2`, Q2 = `L''.1`/`L''.2`; Nano 2 Relay Tree UP = `COMMON`/`UP`, DOWN = `COMMON`/`DOWN` (Kanalnamen UP/DOWN eigene Wahl); Nano Relay Air `Load`; Nano DI Tree I1 bis I6 = Klemmen 1 bis 6.

**Grundbibliothek:** `packages/shared/src/library.ts`, 41 selbst gezeichnete Symbole, `review: unverified`. Die Kennbuchstaben sind vom Auftraggeber bestätigt (IEC 81346-2:2019). Die Darstellung ist nicht gegen IEC 60617 geprüft.

**Gerätekasten** (`packages/shared/src/device-box.ts`): Rechteck mit frei benannten Anschlüssen im 5-mm-Raster. Optional nach dem Loxone-Muster (`docs/superpowers/specs/2026-11-30-loxone-muster.svg`): `groups` (Seite, erster Anschluss, Anzahl, Name, Balkenfarbe), `arrow` (Funktion im Pfeilschild rechts; der Gerätename steht dann unter dem Kennzeichen), `dashed` (gestrichelter Rahmen) und `contactsBetween` (Schliesser-Zeichen zwischen `….1` und `….2`) und `idOrder` (Reihenfolge der Seiten beim Nummerieren doppelter Namen). Mit Gruppen stehen die Anschlüsse als Klemmenkreis mit waagrechtem Namen, das Kennzeichen links oben, und der Kasten folgt den Massen des Musters: Anschlüsse im 5-mm-Raster ab 5 mm vom linken Rand (eine Reihe aus nur einer Gruppe, etwa ein Bus, mittig), Breite Anzahl Plätze × 5 mm + 5 mm, mindestens 25 mm, Höhe 32,5 mm, mit Schliesser-Zeichen 40 mm. Farben (`BOX_COLORS`): Versorgung und Digitaleingänge grün `#92d050`, Link blau `#1414e6`, Relais rot `#f01414`, Analog grau `#9a9a9a`, Bus schwarz `#111111`. Die Pfadmitte (`pathX`) ist mit Gruppen die waagrechte Kastenmitte. Ohne Gruppen gilt der kompakte Look: Einfügepunkt auf der Pfadmitte (`pathX: 0`), Kasten 12,5 mm hoch, obere Anschlüsse genau auf dem Rand (−7,5 mm), untere mit 2,5 mm Anschlusslinie (+7,5 mm), Anschlussnamen waagrecht innen am Rand, Gerätename 1,8 mm mittig, Kennzeichen links oben. Besteht die obere Reihe nur aus verschiedenen Netzleiternamen mit mindestens einem Aussenleiter, liegen ihre Anschlüsse auf den festen Plätzen (`L1` −5, `L2` 0, `L3` +5, `N` +10, `PE` +15 mm; einphasig `L` 0, `N` +5, `PE` +10 mm), sonst und unten stehen die Reihen mittig; eine Reihe nur aus `N` und `PE` steht mittig. Der Kasten reicht 2,5 mm über die äusseren Anschlüsse, breiter nur für den Gerätenamen. Seitliche Anschlüsse liegen 2,5 mm vor dem Rand im 5-mm-Raster ab 7,5 mm unter der Oberkante; der Kasten wächst dafür in Schritten von 5 mm. `version` setzt die Symbolversion (ohne Angabe 1); `arrow` und `contactsBetween` gelten nur mit Gruppen. Einfache Variante ohne Muster (DMX4ALL): `bars` mit denselben Angaben wie `groups` zeichnet Balken und Gruppennamen auf den kompakten Kasten; Anschlüsse, Masse und Kennzeichen bleiben. Gruppennamen stehen nur oben und unten zwischen Anschluss- und Gerätenamen, nicht breiter als ihr Balken (sonst verkleinert, unter 1 mm weggelassen); seitliche Gruppen erhalten nur den Balken.

**Loxone, Version 3:** Die Anschlüsse stehen wie im Muster (z. B. Miniserver oben Versorgung, Link, Tree, Digital- und Analogeingänge, unten LAN und Q1 bis Q8; Relay Extension oben Q1 bis Q8, unten Versorgung, Link, Q9 bis Q14; Extensions oben Bus oder Ein- und Ausgänge, unten Versorgung und Link). Lage und Seite der Anschlüsse haben sich geändert, die Namen nicht. Jede Kennung bleibt beim selben Anschluss wie in Version 2, auch bei doppelten Namen (`GND` der Versorgung, `GND~2` des Busses): `idOrder` nummeriert dafür die untere Seite zuerst, wo Versorgung und Link nach unten gewechselt haben. Bereits gesetzte Symbole (Version 2) bleiben, wie sie sind; wer ein Gerät auf Version 3 umstellt, muss die Leitungen an verschobenen Anschlüssen neu ziehen.
