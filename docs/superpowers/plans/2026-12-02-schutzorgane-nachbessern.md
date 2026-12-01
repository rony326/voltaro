# Schutzorgane nachbessern Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans.

**Goal:** Rechtsklick-Menü mit Kenndaten in Schritten und weiteren Angaben, Umbruch langer Kenndaten, allpoliges Verbinden für alle Symbole.

**Architecture:** Schrittzerlegung der Vorschläge in `shared/src/ratings.ts` (`ratingSteps`); eine Client-Komponente für die Schritte, im neuen Rechtsklick-Fenster und im Detailbereich; Umbruch in `scene.ts`; Prüfung/Behebung in `shared/src/multipole.ts` bzw. Symbolbibliothek.

**Spec:** `docs/superpowers/specs/2026-12-02-schutzorgane-nachbessern-design.md`

## Global Constraints

- Regeln aus `CLAUDE.md`; UI-Texte nur in `packages/shared/src/texts.ts`, Deutsch, kein ß. Änderungen nur über Befehle aus `shared`, Mehrwertfelder wie bisher (`MvField`/Befehle), Referenzen über IDs. Ändern sich Anschlüsse eines Symbols, `version` erhöhen.
- Kein Schema- und kein `EXTRACT_VERSION`-Sprung. Bugfixes: zuerst ein fehlschlagender Test.
- Je Aufgabe: Test zuerst, `npm run check && npm test && npm run build`, Commit auf Deutsch im Imperativ, Branch `schutzorgane-nachbessern`.
- Playwright: `R=~/.cache/pw-libs/root; export LD_LIBRARY_PATH=$(find $R/usr/lib -type d | tr '\n' ':') FONTCONFIG_FILE=$R/fonts.conf`; E2E nacheinander, eine zweite Sitzung kann Port 4173 belegen.

## Review Focus

1. Rechtsklick auf ein Betriebsmittel mit zwei Darstellungen oder auf Klemme/Symbol ohne Vorschläge. Erwartet: Menü nur wo vorgesehen, sonst Browser-Verhalten unverändert; kein Fehler.
2. Zwei Personen füllen dieselben Angaben gleichzeitig. Erwartet: Konflikt wie im Detailbereich.
3. Rechtsklick am Fensterrand, Escape, Auswahlwechsel, schreibgeschützt (freigegebene Revision). Erwartet: Fenster bleibt im Bild, schliesst, ändert nichts.
4. Kenndaten mit Freitext, den die Schritte nicht kennen. Erwartet: Wert bleibt, Schritte zeigen nichts Falsches an.
5. Allpoliges Verbinden zwischen unterschiedlich polaren Symbolen (3-polig mit 4-polig, N an N). Erwartet: richtige Paarung, nichts fällt weg.

---

### Task 1: Rechtsklick-Menü und Schritte

**Files:** `packages/shared/src/ratings.ts` (+ `packages/shared/test/ratings.test.ts`), `packages/shared/src/texts.ts`, neue Komponente in `packages/client/src/editor/` (Schritte, Fenster), `Canvas.tsx` (Kontextereignis), `ElementDetails.tsx`, `e2e/phase5.spec.ts`, `docs/benutzerhandbuch.md`.

**Interfaces:** Produces: `ratingSteps(symbolKey: string): { label: string; options: string[] }[] | null` (null = keine Schritte, z. B. fremde Symbole) und `composeRating(symbolKey: string, picks: string[]): string`; alle Werte müssen mit den Werten aus `ratingSuggestions` übereinstimmen (Test: jede Kombination der Schritte ist in `ratingSuggestions` enthalten und umgekehrt).

- [ ] Tests zuerst: Schritte und Zusammensetzung je Symbolart (LS, FI, FI/LS, Sicherung), Übereinstimmung mit `ratingSuggestions`; E2E: Rechtsklick auf LS öffnet das Fenster, Klick B + 16 setzt «B16», Escape schliesst, Rechtsklick auf Klemme öffnet nichts, Beschriftung/Verwendungszweck/Typ/Hersteller/Artikelnummer lassen sich im Fenster setzen.
- [ ] Implementieren (Spec Punkt 1); Detailbereich nutzt dieselbe Schrittkomponente; Handbuch ergänzen.
- [ ] `npm run check && npm test && npm run build` und E2E; Commit «Biete Kenndaten per Rechtsklick in Schritten an».

### Task 2: Umbruch der Kenndaten

**Files:** `packages/shared/src/scene.ts`, `packages/shared/test/labels.test.ts`.

- [ ] Tests zuerst: «40 A / 30 mA / Typ A» ergibt drei Zeilen untereinander, «Diazed DI gG 10 A» bricht nach Wörtern bei höchstens 12 Zeichen; Verschieben, Spulenverweis-Abstand (Test «Kenndaten unter Spulenverweis») und Spiegelung bleiben richtig; Bildschirm, PDF und Vergleich identisch.
- [ ] Implementieren (Spec Punkt 2); Commit «Brich lange Kenndaten um».

### Task 3: Allpoliges Verbinden prüfen und beheben

**Files:** `packages/shared/src/multipole.ts` und/oder `library.ts`, `packages/shared/test/multipole.test.ts`.

- [ ] Prüfskript/Test: für jedes Symbol der Bibliothek mit mindestens zwei Anschlüssen gleicher Richtung `planPoles` gegen ein gleichartiges Gegensymbol ausführen und gegen die Polzahl prüfen; Liste der Ausfälle in den Bericht.
- [ ] Je Ausfall zuerst ein roter Test, dann beheben (Ursache nennen: Rolle, Richtung, Anschlussname); Commit «Verbinde alle Pole bei <Symbolen>».
