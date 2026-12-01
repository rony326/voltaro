# A4 auf A3-Zeichenfläche (Massstab 71 %)

Freigegeben vom Auftraggeber am 01.12.2026 (Variante A, «PASST»).

## Absicht
A4-Blätter sind beim Zeichnen zu eng (Symbole, Beschriftung, Pfade). A4 wird deshalb auf einer A3-grossen Zeichenfläche gezeichnet und im PDF verkleinert auf echte A4-Blätter ausgegeben.

## Verhalten
- Zeichenfläche: `A4L` = wie `A3L` (420 × 297 mm), `A4P` = A3 hoch (297 × 420 mm). Format-Kennungen und Namen («A4 quer», «A4 hoch») bleiben.
- PDF: Blattgrösse bleibt echtes A4 (297 × 210 bzw. 210 × 297 mm); der gesamte Inhalt (Rahmen, Schriftfeld, Symbole, Schrift, Linienstärken, Tabellenblätter wie Listen, Legenden, Klemmenplan) wird mit dem Faktor Blattbreite/Zeichenbreite (≈ 0,707) verkleinert.
- Kontrollmass «100 mm» bleibt in der Ausgabe echte 100 mm (in Zeichenmassen entsprechend grösser), der Druckhinweis nennt den Massstab.
- Vorgabe Zeilen A4 quer: 6 statt 4 (wie A3 quer, A4 hoch bleibt 6).
- Bestehende A4-Seiten: Elemente behalten ihre Koordinaten (oben links), die Spalten werden breiter, Zeilen höher; Verweise (Pfad/Spalte) können sich dadurch ändern, das ist gewollt. Freigegebene Revisionen bleiben unverändert (sie halten ihren Stand fest; die Darstellung einer alten A4-Revision wird auf der neuen Fläche gezeigt, ohne dass sich der Datenstand ändert).
- Keine Schema- und keine Dateiformatänderung.

## Nicht-Ziele
Kein neues Format (z. B. A2), keine freie Skalierung, keine automatische Verschiebung bestehender Elemente.

## Ansätze
(1) A4 wie A3 zeichnen, beim PDF skalieren (gewählt: einfach, nur `SHEETS` und PDF). (2) Grössere Symbole nur bei A4: verworfen, jedes Symbol bräuchte Varianten. (3) Zoom im Editor: löst den Druck nicht.

## Dem Bauenden überlassen
Wo Zeichenmasse und Papiermasse verwechselt werden könnten (Schriftfeld, Kontrollmass, Tabellenumbruch, Klickflächen der Querverweise im PDF).
