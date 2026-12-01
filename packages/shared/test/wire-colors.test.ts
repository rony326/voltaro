import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import * as Y from 'yjs';
import * as S from '../src';
import { A, B, plant, sync } from './plant';

/** Wörtlich aus dem Entwurf: Kürzel, Farbe, zweite Farbe, Nutzung. */
const TEMPLATE: [string, string, string | null, string][] = [
  ['BR', '#8b4513', null, 'L1'],
  ['SW', '#000000', null, 'L2, Laststromkreise'],
  ['GR', '#808080', null, 'L3'],
  ['HBL', '#3d9be9', null, 'N'],
  ['GNGE', '#2e9e3f', '#f2d500', 'PE'],
  ['RT', '#d32f2f', null, 'Steuerspannung AC'],
  ['DBL', '#0d2f81', null, 'Steuerspannung DC (+)'],
  ['WS-DBL', '#ffffff', '#0d2f81', '0 V der Steuerspannung DC'],
  ['WS-RT', '#ffffff', '#d32f2f', 'Rückleiter der Steuerspannung AC'],
  ['OR', '#ef6c00', null, 'Fremdspannung (bleibt bei ausgeschaltetem Hauptschalter)'],
  ['WS', '#ffffff', null, 'frei'],
  ['VI', '#7b1fa2', null, 'frei'],
];
const rows = (doc: Y.Doc) => S.sortedWireColors(S.readIndex(doc)).map((c) => [c.code.value, c.color, c.color2, c.usage]);
const entry = (doc: Y.Doc, code: string) => S.sortedWireColors(S.readIndex(doc)).find((c) => c.code.value === code)!;
const potential = (doc: Y.Doc, id: string) => S.readIndex(doc).potentials.get(id)!;
const empty = () => { const doc = new Y.Doc(); S.initIndexDoc(doc); return doc; };
const colorIssues = (doc: Y.Doc) => S.checkIndex(S.readIndex(doc)).filter((i) => i.kind === 'wireColors' || i.code === 'color-missing');
const roundTrip = (docs: S.ProjectDocs) => S.readProjectFile(S.writeProjectFile(docs, 'T', new Date(0))).docs;

describe('Farbtabelle: Vorlage', () => {
  it('entspricht wörtlich dem Entwurf', () => {
    expect(S.WIRE_COLOR_TEMPLATE.map((c) => [c.code, c.color, c.color2, c.usage])).toEqual(TEMPLATE);
    expect(S.TEMPLATE_BY_POTENTIAL).toEqual({ L1: 'BR', L2: 'SW', L3: 'GR', N: 'HBL', PE: 'GNGE' });
  });

  it('füllt neue Projekte in der Reihenfolge der Vorlage', () => {
    const doc = S.newProjectIndex();
    expect(S.readIndex(doc).schemaVersion).toBe(S.SCHEMA_VERSION);
    expect(rows(doc)).toEqual(TEMPLATE);
    expect(S.checkIndex(S.readIndex(doc))).toEqual([]);
    expect(S.readIndex(empty()).wireColors.size).toBe(0);
  });

  it('wird übernommen, ohne Vorhandenes zu überschreiben, ein zweites Mal ändert nichts, Undo stellt alles her', () => {
    const doc = empty();
    const own = S.createWireColor(doc, A, { code: 'BR', color: '#111111', usage: 'eigen' }).id;
    const make = (name: string) => S.createPotential(doc, A, name).id;
    const [l1, l2, l3, n, pe, other] = ['L1', 'L2', 'L3', 'N', 'PE', 'L4'].map(make) as [string, string, string, string, string, string];
    const gone = make('L1');
    S.deleteEntity(doc, A, 'potentials', gone);
    S.setPlain(doc, A, { kind: 'potentials', id: l2, field: 'color' }, '#123456');
    S.setPlain(doc, A, { kind: 'potentials', id: l3, field: 'colorId' }, own);
    const before = S.readIndex(doc);
    const applied = S.applyColorTemplate(doc, A);
    expect(rows(doc)).toEqual([['BR', '#111111', null, 'eigen'], ...TEMPLATE.slice(1)]);
    expect([l1, l2, l3, n, pe, other, gone].map((id) => potential(doc, id).colorId)).toEqual([own, null, own, entry(doc, 'HBL').id, entry(doc, 'GNGE').id, null, null]);
    expect(potential(doc, l2).color).toBe('#123456');
    expect(S.applyColorTemplate(doc, A).changes).toEqual([]);
    expect(S.undoCommand(A, applied).skipped).toBe(0);
    const after = S.readIndex(doc);
    expect(after.potentials).toEqual(before.potentials);
    expect(rows(doc)).toEqual([['BR', '#111111', null, 'eigen']]);
  });

  it('meldet doppelte Kürzel nach gleichzeitiger Übernahme in zwei Dokumenten', () => {
    const a = empty(), b = new Y.Doc();
    sync(a, b);
    S.applyColorTemplate(a, A);
    S.applyColorTemplate(b, B);
    sync(a, b);
    expect(rows(a)).toHaveLength(2 * TEMPLATE.length);
    expect(rows(a)).toEqual(rows(b));
    const issues = colorIssues(a);
    expect(issues.map((i) => [i.code, i.kind, i.field])).toEqual(Array(2 * TEMPLATE.length).fill(['duplicate', 'wireColors', 'code']));
    expect(new Set(issues.map((i) => i.values[0]))).toEqual(new Set(TEMPLATE.map((t) => t[0])));
    expect(S.issueText(issues.find((i) => i.values[0] === 'BR')!)).toBe('Kürzel BR ist mehrfach vergeben');
  });
});

describe('Farbtabelle: Befehle', () => {
  it('legt an, ändert und löscht weich, jeweils umkehrbar', () => {
    const doc = empty();
    const { id, applied } = S.createWireColor(doc, A, { code: ' RT ', color: '#d32f2f' });
    expect(rows(doc)).toEqual([['RT', '#d32f2f', null, '']]);
    const changed = S.updateWireColor(doc, A, id, { code: 'GN', color: '#00aa00', color2: '#ffffff', usage: 'Test' });
    expect(rows(doc)).toEqual([['GN', '#00aa00', '#ffffff', 'Test']]);
    expect(S.updateWireColor(doc, A, id, { code: 'GN', usage: 'Test' }).changes).toEqual([]);
    S.undoCommand(A, changed);
    expect(rows(doc)).toEqual([['RT', '#d32f2f', null, '']]);
    const removed = S.deleteWireColor(doc, A, id);
    expect([rows(doc), S.readIndex(doc).wireColors.get(id)!.deleted]).toEqual([[], true]);
    expect(S.deleteWireColor(doc, A, id).changes).toEqual([]);
    expect(() => S.updateWireColor(doc, A, id, { usage: 'x' })).toThrow();
    S.undoCommand(A, removed);
    expect(rows(doc)).toHaveLength(1);
    S.undoCommand(A, applied);
    expect(rows(doc)).toEqual([]);
  });

  it('lehnt ungültige Angaben ab, ohne etwas zu schreiben', () => {
    const doc = empty();
    const ok = { code: 'RT', color: '#d32f2f' };
    for (const bad of [{ code: '  ' }, { code: 'x'.repeat(21) }, { color: 'red' }, { color: '#D32F2F' }, { color2: 'blau' }, { usage: 'x'.repeat(201) }])
      expect(() => S.createWireColor(doc, A, { ...ok, ...bad })).toThrow(/Ungültige Farbe/);
    expect(S.readIndex(doc).wireColors.size).toBe(0);
    const id = S.createWireColor(doc, A, ok).id;
    expect(() => S.updateWireColor(doc, A, id, { code: 'GN', color: 'red' })).toThrow(/Ungültige Farbe/);
    expect(rows(doc)).toEqual([['RT', '#d32f2f', null, '']]);
    expect(() => S.updateWireColor(doc, A, S.newId(), { usage: 'x' })).toThrow();
    expect(() => S.moveWireColor(doc, A, S.newId(), null)).toThrow();
    expect(() => S.deleteWireColor(doc, A, S.newId())).toThrow();
  });

  it('sortiert um: vor einen Eintrag oder ans Ende', () => {
    const doc = empty();
    const [a, , c] = ['A', 'B', 'C'].map((code) => S.createWireColor(doc, A, { code, color: '#000000' }).id) as [string, string, string];
    const codes = () => rows(doc).map((r) => r[0]);
    const moved = S.moveWireColor(doc, A, c, a);
    expect(codes()).toEqual(['C', 'A', 'B']);
    S.moveWireColor(doc, A, c, null);
    expect(codes()).toEqual(['A', 'B', 'C']);
    S.moveWireColor(doc, A, c, a);
    S.undoCommand(A, S.moveWireColor(doc, A, c, null));
    expect(codes()).toEqual(['C', 'A', 'B']);
    expect(moved.changes).toHaveLength(1);
  });

  it('behält gleichzeitig gesetzte Kürzel und meldet den Konflikt', () => {
    const a = empty();
    const id = S.createWireColor(a, A, { code: 'RT', color: '#d32f2f' }).id;
    const b = new Y.Doc();
    sync(a, b);
    S.updateWireColor(a, A, id, { code: 'R1' });
    S.updateWireColor(b, B, id, { code: 'R2' });
    sync(a, b);
    const [issue] = colorIssues(a);
    expect([issue!.code, issue!.kind, issue!.field, [...issue!.values].sort()]).toEqual(['conflict', 'wireColors', 'code', ['R1', 'R2']]);
    S.updateWireColor(a, A, id, { code: S.readIndex(a).wireColors.get(id)!.code.value });
    expect(colorIssues(a)).toEqual([]);
  });

  it('übergeht ungültige Farbwerte beim Lesen', () => {
    const doc = empty();
    const id = S.createWireColor(doc, A, { code: 'RT', color: '#d32f2f', color2: '#ffffff' }).id;
    S.setPlain(doc, A, { kind: 'wireColors', id, field: 'color' }, 'url(x)');
    S.setPlain(doc, A, { kind: 'wireColors', id, field: 'color2' }, 'rot');
    expect(rows(doc)).toEqual([['RT', '', null, '']]);
    expect(S.readIndex(doc).invalid).toEqual([]);
  });
});

describe('Farbtabelle: Verweise und Prüfungen', () => {
  it('meldet gelöschte und unbekannte Einträge an Potenzial und Leitung, ohne etwas zu bereinigen', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const color = S.createWireColor(p.index, A, { code: 'RT', color: '#d32f2f' }).id;
    const used = S.createPotential(p.index, A, 'L1').id, dead = S.createPotential(p.index, A, 'L2').id;
    for (const id of [used, dead]) S.setPlain(p.index, A, { kind: 'potentials', id, field: 'colorId' }, color);
    const a = page.place('sicherung', 90, 60), b = page.place('sicherung', 130, 60);
    page.wire(a, '2', b, '2');
    const wire = [...page.model().connections.keys()][0]!;
    expect(page.model().connections.get(wire)!.colorId).toBeNull();
    S.setPlain(page.doc, A, { kind: 'connections', id: wire, field: 'colorId' }, color);
    S.deleteEntity(p.index, A, 'potentials', dead);
    const onPage = () => S.checkPage(page.model(), S.readSymbols(p.index), new Map(), S.readIndex(p.index).wireColors).filter((i) => i.code === 'color-missing');
    expect([colorIssues(p.index), onPage()]).toEqual([[], []]);
    S.deleteWireColor(p.index, A, color);
    const issues = [...colorIssues(p.index), ...onPage()];
    expect(issues.map((i) => [i.code, i.kind, i.id, i.field])).toEqual([['color-missing', 'potentials', used, 'colorId'], ['color-missing', 'connections', wire, 'colorId']]);
    expect(issues.map(S.issueText)).toEqual(Array(2).fill('Farbe ist gelöscht oder unbekannt'));
    expect([potential(p.index, used).colorId, page.model().connections.get(wire)!.colorId]).toEqual([color, color]);
    const unknown = S.newId();
    S.setPlain(page.doc, A, { kind: 'connections', id: wire, field: 'colorId' }, unknown);
    expect(onPage()).toHaveLength(1);
    S.setPlain(page.doc, A, { kind: 'connections', id: wire, field: 'colorId' }, null);
    expect(onPage()).toEqual([]);
    expect(p.project().issues.filter((i) => i.code === 'color-missing').map((i) => i.id)).toEqual([used]);
  });
});

describe('Farbtabelle: Potenziale aus Schienensätzen und neuen Leitungen', () => {
  const place = (indexDoc: Y.Doc, names: string[]) =>
    S.placeRailSet({ indexDoc, pageDoc: new Y.Doc(), format: 'A3L' }, A, names.map((name) => ({ name, style: 'solid', tap: 'dot' })), 3000);
  const byName = (doc: Y.Doc) => Object.fromEntries(S.sortedPotentials(S.readIndex(doc)).map((p) => [p.name.value, p.colorId && S.readIndex(doc).wireColors.get(p.colorId)!.code.value]));

  it('ein Schienensatz in einem neuen Projekt trägt die Einträge, Undo nimmt alles zurück', () => {
    const doc = S.newProjectIndex();
    const set = S.railSets(S.readIndex(doc)).find((s) => s.name === '3L+N+PE')!;
    const { applied } = S.placeRailSet({ indexDoc: doc, pageDoc: new Y.Doc(), format: 'A3L' }, A, set.entries, 3000);
    expect(byName(doc)).toEqual({ L1: 'BR', L2: 'SW', L3: 'GR', N: 'HBL', PE: 'GNGE' });
    S.undoCommand(A, applied);
    expect(byName(doc)).toEqual({});
    expect(rows(doc)).toEqual(TEMPLATE);
  });

  it('gibt vorhandenen Potenzialen ohne jede Farbe den Eintrag, im selben Rückgängig-Schritt', () => {
    const doc = S.newProjectIndex();
    const [l1, l2, l3, n, other] = ['L1', 'L2', 'L3', 'N', '+24V'].map((name) => S.createPotential(doc, A, name).id) as [string, string, string, string, string];
    S.setPlain(doc, A, { kind: 'potentials', id: l2, field: 'color' }, '#123456');
    const own = entry(doc, 'VI').id;
    S.setPlain(doc, A, { kind: 'potentials', id: l3, field: 'colorId' }, own);
    const { applied } = place(doc, ['L1', 'L2', 'L3', '+24V', 'L1']);
    const ids = () => [l1, l2, l3, n, other].map((id) => potential(doc, id).colorId);
    // N gehört nicht zum Satz und bleibt.
    expect(ids()).toEqual([entry(doc, 'BR').id, null, own, null, null]);
    expect(potential(doc, l2).color).toBe('#123456');
    expect(S.undoCommand(A, applied).skipped).toBe(0);
    expect(ids()).toEqual([null, null, own, null, null]);
  });

  it('lässt andere Namen und fehlende Einträge ohne Farbe', () => {
    const doc = S.newProjectIndex();
    S.deleteWireColor(doc, A, entry(doc, 'SW').id);
    place(doc, ['L2', 'L', 'constructor']);
    expect(byName(doc)).toEqual({ L2: null, L: null, constructor: null });
    const bare = empty();
    place(bare, ['L1']);
    expect(byName(bare)).toEqual({ L1: null });
  });

  it('gibt selbst angelegten N und PE den Eintrag', () => {
    const doc = S.newProjectIndex();
    S.autoPotential(doc, A, ['n']);
    S.autoPotential(doc, A, ['pe']);
    expect(byName(doc)).toEqual({ N: 'HBL', PE: 'GNGE' });
  });
});

describe('Farbtabelle: kopierte Leitungen', () => {
  /** Eine Leitung mit Eintrag der Tabelle. */
  function colored() {
    const p = plant(), page = p.page(p.s1, '1');
    const color = S.createWireColor(p.index, A, { code: 'RT', color: '#d32f2f' }).id;
    const a = page.place('sicherung', 90, 60), b = page.place('sicherung', 130, 90);
    page.wire(a, '2', b, '1');
    const wire = [...page.model().connections.keys()][0]!;
    S.setPlain(page.doc, A, { kind: 'connections', id: wire, field: 'colorId' }, color);
    return { p, page, color, wire, a, b };
  }
  const colorsOf = (doc: Y.Doc) => [...S.readPage(doc).connections.values()].map((c) => c.colorId);

  it('beim Teilen behalten beide Hälften den Eintrag', () => {
    const { page, color, wire, p } = colored();
    const path = S.connectionRoute(page.model(), S.readSymbols(p.index), page.model().connections.get(wire)!)!;
    const middle: [number, number] = [(path[0]![0] + path[1]![0]) / 2, (path[0]![1] + path[1]![1]) / 2];
    const made = S.connect(page.doc, A, S.readSymbols(p.index), { type: 'wire', connection: wire, point: middle }, { type: 'free', point: [middle[0] + 2000, middle[1]] })!;
    expect(made).toBeTruthy();
    const halves = [...page.model().connections.values()].filter((c) => c.splitFrom === wire);
    expect(halves.map((c) => c.colorId)).toEqual([color, color]);
  });

  it('Kopieren, Einfügen und Makros behalten den Eintrag, auch in einem fremden Projekt', () => {
    const { p, page, color, a, b } = colored();
    const fragment = S.extractFragment(page.model(), S.readSymbols(p.index), [a, b]);
    S.saveMacro(p.index, 'Abgang', fragment);
    const target = p.page(p.s1, '2');
    S.insertFragment(target.target, A, S.readMacros(p.index)[0]!.fragment, [5000, 5000]);
    expect(colorsOf(target.doc)).toEqual([color]);

    // Dort ist der Eintrag unbekannt: Der Verweis bleibt wie beim Potenzial stehen und wird gemeldet.
    const other = plant(), sheet = other.page(other.s1, '1');
    S.insertFragment(sheet.target, A, fragment, [5000, 5000]);
    expect(colorsOf(sheet.doc)).toEqual([color]);
    const found = S.checkPage(sheet.model(), S.readSymbols(other.index), new Map(), S.readIndex(other.index).wireColors);
    expect(found.filter((i) => i.code === 'color-missing')).toHaveLength(1);
  });
});

describe('Farbtabelle: Projektdatei und Stände', () => {
  it('liest Version 7; freie Farben bleiben', () => {
    const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v7.voltaro', import.meta.url))));
    const index = S.readIndex(docs.index);
    expect([index.invalid, index.wireColors.size, index.schemaVersion]).toEqual([[], 0, S.SCHEMA_VERSION]);
    const named = (name: string) => S.sortedPotentials(index).find((p) => p.name.value === name)!;
    expect([named('L1').color, named('N').color, named('L1').colorId]).toEqual(['#8b4513', '#3d9be9', null]);
    expect([...index.railSets.values()].map((s) => s.name.value)).toEqual(['Eigen']);
    const wires = [...docs.pages.values()].flatMap((d) => { expect(S.readPage(d).invalid).toEqual([]); return [...S.readPage(d).connections.values()]; });
    expect(wires.filter((w) => w.lineColor).map((w) => w.lineColor)).toEqual(['#d32f2f']);
    expect(wires.every((w) => w.colorId === null)).toBe(true);
    // Die Übernahme lässt Potenziale mit freier Farbe unberührt.
    S.applyColorTemplate(docs.index, A);
    const after = S.sortedPotentials(S.readIndex(docs.index));
    expect(after.filter((p) => p.name.value === 'L1' || p.name.value === 'N').map((p) => p.colorId)).toEqual([null, null]);
  });

  it('die Projektdatei erhält Tabelle und Verweise; der Import legt keine Vorlage an', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const a = page.place('sicherung', 90, 60), b = page.place('sicherung', 130, 60);
    page.wire(a, '2', b, '2');
    expect(roundTrip(p.docs()).index.getMap('wireColors').size).toBe(0);
    S.applyColorTemplate(p.index, A);
    const color = entry(p.index, 'GNGE').id, potentialId = p.potential('PE');
    S.setPlain(p.index, A, { kind: 'potentials', id: potentialId, field: 'colorId' }, color);
    S.setPlain(page.doc, A, { kind: 'connections', id: [...page.model().connections.keys()][0]!, field: 'colorId' }, color);
    const back = roundTrip(p.docs());
    expect(S.readIndex(back.index).wireColors).toEqual(S.readIndex(p.index).wireColors);
    expect(potential(back.index, potentialId).colorId).toBe(color);
    expect([...S.readPage(back.pages.get(page.id)!).connections.values()][0]!.colorId).toBe(color);
  });

  it('Vergleich und Wiederherstellen behandeln die Tabelle wie Schienensätze', () => {
    const p = plant();
    const kept = S.createWireColor(p.index, A, { code: 'RT', color: '#d32f2f' }).id;
    const potentialId = p.potential('L1');
    const old = roundTrip(p.docs());
    S.updateWireColor(p.index, A, kept, { code: 'GN', usage: 'neu' });
    const added = S.createWireColor(p.index, A, { code: 'VI', color: '#7b1fa2' }).id;
    S.setPlain(p.index, A, { kind: 'potentials', id: potentialId, field: 'colorId' }, added);

    const { changes } = S.compareStates(old, p.docs());
    expect(changes.filter((c) => c.kind === 'wireColors').map((c) => [c.id, c.change, c.label])).toEqual([[kept, 'changed', 'GN'], [added, 'added', 'VI']]);
    expect(changes.find((c) => c.kind === 'potentials')!.fields).toEqual([{ field: 'colorId', before: '', after: 'VI' }]);
    expect(S.compareStates(old, p.docs(), { location: p.s1.id }).changes.filter((c) => c.kind === 'wireColors')).toEqual([]);

    // Nur ein Schrank: Die Tabelle bleibt.
    const [cabinet] = S.restorePlan(old, p.docs(), { location: p.s1.id });
    S.restoreDoc(p.index, cabinet!, A);
    expect(rows(p.index).map((r) => r[0])).toEqual(['GN', 'VI']);

    const [whole] = S.restorePlan(old, p.docs());
    S.restoreDoc(p.index, whole!, A);
    expect(rows(p.index)).toEqual([['RT', '#d32f2f', null, '']]);
    expect([S.readIndex(p.index).wireColors.get(added)!.deleted, potential(p.index, potentialId).colorId]).toEqual([true, null]);
  });
});
