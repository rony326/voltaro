# WAGO-Controller: ein Stecker, ein Anschluss

Wunsch des Auftraggebers vom 10.12.2026: «bei den WAGO-Controllern die seriellen Ports als eine Klemme zusammenfassen, die sind in Realität auch einfach ein Stecker und nicht jeder Pin einzeln».

## Ziel und Abgrenzung

- Jeder SUB-D-Stecker eines Controllers ist im Schema ein Anschluss, wie es die Netzwerkbuchsen schon sind.
- Nicht Teil: die Frontansichten (unverändert), die Einspeiseklemmen, die Schriftgrösse der WAGO-Symbole (eigener Entscheid, siehe unten).
- Darf nicht passieren: bestehende Projekte verlieren Leitungen. Projekte behalten ihre eingefrorenen Symbole (Version 4 mit einzelnen Kontakten), bis das Symbol von Hand aktualisiert wird.

## Wege

1. **Ein Anschluss je Stecker (gewählt).** `X3 RS`, `X4 CAN`, `X5 DP`, dieselben Namen wie an der Front.
2. **Ein Anschluss nur für X3, CAN und PROFIBUS weiter mit Kontakten.** Verworfen: Es sind dieselben Stecker, das Symbol wäre uneinheitlich. Eigener Entscheid, zu bestätigen.
3. **Kontakte behalten und zusätzlich einen Stecker-Anschluss.** Verworfen: doppelte Wahrheit.

## Entwurf

- Betroffen sind die 15 Controller mit Steckern (750-8102, -8112, -8202, -8203, -8204, -8206, -8207, -8208, -8212, -8213, -8214, -8215, -8216, -8217, -8302); ihre Schemasymbole erhalten Version 5.
- Obere Reihe: Netzwerkbuchsen, dann die Stecker nach Nummer, dann Antenne bzw. USB. Die einzelnen Kontakte (`X3.2 RxD` …) und der Schirm des Steckers entfallen.
- Welches Signal auf welchem Kontakt liegt, steht nicht mehr im Symbol; es gehört zum Kabel bzw. in die Kenndaten.
- Quellenhinweis: «Stecker als ein Anschluss, Steckernamen eigen» statt «Kontaktnamen eigen» (auch an der Front, deren Zeichnung gleich bleibt).

## Prüfung

- `packages/shared/test/vendor-wago.test.ts`; die Vergleichstests mit früheren Ständen lassen die 15 Symbole aus (`test/rebuilt.ts`).
- Vorschaubild `2026-12-10-wago-stecker.png`.

## Offen: Schriftgrösse der WAGO-Symbole

Der Auftraggeber findet die WAGO-Symbole nach der grösseren Schrift vom 08.12.2026 weiter zu klein. Befund: Die Anschlussnamen sind lang (Klemmennummer und Bezeichnung, `1 DI 1`) und werden ins 5-mm-Raster eingepasst; von rund 1700 Namen stehen nur 342 mit 1,75 mm, die übrigen mit 1,2 mm oder kleiner (Siemens: fast alle 1,75 mm). Zwei Varianten sind skizziert, der Entscheid steht aus:

1. Klemmennummer und Bezeichnung untereinander, je bis 1,75 mm; die Module bleiben 12,5 mm hoch, kein Anschluss wandert.
2. Namen senkrecht mit 1,75 mm; Controller werden höher, ihre unteren Anschlüsse wandern.
