import { describe, expect, it } from 'vitest';
import * as S from '../src';
import { A, ctx, plant } from './plant';

function setup(rails: string[] = []) {
  const p = plant(), page = p.page(p.s1, '1');
  const ids = Object.fromEntries(rails.map((name, i) => [name, p.rail(page, name, 3000 + i * 750)]));
  const symbols = () => S.readSymbols(p.index);
  const index = () => S.readIndex(p.index);
  const link = () => ({ indexDoc: p.index, terminals: S.readTerminals(p.s1.doc) });
  const pin = (placement: string, id: string): S.WireTarget => ({ type: 'pin', placement, pin: id });
  const rail = (n: string, x: number): S.WireTarget => ({ type: 'rail', rail: ids[n]!, x });
  const kind = (placement: string, value: S.TerminalKind) =>
    S.setPlain(p.s1.doc, A, { kind: 'terminals', id: page.model().placements.get(placement)!.terminalId!, field: 'kind' }, value);
  const wire = (from: S.WireTarget, to: S.WireTarget, who = A) => S.connect(page.doc, who, symbols(), from, to, [], link());
  const live = (name: string) => [...index().potentials.values()].filter((x) => !x.deleted && x.name.value === name);
  const shapes = () => S.pageShapes({ model: page.model(), symbols: symbols(), devices: new Map(), format: 'A3L', paths: 10, title: { project: '', plant: '', location: '', pageNumber: '', pageName: '' }, potentials: index().potentials, wireColors: index().wireColors });
  return { p, page, ids, symbols, index, link, pin, rail, kind, wire, live, shapes };
}

/** Farbe je Leitung, wo sie nicht schwarz ist. */
const wireColors = (model: S.PageModel, index: S.ProjectIndex) => new Map([...S.wireLooks(model, index)].flatMap(([id, look]) => (look.color ? [[id, look.color] as const] : [])));
const only = <T>(map: Map<string, T>): T => { expect(map.size).toBe(1); return [...map.values()][0]!; };

describe('N und PE beim Zeichnen', () => {
  it('Leitung FI-N an eine Klemme erhält das Potenzial N und ist gestrichelt', () => {
    const t = setup();
    const fi = t.page.place('fi-4p', 100, 50), k = t.page.place('klemme', 150, 100);
    t.wire(t.pin(fi, 'N2'), t.pin(k, '1'));
    const [n] = t.live('N');
    expect(n?.style).toBe('dash');
    const c = only(t.page.model().connections);
    expect(c.potentialId).toBe(n!.id);
    expect(S.wireStyles(t.page.model(), t.index().potentials).get(c.id)).toBe('dash');
  });

  it('Leitung an eine PE-Klemme ist strichpunktiert', () => {
    const t = setup();
    const k1 = t.page.place('klemme', 100, 100), k2 = t.page.place('klemme', 150, 100);
    t.kind(k2, 'pe');
    t.wire(t.pin(k1, '2'), t.pin(k2, '1'));
    const [pe] = t.live('PE');
    expect(pe?.style).toBe('dashdot');
    const c = only(t.page.model().connections);
    expect(c.potentialId).toBe(pe!.id);
    expect(S.wireStyles(t.page.model(), t.index().potentials).get(c.id)).toBe('dashdot');
  });

  it('verwendet ein lebendes N, nicht ein gelöschtes', () => {
    const t = setup();
    const gone = S.createPotential(t.p.index, A, 'N', { style: 'dash' }).id;
    S.deleteEntity(t.p.index, A, 'potentials', gone);
    const fi = t.page.place('fi-4p', 100, 50), k = t.page.place('klemme', 150, 100), k2 = t.page.place('klemme', 200, 100);
    t.wire(t.pin(fi, 'N2'), t.pin(k, '1'));
    const [n] = t.live('N');
    expect(n!.id).not.toBe(gone);
    t.wire(t.pin(fi, 'N2'), t.pin(k2, '1'));
    expect(t.live('N')).toHaveLength(1);
    expect([...t.page.model().connections.values()].map((c) => c.potentialId)).toEqual([n!.id, n!.id]);
  });

  it('Undo entfernt Leitung und neu angelegtes Potenzial in einem Schritt', () => {
    const t = setup();
    const fi = t.page.place('fi-4p', 100, 50), k = t.page.place('klemme', 150, 100);
    const made = t.wire(t.pin(fi, 'N2'), t.pin(k, '1'))!;
    expect(t.live('N')).toHaveLength(1);
    S.undoCommand(A, made.applied);
    expect(t.page.model().connections.size).toBe(0);
    expect(t.live('N')).toHaveLength(0);
  });

  it('N an einem und PE am anderen Ende: kein Potenzial', () => {
    const t = setup();
    const fi = t.page.place('fi-4p', 100, 50), k = t.page.place('klemme', 150, 100);
    t.kind(k, 'pe');
    t.wire(t.pin(fi, 'N2'), t.pin(k, '1'));
    expect(only(t.page.model().connections).potentialId).toBeNull();
    expect(t.index().potentials.size).toBe(0);
  });

  it('Phase ohne N/PE: kein Potenzial; ohne Projektangaben nichts Selbsttätiges', () => {
    const t = setup();
    const fi = t.page.place('fi-4p', 100, 50), k = t.page.place('klemme', 150, 100), k2 = t.page.place('klemme', 200, 100);
    t.wire(t.pin(fi, '2'), t.pin(k, '1'));
    S.connect(t.page.doc, A, t.symbols(), t.pin(fi, 'N2'), t.pin(k2, '1'));
    expect([...t.page.model().connections.values()].map((c) => c.potentialId)).toEqual([null, null]);
    expect(t.index().potentials.size).toBe(0);
  });

  it('an einer N-Schiene gilt deren Potenzial über das Netz, auch wenn es gelöscht ist', () => {
    const t = setup(['N']);
    const railPotential = t.page.model().rails.get(t.ids.N!)!.potentialId;
    S.setPlain(t.p.index, A, { kind: 'potentials', id: railPotential, field: 'color' }, '#0000ff');
    S.setPlain(t.p.index, A, { kind: 'potentials', id: railPotential, field: 'style' }, 'dash');
    S.deleteEntity(t.p.index, A, 'potentials', railPotential);
    const k = t.page.place('klemme', 150, 100);
    t.wire(t.rail('N', 15000), t.pin(k, '1'));
    const c = only(t.page.model().connections);
    // Nichts gespeichert: Das Potenzial kommt aus dem Netz der Schiene.
    expect(c.potentialId).toBeNull();
    expect(t.live('N')).toHaveLength(0);
    expect(S.netPotentials(t.page.model()).get(c.id)).toBe(railPotential);
    expect(S.wireStyles(t.page.model(), t.index().potentials).get(c.id)).toBe('dash');
    expect(wireColors(t.page.model(), t.index()).get(c.id)).toBe('#0000ff');
  });

  it('Schiene L1 an einen N-Anschluss: kein N', () => {
    const t = setup(['L1']);
    const fi = t.page.place('fi-4p', 100, 100);
    t.wire(t.rail('L1', 20000), t.pin(fi, 'N'));
    const c = only(t.page.model().connections);
    expect(c.potentialId).toBeNull();
    expect(t.live('N')).toHaveLength(0);
    expect(S.netPotentials(t.page.model()).get(c.id)).toBe(t.page.model().rails.get(t.ids.L1!)!.potentialId);
  });

  it('Abzweig von einer L1-Leitung an N: kein N, das Netz bleibt L1', () => {
    const t = setup();
    const l1 = S.createPotential(t.p.index, A, 'L1', { style: 'dash' }).id;
    const a = t.page.place('klemme', 100, 100), b = t.page.place('klemme', 100, 150), fi = t.page.place('fi-4p', 200, 50);
    expect(t.wire(t.pin(a, '2'), t.pin(b, '1'))).not.toBeNull();
    const id = [...t.page.model().connections.keys()][0]!;
    S.setPlain(t.page.doc, A, { kind: 'connections', id, field: 'potentialId' }, l1);
    t.wire({ type: 'wire', connection: id, point: [10000, 12500] }, t.pin(fi, 'N2'));
    const model = t.page.model();
    const list = [...model.connections.values()];
    expect(list.map((c) => c.potentialId).sort()).toEqual([l1, l1, null].sort());
    expect(t.live('N')).toHaveLength(0);
    expect(list.every((c) => S.netPotentials(model).get(c.id) === l1)).toBe(true);
    expect(list.every((c) => S.wireStyles(model, t.index().potentials).get(c.id) === 'dash')).toBe(true);
  });

  it('Verbindungspunkt an einem L1-Stich an einen N-Anschluss: kein N', () => {
    const t = setup(['L1']);
    const fi = t.page.place('fi-4p', 100, 100);
    const made = t.wire(t.rail('L1', 20000), { type: 'free', point: [20000, 6000] })!;
    const j = (made.end as { junction: string }).junction;
    t.wire({ type: 'junction', id: j }, t.pin(fi, 'N'));
    expect([...t.page.model().connections.values()].map((c) => c.potentialId)).toEqual([null, null]);
    expect(t.live('N')).toHaveLength(0);
  });

  it('Klemme an L1, von ihr an einen N-Anschluss: kein N', () => {
    const t = setup(['L1']);
    const k = t.page.place('klemme', 150, 100), fi = t.page.place('fi-4p', 200, 50);
    t.wire(t.rail('L1', 15000), t.pin(k, '1'));
    t.wire(t.pin(k, '2'), t.pin(fi, 'N'));
    expect([...t.page.model().connections.values()].map((c) => c.potentialId)).toEqual([null, null]);
    expect(t.live('N')).toHaveLength(0);
  });

  it('Potenzialsymbol am Anschluss zählt: kein N', () => {
    const t = setup();
    const l1 = S.createPotential(t.p.index, A, 'L1').id;
    const k = t.page.place('klemme', 150, 100), fi = t.page.place('fi-4p', 200, 50);
    S.setPlain(t.page.doc, A, { kind: 'placements', id: k, field: 'potentialId' }, l1);
    t.wire(t.pin(k, '1'), t.pin(fi, 'N'));
    expect(only(t.page.model().connections).potentialId).toBeNull();
    expect(t.live('N')).toHaveLength(0);
  });

  it('zweite Leitung ab einem schon mit N verdrahteten N-Anschluss bleibt gestrichelt', () => {
    const t = setup();
    const fi = t.page.place('fi-4p', 100, 50), k = t.page.place('klemme', 150, 100), k2 = t.page.place('klemme', 200, 100);
    t.wire(t.pin(fi, 'N2'), t.pin(k, '1'));
    const n = t.live('N')[0]!;
    t.wire(t.pin(fi, 'N2'), t.pin(k2, '1'));
    const model = t.page.model();
    expect([...model.connections.values()].map((c) => c.potentialId)).toEqual([n.id, n.id]);
    expect([...S.wireStyles(model, t.index().potentials).values()]).toEqual(['dash', 'dash']);
    expect(t.live('N')).toHaveLength(1);
  });

  it('Leitungsziel am Anschlussende: Potenzial gespeichert, Linienart bleibt', () => {
    const t = setup();
    const fi = t.page.place('fi-4p', 100, 50), k = t.page.place('klemme', 150, 100), k2 = t.page.place('klemme', 200, 100);
    t.wire(t.pin(fi, 'N2'), t.pin(k, '1'));
    const first = only(t.page.model().connections);
    const end = S.connectionRoute(t.page.model(), t.symbols(), first)!.at(-1)!;
    t.wire({ type: 'wire', connection: first.id, point: end }, t.pin(k2, '1'));
    const model = t.page.model();
    expect([...model.connections.values()].map((c) => c.potentialId)).toEqual([first.potentialId, first.potentialId]);
    expect([...S.wireStyles(model, t.index().potentials).values()]).toEqual(['dash', 'dash']);
  });

  it('mehrpolig ab Schienen: nichts gespeichert, Linienart aus dem Netz', () => {
    const t = setup(['L1', 'L2', 'L3', 'N']);
    S.setPlain(t.p.index, A, { kind: 'potentials', id: t.page.model().rails.get(t.ids.N!)!.potentialId, field: 'style' }, 'dash');
    const fi = t.page.place('fi-4p', 100, 100);
    const plan = S.planPoles(t.page.model(), t.symbols(), t.index(), t.link().terminals, t.rail('L1', 10000), t.pin(fi, '1'), 4, []);
    S.connectPoles(t.page.doc, A, t.symbols(), plan, t.link());
    const model = t.page.model();
    expect([...model.connections.values()].map((c) => c.potentialId)).toEqual([null, null, null, null]);
    expect([...S.wireStyles(model, t.index().potentials).values()]).toEqual(['dash']);
    expect(t.index().potentials.size).toBe(4);
  });

  it('gesperrte Seite: weder Leitung noch Potenzial', () => {
    const t = setup();
    const fi = t.page.place('fi-4p', 100, 50), k = t.page.place('klemme', 150, 100);
    const locked: S.CommandContext = { ...ctx('anna'), guard: (doc) => { if (doc === t.page.doc) throw new S.LockedError(); } };
    expect(() => t.wire(t.pin(fi, 'N2'), t.pin(k, '1'), locked)).toThrow(S.LockedError);
    expect(t.index().potentials.size).toBe(0);
    expect(t.page.model().connections.size).toBe(0);
  });

  it('mehrpolig: N und PE in einem Rückgängig-Schritt', () => {
    const t = setup(['L1', 'L2', 'L3']);
    const fi = t.page.place('fi-4p', 100, 100);
    const ks = Array.from({ length: 4 }, (_, i) => t.page.place('klemme', 100 + i * 7.5, 150));
    t.kind(ks[3]!, 'n');
    const plan = S.planPoles(t.page.model(), t.symbols(), t.index(), t.link().terminals, t.pin(fi, '2'), t.pin(ks[0]!, '1'), 4, []);
    const applied = S.connectPoles(t.page.doc, A, t.symbols(), plan, t.link())!;
    const n = t.live('N')[0]!;
    expect([...t.page.model().connections.values()].filter((c) => c.potentialId === n.id)).toHaveLength(1);
    S.undoCommand(A, applied);
    expect(t.page.model().connections.size).toBe(0);
    expect(t.live('N')).toHaveLength(0);
  });

  it('autoPotential', () => {
    const t = setup();
    expect(S.autoPotential(t.p.index, A, ['phase', 'phase'])).toBeNull();
    expect(S.autoPotential(t.p.index, A, ['n', 'pe'])).toBeNull();
    const pe = S.autoPotential(t.p.index, A, ['pe', 'phase'])!;
    expect(t.index().potentials.get(pe.id)?.name.value).toBe('PE');
    const again = S.autoPotential(t.p.index, A, ['phase', 'pe'])!;
    expect(again.id).toBe(pe.id);
    expect(again.applied.changes).toEqual([]);
  });
});

describe('Farben', () => {
  const colored = (shapes: S.Shape[]) => shapes.filter((s) => 'color' in s);

  it('Potenzialfarbe auf Schiene, Abgriff und Leitung; Leitungsfarbe übersteuert', () => {
    const t = setup(['L1']);
    const l1 = t.page.model().rails.get(t.ids.L1!)!.potentialId;
    S.setPlain(t.p.index, A, { kind: 'potentials', id: l1, field: 'color' }, '#a05a2c');
    const k = t.page.place('klemme', 150, 100), k2 = t.page.place('klemme', 200, 100);
    t.wire(t.rail('L1', 15000), t.pin(k, '1'));
    t.wire(t.rail('L1', 20000), t.pin(k2, '1'));
    const [c1, c2] = [...t.page.model().connections.values()];
    S.setPlain(t.page.doc, A, { kind: 'connections', id: c2!.id, field: 'lineColor' }, '#0000ff');
    const model = t.page.model(), potentials = t.index().potentials;
    expect(model.connections.get(c2!.id)!.lineColor).toBe('#0000ff');
    expect(potentials.get(l1)!.color).toBe('#a05a2c');
    expect(wireColors(model, t.index())).toEqual(new Map([[c1!.id, '#a05a2c'], [c2!.id, '#0000ff']]));
    const rail = S.railShapes(model.rails.get(t.ids.L1!)!, potentials.get(l1), {});
    expect(rail[0]).toMatchObject({ t: 'line', color: '#a05a2c' });
    const all = t.shapes();
    expect(all.some((s) => s.t === 'circle' && s.color === '#a05a2c')).toBe(true);
    expect(all.filter((s) => s.t === 'line' && s.color === '#0000ff')).toHaveLength(1);
    // Die Aderfarbe färbt nichts.
    S.setPlain(t.page.doc, A, { kind: 'connections', id: c1!.id, field: 'color' }, 'BK');
    expect(wireColors(t.page.model(), t.index()).get(c1!.id)).toBe('#a05a2c');
  });

  it('ohne Farbe keine color an Formen; ungültige Farben werden übergangen', () => {
    const t = setup(['N']);
    const n = t.page.model().rails.get(t.ids.N!)!.potentialId;
    const k = t.page.place('klemme', 150, 100);
    t.wire(t.rail('N', 15000), t.pin(k, '1'));
    expect(colored(t.shapes())).toEqual([]);
    S.setPlain(t.p.index, A, { kind: 'potentials', id: n, field: 'color' }, 'red');
    const c = [...t.page.model().connections.keys()][0]!;
    S.setPlain(t.page.doc, A, { kind: 'connections', id: c, field: 'lineColor' }, '#FFF');
    expect(t.index().potentials.get(n)!.color).toBeNull();
    expect(t.page.model().connections.get(c)!.lineColor).toBeNull();
    expect(colored(t.shapes())).toEqual([]);
  });

  it('Kopieren nimmt die Linienfarbe mit', () => {
    const t = setup();
    const a = t.page.place('klemme', 100, 100), b = t.page.place('klemme', 150, 100);
    t.wire(t.pin(a, '2'), t.pin(b, '1'));
    const c = [...t.page.model().connections.keys()][0]!;
    S.setPlain(t.page.doc, A, { kind: 'connections', id: c, field: 'lineColor' }, '#00aa00');
    const fragment = S.extractFragment(t.page.model(), t.symbols(), [a, b, c]);
    expect(fragment.connections[0]!.lineColor).toBe('#00aa00');
    S.insertFragment(t.page.target, A, fragment, [0, 10000]);
    expect([...t.page.model().connections.values()].map((x) => x.lineColor)).toEqual(['#00aa00', '#00aa00']);
  });

  it('widersprüchliches Netz bleibt schwarz', () => {
    const t = setup(['L1', 'L2']);
    for (const r of ['L1', 'L2']) S.setPlain(t.p.index, A, { kind: 'potentials', id: t.page.model().rails.get(t.ids[r]!)!.potentialId, field: 'color' }, '#ff0000');
    t.wire(t.rail('L1', 15000), t.rail('L2', 15000));
    expect(wireColors(t.page.model(), t.index()).size).toBe(0);
  });
});
