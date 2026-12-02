# Text sofort übernehmen – Umsetzungsplan (Bedienung, Paket 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Texteingaben in Feldern werden nach 0,4 s Tipp-Pause übernommen (nicht erst mit Enter oder beim Verlassen); Esc stellt den Wert beim Betreten her; ein Tippvorgang ist ein Rückgängig-Schritt.

**Architecture:** `CommandHistory.push` bekommt einen Zusammenfassungsschlüssel: Aufeinanderfolgende Befehle mit gleichem Schlüssel, die je genau eine Änderung desselben Felds tragen, werden zu **einer** Änderung (Vorher des ersten, Nachher des letzten) verschmolzen. Ein Hook `useLiveText` in `packages/client` übernimmt das Entprellen, Enter, Esc, Verlassen und das Nachschieben beim Abbau; `MvField` und das Textfeld der freien Texte (`PlainInput` in `editor/ElementDetails.tsx`) nutzen ihn.

**Tech Stack:** TypeScript, Yjs, React 19, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-bedienung-design.md`, Abschnitt «Paket 2».

## Global Constraints

- Arbeitsordner `/config/workspace/voltaro-bedienung`, Zweig `bedienung`; vor jedem Commit `git branch --show-current` prüfen; den Hauptordner `/config/workspace/voltaro` nie anfassen.
- Übernahme nach **0,4 s** Tipp-Pause, ausserdem bei Enter und beim Verlassen. **Esc** stellt den Wert her, den das Feld beim Betreten hatte. **Rückgängig:** alle Übernahmen eines Felds während einer Eingabe (Betreten bis Verlassen) sind ein Schritt.
- Unverändert: Anzeige «wird von … bearbeitet», Hinweis «inzwischen geändert», Konfliktauswahl, Pflichtwerte (leer wird nicht übernommen), Begründung bei doppeltem Kennzeichen.
- Keine Änderung am Datenmodell, Schema oder PDF; keine neue Abhängigkeit. UI-Texte nur in `packages/shared/src/texts.ts`, kein ß.
- `npm run check && npm test` vor jedem Commit; Commit-Nachrichten Deutsch, Imperativ, Leerzeile vor `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Ruling zum Umfang (Abweichung von der Spec)

Die Spec nennt auch `ValueInput.tsx`. Es dient nur Tabellen (Legenden, Farbtabelle, Listen) mit zwölf Aufrufern, die selbst speichern; ein Zusammenfassen für Rückgängig bräuchte dort Umbauten an jedem Aufrufer. Paket 2 beschränkt sich auf `MvField` (alle Felder in Eigenschaften und Schnellfenster) und das Textfeld der freien Texte am Blatt; `ValueInput` bleibt beim Übernehmen mit Enter oder Verlassen. Kosten, falls falsch: ein Folgepaket für die Tabellen.

## Review Focus

- Fenster schliesst (Klick daneben), während eine Übernahme noch aussteht: Text darf nicht verloren gehen → e2e in Task 2.
- Gleichzeitige Bearbeitung: jemand anderes ändert den Wert während der Eingabe → «inzwischen geändert» erscheint weiterhin, die Entprellung überschreibt den fremden Wert nicht ungefragt → Unit-/Komponentenlogik in Task 2.
- Pflichtfeld (Kennzeichen) wird leer getippt: nichts übernehmen, beim Verlassen alter Wert → e2e in Task 2.
- Rückgängig nach Tippen in zwei verschiedenen Feldern: zwei Schritte, nicht einer → Unit-Test in Task 1.
- Esc, nachdem schon übernommen wurde: Wert beim Betreten steht wieder da, und Rückgängig danach macht nicht «Esc» rückgängig in einen Zwischenstand → Unit-Test in Task 1 (verschmolzen auf Ausgangswert) und e2e in Task 2.

---

### Task 1: Rückgängig fasst Übernahmen eines Felds zusammen

**Files:**
- Modify: `packages/shared/src/commands.ts:317-340` (`CommandHistory`)
- Modify: `packages/client/src/session.ts:327-332` (`run`)
- Test: `packages/shared/test/model.test.ts` (Abschnitt «Undo je Benutzer»)

**Interfaces:**
- Produces: `CommandHistory.push(command: AppliedCommand, merge?: string): void` – Verschmelzen, wenn `merge` gesetzt ist, gleich dem Schlüssel des obersten Eintrags ist, kein anderer Eintrag dazwischen kam (auch kein Undo/Redo), und **beide** Befehle genau eine Änderung haben vom Typ `mv` oder `plain` mit gleichem `doc`, `kind`, `id`, `field`. Ergebnis: oberster Eintrag `{ label, changes: [{ ...erste, after: letzte.after }] }` (bei `plain` ebenso `before` der ersten, `after` der letzten). Sonst normales Push. `undo()`/`redo()` beenden das Verschmelzen (der nächste Push mit gleichem Schlüssel beginnt einen neuen Eintrag).
- Produces: `ProjectSession.run(command: () => AppliedCommand, merge?: string): void` – reicht `merge` an `history.push` weiter.

- [ ] **Step 1: Tests** (in `model.test.ts`, mit den dort üblichen Hilfen für Dokumente und `setValue`):
  - dreimal `setValue` auf dasselbe Feld mit Schlüssel `'k1'` → `undo()` einmal → Feld hat den Ausgangswert; `canUndo` wie vor den drei Eingaben.
  - danach `redo()` → letzter Wert.
  - zwei Felder (`tag`, `purpose`) abwechselnd mit verschiedenen Schlüsseln → zwei Undo-Schritte nötig.
  - gleicher Schlüssel, aber zwischen den Pushes ein `undo()` → kein Verschmelzen über das Undo hinweg.
  - ohne Schlüssel → wie bisher je Befehl ein Schritt.
  - Befehl mit zwei Änderungen und gleichem Schlüssel → nicht verschmolzen.
  - Verschmolzener Eintrag, dessen Endwert dem Ausgangswert gleicht (Esc nach Übernahmen) → `undo()` lässt den Ausgangswert stehen und meldet nichts übersprungen.
- [ ] **Step 2: RED** – `npx vitest run packages/shared/test/model.test.ts` schlägt bei den neuen Tests fehl.
- [ ] **Step 3: Umsetzen** in `commands.ts` und `session.ts`.
- [ ] **Step 4: GREEN** – Test grün, dann `npm run check && npm test`.
- [ ] **Step 5: Commit** – «Fasse aufeinanderfolgende Übernahmen eines Felds für Rückgängig zusammen».

### Task 2: Felder übernehmen nach Tipp-Pause

**Files:**
- Create: `packages/client/src/useLiveText.ts`
- Modify: `packages/client/src/MvField.tsx`, `packages/client/src/editor/ElementDetails.tsx` (`PlainInput` und seine Aufrufer für freie Texte, damit sie `merge` an `session.run` geben), `packages/shared/src/texts.ts` (`quickHint`), `docs/benutzerhandbuch.md`
- Test: `packages/client/test/live-text.test.ts`, `e2e/bedienung.spec.ts`

**Interfaces:**
- Consumes: `session.run(command, merge)` (Task 1).
- Produces (`useLiveText.ts`):
  - reine Hilfe `liveStep(state: LiveState, event: LiveEvent): { state: LiveState; commit?: string; revert?: boolean }` mit `LiveState = { start: string; draft: string | null; committed: string | null }` und `LiveEvent = { type: 'focus'; value: string } | { type: 'input'; text: string } | { type: 'pause' } | { type: 'enter' } | { type: 'blur' } | { type: 'escape' }`. Regeln: `pause`/`enter`/`blur` → `commit` = `draft.trim()`, wenn er von `committed ?? start` abweicht (bei `required` und leer: kein Commit); `escape` → wurde schon übernommen, `commit = start` (über denselben Schlüssel, damit Rückgängig nur einen Schritt sieht); Entwurf verwerfen.
  - Hook `useLiveText({ value, required, onCommit, delay = 400 }): { text: string; bind: { value, onFocus, onChange, onBlur, onKeyDown } }`, `onCommit(text: string, merge: string)`; `merge` ist je Betreten neu (z. B. `${Date.now()}-${zähler}`). Beim Abbau der Komponente mit ausstehender Übernahme: sofort übernehmen (verhindert Textverlust beim Schliessen des Schnellfensters).
- `MvField`: nutzt den Hook; `set(text, merge)` → `session.run(() => setValue(...), merge)`. «inzwischen geändert» bleibt: Ausgangswert für den Vergleich ist nach jeder eigenen Übernahme der übernommene Wert; ist der Wert inzwischen fremd geändert, wird **nicht** automatisch übernommen, sondern der heutige Hinweis gezeigt (Pause löst dann keinen Commit aus).
- `T.quickHint`: «Text erscheint sofort · Esc schliesst».

- [ ] **Step 1: Unit-Tests für `liveStep`** (`packages/client/test/live-text.test.ts`): focus→input «Kü»→pause → commit «Kü»; weiteres input «Küche»→pause → commit «Küche»; escape → commit Startwert; escape ohne vorherige Übernahme → kein commit; required + input «»→blur → kein commit; input mit Leerzeichen am Ende → commit getrimmt, gleicher getrimmter Text erneut → kein zweiter commit; enter → commit sofort.
- [ ] **Step 2: RED**, **Step 3: Hook umsetzen**, **Step 4: GREEN**.
- [ ] **Step 5: e2e** (`e2e/bedienung.spec.ts`):
  - LS setzen, im Schnellfenster «Steckdosen Küche» tippen **ohne Enter**, 800 ms warten → Text steht am Blatt (Canvas enthält «Steckdosen» und «Küche»).
  - Text tippen und **sofort** ins Blatt neben das Fenster klicken → Text steht am Blatt (kein Verlust).
  - Strg+Z einmal → Funktion wieder leer (ein Schritt für den ganzen Tippvorgang).
  - Eigenschaften: Kennzeichen ändern, warten, Esc → altes Kennzeichen steht wieder da; Strg+Z danach ändert das Kennzeichen nicht auf einen Zwischenstand.
  - Kennzeichen leer tippen, warten, Feld verlassen → altes Kennzeichen bleibt.
  - Freier Text (Werkzeug «Text»): Inhalt ändern ohne Enter, warten → Blatt zeigt den neuen Text.
  - Bestehende Tests, die `fill` + `press('Enter')` nutzen, bleiben gültig (Enter übernimmt weiterhin).
- [ ] **Step 6: Handbuch** – Abschnitt Felder/Schnellfenster: Übernahme nach kurzer Pause, Enter nicht mehr nötig, Esc stellt den alten Wert her, Rückgängig ein Schritt je Eingabe; Tabellenfelder übernehmen weiterhin mit Enter/Verlassen.
- [ ] **Step 7: Prüfen** – `npm run check && npm test`; `npm run build`; ganze e2e-Suite (Playwright-Umgebung laut CLAUDE.md).
- [ ] **Step 8: Bildschirmfoto** – Schnellfenster mit getipptem Text ohne Enter und dem Text am Blatt, 1600×900, Blatt vergrössert, nach `/tmp/claude-1000/-config-workspace-voltaro/52a57a83-dcd8-4405-83df-ff2f6eb9a248/scratchpad/text-sofort.png` (nicht ins Repo).
- [ ] **Step 9: Commit(s)** – z. B. «Übernimm Texteingaben nach kurzer Pause» und «Beschreibe die sofortige Übernahme im Handbuch».
