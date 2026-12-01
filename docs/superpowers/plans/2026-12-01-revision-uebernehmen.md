# Revision übernehmen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans.

**Goal:** Ein Knopf übernimmt einen Eintrag aus «Stände und Freigabe» in die Revisionstabelle der Projektdaten.

**Architecture:** Reine Clientänderung; die Zeile ist ein Eintrag `rev:<Kennung>` in den Projekteinstellungen, wie ihn die Freigabe schon schreibt.

**Spec:** `docs/superpowers/specs/2026-12-01-revision-uebernehmen-design.md`

## Global Constraints

- Regeln aus `CLAUDE.md`; UI-Texte nur in `packages/shared/src/texts.ts`, Deutsch, kein ß. Keine neue HTTP-Route.
- Schlüsselform und Felder wie `readRevisions` (`shared/src/project-data.ts`) und die Freigabe (`server/src/review.ts`): `{ location, index, date, text, by }`.
- Branch `revision`. Vor dem Commit `npm run check && npm test && npm run build && npm run test:e2e`.
- Playwright: `R=~/.cache/pw-libs/root; export LD_LIBRARY_PATH=$(find $R/usr/lib -type d | tr '\n' ':') FONTCONFIG_FILE=$R/fonts.conf`.

## Review Focus

1. Doppelklick oder zwei Benutzer gleichzeitig. Erwartet: genau eine Zeile (Schlüssel gleich).
2. Zeile in den Projektdaten gelöscht, dann Knopf erneut. Erwartet: Zeile erscheint wieder.
3. Freigegebene Revision, die der Server bereits eingetragen hat. Erwartet: «bereits übernommen».
4. Leser und gesperrter Schrank. Erwartet: kein Knopf; Schrank gesperrt betrifft die Strukturdatei nicht.
5. Versionsstand ohne Notiz. Erwartet: Zeile mit leerem Text, gültig.

---

### Task 1: Knopf «In Revisionsliste übernehmen»

**Files:** Modify `packages/client/src/Review.tsx`, `packages/shared/src/project-data.ts` (Hilfsfunktion), `packages/shared/src/texts.ts`, `docs/benutzerhandbuch.md`; Test `packages/shared/test/project-data.test.ts` (oder bestehende), `e2e/phase7.spec.ts`

**Interfaces (Produces):** `revisionFromSnapshot(s: { id: Id; kind: 'version' | 'revision'; locationId: Id | null; label: string; note: string; createdAt: string; decidedAt: string | null; createdBy: string }): { key: string; value: { location: Id | null; index: string; date: string; text: string; by: string } }` in `shared`; `hasRevisionEntry(doc, snapshotId): 'present' | 'deleted' | 'none'`.

Regeln: Datumsformat wie `today()` des Servers (dort prüfen und angleichen); Länge der Felder auf die Grenzen von `revisionSchema` kürzen (index 20, date 30, text 500, by 100). Knopf nur mit `can(role, 'edit')`; schreibt über die bestehende Einstellungsfunktion mit einem Undo-Schritt.

- [ ] Tests: `revisionFromSnapshot` für Revision (freigegeben: Datum der Freigabe) und Versionsstand (ganzes Projekt, leere Notiz); überlange Felder gekürzt; Playwright: Versionsstand anlegen → Knopf → Zeile in den Projektdaten; Knopf danach gesperrt; Zeile löschen → Knopf wieder aktiv; Leser sieht keinen Knopf; freigegebene Revision zeigt «bereits übernommen». Zuerst rot.
- [ ] Umsetzen, grün, alle Prüfläufe, Commit «Übernimm Stände in die Revisionsliste».
