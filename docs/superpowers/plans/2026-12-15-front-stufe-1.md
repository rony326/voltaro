# Front (Stufe 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pro Schrank Seiten der Art `front` zeichnen: Gehäuse oder Türe, 22,5-mm-Ausschnitte, Frontsymbole für Befehls- und Meldegeräte, verbunden mit den Betriebsmitteln, mit Massstab je Seite und als abschaltbarer PDF-Teil.

**Architecture:** Neue Seitenart `front` auf dem bestehenden Seitenmodell. Zwei neue Objektarten (`panels`, `cutouts`) im Seitendokument, Geräte bleiben `placements` mit Ansichtssymbol (`front22-view:*`, Funktion `view`). Koordinaten der Seite sind echte Millimeter (1/100 mm); der Seitenmassstab skaliert Rahmen und Schriftfeld (Blattgrösse in Zeichnungseinheiten = Blattgrösse × Massstabsnenner) und verkleinert beim Ausgeben. Befehle liegen in `shared`, gezeichnet wird aus `scene.ts`.

**Tech Stack:** TypeScript, Yjs, Zod, React (SVG), Fastify, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-15-disposition-front-design.md` (Stufe 1; Tragschienen, Disposition, Prüfung «nicht eingebaut» und Artikelzuordnung sind Stufe 2 und nicht Teil dieses Plans).

## Global Constraints

- Sprache: UI-Texte, Doku, Commit-Nachrichten Deutsch, Schweizer Rechtschreibung, **kein ß**; Code-Bezeichner Englisch. UI-Texte nur zentral in `packages/shared/src/texts.ts`.
- Bezeichner: Gehäuse/Türe/Montageplatte = `panel`, Ausschnitt = `cutout`, Seitenart = `front`. Nicht `rail` (ist die Potenzialschiene).
- Koordinaten: ganze Zahlen in 1/100 mm, auf dem Raster `GRID = 250`; 22,5 mm = 2250 (Kreisradius 1125).
- Massstäbe: Nenner `1`, `2`, `5`, `10` (`PAGE_SCALES`), Vorgabe einer neuen Front-Seite `5`; Stromlauf-Seiten behalten `1`.
- Jede Information hat genau einen Besitzer: Kennzeichen, Artikel, Bezeichnung gehören dem Betriebsmittel, nie der Darstellung. Abgeleitetes (Gesamtmassstab, Anzahl Ausschnitte) wird berechnet, nie gespeichert.
- Löschen ist weich (`deletedAt`). Änderungen nur über Befehle aus `shared`; Undo ist der Umkehrbefehl.
- Neue Objektarten in `shared/src/entities.ts`; Bildschirm und PDF zeichnen aus `scene.ts`.
- Schemaänderung = `SCHEMA_VERSION` 14 → 15, `MIGRATIONS[14]`, Testdatei `fixtures/v14.voltaro`; `MIN_CLIENT_SCHEMA` bleibt 6.
- Jedes Symbol hat Quelle, Lizenz, Prüfstatus: `source: 'Voltaro, eigene Zeichnung'`, `license: 'proprietär'`, `review: 'unverified'`, Version 1. Keine Herstellerlogos, keine Datenblätter im Repo.
- Vor jedem Commit `npm run check && npm test`. Commits klein, thematisch, auf Deutsch im Imperativ, mit der Zeile `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Nach Stufe 1: Abnahmeprotokoll in `PLAN.md`, dann **stoppen** und auf Abnahme warten.
- Docker und PostgreSQL-18-Programme sind hier nicht verfügbar; nicht behaupten, es sei geprüft, was nicht lief.

## Review Focus

- Dasselbe Betriebsmittel steht im Plan und auf der Front: Stückliste, Kontaktspiegel und Verweise zählen es einmal, es entsteht kein Doppelt-Fehler. (Task 7)
- Ein Gerät ein zweites Mal auf derselben Front-Seite zu platzieren wird abgelehnt. (Task 3)
- Eine Front-Seite ohne Gehäuse und ohne Geräte zeichnet nur Rahmen und Schriftfeld, ohne Fehler, auch im PDF. (Task 4, 6)
- Ein gelöschtes Betriebsmittel unter einer Darstellung bleibt sichtbar, ohne Absturz (Kennzeichen fehlt, Hinweis bleibt). (Task 4)
- Werte ausserhalb des Rasters oder ausserhalb von ±1 000 000 bei Gehäuse und Ausschnitt werden abgelehnt, Ausschnitte ausserhalb des Gehäuses sind erlaubt. (Task 3)
- Eine Datei der Schemaversion 14 öffnet sich unverändert; eine Seite mit `scale` ausserhalb der erlaubten Nenner zeichnet mit 1. (Task 2)
- A4 hoch: Der Gesamtmassstab im Schriftfeld folgt aus Seitenmassstab und Druckfaktor, nicht nur einer von beiden. (Task 4)

## Dateien

| Datei | Aufgabe |
|---|---|
| `packages/shared/src/entities.ts` | `PAGE_TYPES` + `front`, `PAGE_SCALES`, `panels`, `cutouts`, `pages.scale` |
| `packages/shared/src/page.ts` | `Panel`, `Cutout`, `PageModel`, `readPage` |
| `packages/shared/src/panels.ts` (neu) | Befehle für Gehäuse und Ausschnitte, Gerät auf Front setzen |
| `packages/shared/src/scene.ts` | Massstab, `panelShapes`, `cutoutShapes`, Beschriftung der Frontgeräte |
| `packages/shared/src/front22.ts` (neu) | Bibliothek «Front 22 mm» |
| `packages/shared/src/library.ts` | Bibliothek eintragen, Vorschlag Schemasymbol → Frontsymbol |
| `packages/shared/src/documentation.ts` | PDF-Teil `fronts` |
| `packages/shared/src/texts.ts` | Texte |
| `packages/shared/src/project-file.ts`, `index-doc.ts` | Schema 15, Migration |
| `packages/client/src/Details.tsx`, `Tree.tsx` | Seite anlegen, Massstab wählen |
| `packages/client/src/editor/Panels.tsx` (neu) | Werkzeuge Gehäuse und Ausschnitt, Eigenschaften |
| `packages/client/src/editor/Canvas.tsx`, `useViewport.ts`, `Palette.tsx` | Massstab, Palette der Front |
| `packages/client/src/ExportDialog.tsx` | Schalter `fronts` |
| `PLAN.md`, `docs/benutzerhandbuch.md`, `docs/symbolformat.md` | Doku |

---

### Task 1: Plan und Entwurf festschreiben

**Files:**
- Modify: `PLAN.md` (Abschnitt 7: Modellbaum um Gehäuse, Ausschnitt, Seitenart und Massstab; Abschnitt 12: Phasenzeile «Aufbauzeichnungen, Stufe 1 Front»; Abschnitt 13: Eintrag «Disposition und Front (Auftraggeber, 15.12.2026)» mit den bestätigten Entscheiden und den offenen Punkten)
- Modify: `docs/superpowers/specs/2026-12-15-disposition-front-design.md` (Status «freigegeben am 15.12.2026»)

**Interfaces:**
- Produces: nichts im Code; die Entscheide sind danach im Plan festgehalten (CLAUDE.md: zuerst im Plan ändern).

- [ ] **Step 1:** In `PLAN.md` Abschnitt 13 den Eintrag anlegen. Inhalt: Wege A gewählt, Artikelzuordnung je Artikel für Stufe 2, Massstab je Seite 1:1/1:2/1:5/1:10 mit Faktor A4, geschätzte Betätigungsmasse `unverified`, Normbohrung 22,5 mm nicht gegen Norm geprüft, offen: Starterliste der Artikel für Stufe 2. In Abschnitt 7 und 12 je eine kurze Ergänzung.
- [ ] **Step 2:** Entwurf als freigegeben markieren.
- [ ] **Step 3: Commit** `git commit -m "Halte Disposition und Front im Plan fest"`

---

### Task 2: Schema 15, Seitenart und Massstab

**Files:**
- Modify: `packages/shared/src/entities.ts`, `index-doc.ts`, `project-file.ts`
- Create: `packages/shared/test/fixtures/v14.voltaro` (aus dem heutigen Beispielstand mit `writeProjectFile` erzeugt, vor der Änderung der Version)
- Test: `packages/shared/test/front.test.ts` (neu), `project-file.test.ts`

**Interfaces:**
- Produces in `entities.ts`:
  `PAGE_TYPES` = `[...'schematic','terminals','cover','toc','parts','cables','front']`;
  `export const PAGE_SCALES = [1, 2, 5, 10] as const; export type PageScale = (typeof PAGE_SCALES)[number];`
  `export const readPageScale = (value: unknown): PageScale` (ungültig oder fehlend → `1`);
  `pages.plain` erhält `scale: z.number().int().nullish()`.
  `KINDS.panels`: `{ doc: 'page', mv: [], plain: looseObject({ deletedAt, pos: point, w: size, h: size, kind: z.enum(PANEL_KINDS) }) }`, `PANEL_KINDS = ['plate','door','enclosure']`, `size = z.number().int().min(250).max(1_000_000)`.
  `KINDS.cutouts`: `{ doc: 'page', mv: [], plain: looseObject({ deletedAt, pos: point, shape: z.enum(['round','rect']), w: size, h: size }) }`.
- Produces: `SCHEMA_VERSION = 15`, `MIGRATIONS[14] = (files) => files` mit Kommentar «Version 15 ergänzt die Seitenart `front`, `pages.scale`, `panels` und `cutouts`; ältere Programmstände lassen unbekannte Seitenarten vermutlich aus».

- [ ] **Step 1: Failing test** in `front.test.ts`:
  - `PAGE_TYPES` enthält `'front'`; `readPageScale(5) === 5`, `readPageScale(3) === 1`, `readPageScale(undefined) === 1`.
  - `KINDS.panels.plain.safeParse({ pos:[0,0], w:80000, h:60000, kind:'door' }).success === true`; mit `w: 0` oder `kind: 'x'` `false`.
  - Öffnen von `fixtures/v14.voltaro` über `readProjectFile` ergibt `docs.pages.size > 0` und kein Fehler.
- [ ] **Step 2:** `npx vitest run packages/shared/test/front.test.ts` → FAIL (`readPageScale` fehlt).
- [ ] **Step 3:** Zuerst `fixtures/v14.voltaro` mit der alten Version erzeugen (Skript in `/tmp/claude-1000/s/482344747900/scratchpad`, das den Aufbau aus `test/plant.ts` schreibt und in die Fixture speichert; Muster wie die vorhandenen `v13.voltaro`). Dann Typen, Arten, Version und Migration wie unter Interfaces.
- [ ] **Step 4:** Test und `project-file.test.ts` laufen → PASS; dort `15` als aktuelle Version und eine Prüfung, dass `v14` bis 15 migriert.
- [ ] **Step 5: Commit** `Führe die Seitenart Front, Gehäuse und Ausschnitt ein (Schema 15)`

---

### Task 3: Befehle für Gehäuse, Ausschnitte und Geräte der Front

**Files:**
- Modify: `packages/shared/src/page.ts` (Typen `Panel`, `Cutout`; `PageModel.panels`, `PageModel.cutouts`; `emptyPage`, `readPage` lesen nur lebende), `index.ts` (Export)
- Create: `packages/shared/src/panels.ts`
- Test: `packages/shared/test/panels.test.ts`

**Interfaces:**
- Consumes: `run`, `CommandContext`, `CreateResult`, `AppliedCommand` aus `commands.ts`; `GRID`, `KINDS` aus `entities.ts`.
- Produces in `page.ts`: `interface Panel { id: Id; pos: Pt; w: number; h: number; kind: PanelKind }`, `interface Cutout { id: Id; pos: Pt; shape: 'round'|'rect'; w: number; h: number }`; `PageModel` erhält `panels: Map<Id, Panel>; cutouts: Map<Id, Cutout>`.
- Produces in `panels.ts`:
  `createPanel(doc, ctx, panel: Omit<Panel,'id'>): CreateResult`;
  `resizePanel(doc, ctx, id, w, h): AppliedCommand`; `movePanel(doc, ctx, id, pos: Pt): AppliedCommand`;
  `removePanels(doc, ctx, ids: Id[]): AppliedCommand`;
  `createCutout(doc, ctx, cutout: Omit<Cutout,'id'>): CreateResult`; `moveCutout`, `resizeCutout`, `removeCutouts` entsprechend;
  `placeFrontDevice(doc, ctx, args: { symbol: string; deviceId: Id; pos: Pt }): CreateResult` — legt eine Darstellung (`placements`) mit `deviceId` an, `rot` 0, `mirror` false; wirft `Error('Das Betriebsmittel steht schon auf dieser Seite.')`, wenn eine lebende Darstellung desselben `deviceId` im Dokument liegt.
  Alle Befehle prüfen Raster (`% GRID === 0` für Lage und Mass) und die Zod-Form (`KINDS.<art>.plain`) vor dem Schreiben, nach dem Muster von `checked` in `rails.ts`.

- [ ] **Step 1: Failing tests** (`panels.test.ts`), Dokument wie in `rails.test.ts` aufgebaut:
  - `createPanel` mit `w: 80000, h: 60000, pos: [0,0], kind: 'door'` → `readPage(doc).panels.size === 1`; Undo (`applied.undo()` wie in `rails.test.ts`) → 0.
  - `createPanel` mit `w: 80100` (nicht im Raster) wirft; `w: 0` wirft; `pos: [1_000_250, 0]` wirft.
  - `createCutout({ pos:[5000,5000], shape:'round', w:2250, h:2250 })` liegt auch ausserhalb jedes Gehäuses ohne Fehler.
  - `removePanels` setzt `deletedAt`; `readPage` liefert es nicht mehr, der Datensatz bleibt im Dokument.
  - `placeFrontDevice` zweimal mit demselben `deviceId` → zweites wirft; mit anderem `deviceId` → zwei Darstellungen.
- [ ] **Step 2:** `npx vitest run packages/shared/test/panels.test.ts` → FAIL.
- [ ] **Step 3:** `page.ts` und `panels.ts` umsetzen wie unter Interfaces.
- [ ] **Step 4:** Test → PASS; `npm run check`.
- [ ] **Step 5: Commit** `Ergänze Befehle für Gehäuse, Ausschnitte und Frontgeräte`

---

### Task 4: Massstab und Zeichnen aus der Szene

**Files:**
- Modify: `packages/shared/src/scene.ts`, `page.ts` (`printScale`), `texts.ts`
- Test: `packages/shared/test/front-scene.test.ts`

**Interfaces:**
- Consumes: `Panel`, `Cutout`, `PageModel` (Task 3), `readPageScale`, `PageScale` (Task 2).
- Produces in `scene.ts`:
  `sheetSize(format: PageFormat, scale: PageScale): { width: number; height: number }` = `SHEETS[format]` × `scale`;
  `scaleShapes(shapes: Shape[], k: number): Shape[]` — Punkte, Radien, Textgrössen und Linienbreiten (`w`, Vorgabe `LINE_WIDTH`) mit `k` multipliziert, Rundung auf ganze Zahlen;
  `panelShapes(panel: Panel): Shape[]`: Rechteck (`closed`) in der Linienbreite 50; für `door` zusätzlich gestrichelt eine Innenlinie 1000 innen; `cutoutShapes(cutout: Cutout): Shape[]`: `round` als Kreis mit Radius `w / 2`, `rect` als geschlossenes Rechteck;
  `frontLabelShapes(p: Placement, device: Device | undefined): Shape[]`: Kennzeichen mittig **über** dem Symbol, Bezeichnung (`device.data.label`) mittig **unter** dem Symbol, Textgrösse 250, Beschriftung leer wenn Wert fehlt;
  `PageContent` erhält `scale?: PageScale`; `pageShapes` zeichnet bei `scale > 1` Rahmen und Schriftfeld über `scaleShapes(sheetShapes(...), scale)` und Gehäuse, Ausschnitte, Darstellungen in echten Massen; `sheetShapes`-Aufrufer ohne `scale` bleiben unverändert.
  `printScale(format: PageFormat, scale: PageScale = 1): number` = bisheriger Wert / `scale`. `TitleInfo` erhält `scaleText?: string`, das Schriftfeld zeigt es als Feld `scale` (Text «1:5»); der Gesamtmassstab ist `scale / printScale(format)` bzw. nach Faktor A4 gerundet auf eine Dezimale, als `scaleText` formatiert (Beispiel: A4 quer, Nenner 5 → «1:7,1»; A3 quer, Nenner 5 → «1:5»).
  `T.scale: 'Massstab'` und `T.pageScaleNames` (`1: '1:1'`, `2: '1:2'`, `5: '1:5'`, `10: '1:10'`), `PAGE_TYPE_NAMES.front = 'Front'`.

- [ ] **Step 1: Failing tests:**
  - `sheetSize('A3L', 5)` ergibt `{ width: 5 × SHEETS.A3L.width, height: … }`.
  - `scaleShapes([{ t:'circle', c:[10,10], r:100 }], 5)` → Kreis `c [50,50]`, `r 500`; Text `size 200` → `1000`.
  - `cutoutShapes({ shape:'round', w:2250, h:2250, pos:[0,0] })` enthält genau einen Kreis mit `r === 1125`.
  - `pageShapes` mit `scale: 5` und leerem Modell liefert Formen (Rahmen), keine Ausnahme; mit leerem Modell und Gehäuse liefert zusätzlich die Gehäuselinien.
  - `printScale('A3L', 5) === printScale('A3L') / 5`; Gesamtmassstab-Text für `A4L`/5 gleich `«1:7,1»`, für `A3L`/5 `«1:5»`.
  - `frontLabelShapes`: Kennzeichen-Text liegt über, Bezeichnung unter der Darstellung (y-Vergleich); ohne `device` (gelöscht) liefert eine leere Liste statt einer Ausnahme.
- [ ] **Step 2:** `npx vitest run packages/shared/test/front-scene.test.ts` → FAIL.
- [ ] **Step 3:** Umsetzen wie unter Interfaces. Das Schriftfeld nutzt die vorhandene `titleBlock`-Vorlage; das neue Feld `scale` bekommt in `DEFAULT_TITLE` keine Zelle (Vorlagen des Auftraggebers ändern sich nicht), `docType` zeigt bei `front` «Front (1:5)».
- [ ] **Step 4:** Test → PASS; `npx vitest run packages/shared` insgesamt grün.
- [ ] **Step 5: Commit** `Zeichne Front-Seiten mit Massstab, Gehäuse und Ausschnitten`

---

### Task 5: Bibliothek «Front 22 mm»

**Files:**
- Create: `packages/shared/src/front22.ts`
- Modify: `packages/shared/src/library.ts` (Eintrag in `LIBRARY`/Bibliotheksliste, Vorschlagsfunktion), `docs/symbolformat.md` (Hinweis auf `front22-view`)
- Test: `packages/shared/test/front22.test.ts`

**Interfaces:**
- Produces: `export const FRONT22: SymbolDef[]`, Kennungen `front22-view:<name>` mit: `drucktaster-flach`, `drucktaster-erhaben`, `leuchttaster`, `leuchtschalter`, `wahlschalter-2`, `wahlschalter-3`, `schluesselschalter`, `drehtaster`, `notaus`, `meldeleuchte`, `summer`. Kategorie `Front 22 mm`, Kennbuchstabe `S` (Meldeleuchte `P`, Summer `H`), `pins: []`, Einfügepunkt = Mitte der Bohrung; jedes Symbol hat einen Kreis `r: 1125` (Bohrung) und eine kleinere Betätigung (selbst gezeichnet, geschätzt).
  `export function frontSuggestions(schematicSymbolKey: string): string[]` — liefert Kennungen: `basis:leuchttaster-*` → `['front22-view:leuchttaster']`, `basis:leuchtschalter-*` → `['front22-view:leuchtschalter']`, `basis:notaus-*` → `['front22-view:notaus']`, `basis:meldeleuchte*` → `['front22-view:meldeleuchte']`, `basis:schluessel*` → `['front22-view:schluesselschalter']`, `basis:drehtaster` → `['front22-view:drehtaster']`, `basis:drehschalter` und `basis:wahlschalter*` → `['front22-view:wahlschalter-2','front22-view:wahlschalter-3']`; sonst `[]`. (Die genauen Kennungen der Schemasymbole sind in `library.ts` nachzusehen und die Zuordnung danach auszurichten.)

- [ ] **Step 1: Failing tests:**
  - jedes Symbol von `FRONT22`: `pins` leer, `review === 'unverified'`, `source` und `license` gesetzt, `version === 1`, enthält einen `circle` mit `r === 1125` um den Ursprung, alle Koordinaten ganze Zahlen, `symbolSchema.safeParse` gelingt;
  - `keyFunction('front22-view:notaus') === 'view'`;
  - `frontSuggestions('basis:leuchttaster-s-oe') ` enthält `front22-view:leuchttaster`; `frontSuggestions('basis:ls-1p')` ist leer;
  - alle Kennungen eindeutig und in `libraries.test.ts`-Art in der Gesamtliste.
- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** Symbole mit den Hilfen aus `library.ts` zeichnen (`sym`, `L`, `R`, `T` usw.; eigene Zeichnung, kein Logo). Bibliothek registrieren.
- [ ] **Step 4:** Test → PASS; `libraries.test.ts` und `symbol-look.test.ts` unverändert grün.
- [ ] **Step 5: Commit** `Ergänze die Bibliothek Front 22 mm`

---

### Task 6: PDF-Teil «Fronten»

**Files:**
- Modify: `packages/shared/src/documentation.ts` (`DOC_PARTS`, `PART_NAMES`, Schleife für `front`), `texts.ts`, `packages/client/src/ExportDialog.tsx`
- Test: `packages/shared/test/documentation.test.ts` (neue Fälle)

**Interfaces:**
- Produces: `DOC_PARTS` + `'fronts'` (Name `Fronten`); `buildDocumentation` erzeugt je Seite der Art `front` ein Blatt (`part: 'fronts'`), im Format der Seite, Zeichnung über `pageShapes({ …, scale: readPageScale(page.scale) })`; Schriftfeld `docType: 'Front'` und `scaleText`; `options.parts` ohne `fronts` lässt sie aus; `options.pages` (einzelne Seiten) berücksichtigt auch Front-Seiten. Das Inhaltsverzeichnis führt sie mit der Art «Front». `PageInfo`/Baum liefert `page.scale` (aus `site-tree.ts`, wo die Seiten gelesen werden).

- [ ] **Step 1: Failing tests:** Beispielprojekt mit einer Front-Seite: (a) Standardausgabe enthält ein Blatt mit `part === 'fronts'`; (b) `parts` ohne `fronts` enthält keines; (c) die Seite ohne Gehäuse und Geräte erzeugt ein Blatt mit Rahmen; (d) Inhaltsverzeichnis enthält die Zeile mit Art «Front»; (e) Bei A4 quer und Massstab 5 steht im Schriftfeld «1:7,1».
- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** Umsetzen; im `ExportDialog` den Teil als Schalter (Vorgabe an) ergänzen.
- [ ] **Step 4:** Tests → PASS; `npm test`.
- [ ] **Step 5: Commit** `Gib Front-Seiten als eigenen Teil der Dokumentation aus`

---

### Task 7: Auswertung unberührt lassen

**Files:**
- Modify (falls nötig): `packages/shared/src/refs/*`, `checks.ts`, `compare.ts`, `documentation.ts` (Stückliste)
- Test: `packages/shared/test/front-refs.test.ts`

**Interfaces:**
- Consumes: Befehle aus Task 3 und Symbole aus Task 5.
- Produces: Zusicherung durch Tests; `EXTRACT_VERSION` nur erhöhen, wenn sich der Aufbau der Auszüge ändert.

- [ ] **Step 1: Failing tests** mit einem Projekt, in dem Betriebsmittel `-S1` (Schemasymbol Leuchttaster) auf einer Stromlauf-Seite **und** mit `front22-view:leuchttaster` auf einer Front-Seite steht:
  - `partsList` zählt `-S1` einmal;
  - die Prüfungen des Projekts melden keinen Fehler, keinen «Betriebsmittel doppelt» und keine Kontaktspiegel-Änderung;
  - Umbenennen von `-S1` im Plan ändert den angezeigten Text auf der Front (`pageShapes` der Front-Seite enthält den neuen Text);
  - ein Betriebsmittel nur auf der Front (ohne Plan) erzeugt keine Meldung;
  - das gelöschte Betriebsmittel unter einer Front-Darstellung: `pageShapes` wirft nicht.
- [ ] **Step 2:** `npx vitest run packages/shared/test/front-refs.test.ts`. Schlägt nichts fehl, ist das Ergebnis die Bestätigung (der Test bleibt); sonst die betroffenen Stellen auf Seiten der Art `schematic` begrenzen bzw. `view`-Darstellungen aus Zählung und Prüfung herausnehmen, in `refs/` und nur dort.
- [ ] **Step 3:** Mit `npx tsx scripts/make-large.ts` (Aufruf nach dessen Kopfkommentar) messen, dass die Auswertung nicht langsamer wird; Zahlen im Abnahmeprotokoll.
- [ ] **Step 4:** Alle Tests grün.
- [ ] **Step 5: Commit** `Sichere ab, dass Front-Seiten die Auswertung nicht verändern`

---

### Task 8: Oberfläche

**Files:**
- Modify: `packages/client/src/Tree.tsx` bzw. `Dialogs.tsx` (Seite der Art `front` anlegen), `Details.tsx` (Massstab wählen), `editor/Canvas.tsx`, `editor/useViewport.ts`, `editor/Palette.tsx`, `editor/PageWorkspace.tsx`, `editor/usePage.ts` (Werkzeuge)
- Create: `packages/client/src/editor/Panels.tsx`
- Test: `e2e/front.spec.ts`, `packages/client/test/` (Vitest, falls dort Komponententests liegen)

**Interfaces:**
- Consumes: Befehle (Task 3), `sheetSize`, `scaleShapes`, `panelShapes`, `cutoutShapes`, `frontLabelShapes` (Task 4), `FRONT22`, `frontSuggestions` (Task 5).
- Produces: Seite der Art `front` anlegbar (Auswahl der Seitenart im vorhandenen Dialog), Massstab im Detailfenster der Seite (`T.pageScaleNames`), Werkzeuge «Gehäuse» und «Ausschnitt» (Aufziehen im Raster, Eigenschaften in `Panels.tsx`: Art, Breite, Höhe in mm), Auswahl und Löschen über die vorhandenen Abläufe; die Palette einer Front-Seite zeigt nur Symbole der Funktion `view` und «Gerät aus dem Schrank»: Liste der Betriebsmittel des Schranks, die noch nicht auf dieser Seite stehen, Vorschlag über `frontSuggestions` des Schemasymbols; `Canvas`/`useViewport` nutzen `sheetSize(format, scale)` für Fläche und Einpassen, Rahmen über `scaleShapes(sheetShapes(...), scale)`.
  Alle Schreibzugriffe über `session.run(() => …)` wie in `Rails.tsx`; Leser sehen alles, ändern nichts (`snap.readOnly`).

- [ ] **Step 1: Failing e2e** (`e2e/front.spec.ts`, Muster der vorhandenen Specs; Playwright-Umgebung nach CLAUDE.md): Anmelden, Schrank wählen, Seite «Front» anlegen, Gehäuse aufziehen, Gerät aus dem Schrank platzieren, Kennzeichen im SVG sichtbar, Massstab auf 1:10 stellen, Rahmen ist grösser als bei 1:1, Seite neu laden: alles noch da; als Leser: Werkzeuge deaktiviert.
- [ ] **Step 2:** `npm run test:e2e -- front` → FAIL.
- [ ] **Step 3:** Umsetzen wie unter Interfaces. Alle neuen Texte nach `texts.ts`.
- [ ] **Step 4:** e2e und `npm run check` → grün; Bildschirmfoto der Front-Seite im Scratchpad zur Abnahme ablegen.
- [ ] **Step 5: Commit** `Bringe die Front-Seite in den Editor`

---

### Task 9: Server, Rechte und Dokumentation

**Files:**
- Modify: `packages/server/test/matrix.test.ts` nur falls eine Route hinzukam (erwartet: keine), `docs/benutzerhandbuch.md` (Kapitel «Front»), `PLAN.md` (Abnahmeprotokoll Stufe 1)
- Test: bestehende Rollentests laufen mit einer Front-Seite

**Interfaces:** keine neuen.

- [ ] **Step 1: Failing test** (Server): Ein Leser kann auf einer Front-Seite kein Gehäuse und keinen Ausschnitt anlegen, auch nicht mit manipuliertem Client (Muster der bestehenden Leser-Nachweise); ein Bearbeiter kann es.
- [ ] **Step 2:** → Ergebnis prüfen; schlägt er nicht fehl, bleibt er als Nachweis.
- [ ] **Step 3:** Handbuch und Abnahmeprotokoll schreiben: was geht, was bewusst fehlt (Tragschienen, Disposition, Artikelzuordnung, Prüfung «nicht eingebaut»), Testergebnis, gemessene Leistung, welche Prüfungen nicht liefen (Docker, PostgreSQL-18-Programme).
- [ ] **Step 4:** `npm run build && npm run check && npm test && npm run test:e2e` → grün.
- [ ] **Step 5: Commit** `Dokumentiere die Front und halte die Abnahme fest`
- [ ] **Step 6:** **Stopp.** Auf Abnahme des Auftraggebers warten.
