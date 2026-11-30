# Phase 6: Bibliotheken, Import, Symboleditor

**Spec:** [PLAN.md](../../../PLAN.md), Abschnitte 9, 13 (F-05, F-06). **Ausführung:** inline, TDD für `shared` und Server.

**Entscheide:** QElectroTech wird beim Setup automatisch aus dem offiziellen Repo geladen (nichts davon in unserem Repo). Loxone: alle Geräte, die sich belegen lassen; KNX: vorerst nur die Spannungsversorgung. Legendenspalten frei wählbar.

| # | Aufgabe | Nachweis |
|---|---|---|
| 1 | Legendenspalten anpassbar | Reihenfolge, Titel, Breite im PDF |
| 2 | Gerätekasten-Generator, KNX, Loxone, Busadresse und Linie, Dateiversion 6 | Anschlüsse im Raster, alles `unverified` |
| 3 | `.elmt`- und SVG-Importer mit Bericht | nur selbst geschriebene Testdateien |
| 4 | Bibliotheken in PostgreSQL, REST, Download und Import beim Setup | Rechte, Grenzen, nachgestelltes Archiv |
| 5 | Palette mit Bibliotheken, Symboleditor, Export/Import | Playwright |

**Grenzen:** Die QElectroTech-Sammlung wird in der Entwicklung nicht geladen und nicht gelesen (Zusage in PLAN 9.3). Datenblätter von Loxone werden nicht abgerufen.

**Besonders zu prüfen:** bösartige XML/SVG · riesiges oder defektes Archiv · Download scheitert beim Setup · gleiches Symbol zweimal importiert · Leser speichert Symbole.
