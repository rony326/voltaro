# Plan: Schutzorgane und Ausführungen

**Entwurf:** `docs/superpowers/specs/2026-12-01-schutzorgane-design.md`. Umsetzung direkt in der Sitzung.

**Ziel:** fünf neue Symbole; Auswahl fasst Ausführungen zu einem Eintrag zusammen.

**Vorgaben:** selbst gezeichnet, `unverified`, N/N2; bestehende Symbole, Kennungen und Dateiformat unverändert.

**Im Blick:** Suche «Sicherung» und Eingabe nimmt weiterhin die Sicherung (nicht die Sicherungsgruppe); unbrauchbare gemerkte Ausführung; mehrpoliges Verbinden der neuen Symbole legt N an N; jedes Symbol bleibt über Suche erreichbar; Meldekontakt bleibt beim Wechsel der Ausführung gewählt.

## Aufgabe 1: Symbole (`shared/src/library.ts`, `pass-through.ts`, `ratings.ts`)
- [ ] Tests `shared/test/protection.test.ts`: Anschlüsse, Durchleitung, Kenndaten, keine Schaltverbindung bei `ls-3x1p`, Reihenfolge der Sicherung vor der Gruppe. Rot.
- [ ] Symbole nach Tabelle des Entwurfs, Grün, Commit.

## Aufgabe 2: Ausführungen (`shared/src/symbol-families.ts`, `client/src/editor/palette-state.ts`, `Palette.tsx`, `styles.css`)
- `SymbolFamily { id; name; variants: { label; symbol; withOption?: string }[]; option?: string }`, `SYMBOL_FAMILIES`
- `entriesOf(symbols: SymbolDef[]): (SymbolDef | SymbolFamily)[]`, `chosenVariant(family, stored): { variant; option: boolean; symbolId }`, `readVariants()/writeVariants()` (Bauteil → Symbolkennung)
- [ ] Unit- und Browser-Tests rot, Umsetzung, grün, Sichtprüfung, Handbuch, `PLAN.md` §13, Commit.
