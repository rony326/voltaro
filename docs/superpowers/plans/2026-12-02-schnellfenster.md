# Schnellfenster am Symbol – Umsetzungsplan (Bedienung, Paket 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein kleines Fenster am Symbol mit Kennzeichen, Kenndaten als Knöpfe und Funktion, für jedes Betriebsmittel, geöffnet nach dem Setzen und per Rechtsklick.

**Architecture:** Das heutige Rechtsklick-Fenster `editor/RatingMenu.tsx` wird zum Schnellfenster `editor/QuickMenu.tsx` umgebaut; reine Entscheidungen (wer bekommt ein Fenster, welche Knöpfe) liegen testbar in `editor/quick-menu.ts`. `Canvas.tsx` öffnet es per Rechtsklick in jedem Werkzeug und nach dem Setzen eines einzelnen Symbols mit Betriebsmittel.

**Tech Stack:** React 19, TypeScript, Vitest (`packages/client/test`), Playwright (`e2e/`).

**Spec:** `docs/superpowers/specs/2026-12-02-bedienung-design.md` (Abschnitt «Paket 1»), Bild `2026-12-02-bedienung-schnellfenster.png`.

## Global Constraints

- Arbeitsordner `/config/workspace/voltaro-bedienung`, Zweig `bedienung`; vor jedem Commit `git branch --show-current` prüfen.
- Keine Änderung an Datenmodell, Befehlen, Schema oder PDF.
- UI-Texte nur in `packages/shared/src/texts.ts`, Deutsch, Schweizer Rechtschreibung, kein ß.
- Keine neue Abhängigkeit.
- Vor jedem Commit `npm run check && npm test`. e2e: feste Ports 4173/4179; läuft in einem anderen Arbeitsordner gerade e2e, Ports vorübergehend auf 4273/4279 umstellen (playwright.config.ts, scripts/e2e-server.mjs, e2e/helpers.ts, packages/client/vite.config.ts) und **nicht** committen. Playwright-Umgebung laut CLAUDE.md (`LD_LIBRARY_PATH`, `FONTCONFIG_FILE`).

## Review Focus

- Platzieren mehrerer Symbole hintereinander (Werkzeug «Symbol» bleibt aktiv): Fenster schliesst beim nächsten Klick und öffnet beim neuen Symbol → e2e in Task 2.
- Einfügen einer Gruppe (Strg+V, Makro, Klemmenblock, mehrere Platzierungen): kein Fenster → Unit-Test `shouldOpenAfterInsert` in Task 2.
- Nur Leserecht: Rechtsklick zeigt Werte ohne Eingabe, nach dem Setzen gibt es nichts → Unit-Test `quickTarget` mit `readOnly` in Task 1.
- Escape-Folge beim Setzen: erstes Esc schliesst das Fenster, zweites beendet das Werkzeug → e2e in Task 2.
- Symbol ohne Kenndaten-Vorschläge (z. B. Schützspule): keine Knopfzeile, Felder Kennzeichen und Funktion → e2e in Task 1.

---

### Task 1: Schnellfenster per Rechtsklick für jedes Betriebsmittel

**Files:**
- Create: `packages/client/src/editor/quick-menu.ts`, `packages/client/src/editor/QuickMenu.tsx` (aus `RatingMenu.tsx`, das danach gelöscht wird)
- Modify: `packages/client/src/editor/Canvas.tsx:96-105` (`contextMenu`), `:666` (Einbindung); `packages/shared/src/texts.ts:157`; `packages/client/src/styles.css` (Klasse `.rating-menu` → `.quick-menu`)
- Test: `packages/client/test/quick-menu.test.ts`, `e2e/phase5.spec.ts:89-123` (Rechtsklick-Test anpassen)

**Interfaces:**
- Produces (`quick-menu.ts`):
  - `quickTarget(p: { terminalId?: unknown; deviceId?: string } | undefined, hasDevice: (id: string) => boolean): boolean` – true, wenn die Platzierung ein bestehendes Betriebsmittel hat und keine Klemme ist.
  - `chipRow(options: string[] | undefined, value: string, max = 7): { chips: string[]; more: boolean }` – erste `max` Vorschläge; ist `value` gesetzt und nicht darunter, wird er vorne angefügt (dann `max` Einträge insgesamt); `more` = es gibt weitere Vorschläge.
- Produces (`QuickMenu.tsx`): `QuickMenu({ session, snap, state, placementId, at, focusPurpose, onClose, onAll }: { …wie RatingMenu…; focusPurpose: boolean; onAll: () => void })`.
- Produces (texts.ts, ersetzt `ratingMenu`, `ratingMenuTitle`): `quickMenu: 'Schnellfenster'`, `quickPurpose: 'Funktion'`, `quickMore: 'Weitere Kenndaten'`, `quickHint: 'Text mit Enter übernehmen · Esc schliesst'`, `quickAll: 'Alle Eigenschaften ›'`. (Paket 2 ändert den Hinweis auf «Text erscheint sofort · Esc schliesst».)

Inhalt des Fensters (`role="dialog"`, `aria-label={T.quickMenu}`), von oben:
1. Titel: `snap.project.designation(device.id)` fett, daneben Symbolname (`symbols.get(placement.symbol)?.name`) grau.
2. `MvField` Feld `tag` (Beschriftung «Kennzeichen» aus `FIELD_NAMES`).
3. Nur wenn `options` vorhanden: Knopfzeile aus `chipRow` (Gruppe `role="group" aria-label="Kenndaten"`); Klick setzt `rating` wie heute `onSet`; gewählter Knopf `aria-pressed=true`. Knopf «…» (`aria-label={T.quickMore}`) klappt darunter die heutigen `RatingSteps` und das `MvField` `rating` auf.
4. `MvField` Feld `purpose` mit `label={T.quickPurpose}`.
5. Fusszeile: `T.quickHint` links, rechts Knopf `T.quickAll` → `onAll()` dann `onClose()`.
- Schliessen, Klemmen in den sichtbaren Bereich, Fokus-Rückgabe, Schliessen bei Auswahlwechsel: wie heute in `RatingMenu.tsx`.
- `readOnly`: Felder lesbar, Knöpfe `disabled`.
- `focusPurpose`: beim Öffnen Fokus ins Feld Funktion statt aufs Fenster.

Canvas: `contextMenu` öffnet für `quickTarget(p, (id) => devices.has(id))` **in jedem Werkzeug** (Bedingungen Gruppe «Schutzorgane» und `tool.name !== 'select'` entfallen); im Werkzeug «Leitung» mit laufender Leitung (`wire` gesetzt) bleibt der Rechtsklick ohne Fenster. `onAll`: `document.querySelector('[aria-label="Eigenschaften"]')?.scrollIntoView()` (Paket 3 ersetzt das durch Ausklappen).

- [ ] **Step 1: Unit-Tests schreiben** (`packages/client/test/quick-menu.test.ts`)

```ts
import { expect, it } from 'vitest';
import { chipRow, quickTarget } from '../src/editor/quick-menu';

it('quickTarget: nur Platzierungen mit vorhandenem Betriebsmittel, keine Klemmen', () => {
  const has = (id: string) => id === 'd1';
  expect(quickTarget({ deviceId: 'd1' }, has)).toBe(true);
  expect(quickTarget({ deviceId: 'd2' }, has)).toBe(false);
  expect(quickTarget({ deviceId: 'd1', terminalId: 't1' }, has)).toBe(false);
  expect(quickTarget({}, has)).toBe(false);
  expect(quickTarget(undefined, has)).toBe(false);
});

it('chipRow: höchstens sieben, gewählter Wert immer sichtbar, Hinweis auf weitere', () => {
  const o = ['B10', 'B13', 'B16', 'C10', 'C13', 'C16', 'D16', 'K16', 'C20'];
  expect(chipRow(o, '')).toEqual({ chips: o.slice(0, 7), more: true });
  expect(chipRow(o, 'C13')).toEqual({ chips: o.slice(0, 7), more: true });
  expect(chipRow(o, 'C20')).toEqual({ chips: ['C20', ...o.slice(0, 6)], more: true });
  expect(chipRow(['B10', 'B13'], 'Sonder')).toEqual({ chips: ['Sonder', 'B10', 'B13'], more: false });
  expect(chipRow(undefined, '')).toEqual({ chips: [], more: false });
});
```

- [ ] **Step 2: Laufen lassen** – `npx vitest run packages/client/test/quick-menu.test.ts` → FAIL (Modul fehlt).
- [ ] **Step 3: `quick-menu.ts` umsetzen**, dann Tests grün.
- [ ] **Step 4: e2e-Test anpassen** (`e2e/phase5.spec.ts`, Rechtsklick-Test): Dialogname `'Schnellfenster'`; statt der fünf Angaben prüfen: Knopf `C13` in der Gruppe «Kenndaten» setzt `Kenndaten` (nach Klick auf «Weitere Kenndaten» sichtbar) auf `C13`; «Kennzeichen» zeigt `-F1`; `Funktion` füllen + Enter → Wert bleibt; Rechtsklick auf die Klemme → kein Dialog; zusätzlich Schützspule (`place(page, 'Schützspule', 220, 60)`): Rechtsklick → Dialog ohne Gruppe «Kenndaten», mit «Kennzeichen» und «Funktion»; Rechtsklick im Werkzeug «Leitung» (Taste `w`) auf den LS → Dialog öffnet. Escape und Klick daneben schliessen wie bisher. Der Test «Kenndaten in Schritten» (ab Zeile 125) bleibt; nötigenfalls über «Weitere Kenndaten».
- [ ] **Step 5: `QuickMenu.tsx`, Texte, Canvas, CSS umsetzen**; `RatingMenu.tsx` löschen; `grep -rn "RatingMenu\|ratingMenu\|rating-menu" packages e2e` → keine Treffer.
- [ ] **Step 6: Prüfen** – `npm run check && npm test` grün; `npx playwright test e2e/phase5.spec.ts` grün.
- [ ] **Step 7: Commit**

```bash
git add docs/superpowers/specs/2026-12-02-bedienung-design.md docs/superpowers/specs/2026-12-02-bedienung-*.png docs/superpowers/plans/2026-12-02-schnellfenster.md packages/client packages/shared/src/texts.ts e2e/phase5.spec.ts
git commit -m "Öffne das Schnellfenster per Rechtsklick für jedes Betriebsmittel"
```

### Task 2: Schnellfenster nach dem Setzen

**Files:**
- Modify: `packages/client/src/editor/quick-menu.ts`, `packages/client/src/editor/Canvas.tsx:323` (Zweig `tool.name === 'place'`), `e2e/editor.ts:41-48` (`place`)
- Test: `packages/client/test/quick-menu.test.ts`, Create: `e2e/bedienung.spec.ts`

**Interfaces:**
- Consumes: `QuickMenu` mit `focusPurpose`, `quickTarget` (Task 1).
- Produces (`quick-menu.ts`): `shouldOpenAfterInsert(fragment: { placements: { deviceId?: string; terminalId?: unknown }[] }, readOnly: boolean): boolean` – true genau dann, wenn nicht `readOnly`, das Fragment genau **eine** Platzierung hat und diese ein `deviceId` und kein `terminalId` trägt.

Ablauf in Canvas: Nach erfolgreichem `insert` im Werkzeug «Symbol» und `shouldOpenAfterInsert(ghost, snap.readOnly)` wird die neue Platzierungs-Id (aus `ids` des Ergebnisses: die Id, die in `model.placements` erscheint) vorgemerkt; ein Effekt öffnet `QuickMenu` mit `focusPurpose: true` bei `at = [clientX + 48, clientY - 24]` des Setz-Klicks, sobald die Platzierung im Modell ist. Ein Setz-Klick, während das Fenster offen ist, schliesst es (Klick daneben, wie heute) und setzt das nächste Symbol. Escape im Fenster schliesst nur das Fenster (wie heute, `stopPropagation`); das zweite Escape beendet das Werkzeug wie bisher.

- [ ] **Step 1: Unit-Test ergänzen**

```ts
it('shouldOpenAfterInsert: nur ein einzelnes Betriebsmittel, nicht bei Leserecht', () => {
  expect(shouldOpenAfterInsert({ placements: [{ deviceId: 'd' }] }, false)).toBe(true);
  expect(shouldOpenAfterInsert({ placements: [{ deviceId: 'd' }] }, true)).toBe(false);
  expect(shouldOpenAfterInsert({ placements: [{ deviceId: 'd' }, { deviceId: 'e' }] }, false)).toBe(false);
  expect(shouldOpenAfterInsert({ placements: [{ deviceId: 'd', terminalId: 't' }] }, false)).toBe(false);
  expect(shouldOpenAfterInsert({ placements: [{}] }, false)).toBe(false);
});
```

Hinweis: Hat das Fragment eines Bibliothekssymbols vor dem Einfügen schon ein `deviceId`? Wenn nicht (Betriebsmittel entsteht erst beim Einfügen), prüft der Umsetzende stattdessen das eingefügte Ergebnis und hält das als Ruling fest; der Test prüft dann dieselbe Regel auf der Eingabeform, die Canvas tatsächlich hat.

- [ ] **Step 2: Laufen lassen** → FAIL.
- [ ] **Step 3: `e2e/bedienung.spec.ts` schreiben**

```ts
test('Schnellfenster nach dem Setzen: Fokus Funktion, C13, nächstes Symbol, Escape-Folge', async ({ open }) => {
  const { admin: { page } } = await sheet(open, []);
  await page.getByLabel('Symbol suchen').fill('Leitungsschutzschalter 1');
  await page.getByLabel('Symbol suchen').press('Enter');
  await click(page, 100, 60);
  const menu = page.getByRole('dialog', { name: 'Schnellfenster' });
  await expect(menu).toBeVisible();
  await expect(menu.getByLabel('Funktion', { exact: true })).toBeFocused();
  await menu.getByRole('group', { name: 'Kenndaten' }).getByRole('button', { name: 'C13' }).click();
  await menu.getByLabel('Funktion', { exact: true }).fill('Steckdosen Küche');
  await menu.getByLabel('Funktion', { exact: true }).press('Enter');
  await click(page, 160, 60);                       // nächster LS: altes Fenster zu, neues offen
  await expect(elements(page, 'placement')).toHaveCount(2);
  await expect(menu).toHaveCount(1);
  await expect(menu.getByRole('heading')).toContainText('-F2');
  await page.keyboard.press('Escape');              // schliesst das Fenster
  await expect(menu).toHaveCount(0);
  await click(page, 220, 60);                       // Werkzeug noch aktiv
  await expect(elements(page, 'placement')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');              // beendet das Setzen
  await click(page, 280, 60);
  await expect(elements(page, 'placement')).toHaveCount(3);
  // Werte des ersten LS stehen am Blatt.
  await expect(page.getByTestId('canvas')).toContainText('C13');
  await expect(page.getByTestId('canvas')).toContainText('Steckdosen Küche');
});
```

Hilfsfunktionen (`sheet`, `click`, `elements`) aus `e2e/editor.ts` bzw. wie in `e2e/phase5.spec.ts` importieren.

- [ ] **Step 4: `place` in `e2e/editor.ts`**: nach dem Setz-Klick zweimal `Escape` (erst Fenster, dann Werkzeug); Kommentar dazu.
- [ ] **Step 5: `shouldOpenAfterInsert` und Canvas-Ablauf umsetzen**; Unit-Tests grün.
- [ ] **Step 6: Prüfen** – `npm run check && npm test` grün; ganze e2e-Suite `npx playwright test` grün bis auf die drei bekannten Fehler in `rails.spec.ts`, falls sie auf `main` ebenfalls fallen (vorher auf `main` gegenprüfen und im Ledger festhalten).
- [ ] **Step 7: Vorschau** – Bildschirmfoto des Ablaufs (LS gesetzt, Fenster offen) aus dem e2e-Lauf oder Playwright-Skript im Scratchpad an den Auftraggeber; nicht ins Repo.
- [ ] **Step 8: Commit**

```bash
git add packages/client e2e/editor.ts e2e/bedienung.spec.ts
git commit -m "Öffne das Schnellfenster nach dem Setzen eines Symbols"
```

### Task 3: Funktion am Blatt (Nachtrag)

**Files:**
- Modify: `packages/shared/src/scene.ts:92-113` (`placementShapes`) und deren Aufrufer, der heute `rating` liefert (um Zeile 527, gleiche Stelle für den Verwendungszweck)
- Test: bestehende Scene-Tests in `packages/shared/test` (passende Datei suchen, z. B. `labels.test.ts`), `e2e/bedienung.spec.ts`

**Interfaces:**
- Produces: `placementShapes(p, symbol, tag, rating = '', clear?, purpose = '')` – neuer letzter Parameter.

Regeln: Verwendungszweck (getrimmt) als **eine** Textzeile, Schlüssel `purpose` (in `LABEL_KEY` schon erlaubt), gleiche Schrift und Ausrichtung wie die Kenndaten, `RATING_GAP` unter der letzten Kenndaten-Zeile; ohne Kenndaten `RATING_GAP` unter dem Kennzeichen (unter Beachtung von `clear` wie die Kenndaten). Nicht bei `p.terminalId`, nicht im Klemmenblock-Kästchen, nur wenn ein Kennzeichen gezeichnet wird.

- [ ] **Step 1: Tests**: (a) LS mit Kenndaten «C13» und Zweck «Steckdosen Küche»: Text «Steckdosen Küche» mit `label: 'purpose'` liegt genau `RATING_GAP` unter der Kenndaten-Zeile, gleiche x-Lage und Grösse; (b) ohne Kenndaten: `RATING_GAP` unter dem Kennzeichen; (c) zweizeilige Kenndaten (FI «40 A / 30 mA / Typ A»): unter der letzten Zeile; (d) Klemme mit Zweck: kein `purpose`-Text; (e) Verschiebung des Schlüssels `purpose` über `p.labels` wirkt nur auf diese Zeile.
- [ ] **Step 2: RED** – Test laufen lassen, schlägt fehl.
- [ ] **Step 3: Umsetzen**; Aufrufer gibt `devices.get(p.deviceId)?.data?.purpose?.value?.trim() ?? ''` mit (wie die Kenndaten).
- [ ] **Step 4: e2e** – in `e2e/bedienung.spec.ts` wieder prüfen, dass «Steckdosen Küche» am Blatt steht (nach Enter bzw. Verlassen des Felds).
- [ ] **Step 5: Prüfen** – `npm run check && npm test`, e2e `bedienung.spec.ts` und `phase5.spec.ts`; schlägt ein Bild- oder PDF-Vergleich wegen des neuen Texts fehl, nur anpassen, wenn der Unterschied genau der Verwendungszweck ist (im Bericht festhalten). Beispielprojekt mit `npx tsx scripts/make-example.ts` neu erzeugen, falls sich Tests darauf beziehen.
- [ ] **Step 6: Commit** – «Zeichne den Verwendungszweck unter den Kenndaten».

### Task 4: Schnellfenster ohne Statuszeilen (Nachtrag)

**Files:**
- Modify: `packages/client/src/MvField.tsx` (neue Eigenschaft), `packages/client/src/editor/QuickMenu.tsx`
- Test: `e2e/phase5.spec.ts` oder `e2e/bedienung.spec.ts`

**Interfaces:**
- Produces: `MvField` Eigenschaft `compact?: boolean` – unterdrückt nur die Statuszeile (Automatischer Vorschlag / Von Hand gesetzt und fixiert mit «Fixierung aufheben»); Beschriftung, Hinweise zu gleichzeitiger Bearbeitung, «inzwischen geändert», Konflikt und doppeltem Kennzeichen bleiben.

- [ ] **Step 1: e2e-Test**: im Schnellfenster nach Eingabe der Funktion weder «Automatischer Vorschlag» noch «Fixierung aufheben» sichtbar; in den Eigenschaften (Region «Eigenschaften») weiterhin «Fixierung aufheben» beim Verwendungszweck.
- [ ] **Step 2: RED**, **Step 3: umsetzen** (`compact` in allen drei Feldern des Schnellfensters), **Step 4: GREEN** mit `npm run check && npm test` und dem e2e.
- [ ] **Step 5: Commit** – «Lasse im Schnellfenster die Statuszeilen der Felder weg».
