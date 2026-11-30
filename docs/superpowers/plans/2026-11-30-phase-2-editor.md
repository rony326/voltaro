# Phase 2: Editor

**Spec:** [PLAN.md](../../../PLAN.md), Abschnitte 4, 5, 6.2, 6.3, 7, 7.1, 8, 9.1. **Ausführung:** inline, TDD für `shared` und Server, ein Commit je Aufgabe.

**Ziel:** Zwei Personen zeichnen gemeinsam einen Motorstarter; das PDF ist massgenau.

**Globale Vorgaben:** wie Phase 1. Koordinaten ganze Zahlen in 1/100 mm, Raster 250. 1–10 Pfade je Format, Startwert 10, Schrank übersteuert Projekt. Symbole eigene Zeichnungen, `review: unverified`.

| # | Aufgabe | Dateien in `packages/` | Nachweis |
|---|---|---|---|
| 1 | Modell über mehrere Dokumente, Befehle, Undo | `shared/src/{entities,commands}.ts` | Undo über Dokumente, fremde Änderungen bleiben |
| 2 | Symbolformat, Grundbibliothek, Geometrie, Netzliste, Verdrahtung, Fragmente, Prüfungen, Pfadraster | `shared/src/{symbols,library,geometry,page,wiring,fragment,scene}.ts` | Anschlüsse im Raster, Routen orthogonal, T-Abzweig, gleichzeitiges Teilen wird gemeldet |
| 3 | Projektdatei Version 2 samt Migration | `shared/src/project-file.ts` | Datei aus Version 1 lässt sich lesen |
| 4 | Server: Schrank- und Seitendokumente, Export, PDF | `server/src` | Rechtetest je Dokumentart, PDF-Masse und Text |
| 5 | Editor, Symbolauswahl, Eigenschaften, Präsenz, Makros, Einstellungen | `client/src/editor` | Playwright: gemeinsames Zeichnen, Offline, Leser, 500 Symbole |
| 6 | Beispielprojekt, Symbolformat-Doku | `examples/`, `docs/symbolformat.md` | Import im Test |

**Nicht in Phase 2:** Potenziale, Querverweise, Kontaktspiegel, freie Anschlussbezeichnungen (Phase 3), globale Bibliotheken, Symboleditor (Phase 6).

**Besonders zu prüfen:** Element gelöscht, während jemand daran verdrahtet · zwei teilen dieselbe Leitung · Symbol aus neuerer Bibliothek unbekannt · Seite offline nie geladen · sehr grosser Export blockiert den Server.
