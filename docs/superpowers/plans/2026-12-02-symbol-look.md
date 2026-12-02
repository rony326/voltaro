# Symbol-Look kompakt – Umsetzungsplan

> **Für ausführende Agenten:** Pflicht-Unterskill: superpowers:subagent-driven-development (empfohlen) oder superpowers:executing-plans. Schritte mit Kästchen (`- [ ]`).

**Ziel:** Alle eigenen Symbole erhalten einen einheitlichen, kompakten Look (Variante B) und stehen mit festen Leiterplätzen mittig im Pfad.

**Architektur:** Neues optionales Feld `pathX` im Symbol (und im Ausschnitt) sagt, welche x-Stelle «Spalte mittig» in die Pfadmitte legt. Ein Stilmodul `symbol-style.ts` hält Masse und Plätze; Grundbibliothek, Klemmenkästchen und einfache Gerätekästen werden daraus neu gezeichnet und erhalten eine neue `version`. Gesetzte Symbole bleiben unverändert.

**Technik:** TypeScript, Zod, Vitest, Yjs, React (nur `Canvas.tsx`).

**Entwurf:** `docs/superpowers/specs/2026-12-02-symbol-look-design.md`

## Globale Vorgaben

- Feste Plätze ab Pfadmitte in 1/100 mm: `L1 -500`, `L2 0`, `L3 500`, `N 1000`, `PE 1500`; einphasig `L 0`, `N 500`, `PE 1000`.
- Schaltglieder: Anschlüsse bei y = ±500. Grössere Geräte: ±750, wo das Bild es zulässt, sonst ±1000.
- Gerätekasten ohne seitliche Anschlüsse: 1250 hoch; Breite = Anschlussreihe + 250 je Seite, mindestens Gerätename (Grösse 180) + Rand. Klemmenkästchen 500 × 500, Anschlüsse bei ±250.
- Koordinaten ganzzahlig, Anschlüsse im Raster 250, Polabstand 500 (`BLOCK_PITCH` = `RAIL_PITCH`).
- Jedes geänderte Symbol: `version` + 1. Anschlusskennungen (`pin.id`) und -namen unverändert.
- Schemaänderung: `SCHEMA_VERSION` 10, Migration `9: (files) => files`, Testdatei `fixtures/v9.voltaro`. `MIN_CLIENT_SCHEMA` bleibt 6.
- Loxone-Zeichnung und WAGO-Fronten (`wago-view:`) unverändert; Importe unverändert.
- Doku und Commits Deutsch, Schweizer Rechtschreibung, kein ß. Vor jedem Commit `npm run check && npm test`.

## Prüfschwerpunkte

1. Gesetztes altes Symbol (ohne `pathX`) verschieben mit «Spalte mittig»: richtet sich wie bisher am linkesten Anschluss aus → Test in Aufgabe 2.
2. Gespiegeltes oder um 180° gedrehtes neues LS 3P+N: L2 bleibt auf der Pfadmitte → Test in Aufgabe 2.
3. Projektdatei aus Version 9 mit eingefrorenen alten Symbolen öffnen: unverändert gültig, keine Darstellung verschoben → Test in Aufgabe 1.
4. Klemmenblock nur aus `N PE` oder `1 2 3`: steht mittig, nicht 10 mm verschoben → Test in Aufgabe 5.
5. Gerätekasten mit gemischter oberer Reihe (`L N 24V`): Reihe mittig, keine Überlappung von Anschlüssen → Test in Aufgabe 6.

---

### Aufgabe 1: Feld `pathX`, Schemaversion 10, Bestandsabbild

**Dateien:**
- Ändern: `packages/shared/src/symbols.ts` (`symbolSchema`), `packages/shared/src/fragment.ts` (`fragmentSchema`), `packages/shared/src/index-doc.ts:6`, `packages/shared/src/project-file.ts` (`MIGRATIONS`), `docs/symbolformat.md`, `PLAN.md` §9.1
- Erstellen: `packages/shared/test/fixtures/v9.voltaro` (Kopie von `examples/beispiel.voltaro` **vor** jeder Änderung), `packages/shared/test/fixtures/symbols-before-look.json`, `scripts/symbols-snapshot.ts`
- Test: `packages/shared/test/symbol-look.test.ts`

**Schnittstellen:**
- Erzeugt: `SymbolDef.pathX?: number`, `Fragment.pathX?: number`, `SCHEMA_VERSION = 10`; Datei `symbols-before-look.json` als `Record<string, { version: number; pins: string[]; geometry: string }>` (Schlüssel `id`, `geometry` = SHA-1 von `JSON.stringify(s.geometry)`) über `LIBRARY`, `BLOCK_BOX`, `POWER_LIBRARY`, `WAVESHARE_LIBRARY`, `KNX_LIBRARY`, `LOXONE_LIBRARY`, `WAGO_LIBRARY`, `SIEMENS_LIBRARY`, `DMX4ALL_LIBRARY`.

- [ ] **Schritt 1:** `cp examples/beispiel.voltaro packages/shared/test/fixtures/v9.voltaro`; `scripts/symbols-snapshot.ts` schreiben (gibt das Abbild sortiert als JSON aus) und `npx tsx scripts/symbols-snapshot.ts > packages/shared/test/fixtures/symbols-before-look.json` ausführen.
- [ ] **Schritt 2: Fehlschlagende Tests**

```ts
it('liest Version 9 unverändert', () => {
  const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v9.voltaro', import.meta.url))));
  const index = S.readIndex(docs.index);
  expect([index.invalid, index.schemaVersion]).toEqual([[], 10]);
  for (const s of S.readSymbols(docs.index).values()) expect(s.pathX).toBeUndefined();
  for (const page of docs.pages.values()) expect(S.readPage(page).invalid).toEqual([]);
});
it('nimmt pathX an, nur ganzzahlig im Raster', () => {
  const base = S.LIBRARY[0]!;
  expect(S.symbolSchema.safeParse({ ...base, pathX: 500 }).success).toBe(true);
  expect(S.symbolSchema.safeParse({ ...base, pathX: 10.5 }).success).toBe(false);
  expect(S.symbolSchema.safeParse({ ...base, pathX: 100 }).success).toBe(false);
});
```

- [ ] **Schritt 3:** `npx vitest run packages/shared/test/symbol-look.test.ts` → FAIL (Schemaversion 9, `pathX` unbekannt bzw. ohne Rasterprüfung).
- [ ] **Schritt 4:** `pathX: z.number().int().multipleOf(250).optional()` in `symbolSchema` und `fragmentSchema` (Kommentar: «x-Stelle, die ‹Spalte mittig› in die Pfadmitte legt»); `SCHEMA_VERSION = 10`; `MIGRATIONS[9]` mit Kommentar «Version 10 ergänzt `pathX` an Symbolen und Ausschnitten; ältere Programmstände ignorieren es». `docs/symbolformat.md`: Zeile `pathX` in der Tabelle und Absatz zu den festen Plätzen; PLAN §9.1 Feldliste ergänzen.
- [ ] **Schritt 5:** Test → PASS; `npm run check && npm test` grün.
- [ ] **Schritt 6:** Commit «Führe die Pfadmitte im Symbolformat ein».

### Aufgabe 2: «Spalte mittig» nach `pathX`

**Dateien:**
- Ändern: `packages/shared/src/page.ts:320-336` (`columnOffset`), `packages/client/src/editor/Canvas.tsx:106`
- Test: `packages/shared/test/editor.test.ts` (Block «Spalte mittig» nach Anschluss)

**Schnittstellen:**
- Verbraucht: `SymbolDef.pathX`, `Fragment.pathX` (Aufgabe 1).
- Erzeugt: `columnOffset(placements, symbols: ReadonlyMap<string, Pick<SymbolDef, 'pins' | 'pathX'>>): number` – trägt mindestens eine Darstellung ein `pathX`, gilt das Minimum von `pos[0] + transform([pathX, 0], rot, mirror)[0]` über diese; sonst die bisherige Regel. Canvas: `offset = ghost.pathX ?? columnOffset(...)`.

- [ ] **Schritt 1: Fehlschlagende Tests** (mit Hilfssymbol `s` in der Art des bestehenden Tests `nimmt ohne senkrechten Anschluss …`)

```ts
it('nimmt pathX vor den Anschlüssen', () => {
  const sym = new Map([['s', { pathX: 0, pins: [-500, 0, 500, 1000].map((x, i) => ({ id: String(i), name: '', x, y: -500, dir: 'up' as const, required: false })) }]]);
  const at = (rot: S.Rot, mirror: boolean) => [{ pos: [0, 0] as S.Pt, rot, mirror, symbol: 's' }];
  expect(S.columnOffset(at(0, false), sym)).toBe(0);
  expect(S.columnOffset(at(0, true), sym)).toBe(0);
  expect(S.columnOffset(at(180, false), sym)).toBe(0);
});
it('richtet Symbole ohne pathX wie bisher am linkesten Anschluss aus', () => {
  const sym = new Map([['s', { pins: [{ id: '1', name: '', x: 0, y: -750, dir: 'up' as const, required: false }, { id: '3', name: '', x: 500, y: -750, dir: 'up' as const, required: false }] }]]);
  expect(S.columnOffset([{ pos: [0, 0], rot: 0, mirror: false, symbol: 's' }], sym)).toBe(0);
  expect(S.columnOffset([{ pos: [0, 0], rot: 0, mirror: true, symbol: 's' }], sym)).toBe(-500);
});
```

- [ ] **Schritt 2:** `npx vitest run packages/shared/test/editor.test.ts -t pathX` → FAIL.
- [ ] **Schritt 3:** `columnOffset` und Canvas wie in den Schnittstellen. Docstring von `columnOffset` anpassen.
- [ ] **Schritt 4:** Tests → PASS; `npm run check && npm test` grün (bestehende Erwartungen zu `fi-4p`/`motor-3ph` gelten bis Aufgabe 3 weiter).
- [ ] **Schritt 5:** Commit «Richte Spalte mittig nach der Pfadmitte des Symbols aus».

### Aufgabe 3: Stilmodul und Schaltglieder der Grundbibliothek

**Dateien:**
- Erstellen: `packages/shared/src/symbol-style.ts`
- Ändern: `packages/shared/src/library.ts`, `packages/shared/src/multipole.ts` und `rails.ts` nur falls Tests Pollagen voraussetzen
- Test: `packages/shared/test/symbol-look.test.ts`, bestehende Tests mit festen Koordinaten (`pole-pitch`, `protection`, `basic-components`, `multipole`, `editor` «Spalte mittig») an die neuen Lagen anpassen

**Schnittstellen:**
- Erzeugt (`symbol-style.ts`): `POLE = 500`, `SWITCH_PIN_Y = 500`, `DEVICE_PIN_Y = 750`, `BOX_HEIGHT = 1250`, `CELL = 500`, `SLOT_3PH: Record<'L1'|'L2'|'L3'|'N'|'PE', number>`, `SLOT_1PH: Record<'L'|'N'|'PE', number>`, `TAG_SIZE = 250`, `NAME_SIZE = 180`, `slotRow(names: string[]): number[] | null` (Plätze, wenn alle Namen ein- oder alle dreiphasig sind, sonst `null`).
- Betrifft: `ls-1p`, `ls-3p`, `ls-1p-nt`, `ls-3p-nt`, `fi-2p`, `fi-4p`, `fils-2p`, `fils-4p`, `sicherung`, `sicherung-3p`, `ls-3x1p`, `ueberlastrelais-3p`, alle `ueberspannung-*`, Spulen und Relais, `hauptkontakte-3p`, `hauptschalter-3p`, `schliesser`, `oeffner`, `wechsler`, verzögerte Kontakte, `kanalkontakt`, Taster und Schalter.

- [ ] **Schritt 1: Fehlschlagende Tests**

```ts
const before = JSON.parse(fs.readFileSync(new URL('./fixtures/symbols-before-look.json', import.meta.url), 'utf8'));
const SWITCHING = ['ls-1p','ls-3p','ls-1p-nt','ls-3p-nt','fi-2p','fi-4p','fils-2p','fils-4p','sicherung','sicherung-3p','ls-3x1p','ueberlastrelais-3p','hauptkontakte-3p','hauptschalter-3p','schliesser','oeffner','kanalkontakt','schuetz-spule','relais-spule'];
it.each(SWITCHING)('%s: Pfadmitte, ±5 mm, neue Version, gleiche Kennungen', (id) => {
  const s = S.LIBRARY.find((x) => x.id === `basis:${id}`)!;
  expect(s.pathX).toBe(0);
  expect(new Set(s.pins.filter((p) => p.dir === 'up' || p.dir === 'down').map((p) => Math.abs(p.y)))).toEqual(new Set([500]));
  expect(s.version).toBe(before[s.id].version + 1);
  expect(s.pins.map((p) => p.id).sort()).toEqual([...before[s.id].pins].sort());
});
it('legt Pole auf die festen Plätze', () => {
  const x = (id: string, pin: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`)!.pins.find((p) => p.id === pin)!.x;
  expect(['1','3','5'].map((p) => x('ls-3p', p))).toEqual([-500, 0, 500]);
  expect(['1','3','5','N'].map((p) => x('ls-3p-nt', p))).toEqual([-500, 0, 500, 1000]);
  expect(['1','3','5','N'].map((p) => x('fi-4p', p))).toEqual([-500, 0, 500, 1000]);
  expect(['1','N'].map((p) => x('fi-2p', p))).toEqual([0, 500]);
  expect(['L1','L2','L3','N'].map((p) => x('ueberspannung-4p', p))).toEqual([-500, 0, 500, 1000]);
  expect(x('ls-1p', '1')).toBe(0);
});
```

- [ ] **Schritt 2:** Tests → FAIL.
- [ ] **Schritt 3:** `symbol-style.ts` anlegen; in `library.ts` `poles`/`polePins` auf Plätze ab `-POLE` (dreiphasig) bzw. `0` (ein-/zweipolig) umstellen, Zeichnungen auf ±5 mm verkürzen nach Vergleichsbild B (Kreuz oben am Festkontakt, Auslöser-Kästchen links unten am Pol, Wirkverbindung gestrichelt), `sym()` setzt `pathX: 0`; Versionshilfe `bump(s)` = `version + 1` ersetzt `v2` für alle betroffenen Symbole. Meldekontakte der Ableiter rücken mit, ihre Anschlüsse zeigen weiter nach rechts.
- [ ] **Schritt 4:** Tests → PASS; bestehende Tests mit alten Koordinaten nachführen (nur Lagen, keine Verhaltensänderung); `npm run check && npm test` grün.
- [ ] **Schritt 5:** Commit «Zeichne die Schaltglieder kompakt und mittig».

### Aufgabe 4: Übrige Grundsymbole

**Dateien:** `packages/shared/src/library.ts`; Test `symbol-look.test.ts`

**Schnittstellen:** verbraucht `symbol-style.ts` (Aufgabe 3).

Betrifft: `motorschutz-3p`, `motor-3ph`, `motor-3ph-6`, `motor-1ph`, `frequenzumrichter`, `trafo`, `netzteil`, `meldeleuchte`, `sensor-3l`, `switch-5`, `switch-8`, `klemme`, `steckverbinder`, `abbruch`, `pe`, `erde`, `n`.

- [ ] **Schritt 1: Fehlschlagender Test:** Für **jedes** Symbol in `LIBRARY`: `pathX === 0`, `version === before.version + 1`, gleiche Kennungen, alle Anschlüsse `x % 250 === 0 && y % 250 === 0`; zusätzlich `motor-3ph` U1/V1/W1 bei −500/0/500, `frequenzumrichter` L1/L2/L3/PE bei −500/0/500/1500, `netzteil` L/N bei 0/500, `motorschutz-3p` 1/3/5 bei −500/0/500; senkrechte Anschlüsse dieser Geräte bei |y| ≤ 1000.
- [ ] **Schritt 2:** → FAIL.
- [ ] **Schritt 3:** Zeichnungen nach den Massen anpassen (Motorkreis kleiner, Anschlüsse ±750 bis ±1000), `pathX: 0`, Version erhöhen.
- [ ] **Schritt 4:** → PASS; `npm run check && npm test` grün.
- [ ] **Schritt 5:** Commit «Zeichne die übrigen Grundsymbole kompakt und mittig».

### Aufgabe 5: Klemmenblöcke

**Dateien:** `packages/shared/src/library.ts` (`BLOCK_BOX`), `packages/shared/src/terminal-blocks.ts` (`blockFragment`); Test `packages/shared/test/terminal-blocks.test.ts` (bestehend, sonst neu)

**Schnittstellen:**
- Erzeugt: `BLOCK_BOX` Version 2, Rechteck 500 × 500, Anschlüsse `1` bei y −250, `2` bei y 250, `pathX: 0`. `blockFragment(...)` setzt `pathX`: erster Name `L1`/`L2`/`L3` → `-SLOT_3PH[erster]`; erster Name `L` → `0`; sonst Mitte `snap((n - 1) * BLOCK_PITCH / 2)` (Raster 250).

- [ ] **Schritt 1: Fehlschlagende Tests**

```ts
it.each([
  ['L1 L2 L3 N PE', 500], ['L1 L2 L3 PE', 500], ['L N PE', 0], ['N PE', 250], ['1 2 3', 500], ['1 2 3 4', 750],
])('Block «%s» legt pathX %i', (text, x) => {
  expect(S.blockFragment(text.split(' '), '', false).pathX).toBe(x);
});
it('zeichnet das Kästchen 5 × 5 mm', () => {
  expect(S.BLOCK_BOX.version).toBe(2);
  expect(S.BLOCK_BOX.pins.map((p) => p.y)).toEqual([-250, 250]);
});
```

- [ ] **Schritt 2:** → FAIL.
- [ ] **Schritt 3:** Umsetzen; Szene (`scene.ts`) zeichnet Kennzeichen und Klemmennummer der Blöcke – Lage an die neue Höhe anpassen, falls sie aus der Kästchenhöhe 750 gerechnet ist.
- [ ] **Schritt 4:** → PASS; `npm run check && npm test` grün.
- [ ] **Schritt 5:** Commit «Zeichne Klemmenblöcke kompakt und mittig».

### Aufgabe 6: Gerätekästen

**Dateien:** `packages/shared/src/device-box.ts`, `vendor-power.ts`, `vendor-waveshare.ts`, `vendor-siemens.ts`, `vendor.ts` (KNX), `vendor-wago.ts` (nur Schemasymbole), `vendor-dmx4all.ts`, `vendor-loxone.ts`; Tests `device-box.test.ts` (Fixture `device-box-before.json` neu erzeugen), `symbol-look.test.ts`

**Schnittstellen:**
- Erzeugt: `BoxInput.version?: number` (Standard 1). Einfache Variante (ohne `groups`): obere Reihe über `slotRow` auf festen Plätzen, sonst mittig; untere und seitliche Reihen mittig; Höhe `BOX_HEIGHT`, wenn keine seitlichen Anschlüsse; Gerätename Grösse `NAME_SIZE` in der Mitte; `pathX: 0`. Mit `groups` (Loxone): Zeichnung unverändert, `pathX` = waagrechte Kastenmitte im Raster.
- Versionen: Power, Waveshare, Siemens, KNX, WAGO-Schema 2; DMX4ALL 3; Loxone 4. WAGO-Fronten unverändert.

- [ ] **Schritt 1: Fehlschlagende Tests:** Für jedes Symbol der genannten Bibliotheken ausser `wago-view:`: `pathX` gesetzt, `version === before.version + 1`, gleiche Kennungen, Anschlüsse im Raster 250, keine zwei Anschlüsse derselben Seite an gleicher Stelle. Weidmüller PRO TOP3 480W: L1/L2/L3/PE oben bei −500/0/500/1500, Kastenhöhe 1250. `deviceBox({ top: ['L', 'N', '24V'], bottom: ['+','-'], ... })`: obere Reihe mittig (−500/0/500). Loxone: `geometry`-Prüfsumme und Anschlusslagen gleich wie im Abbild, nur `pathX` und `version` neu. `wago-view:`-Symbole: Version und `geometry`-Prüfsumme gleich wie im Abbild.
- [ ] **Schritt 2:** → FAIL.
- [ ] **Schritt 3:** Umsetzen; `device-box-before.json` nach bewusster Prüfung neu schreiben (Kommentar im Test anpassen).
- [ ] **Schritt 4:** → PASS; `npm run check && npm test` grün; `npx tsx scripts/make-large.ts` Laufzeit wie vorher.
- [ ] **Schritt 5:** Commit «Zeichne Gerätekästen kompakt und mittig».

### Aufgabe 7: Beispielprojekt, Doku, Abnahme

**Dateien:** `scripts/make-example.ts`, `examples/beispiel.voltaro`, `docs/benutzerhandbuch.md` (Abschnitt «Spalte mittig»), `docs/symbolformat.md` (Grundbibliothek, Gerätekasten), `PLAN.md` §9 und §13 (Entscheide vom 02.12.2026), Abnahmebild unter `docs/superpowers/specs/2026-12-02-symbol-look.png`

- [ ] **Schritt 1:** `scripts/make-example.ts` an die neuen Lagen anpassen (Pfade mittig), `npx tsx scripts/make-example.ts`; Test `examples` grün.
- [ ] **Schritt 2:** Doku nachführen.
- [ ] **Schritt 3:** `npm run build`, `npm run test:e2e` (Playwright-Umgebung laut CLAUDE.md); Fehlschläge mit fester Symbolgeometrie nachführen, andere melden.
- [ ] **Schritt 4:** Abnahmebild: Seite wie im Bildschirmfoto des Auftraggebers (2 Pfade: LS 3P → Weidmüller PRO TOP3 480W; LS 3P+N → Block L1 L2 L3 N PE) mit den neuen Symbolen im Client aufbauen und per Playwright abbilden; dazu eine Übersicht aller umgezeichneten Grundsymbole.
- [ ] **Schritt 5:** `npm run check && npm test`; Commit «Erzeuge das Beispielprojekt mit kompakten Symbolen neu und halte den Symbol-Look fest».
