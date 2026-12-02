# Plan: Symbolverzeichnis

Entwurf: `docs/superpowers/specs/2026-12-02-symbolverzeichnis-design.md`. Umsetzung direkt in der Sitzung.

**Im Blick:** Symbole ohne Kennbuchstabe; sehr grosse und sehr kleine Symbole; viele Symbole (Blätter, keine Zeile geht verloren); Schrank ohne Symbole; Symbol in zwei Versionen; Übersteuerung des Kennbuchstabens; Inhaltsverzeichnis und Blattzählung stimmen.

## Aufgabe 1: Logik (`shared/src/documentation.ts`)
- [ ] Tests in `shared/test/documentation.test.ts`: `shapeBounds`, `fitShapes`, `symbolLegend`, Teil `symbols` (Lage, Name, abwählbar, Verzeichnis, leer, viele Zeilen). Rot.
- [ ] `TableRow.symbol`, Mindesthöhe, Zeichnen, `symbolLegend`, Einbau in `buildDocumentation`. Grün. Bestehende Tests mit Blattzahlen nachziehen.

## Aufgabe 2: Bedienung und Ausgabe
- [ ] Browser-Test: «Symbolverzeichnis» im Drucken-Dialog, PDF enthält das Blatt (`e2e/phase5.spec.ts` nachziehen).
- [ ] Handbuch, `PLAN.md` §13, Sichtprüfung des PDF.
