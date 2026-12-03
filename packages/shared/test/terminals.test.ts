import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import * as Y from 'yjs';
import * as S from '../src';

let clock = 1000;
const ctx = (userId: string): S.CommandContext => ({ userId, now: () => ++clock });
const A = ctx('anna'), B = ctx('beat');
const sync = (a: Y.Doc, b: Y.Doc) => { Y.applyUpdate(b, Y.encodeStateAsUpdate(a)); Y.applyUpdate(a, Y.encodeStateAsUpdate(b)); };
const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`)!;

function plant() {
  const index = new Y.Doc();
  S.initDoc(index);
  const plantId = S.createPlant(index, A, { tag: '=A1', name: '' }).id;
  const cabinet = (tag: string) => ({ id: S.createLocation(index, A, { plantId, tag, name: '' }).id, doc: new Y.Doc() });
  const s1 = cabinet('+S1'), s2 = cabinet('+S2');
  const pages = new Map<string, Y.Doc>();
  const page = (cab: typeof s1, number: string) => {
    const pageId = S.createPage(index, A, { locationId: cab.id, name: '', number }).id;
    const doc = new Y.Doc();
    pages.set(pageId, doc);
    const target = { indexDoc: index, locationDoc: cab.doc, pageDoc: doc, locationId: cab.id, pageId };
    const place = (symbol: string, x: number, y: number) => S.insertFragment(target, A, S.symbolFragment(lib(symbol)), [x * 100, y * 100]).ids[0]!;
    const model = () => S.readPage(doc);
    const wire = (a: string, ap: string, b: string, bp: string) => {
      const before = new Set(model().connections.keys());
      S.connect(doc, A, S.readSymbols(index), { type: 'pin', placement: a, pin: ap }, { type: 'pin', placement: b, pin: bp });
      return [...model().connections.keys()].find((k) => !before.has(k))!;
    };
    const terminal = (id: string) => S.readTerminals(cab.doc).get(model().placements.get(id)!.terminalId!)!;
    const tag = (id: string) => S.placementTag(model().placements.get(id)!, S.readDevices(cab.doc), S.readTerminals(cab.doc));
    return { id: pageId, doc, place, wire, model, terminal, tag, target };
  };
  const input = () => {
    const both = [s1, s2];
    return {
      indexDoc: index, index: S.readIndex(index), symbols: S.readSymbols(index),
      devices: new Map(both.flatMap((c) => [...S.readDevices(c.doc)].map(([id, d]) => [id, { ...d, locationId: c.id }] as const))),
      terminals: new Map(both.flatMap((c) => [...S.readTerminals(c.doc)].map(([id, t]) => [id, { ...t, locationId: c.id }] as const))),
      extracts: new Map([...pages].map(([id, d]) => [id, S.extractPage(S.readPage(d))])),
    };
  };
  const project = () => S.resolveProject(input());
  const codes = (code: S.CheckCode) => project().issues.filter((i) => i.code === code);
  return { index, s1, s2, page, project, codes };
}

describe('Klemmen setzen', () => {
  it('sammelt Klemmen eines Schranks in einer Leiste und zählt die Nummern', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), b = p.page(p.s2, '1');
    const x = a.place('klemme', 90, 60), y = a.place('klemme', 100, 60), z = b.place('klemme', 90, 60);
    expect([a.tag(x), a.tag(y), b.tag(z)]).toEqual(['-1X2:1', '-1X2:2', '-1X2:1']);
    expect(S.readDevices(p.s1.doc).size).toBe(1);
    expect(a.terminal(x).number.mode).toBe('auto');
  });
  it('kopiert Klemmen als neue Klemmen und legt mit Undo nichts Verwaistes zurück', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const x = a.place('klemme', 90, 60);
    const inserted = S.insertFragment(a.target, A, S.extractFragment(a.model(), S.readSymbols(p.index), [x]), [12000, 6000]);
    expect(a.tag(inserted.ids[0]!)).toBe('-1X2:2');
    const h = new S.CommandHistory(A);
    h.push(inserted.applied);
    h.undo();
    expect([a.model().placements.size, S.stripTerminals(p.s1.doc, a.terminal(x).stripId).length]).toEqual([1, 1]);
  });
});

describe('Klemmeneditor', () => {
  const strip = () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const ids = [60, 70, 80].map((x) => a.place('klemme', x, 60));
    const stripId = a.terminal(ids[0]!).stripId;
    const numbers = () => S.stripTerminals(p.s1.doc, stripId).map((t) => t.number.value);
    return { p, a, ids, stripId, numbers, doc: p.s1.doc, terminals: ids.map((id) => a.terminal(id).id) };
  };
  it('verschiebt, fügt ein, sortiert und nummeriert nur automatische um; die Zeichnung folgt', () => {
    const s = strip();
    S.moveTerminal(s.doc, A, s.terminals[2]!, s.terminals[0]!);
    expect(s.numbers()).toEqual(['3', '1', '2']);
    S.createTerminal(s.doc, A, { stripId: s.stripId, afterId: s.terminals[2]!, reserve: true });
    expect(s.numbers()).toEqual(['3', '4', '1', '2']);
    S.setValue(s.doc, A, { kind: 'terminals', id: s.terminals[1]!, field: 'number' }, '2');
    const plan = S.planTerminalRenumber(S.stripTerminals(s.doc, s.stripId));
    for (const r of plan) S.suggestValue(s.doc, A, { kind: 'terminals', id: r.id, field: 'number' }, r.to);
    expect(s.numbers()).toEqual(['1', '3', '4', '2']);
    expect(s.a.tag(s.ids[2]!)).toBe('-1X2:1');
    S.sortTerminals(s.doc, A, s.stripId);
    expect(s.numbers()).toEqual(['1', '2', '3', '4']);
  });
  it('übersteht gleichzeitiges Einfügen an derselben Stelle', () => {
    const s = strip();
    const other = new Y.Doc();
    sync(s.doc, other);
    S.createTerminal(s.doc, A, { stripId: s.stripId, afterId: s.terminals[0]! });
    S.createTerminal(other, B, { stripId: s.stripId, afterId: s.terminals[0]! });
    sync(s.doc, other);
    expect(s.numbers()).toHaveLength(5);
    expect(s.p.codes('duplicate').filter((i) => i.kind === 'terminals')).toHaveLength(2);
    const clash = S.stripTerminals(s.doc, s.stripId)[1]!;
    S.createTerminal(s.doc, A, { stripId: s.stripId, afterId: clash.id, number: '9' });
    expect(s.numbers()).toHaveLength(6);
    S.moveTerminal(s.doc, A, s.terminals[2]!, S.stripTerminals(s.doc, s.stripId)[2]!.id);
    expect(s.numbers()).toHaveLength(6);
  });
  it('legt Stockwerke und Brücken an', () => {
    const s = strip();
    const made = S.addLevel(s.doc, A, s.terminals[0]!)!;
    const levels = S.stripTerminals(s.doc, s.stripId).map((t) => t.level);
    expect(levels).toEqual([1, 2, 0, 0]);
    expect(S.stripTerminals(s.doc, s.stripId)[1]!.id).toBe(made.id);
    S.bridgeTerminals(s.doc, A, [s.terminals[0]!, s.terminals[1]!], true);
    const rows = S.terminalPlan(s.p.project(), s.stripId);
    expect(new Set([rows[0]!.terminal.bridge, rows[2]!.terminal.bridge]).size).toBe(1);
    expect(rows[1]!.reserve).toBe(true);
  });
});

describe('Klemmenplan', () => {
  it('zeigt internes und externes Ziel mit Kabel und Ader, auch über Abbruchstellen in einen anderen Schrank', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), c = p.page(p.s2, '4');
    const fuse = a.place('sicherung', 90, 60), term = a.place('klemme', 90, 100), out = a.place('abbruch', 90, 140);
    a.wire(fuse, '2', term, '1');
    const external = a.wire(term, '2', out, '1');
    const back = c.place('abbruch', 90, 60), motor = c.place('motor-3ph', 97.5, 100);
    const far = c.wire(back, '1', motor, 'U1');
    S.setValue(a.doc, A, { kind: 'placements', id: out, field: 'ref' }, S.linkValue(c.id, back));
    const cable = S.createCable(p.index, A, { type: 'NYY-J', cores: 3, crossSection: '1.5' }).id;
    const core = S.cableCores(S.readIndex(p.index), cable)[0]!;
    S.setPlain(a.doc, A, { kind: 'connections', id: external, field: 'coreId' }, core.id);
    S.setPlain(c.doc, A, { kind: 'connections', id: far, field: 'coreId' }, core.id);
    const stripId = a.terminal(term).stripId;
    const rows = S.terminalPlan(p.project(), stripId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.internal.targets).toEqual([`${a.tag(fuse)}:2`]);
    expect(rows[0]!.external).toEqual({ targets: [`+S2${c.tag(motor)}:U1`], cable: '-W1', core: '1' });
    expect(rows[0]!.pages).toEqual(['1.2']);
    S.setSetting(p.index, A, 'refFormat', '/');
    expect(S.terminalPlan(p.project(), stripId)[0]!.pages).toEqual(['1/2']);
    S.setSetting(p.index, A, 'refFormat', '.');
    expect(p.codes('core-busy')).toEqual([]);
    // Umbenennen wirkt auf den Plan.
    S.setValue(p.index, A, { kind: 'cables', id: cable, field: 'tag' }, '-W9');
    S.setValue(p.s1.doc, A, { kind: 'terminals', id: rows[0]!.terminal.id, field: 'number' }, 'L1');
    expect(S.terminalPlan(p.project(), stripId)[0]!.external.cable).toBe('-W9');
    expect(a.tag(term)).toBe(`-1X2:L1`);
    const sheets = S.terminalPlanSheets(S.terminalPlan(p.project(), stripId), { project: 'P', plant: '=A1', location: '+S1' }, '-X1');
    const texts = sheets[0]!.shapes.flatMap((s) => (s.t === 'text' ? [s.text] : []));
    for (const t of ['Externes Ziel', '-W9', 'L1', `${a.tag(fuse)}:2`]) expect(texts).toContain(t);
    // Keine waagrechte Linie läuft durch eine Spaltenüberschrift.
    const head = sheets[0]!.shapes.find((s) => s.t === 'text' && s.text === 'Externes Ziel') as Extract<S.Shape, { t: 'text' }>;
    const lines = sheets[0]!.shapes.flatMap((s) => (s.t === 'line' ? s.pts.slice(1).flatMap((p, i) => (p[1] === s.pts[i]![1] ? [p[1]] : [])) : []));
    expect(lines.filter((y) => y > head.at[1] - head.size && y < head.at[1] + 50)).toEqual([]);
  });
  it('verteilt lange Leisten auf mehrere Blätter und zeigt Reserveklemmen', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const stripId = a.terminal(a.place('klemme', 90, 60)).stripId;
    for (let i = 0; i < S.ROWS_PER_SHEET; i++) S.createTerminal(p.s1.doc, A, { stripId, reserve: true });
    const rows = S.terminalPlan(p.project(), stripId);
    expect(S.terminalPlanSheets(rows, { project: '', plant: '', location: '' }, '-X1').map((s) => s.name)).toEqual(['Klemmenplan -X1 (1/2)', 'Klemmenplan -X1 (2/2)']);
    expect(rows.filter((r) => r.reserve)).toHaveLength(S.ROWS_PER_SHEET);
  });
});

describe('Prüfungen für Klemmen und Kabel', () => {
  it('meldet eine Klemme, die über zwei Darstellungen doppelt belegt wird', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), b = p.page(p.s1, '2');
    const t1 = a.place('klemme', 90, 100), f1 = a.place('sicherung', 90, 60);
    const t2 = b.place('klemme', 90, 100), f2 = b.place('sicherung', 90, 60);
    S.setPlain(b.doc, B, { kind: 'placements', id: t2, field: 'terminalId' }, a.terminal(t1).id);
    const g = a.place('sicherung', 130, 60);
    a.wire(f1, '2', t1, '1');
    a.wire(g, '2', t1, '1');
    expect(p.codes('terminal-busy')).toEqual([]);
    b.wire(f2, '2', t2, '1');
    expect(p.codes('terminal-busy')).toHaveLength(1);
  });
  it('meldet gezeichnete, aber gelöschte oder nicht zugeordnete Klemmen', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const t = a.place('klemme', 90, 100);
    S.setPlain(p.s1.doc, A, { kind: 'terminals', id: a.terminal(t).id, field: 'deletedAt' }, 1);
    expect(p.codes('terminal-missing').map((i) => i.id)).toEqual([t]);
    expect(a.tag(t)).toBe('-1X2:?');
  });
  it('meldet doppelt belegte und gelöschte Adern', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const f = a.place('sicherung', 90, 60), t = a.place('klemme', 90, 100), u = a.place('klemme', 100, 100);
    const w1 = a.wire(f, '2', t, '1'), w2 = a.wire(f, '1', u, '1');
    const cable = S.createCable(p.index, A, { type: '', cores: 2 }).id;
    const [c1] = S.cableCores(S.readIndex(p.index), cable);
    for (const w of [w1, w2]) S.setPlain(a.doc, A, { kind: 'connections', id: w, field: 'coreId' }, c1!.id);
    expect(p.codes('core-busy').map((i) => i.values[0])).toEqual(['-W1/1']);
    S.setPlain(p.index, A, { kind: 'cores', id: c1!.id, field: 'deletedAt' }, 1);
    expect(p.codes('core-missing')).toHaveLength(1);
  });
  it('führt Potenziale durch Klemmen und Brücken', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const l1 = S.createPotential(p.index, A, 'L1').id, n = S.createPotential(p.index, A, 'N').id;
    const top = a.place('abbruch', 90, 60), t = a.place('klemme', 90, 100), u = a.place('klemme', 130, 100), other = a.place('abbruch', 130, 140);
    a.wire(top, '1', t, '1');
    a.wire(other, '1', u, '2');
    S.setPlain(a.doc, A, { kind: 'placements', id: top, field: 'potentialId' }, l1);
    S.setPlain(a.doc, A, { kind: 'placements', id: other, field: 'potentialId' }, n);
    expect(p.codes('potentials')).toEqual([]);
    S.bridgeTerminals(p.s1.doc, A, [a.terminal(t).id, a.terminal(u).id], true);
    expect(p.codes('potentials')[0]!.values).toEqual(['L1', 'N']);
  });
});

describe('Projektdatei Version 4', () => {
  it('liest eine Datei der Version 3 und meldet ihre alten Klemmensymbole', () => {
    const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v3.voltaro', import.meta.url))));
    const symbols = S.readSymbols(docs.index);
    const devices = new Map([...docs.locations].flatMap(([locationId, d]) => [...S.readDevices(d)].map(([id, x]) => [id, { ...x, locationId }] as const)));
    const project = S.resolveProject({ indexDoc: docs.index, index: S.readIndex(docs.index), symbols, devices, extracts: new Map([...docs.pages].map(([id, d]) => [id, S.extractPage(S.readPage(d))])) });
    expect(project.issues.filter((i) => i.code === 'terminal-missing')).toHaveLength(1);
  });
  it('bewahrt Klemmen, Kabel und Adern', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    a.place('klemme', 90, 60);
    S.createCable(p.index, A, { tag: '-W5', type: 'X', cores: 2 });
    const back = S.readProjectFile(S.writeProjectFile({ index: p.index, locations: new Map([[p.s1.id, p.s1.doc]]), pages: new Map([[a.id, a.doc]]) }, 'P', new Date())).docs;
    expect(S.readTerminals(back.locations.get(p.s1.id)!)).toEqual(S.readTerminals(p.s1.doc));
    expect([S.readIndex(back.index).cables, S.readIndex(back.index).cores]).toEqual([S.readIndex(p.index).cables, S.readIndex(p.index).cores]);
  });
});

describe('Klemmenplan packen', () => {
  const fake = (n: number, bridge?: string): S.TerminalRow[] => Array.from({ length: n }, (_, i) => ({
    terminal: { number: { value: String(i + 1) }, kind: 'standard', level: 0, bridge: bridge ?? '' },
    external: { targets: [], cable: '', core: '' }, internal: { targets: [], cable: '', core: '' }, pages: [], reserve: false, purpose: { text: '', derived: false },
  }) as unknown as S.TerminalRow);
  const title = { project: '', plant: '', location: '' };
  const texts = (sheet: { body: S.Shape[] }) => sheet.body.flatMap((s) => (s.t === 'text' ? [s.text] : []));

  it('legt kleine Leisten auf ein gemeinsames Blatt mit Kopfzeile je Leiste', () => {
    const sheets = S.packedTerminalSheets([{ strip: '-X1', rows: fake(3) }, { strip: '-X2', rows: fake(3) }, { strip: '-X3', rows: fake(5) }], title);
    expect(sheets).toHaveLength(1);
    expect(texts(sheets[0]!)).toEqual(expect.arrayContaining(['-X1', '-X2', '-X3']));
  });
  it('teilt eine Leiste, die auf ein Blatt passt, nicht, sondern schiebt sie aufs nächste', () => {
    const sheets = S.packedTerminalSheets([{ strip: '-X1', rows: fake(20) }, { strip: '-X2', rows: fake(20) }], title);
    expect(sheets).toHaveLength(2);
    expect(texts(sheets[0]!)).not.toContain('-X2');
    expect(texts(sheets[1]!)).toContain('-X2');
  });
  it('lässt lange Leisten über mehrere Blätter laufen und wiederholt die Kopfzeile', () => {
    const sheets = S.packedTerminalSheets([{ strip: '-X1', rows: fake(40) }, { strip: '-X2', rows: fake(2) }], title);
    expect(sheets).toHaveLength(2);
    expect(texts(sheets[1]!).filter((t) => t === '-X1')).toHaveLength(1);
    expect(texts(sheets[1]!)).toContain('-X2');
  });
  it('einzelne Leiste bleibt ohne Kopfzeile wie bisher', () => {
    expect(S.terminalPlanSheets(fake(3), title, '-X1')[0]!.body.flatMap((s) => (s.t === 'text' ? [s.text] : [])).filter((t) => t === '-X1')).toEqual([]);
  });
});
