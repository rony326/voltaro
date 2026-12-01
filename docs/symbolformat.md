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

- `line`: `pts`, optional `closed`, `fill`, `dash`, `w` (Linienbreite, Standard 35)
- `circle`: `c`, `r`, optional `fill`
- `arc`: `c`, `r`, `from`, `to` in Grad, im Uhrzeigersinn ab der x-Achse
- `text`: `at` (Grundlinie), `text`, `size`, `anchor`, optional `vertical`

Rohes SVG ist nicht Teil des Formats. Drehen und Spiegeln: zuerst an der senkrechten Achse spiegeln, dann im Uhrzeigersinn drehen; Texte bleiben aufrecht, senkrechte (`vertical`, von unten nach oben gelesen) bleiben senkrecht. Beim Spiegeln wechselt nur bei waagrechten Texten `start` mit `end`. Ausnahme: Bei `pinLabels: none` drehen die Texte mit.

**Im Projekt:** Beim ersten Platzieren wird das Symbol unter `id@version` ins Strukturdokument kopiert. Spätere Änderungen der Bibliothek verändern bestehende Pläne nicht.

**Funktion:** steckt im Bibliotheksteil der Kennung (`…-coil:`, `…-contact:`, `…-terminal:`, `…-link:`, `…-view:`). `view` ist eine Ansicht ohne elektrische Bedeutung (Front) und nie Hauptdarstellung neben einem Schemasymbol.

**Grundbibliothek:** `packages/shared/src/library.ts`, 41 selbst gezeichnete Symbole, `review: unverified`. Die Kennbuchstaben sind vom Auftraggeber bestätigt (IEC 81346-2:2019). Die Darstellung ist nicht gegen IEC 60617 geprüft.
