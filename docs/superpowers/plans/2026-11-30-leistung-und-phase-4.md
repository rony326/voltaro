# Leistung bei grossen Projekten, danach Phase 4

**Spec:** [PLAN.md](../../../PLAN.md), Abschnitte 5.3, 6.1, 7, 12. **Ausführung:** inline, TDD für `shared` und Server.

## Teil A: Leistung (F-02: 50 Schränke, 2000 Seiten)

| # | Aufgabe | Nachweis |
|---|---|---|
| A1 | Kompakter Seitenauszug (Version 2), Netze je Seite vorberechnet | Grösse gemessen |
| A2 | `ProjectResolver`: wertet nur geänderte Seiten neu aus, Beschriftungen erst beim Abruf | bestehende Tests; gleiches Ergebnis wie Neuauswertung nach Zufallsänderungen; Zeitbudget |
| A3 | Client: Auszüge und Betriebsmittel nur bei Änderung neu lesen, lange Listen begrenzen, Baum nur bei Bedarf zeichnen | Messung im Browser mit 2000 Seiten |

## Teil B: Phase 4, Klemmen und Kabel

| # | Aufgabe | Nachweis |
|---|---|---|
| B1 | Klemmen im Schrankdokument (Leiste = Betriebsmittel), Kabel und Adern im Strukturdokument, Dateiversion 4 | Rundlauf, Datei Version 3 lesbar |
| B2 | Klemmen setzen, Belegung, Brücken, Netze über Klemmen, Aderbelegung, Klemmenplan | Ziele intern/extern, Doppelbelegung gemeldet |
| B3 | Klemmenplan im PDF | PDF-Test |
| B4 | Klemmen- und Kabeleditor, Zuordnung in den Eigenschaften | Playwright: Umnummerieren wirkt in Plan und Klemmenplan |

**Konvention:** Anschluss 2 (unten) einer Klemme ist extern, Anschluss 1 intern; Drehen um 180° tauscht die Seiten.

**Besonders zu prüfen:** zwei belegen dieselbe Klemme · Klemme gelöscht, aber gezeichnet · Ader doppelt verwendet · Leiste umbenannt · Klemmen aus Phase 3 ohne Zuordnung.
