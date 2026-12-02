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
| `tagAt` | Lage (`at`) und Ausrichtung (`anchor`) des Kennzeichens |
| `source`, `license`, `author` | Herkunft, Pflicht |
| `review` | `unverified` oder `verified` |

**Koordinaten:** ganze Zahlen in 1/100 mm, y nach unten, Ursprung = Einfügepunkt. Anschlüsse liegen im Raster von 250 (2,5 mm).

**Formen** (`t`):

- `line`: `pts`, optional `closed`, `fill`, `dash`, `w` (Linienbreite, Standard 35), `color`
- `circle`: `c`, `r`, optional `fill`, `color`
- `arc`: `c`, `r`, `from`, `to` in Grad, im Uhrzeigersinn ab der x-Achse
- `text`: `at` (Grundlinie), `text`, `size`, `anchor`, optional `vertical`, `color`

**Farbe:** `color` ist optional und nur als `#rrggbb` (Kleinbuchstaben) erlaubt; ohne Angabe schwarz. Eine Farbe gilt für Strich und Füllung. Das Schwarzweiss-PDF zeichnet alles schwarz. Ältere Fassungen lesen Symbole mit Farbe weiterhin und zeichnen sie schwarz.

Rohes SVG ist nicht Teil des Formats. Drehen und Spiegeln: zuerst an der senkrechten Achse spiegeln, dann im Uhrzeigersinn drehen; Texte bleiben aufrecht, senkrechte (`vertical`, von unten nach oben gelesen) bleiben senkrecht. Beim Spiegeln wechselt nur bei waagrechten Texten `start` mit `end`. Ausnahme: Bei `pinLabels: none` drehen die Texte mit.

**Im Projekt:** Beim ersten Platzieren wird das Symbol unter `id@version` ins Strukturdokument kopiert. Spätere Änderungen der Bibliothek verändern bestehende Pläne nicht.

**Funktion:** steckt im Bibliotheksteil der Kennung (`…-coil:`, `…-contact:`, `…-terminal:`, `…-link:`, `…-view:`). `view` ist eine Ansicht ohne elektrische Bedeutung (Front) und nie Hauptdarstellung neben einem Schemasymbol.

**Grundbibliothek:** `packages/shared/src/library.ts`, 41 selbst gezeichnete Symbole, `review: unverified`. Die Kennbuchstaben sind vom Auftraggeber bestätigt (IEC 81346-2:2019). Die Darstellung ist nicht gegen IEC 60617 geprüft.

**Gerätekasten** (`packages/shared/src/device-box.ts`): Rechteck mit frei benannten Anschlüssen im 5-mm-Raster. Optional nach dem Loxone-Muster (`docs/superpowers/specs/2026-11-30-loxone-muster.svg`): `groups` (Seite, erster Anschluss, Anzahl, Name, Balkenfarbe), `arrow` (Funktion im Pfeilschild rechts; der Gerätename steht dann unter dem Kennzeichen), `dashed` (gestrichelter Rahmen) und `contactsBetween` (Schliesser-Zeichen zwischen `….1` und `….2`). Mit Gruppen stehen die Anschlüsse als Klemmenkreis mit waagrechtem Namen, das Kennzeichen links oben. Farben (`BOX_COLORS`): Versorgung und Digitaleingänge grün `#92d050`, Link blau `#1414e6`, Relais rot `#f01414`, Analog grau `#9a9a9a`, Bus schwarz `#111111`. Lage und Namen der Anschlüsse hängen nicht von diesen Angaben ab.
