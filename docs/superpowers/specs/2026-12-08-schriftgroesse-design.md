# Grössere Schrift der Gerätekästen

Freigegeben vom Auftraggeber am 08.12.2026 (Variante «A»).

## Anlass

Die Symbole von WAGO und Loxone wirken klein, ebenso Siemens LOGO! und Waveshare. Gewünscht waren rund 25 % mehr. Die Anschlussnamen der Gerätekästen messen 1,4 mm und weniger, die der Grundsymbole 1,8 mm.

## Ziel und Abgrenzung

- Die Schrift der Gerätekästen wird rund 25 % grösser. Kästen und Anschlüsse bleiben, wo sie sind; Leitungen an neu gesetzten Geräten liegen wie an den alten.
- Betrifft alle Gerätekästen (`device-box.ts`): WAGO-Schemasymbole, Loxone, Siemens LOGO!, Waveshare, dazu DMX4ALL, Netzteile, Zähler und KNX, weil sie denselben Kasten nutzen (eigener Entscheid, sonst sähen sie daneben klein aus).
- Nicht Teil: WAGO-Fronten (massnahe Ansicht), Grundsymbole, das Pfeilschild der Loxone-Kästen (mit 3,4 mm schon die grösste Schrift; ein grösseres Schild würde schmale Kästen verbreitern und Anschlüsse verschieben).
- Darf nicht passieren: Ein Anschluss wandert, ein Rahmen ändert sich, oder Texte überdecken sich, die es vorher nicht taten.

## Wege

- **A Nur die Schrift (gewählt).** Anschlüsse im 5-mm-Raster bleiben.
- **B Alles +25 %.** Anschlussabstand 6,25 mm liegt nicht im 2,5-mm-Raster der Leitungen. Nicht machbar.
- **C Alles +50 %.** Im Raster (7,5 mm), aber jedes Gerät wird um die Hälfte breiter. Vom Auftraggeber nicht gewählt.

## Entwurf

| Text | vorher | nachher |
|---|---|---|
| Anschlussname oben/unten, bis 4 Zeichen | 1,4 mm | 1,75 mm |
| Anschlussname, 5 Zeichen | 1,2 mm | 1,5 mm |
| Anschlussname, länger | höchstens 0,98 mm | höchstens 1,2 mm |
| Seitlicher Anschlussname (einfacher Kasten) | 1,4 mm | 1,75 mm |
| Seitlicher Anschlussname (Loxone-Muster) | 1,8 mm | 2,25 mm |
| Gerätename im einfachen Kasten | 1,8 mm | bis 2,25 mm, wo der Kasten Platz hat |
| Gerätename unter dem Kennzeichen (Loxone) | 1,7 mm | 2,1 mm |
| Gruppenname (Loxone-Muster) | 2,0 mm | 2,5 mm, wenn er über seinem Balken Platz hat, sonst bis 2,0 mm |
| Gruppenname im einfachen Kasten (DMX4ALL) | 2,0 mm | 2,0 mm (steht zwischen Anschluss- und Gerätenamen) |
| Pfeilschild (Loxone) | 3,4 mm | 3,4 mm |

- Jeder waagrechte Anschlussname bleibt höchstens 4,6 mm breit (Raster 5 mm), nie kleiner als 0,7 mm. Überlange Namen (etwa `X1 ETHERNET`) bleiben darum klein, wie bisher.
- Die Breite des einfachen Kastens rechnet weiter mit der alten Schrift (Gerätename 1,8 mm, seitliche Namen 1,4 mm). Der Gerätename wächst nur so weit, wie er mit 1 mm Rand in den Kasten passt. In schmalen Kästen mit langem Namen ist er darum nur wenig grösser als 1,8 mm.
- Jedes betroffene Symbol erhält eine neue `version` (Loxone 6, DMX4ALL 5, alle übrigen 4). Gesetzte Symbole und freigegebene Revisionen bleiben unverändert; keine Migration, keine Schemaänderung.

## Prüfung

- `packages/shared/test/lettering.test.ts` vergleicht jedes Symbol mit dem Bestandsabbild `fixtures/boxes-before-lettering.json`: Anschlüsse, Pfadmitte, Rahmen, alle Formen ausser Texten, Wortlaut und x-Lage der Texte sind gleich; die Version ist um eins höher; kein Symbol hat mehr sich überdeckende Texte als vorher.
- Vorher-Nachher-Bild `2026-12-08-schriftgroesse.png`.
