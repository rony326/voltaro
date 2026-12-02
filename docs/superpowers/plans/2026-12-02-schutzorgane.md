# Schutzorgane neu zeichnen – Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** LS, FI und FI/LS der Grundbibliothek nach den Vorlagen des Auftraggebers neu zeichnen (Schaltschloss, Auslösepfeil, Fehlerstromauslöser), Anschlüsse unverändert, Version +1.

**Architecture:** Nur `packages/shared/src/library.ts` ändert Geometrie: neue Hilfsfunktionen `latch`, `tripArrow`, `rcd` ersetzen `breaker`, `residual` und `neutralLink`. Tests, die bisher «Version = vorher + 1» für die ganze Bibliothek prüfen, lernen, dass die neun Schutzorgane einen Schritt weiter sind.

**Tech Stack:** TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-schutzorgane-design.md`

## Global Constraints

- Koordinaten in mm im Code (`mm()` rundet auf 1/100 mm); Anschlüsse bleiben exakt wie heute (Namen, Kennungen, x, y, Richtung).
- Kompakter Look: `pathX: 0`, Polabstand `P` = 5 mm, Anschlüsse ±5 mm (`H`).
- Quelle «Voltaro, eigene Zeichnung», `review: 'unverified'`, Kategorie `Schutzorgane`, Kennbuchstabe `F` unverändert.
- Doku und Kommentare Deutsch, Schweizer Rechtschreibung, kein ß. Commits Deutsch, Imperativ, vorher `npm run check && npm test`.
- Nichts aus EPLAN- oder IEC-Unterlagen übernehmen, nur nach den Vorlagenbildern selbst zeichnen.

## Review Focus

- Kennzeichen (`tagAt`) überdeckt Schaltschloss oder Pfeil nicht → Test: Textende links der kleinsten x-Koordinate der Geometrie.
- Gespeicherte Projekte mit alter Version bleiben lesbar (alte Fassung liegt im Projekt) → bestehende Fixture-Tests `v1`–`v9` müssen grün bleiben, keine Änderung nötig.
- N-Pol hängt jetzt an der Wirklinie → `protection.test.ts` neu: gestrichelte Linie reicht bis zum N-Schaltstück.
- Sicherungsgruppe `ls-3x1p` bleibt ohne Wirklinie, jeder Pol hat Schaltschloss und Pfeil.
- Keine Geometrie ragt über ±5 mm in y hinaus.

---

### Task 1: Schutzorgane neu zeichnen

**Files:**
- Modify: `packages/shared/src/library.ts:50-61` (Hilfsfunktionen) und `:139-149` (neun Einträge)
- Create: `packages/shared/test/redrawn.ts`
- Modify: `packages/shared/test/symbol-look.test.ts`, `packages/shared/test/pole-pitch.test.ts`, `packages/shared/test/protection.test.ts`

**Interfaces:**
- Produces (library.ts, intern):
  - `bladeX(x: number, y: number): number` – x des Schaltstücks von `makeContact(x)` auf Höhe y: `x - 2 + 2 * (y + 1.5) / 3.5`.
  - `latch(x: number): Shape` – Linienzug ab `a = bladeX(x, -0.5)`: `(a,-0.5) (a-0.6,-0.5) (a-0.6,-0.1) (a-1.1,-0.1) (a-1.1,-0.5) (a-1.5,-0.5) (a-1.5,0.3) (a-1.9,0.6)`.
  - `tripArrow(x: number): Shape[]` – Linie von `(bladeX(x,0.8), 0.8)` nach Spitze `t = (bladeX(x,0.8)-1.9, 1.8)`, dazu gefülltes Dreieck (geschlossene Linie mit `fill: true`) mit Spitze `t`, Länge 0,6 mm, halbe Breite 0,25 mm.
  - `rcd(x: number): Shape[]` – Querstrich senkrecht zur Pfeilrichtung, Mitte 0,1 mm hinter der Spitze, halbe Länge 0,6 mm, und Schwanz von der Mitte 1,0 mm weiter in Pfeilrichtung.
  - `protector(x: number, parts: { latch?: boolean; rcd?: boolean }): Shape[]` – `makeContact(x)` + `tripArrow(x)` + optional `latch(x)` / `rcd(x)`.
  - Kennzeichen: `tagX = firstPole(n) - 4.5` (1- und 2-polig −4,5, 3- und 4-polig −9,5).
- Entfällt: `breaker`, `residual`, `neutralLink` (nur entfernen, wenn kein anderes Symbol sie nutzt).
- Produces (test/redrawn.ts): `export const REDRAWN = new Set(['ls-1p','ls-3p','ls-1p-nt','ls-3p-nt','ls-3x1p','fi-2p','fi-4p','fils-2p','fils-4p'].map((id) => `basis:${id}`))` und `export const lookVersion = (id: string, before: number) => before + (REDRAWN.has(id) ? 2 : 1)`.

Zusammensetzung (erster Pol `f = firstPole(n)`):

| Symbol | Pole | Erster Pol | Weitere Pole | Wirklinie |
|---|---|---|---|---|
| `ls-1p` | 1 | `protector(f,{latch})` | – | – |
| `ls-3p` | 3 | `protector(f,{latch})` | `makeContact` | `link(3)` |
| `ls-1p-nt` | 2 | `protector(f,{latch})` | `makeContact` (N) | `link(2)` |
| `ls-3p-nt` | 4 | `protector(f,{latch})` | `makeContact` | `link(4)` |
| `ls-3x1p` | 3 | jeder Pol `protector(x,{latch})` | – | keine |
| `fi-2p` / `fi-4p` | 2 / 4 | `protector(f,{rcd})` | `makeContact` | `link(n)` |
| `fils-2p` / `fils-4p` | 2 / 4 | `protector(f,{latch,rcd})` | `makeContact` | `link(n)` |

Achtung: `ls-1p-nt` hat heute `polePins([['1','2'], NEUTRAL])` mit `firstPole(2) = 0` und `ls-3p-nt` vier Pole; `link(n)` benutzt `firstPole(n)`, für `ls-3p-nt` also `link(4)` (firstPole(4) = −5). Namen der Symbole bleiben, auch «mit Neutralleitertrenner».

- [ ] **Step 1: Tests anpassen und ergänzen**

`test/redrawn.ts` wie oben anlegen. In `symbol-look.test.ts` (beide `expect(s.version).toBe(before[s.id]!.version + 1)`) und `pole-pitch.test.ts` ersetzen durch `expect(s.version).toBe(lookVersion(s.id, before[s.id]!.version))`.

In `protection.test.ts` den Test «der Neutralleitertrenner hängt nicht an den Polen» ersetzen durch:

```ts
it('die Sicherungsgruppe hat keine Wirklinie, der N-Pol schaltet über die Wirklinie mit', () => {
  expect(dashed('ls-3x1p')).toEqual([]);
  for (const [id, nX] of [['ls-1p-nt', 500], ['ls-3p-nt', 1000], ['fi-2p', 500], ['fils-4p', 1000]] as const) {
    const reach = Math.max(...dashed(id).flatMap((g) => (g.t === 'line' ? g.pts.map((p) => p[0]) : [])));
    expect(reach, id).toBeGreaterThanOrEqual(nX - 150); // bis zum N-Schaltstück (Schaltstück bei y=0,2 liegt ~1 mm links des Pols)
  }
});

const filledTriangles = (id: string) => lib(id).geometry.filter((g) => g.t === 'line' && g.closed && g.fill);
const minX = (id: string) => Math.min(...lib(id).geometry.flatMap((g) => (g.t === 'line' ? g.pts.map((p) => p[0]) : g.t === 'circle' ? [g.c[0] - g.r] : [])));

it.each([
  ['ls-1p', 1], ['ls-3p', 1], ['ls-1p-nt', 1], ['ls-3p-nt', 1], ['ls-3x1p', 3], ['fi-2p', 1], ['fi-4p', 1], ['fils-2p', 1], ['fils-4p', 1],
] as const)('%s: Auslösepfeil je Schaltschloss bzw. FI-Teil, kein Kreuz, kein Kreis', (id, arrows) => {
  expect(filledTriangles(id)).toHaveLength(arrows);
  expect(lib(id).geometry.filter((g) => g.t === 'circle' || g.t === 'text')).toEqual([]);
});

it.each(['ls-1p', 'ls-3p', 'ls-1p-nt', 'ls-3p-nt', 'ls-3x1p', 'fi-2p', 'fi-4p', 'fils-2p', 'fils-4p'])('%s: Kennzeichen links der Zeichnung, alles innerhalb ±5 mm', (id) => {
  expect(lib(id).tagAt!.at[0]).toBeLessThan(minX(id) - 50);
  const ys = lib(id).geometry.flatMap((g) => (g.t === 'line' ? g.pts.map((p) => p[1]) : []));
  expect(Math.max(...ys.map(Math.abs))).toBeLessThanOrEqual(500);
});
```

Unterscheidung LS/FI/FI-LS über die Anzahl Linienzüge links des ersten Pols prüfen:

```ts
it('LS hat Schaltschloss ohne FI-Teil, FI umgekehrt, FI/LS beides', () => {
  const parts = (id: string) => lib(id).geometry.filter((g) => g.t === 'line' && !g.dash && !g.closed && g.pts.length).length;
  expect(parts('fils-2p')).toBe(parts('ls-1p-nt') + 2); // + Querstrich + Schwanz
  expect(parts('fi-2p')).toBe(parts('ls-1p-nt') + 1);   // + Querstrich + Schwanz − Schaltschloss
});
```

- [ ] **Step 2: Tests laufen lassen, sie schlagen fehl**

Run: `npx vitest run packages/shared/test/protection.test.ts packages/shared/test/symbol-look.test.ts packages/shared/test/pole-pitch.test.ts`
Expected: FAIL bei Version (+1 statt +2), Dreiecken, Kennzeichen und N-Wirklinie.

- [ ] **Step 3: Hilfsfunktionen und neun Einträge in `library.ts` umsetzen**

Wie im Interfaces-Block. Jeden der neun Einträge zusätzlich in einen Versionsschritt wickeln: `const redraw = (s: SymbolDef): SymbolDef => ({ ...s, version: s.version + 1 })` mit Kommentar «Neu gezeichnet nach Vorlage des Auftraggebers (02.12.2026), Anschlüsse unverändert.» Kommentar über den Hilfsfunktionen beschreibt die Darstellung wie im Spec.

- [ ] **Step 4: Tests laufen lassen, sie bestehen**

Run: `npx vitest run packages/shared/test`
Expected: PASS. Schlägt ein weiterer Test wegen der Geometrie fehl (z. B. ein Hash), prüfen, ob er nur «neue Geometrie» meldet; dann wie oben über `REDRAWN` anpassen, nie den alten Wert festschreiben.

- [ ] **Step 5: Sichtprüfung**

Ein Wegwerfskript im Scratchpad schreibt die neun Symbole aus `LIBRARY` als SVG (2 mm Strich 0,25, Massstab 10 px/mm) neben die Vorlagen und rendert mit Playwright ein PNG. Bild dem Auftraggeber zeigen. Nicht ins Repo.

- [ ] **Step 6: Prüfen und committen**

Run: `npm run check && npm test` → Expected: alles grün.

```bash
git add packages/shared/src/library.ts packages/shared/test/redrawn.ts packages/shared/test/symbol-look.test.ts packages/shared/test/pole-pitch.test.ts packages/shared/test/protection.test.ts
git commit -m "Zeichne LS, FI und FI/LS nach Schweizer Schema-Darstellung"
```

### Task 2: Doku und Lizenznotiz

**Files:**
- Modify: `docs/symbolformat.md:38`
- Modify: `PLAN.md` Abschnitt 13 (nach dem F-05-Nachtrag)

- [ ] **Step 1: `docs/symbolformat.md`** – im Absatz «Grundbibliothek» einen Satz ergänzen: «LS, FI und FI/LS sind seit dem 02.12.2026 nach Vorlage des Auftraggebers gezeichnet: Schaltschloss und Auslösepfeil (LS), Auslösepfeil mit Fehlerstromauslöser (FI), beides (FI/LS); nur am ersten Pol, die Wirklinie verbindet alle Pole samt N (Entwurf `docs/superpowers/specs/2026-12-02-schutzorgane-design.md`).»

- [ ] **Step 2: `PLAN.md` §13** – neuer Punkt:
«**Symbolergänzung (02.12.2026):** Die Bibliothek soll möglichst vollständig werden. Vorlagen sind drei PDFs des Auftraggebers (EPLAN IEC_symbol, Siemens 20002, Schaltzeichen) und Bilder aus seinen Schulungsunterlagen. Die EPLAN-Bibliothek ist geschützt; sie dient nur als Liste der Symbolarten, es wird keine Geometrie übernommen. Alle Symbole bleiben eigene Zeichnungen mit `ungeprüft`. Paket 1: LS, FI, FI/LS nach Schweizer Schema-Darstellung; der N-Pol schaltet über die Wirklinie mit.»

- [ ] **Step 3: Commit**

```bash
git add docs/symbolformat.md PLAN.md
git commit -m "Halte Vorlagen und Lizenz der Symbolergänzung fest"
```
