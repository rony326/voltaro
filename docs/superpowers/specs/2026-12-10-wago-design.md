# WAGO: Stecker als ein Anschluss, Beschriftung in Zeilen

Wünsche des Auftraggebers vom 10.12.2026:

- «Die WAGO-Symbole sind immer noch klein» (nach der grösseren Schrift vom 08.12.2026; Loxone und Siemens LOGO! passen).
- «Bei den WAGO-Controllern die seriellen Ports als eine Klemme zusammenfassen, die sind in Realität auch einfach ein Stecker und nicht jeder Pin einzeln.»
- Entscheid zur Schrift: «1, statt Erde nutze das PE-Symbol. Ethernet abkürzen und von mir aus RS232/RS485 auf zwei Zeilen.»

Die Zeichnung ist am Vorschaubild `2026-12-10-wago.png` abzunehmen.

## Befund

Die Anschlussnamen von WAGO sind lang (Klemmennummer und Bezeichnung, `1 DI 1`) und wurden als eine Zeile ins 5-mm-Raster eingepasst. Von rund 1700 Namen standen nur 342 mit 1,75 mm, die übrigen mit 1,2 mm oder kleiner; bei Siemens stehen fast alle mit 1,75 mm.

## Ziel und Abgrenzung

- Die Beschriftung der WAGO-Schemasymbole ist so gross wie bei Siemens, ohne dass Module breiter werden oder ihre Anschlüsse wandern.
- Jeder SUB-D-Stecker eines Controllers ist ein Anschluss, wie es die Netzwerkbuchsen schon sind.
- Nicht Teil: die Frontansichten (Zeichnung unverändert, massstäblich), andere Hersteller.
- Darf nicht passieren: bestehende Projekte verlieren Leitungen. Projekte behalten ihre eingefrorenen Symbole (Version 4), bis das Symbol von Hand aktualisiert wird.

## Wege zur Schrift

1. **Klemmennummer und Bezeichnung untereinander (gewählt).** Jede Zeile für sich bis 1,75 mm, waagrecht lesbar, Module bleiben 12,5 mm hoch.
2. **Namen senkrecht.** Alles 1,75 mm, aber gedreht zu lesen, Controller deutlich höher. Nicht gewählt.
3. **Grösserer Anschlussabstand.** 7,5 mm je Klemme macht ein 16-kanaliges Modul 120 mm breit. Verworfen.

## Entwurf

**Beschriftung in Zeilen** (`deviceBox` mit `lines`, nur im einfachen Kasten):

- Je Anschluss Zeilen vom Rand nach innen: unten die Klemmennummer an der Kante, darüber die Bezeichnung; oben der Bezeichner des Steckers (`X1`), darunter die Art (`ETH`).
- Jede Zeile so gross wie möglich bis 1,75 mm, höchstens 4,6 mm breit; Zeilenabstand 2,1 mm.
- Eine Bezeichnung, die in einer Zeile unter 1,2 mm fiele (`+Sense AO 1`, `HART 1 +`, `RJ-45 1`), ist am ersten Leerzeichen geteilt.
- Der Gerätename steht mittig im freien Band mit 1,5 mm Luft zu den Zeilen. Reicht der Platz nicht, wächst der Kasten in Schritten von 2,5 mm: Module bleiben 12,5 mm, Controller mit zwei Zeilen oben und unten sind 15 mm, mit `RS232/RS485` (drei Zeilen) 17,5 mm hoch.
- Der Anschlussname für Listen, Kanäle und Klemmenplan bleibt zusammengezogen (`1 DI 1`).

**Schutzleiterzeichen statt «Erde»:** Kreis von 2 mm mit Stiel und drei kürzer werdenden Strichen, das Symbol «Schutzleiter PE» der Grundbibliothek im Kleinen, eigene Zeichnung. In Listen heisst der Anschluss weiter `Erde` (so benannt nach dem Erdzeichen im Datenblatt); ob die Klemme ein Schutzleiter im Sinn der Norm ist, ist nicht geprüft.

**Controller:**

- Netzwerkbuchsen heissen `X1 ETH` statt `X1 ETHERNET`.
- Jeder Stecker ist ein Anschluss: `X3 RS232/RS485` (zwei Zeilen unter `X3`; beim PFC300 `X3 RS485`), `X4 CAN`, `X5 DP`. Die einzelnen Kontakte (`X3.2 RxD` …) und der Schirm des Steckers entfallen; welches Signal auf welchem Kontakt liegt, gehört zum Kabel bzw. in die Kenndaten.
- Obere Reihe: Netzwerkbuchsen, dann die Stecker nach Nummer, dann Antenne bzw. USB.
- Quellenhinweis der 15 Controller mit Steckern: «Stecker als ein Anschluss, Steckernamen eigen» (auch an der Front, deren Zeichnung gleich bleibt).

**Versionen:** alle 173 Schemasymbole Version 5, Fronten weiter Version 1.

## Eigene Entscheide, zu bestätigen

- Auch CAN und PROFIBUS sind je ein Anschluss (gewünscht waren die seriellen): Es sind dieselben Stecker.
- Der Anschluss heisst in Listen weiter `Erde`, nur die Zeichnung zeigt das Zeichen.
- Controller sind 2,5 bzw. 5 mm höher als bisher, damit der Gerätename frei steht.
- Überlange Bezeichnungen sind auf zwei Zeilen geteilt.

## Prüfung

- `packages/shared/test/wago-lettering.test.ts` (Zeilen, Grössen, Zeichen, kein Anschluss eines Moduls wandert, nichts überdeckt sich), `vendor-wago.test.ts` (Stecker, Namen). Die Vergleichstests mit früheren Ständen lassen die WAGO-Schemasymbole aus (`test/rebuilt.ts`).
- Vorschaubild `2026-12-10-wago.png`.
