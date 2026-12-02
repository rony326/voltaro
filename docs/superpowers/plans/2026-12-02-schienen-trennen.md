# Schienen auftrennen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eine Schiene (auf Wunsch samt allen gleichnamigen Schienen der Folgeseiten desselben Schranks) lässt sich in den Eigenschaften einem neuen Potenzial zuweisen, damit zwei Netzteile zwei getrennte Schienenstränge bilden.

**Architecture:** Ein Befehl `splitRailPotential` in `shared/src/rails.ts` legt ein Potenzial an (Darstellung vom bisherigen übernommen) und setzt `potentialId` der betroffenen Schienen; alles wird vor dem ersten Schreiben geprüft und gesperrt, das Ergebnis ist ein zusammengesetzter, umkehrbarer Befehl über Index- und Seitendokumente. Die Oberfläche ergänzt `RailDetails` um Namensfeld und zwei Knöpfe. Fortsetzung, Netzliste und Klemmenplan bleiben unberührt, sie werten das Potenzial aus.

**Tech Stack:** TypeScript, Yjs, Vitest, React, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-schienen-trennen-design.md`

## Global Constraints

- UI-Texte, Doku, Commit-Nachrichten: Deutsch, Schweizer Rechtschreibung, **kein ß**; UI-Texte nur in `packages/shared/src/texts.ts`.
- Code-Bezeichner Englisch (`potential`, `rail`, `page`, `location`).
- Änderungen nur über Befehle aus `shared`; Undo ist der geprüfte Umkehrbefehl (`undoCommand`), kein `Y.UndoManager`.
- Keine Schemaänderung, `MIN_CLIENT_SCHEMA` und `EXTRACT_VERSION` bleiben.
- Rechte und Sperren: wie `placeRailSet` erst alles prüfen und mit `ctx.guard` sperren, dann schreiben.
- Gleichnamiges lebendes Potenzial wird **nicht** verwendet, der Befehl lehnt ab. Namen 1 bis 100 Zeichen, getrimmt.
- Bugfix-Regel gilt nicht (neue Funktion), aber jeder Test wird zuerst rot gesehen.
- Commit: Nachricht Deutsch im Imperativ, endet mit `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Vor jedem Commit `npm run check && npm test`.
- `PLAN.md` und `docs/benutzerhandbuch.md` enthalten bereits fremde, ungestagte Änderungen: nur die eigenen Hunks stagen (`git add -p`), nie die ganze Datei.

## Review Focus

- Name eines schon lebenden Potenzials oder leer/über 100 Zeichen: abgelehnt, **nichts** geschrieben (weder Potenzial noch Schienen). Test in Task 1.
- Gesperrter Schrank (Guard wirft) auf einer der Folgeseiten: kein Teilergebnis, auch das Potenzial wird nicht angelegt. Test in Task 1.
- Gelöschte Schienen und Schienen anderer Potenziale auf den Folgeseiten bleiben unverändert. Test in Task 1.
- Folgeseite noch nicht geladen: die Oberfläche bietet «ab hier» erst an, wenn alle Seitendokumente bereit sind, statt nur einen Teil umzuhängen. Prüfung in Task 2 (e2e).
- Rückgängig nach «ab hier» stellt alle Dokumente wieder her, auch wenn inzwischen ein Abgriff hinzukam. Test in Task 1.

---

### Task 1: Befehl `splitRailPotential`

**Files:**
- Modify: `packages/shared/src/rails.ts` (nach `removeRails`, Export über bestehende `index.ts`-Wiederausfuhr prüfen)
- Test: `packages/shared/test/rails.test.ts` (neuer `describe('Schienen trennen', …)`)

**Interfaces:**
- Consumes: `createPotential`, `setPlain`, `combine`, `readIndex`, `readPage`, `byOrder`, `KINDS.potentials`, Testhelfer `plant()` aus `test/plant.ts` (`p.page`, `p.rail`, `p.tap`, `p.potential`, `p.s1`, `p.s2`).
- Produces:
  `splitRailPotential(t: { indexDoc: Y.Doc; pageDoc: Y.Doc; later?: Y.Doc[] }, ctx: CommandContext, railId: Id, name: string): { applied: AppliedCommand; potentialId: Id; ids: Id[] }`
  `ids` sind die umgehängten Schienen (zuerst `railId`, dann die der Folgeseiten). `later` sind die Seitendokumente der späteren Stromlaufplan-Seiten **desselben Schranks**; die Auswahl trifft der Aufrufer.

- [ ] **Step 1: Failing tests schreiben** (alle in `rails.test.ts`, mit `plant()`; Namen deutsch):
  - `trennt eine Schiene: nur ihr Potenzial ändert sich, Darstellung vom bisherigen`: zwei Seiten `a`, `b` in `p.s1`, je Schiene «24V DC»; Potenzial mit `style: 'dash'`, `tap: 'loop'` angelegt; `splitRailPotential({ indexDoc: p.index, pageDoc: a.doc }, A, rail, '24V DC 2')`; erwartet: Schiene auf `a` trägt neues Potenzial mit Namen `24V DC 2` und gleichem `style`/`tap`/`colorId`; Schiene auf `b` unverändert; `p.codes('rail-potential')` leer.
  - `ab hier: nimmt gleichnamige Schienen der Folgeseiten mit`: drei Seiten, `later: [b.doc, c.doc]`; erwartet `ids.length === 3`, alle drei auf dem neuen Potenzial, Vorseite (Schiene auf einer vierten, früheren Seite) unverändert, Schienen von `p.s2` unverändert.
  - `Schienen anderer Potenziale und gelöschte Schienen bleiben`: auf `b` zusätzlich eine «0V»-Schiene und eine mit `removeRails` gelöschte «24V DC»-Schiene; beide unverändert.
  - `Abgriffe folgen der Schiene`: `p.tap(rail, x)` vor dem Trennen; danach `S.readPage(a.doc).junctions.get(tap)!.railId === rail` und `p.project()` führt keine Meldung `rail-missing`.
  - `lehnt ab und schreibt nichts`: für Namen `''`, `'   '`, `'x'.repeat(101)` und einen schon lebenden Namen (`'0V'`): `expect(() => …).toThrow()`; danach Potenzialzahl (`S.readIndex(p.index).potentials.size`) und `potentialId` aller Schienen unverändert.
  - `Name wird getrimmt`: `'  24V DC 2  '` ergibt Potenzial `'24V DC 2'`.
  - `Sperre auf einer Folgeseite: kein Teilergebnis`: `ctx = { ...A, guard: (doc) => { if (doc === c.doc) throw new Error('gesperrt'); } }`; `expect(...).toThrow('gesperrt')`; Potenzialzahl und alle Schienen unverändert.
  - `unbekannte oder gelöschte Schiene wirft`.
  - `Rückgängig stellt alle Dokumente wieder her`: `S.undoCommand(A, result.applied)`; Schienen aller Seiten tragen wieder das alte Potenzial; auch nachdem zwischen Trennen und Rückgängig ein weiterer Abgriff auf `a` gesetzt wurde, bleibt dieser an der Schiene.

- [ ] **Step 2: Rot sehen:** `npx vitest run packages/shared/test/rails.test.ts -t "Schienen trennen"` → FAIL (`splitRailPotential` nicht definiert).

- [ ] **Step 3: Implementieren** in `rails.ts`. Ablauf: Name trimmen und mit `KINDS.potentials`-Name-Regel (1–100) prüfen; `railId` in `readPage(t.pageDoc).rails` suchen (lebend, sonst `Error('Unbekanntes Objekt rails/<id>')`); bisheriges Potenzial aus `readIndex(t.indexDoc)` lesen; lebendes Potenzial gleichen Namens → `Error`; Folgeseiten: je Dokument in `t.later` die lebenden Schienen mit `potentialId === alt` sammeln; **alles** mit `ctx.guard?.(doc, 'rails', null)` sperren (Index zuerst, dann Seiten) und erst danach `createPotential(indexDoc, ctx, name, { style, tap, colorId })` und je Schiene `setPlain(doc, ctx, { kind: 'rails', id, field: 'potentialId' }, neu)`; Rückgabe `combine('Schiene abtrennen', …)` wie in `placeRailSet`. `color` (freie Farbe) des alten Potenzials ebenfalls übernehmen, wenn gesetzt (`setPlain` auf `color`).

- [ ] **Step 4: Grün sehen:** derselbe Befehl → PASS; dazu `npx vitest run packages/shared` ohne Rückschritt.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/rails.ts packages/shared/test/rails.test.ts
git commit -m "Ergänze den Befehl zum Abtrennen von Schienen auf ein neues Potenzial"
```

---

### Task 2: Oberfläche in den Eigenschaften der Schiene

**Files:**
- Modify: `packages/client/src/editor/Rails.tsx` (`RailDetails`, neue Hilfsfunktion `laterPages(snap, page)` neben `previousPage`)
- Modify: `packages/shared/src/texts.ts` (neben den Schienentexten, Zeile ~171)
- Test: `e2e/rails-split.spec.ts` (neu; Muster aus `e2e/colors.spec.ts` für Anmeldung und Projektaufbau)

**Interfaces:**
- Consumes: `splitRailPotential` (Task 1), `session.open('page', id)` (liefert `DocHandle` mit `doc` und `ready`), `session.run`, `snap.readOnly`, `snap.tree.plants[].locations[].pages`, `snap.index.potentials`.
- Produces: Texte in `T`: `splitRailName` (Beschriftung «Name des neuen Potenzials»), `splitRailThis` («Nur diese Schiene abtrennen»), `splitRailFollowing` («Ab hier für alle folgenden Seiten abtrennen»), `splitRailTaken(name)` («Ein Potenzial «…» gibt es schon.»), `splitRailLoading` («Folgeseiten werden geladen …»).

- [ ] **Step 1: Failing e2e schreiben.** Projekt mit einem Schrank, drei Stromlaufplan-Seiten, je eine Schiene «24V DC» (über die Oberfläche oder die vorhandenen Testhilfen wie in `colors.spec.ts`). Auf Seite 2 die Schiene wählen, im Feld `Name des neuen Potenzials` steht vorbelegt `24V DC 2`; «Ab hier für alle folgenden Seiten abtrennen» klicken; erwartet: Auswahl «Potenzial» der Schiene zeigt `24V DC 2`, auf Seite 3 ebenso, auf Seite 1 weiter `24V DC`; der Fortsetzungsverweis links an Seite 2 entfällt. «Rückgängig» (Strg+Z) stellt Seite 2 und 3 wieder her. Zweiter Fall: vorhandenen Namen eintippen → Meldung `Ein Potenzial «24V DC» gibt es schon.`, Schiene unverändert. Dritter Fall: schreibgeschützte Rolle sieht Feld und Knöpfe nicht bzw. deaktiviert (`snap.readOnly`).

- [ ] **Step 2: Rot sehen:** `npx playwright test e2e/rails-split.spec.ts` (Umgebung gemäss CLAUDE.md, `npm run build` vorher) → FAIL, Feld nicht gefunden.

- [ ] **Step 3: Texte ergänzen** in `texts.ts` (genau die oben genannten Schlüssel).

- [ ] **Step 4: `RailDetails` erweitern.** Vorschlagsname: bisheriger Name plus kleinste Zahl ≥ 2, die als lebender Name noch frei ist. `laterPages(snap, page)`: spätere Seiten desselben Schranks mit `type === 'schematic'`, in Schrankreihenfolge (Gegenstück zu `previousPage`). «Ab hier» ist deaktiviert mit `splitRailLoading`, solange ein `session.open('page', id).ready` fehlt. Bei Klick `session.run(() => splitRailPotential({ indexDoc: session.doc, pageDoc: state.handle.doc, later: handles.map((h) => h.doc) }, session.ctx, id, name))`; wirft er wegen vorhandenem Namen, `splitRailTaken` anzeigen (Meldung als Zustand, wie `message` in `RailChooser`). Nach Erfolg Auswahl und Feld zurücksetzen. Ganzer Block nur ohne `snap.readOnly`.

- [ ] **Step 5: Grün sehen:** e2e wie Step 2 → PASS; `npm run check` ohne Befund.

- [ ] **Step 6: Commit**

```bash
git add packages/client/src/editor/Rails.tsx packages/shared/src/texts.ts e2e/rails-split.spec.ts
git commit -m "Biete das Abtrennen von Schienen in den Eigenschaften an"
```

---

### Task 3: Dokumentation, Plan und Abschluss

**Files:**
- Modify: `PLAN.md` (Abschnitt 7.2 neue Zeile; Abschnitt 12 Eintrag «Schienen auftrennen, wartet auf Abnahme»; in 12 die offene Zeile zum Zusammenführen unverändert lassen)
- Modify: `docs/benutzerhandbuch.md` (neuer Aufzählungspunkt bei den Schienen)
- Modify: `docs/superpowers/specs/2026-12-02-schienen-trennen-design.md` (Stand: umgesetzt, wartet auf Abnahme)

- [ ] **Step 1: Texte schreiben:** `PLAN.md` 7.2: «Schienen auftrennen (Auftraggeber, 02.12.2026): …» mit Verweis auf den Entwurf und der Aussage «kein neuer Zusammenführen-Befehl; zurück geht es je Schiene über die Auswahl «Potenzial»». Handbuch: wie man trennt, die zwei Knöpfe, dass das neue Potenzial bleibt und je Schiene wieder gewählt werden kann, dass Leitungen mit eigenem Potenzial es behalten.
- [ ] **Step 2: Gesamtlauf:** `npm run check && npm test && npm run build`, dann e2e (Umgebung gemäss CLAUDE.md) `npm run test:e2e`; alle Ergebnisse im `PLAN.md`-Eintrag mit Datum nennen; nichts behaupten, was nicht lief.
- [ ] **Step 3: Commit nur eigene Hunks**

```bash
git add -p PLAN.md docs/benutzerhandbuch.md
git add docs/superpowers/specs/2026-12-02-schienen-trennen-design.md docs/superpowers/plans/2026-12-02-schienen-trennen.md
git commit -m "Beschreibe das Abtrennen von Schienen in Plan und Handbuch"
```

Danach **stoppen** und auf Abnahme warten (CLAUDE.md, Arbeitsweise).
