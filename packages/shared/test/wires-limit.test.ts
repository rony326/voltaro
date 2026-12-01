import * as Y from 'yjs';
import { describe, expect, it } from 'vitest';
import * as S from '../src';
import { A, plant } from './plant';

const pin = (placement: string, id: string): S.WireTarget => ({ type: 'pin', placement, pin: id });

function setup() {
  const p = plant(), page = p.page(p.s1, '1');
  const symbols = () => S.readSymbols(p.index);
  const connect = (from: S.WireTarget, to: S.WireTarget, doc = page.doc, link?: S.WireLink) => S.connect(doc, A, symbols(), from, to, [], link);
  const link = (): S.WireLink => ({ indexDoc: p.index, terminals: S.readTerminals(p.s1.doc) });
  /** Vier Sicherungen nebeneinander; die erste ist das Ziel. */
  const fuses = (on = page) => [90, 110, 130, 150].map((x, i) => on.place('sicherung', x, i ? 120 : 60)) as [string, string, string, string];
  const count = (id: string, at: string, on = page) => S.pinWires(on.model(), id, at);
  const state = (doc: Y.Doc) => Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64');
  return { p, page, symbols, connect, link, fuses, count, state };
}

describe('Höchstens zwei Leiter je Anschluss', () => {
  it('nimmt die zweite Leitung an, die dritte nicht, und ändert dabei nichts', () => {
    const t = setup(), [f, a, b, c] = t.fuses();
    expect(S.MAX_WIRES).toBe(2);
    expect(t.connect(pin(f, '2'), pin(a, '1'))).not.toBeNull();
    expect(S.canConnect(t.page.model(), pin(f, '2'))).toBe(true);
    expect(t.connect(pin(f, '2'), pin(b, '1'))).not.toBeNull();
    expect(t.count(f, '2')).toBe(2);
    expect(S.canConnect(t.page.model(), pin(f, '2'))).toBe(false);
    const before = t.state(t.page.doc);
    expect(t.connect(pin(f, '2'), pin(c, '1'))).toBeNull();
    expect(t.connect(pin(c, '1'), pin(f, '2'))).toBeNull();
    expect(t.connect({ type: 'free', point: [20000, 20000] }, pin(f, '2'))).toBeNull();
    expect(t.state(t.page.doc)).toBe(before);
  });

  it('legt bei einer abgewiesenen Leitung auch kein Potenzial N oder PE an', () => {
    const t = setup(), [, a, b, c] = t.fuses();
    const n = t.page.place('n', 90, 200);
    const only = t.symbols().get(t.page.model().placements.get(n)!.symbol)!.pins[0]!.id;
    for (const other of [a, b]) expect(t.connect(pin(n, only), pin(other, '1'))).not.toBeNull();
    const before = [t.state(t.page.doc), t.state(t.p.index)];
    expect(t.connect(pin(n, only), pin(c, '1'), t.page.doc, t.link())).toBeNull();
    expect([t.state(t.page.doc), t.state(t.p.index)]).toEqual(before);
    expect([...S.readIndex(t.p.index).potentials.values()]).toEqual([]);
  });

  it('behandelt den Klick auf ein Leitungsende am Anschluss wie den Anschluss', () => {
    const t = setup(), [f, a, b, c] = t.fuses();
    t.connect(pin(f, '2'), pin(a, '1'));
    t.connect(pin(f, '2'), pin(b, '1'));
    const model = t.page.model();
    const first = [...model.connections.values()][0]!;
    const end = S.connectionRoute(model, t.symbols(), first)![0]!;
    const onEnd: S.WireTarget = { type: 'wire', connection: first.id, point: end };
    expect(S.asPinTarget(model, t.symbols(), onEnd)).toEqual(pin(f, '2'));
    const before = t.state(t.page.doc);
    expect(t.connect(pin(c, '1'), onEnd)).toBeNull();
    expect(t.state(t.page.doc)).toBe(before);
    // Mitten auf der Leitung bleibt der Abzweig erlaubt.
    const path = S.connectionRoute(model, t.symbols(), first)!;
    const mid: S.Pt = [path[1]![0], S.snap((path[0]![1] + path[1]![1]) / 2)];
    expect(t.connect(pin(c, '1'), { type: 'wire', connection: first.id, point: mid })).not.toBeNull();
    expect(t.count(f, '2')).toBe(2);
    expect(t.p.codes('pin-full')).toEqual([]);
  });

  it('zählt je Klemmenseite und meldet die dritte Leitung auch über zwei Seiten', () => {
    const t = setup(), other = t.p.page(t.p.s1, '2');
    const term = t.page.place('klemme', 90, 120), again = other.place('klemme', 90, 120);
    S.setPlain(other.doc, A, { kind: 'placements', id: again, field: 'terminalId' }, t.page.model().placements.get(term)!.terminalId!);
    const [, a, b, c] = t.fuses(), far = t.fuses(other);
    for (const x of [a, b]) expect(t.connect(pin(x, '2'), pin(term, '1'))).not.toBeNull();
    expect(t.connect(pin(c, '2'), pin(term, '1'))).toBeNull();
    // Die andere Seite der Klemme ist frei.
    expect(t.connect(pin(c, '2'), pin(term, '2'))).not.toBeNull();
    expect(t.p.codes('terminal-busy')).toEqual([]);
    // Auf der zweiten Seite ist nur der eigene Stand bekannt; die Prüfung meldet die Summe.
    expect(t.connect(pin(far[1], '2'), pin(again, '1'), other.doc)).not.toBeNull();
    expect(t.p.codes('terminal-busy').map((i) => [i.pageId, i.field])).toEqual([[other.id, '1']]);
    expect(t.p.codes('pin-full')).toEqual([]);
  });

  it('zählt zwei Darstellungen derselben Klemme auf einer Seite zusammen', () => {
    const t = setup(), [, a, b, c] = t.fuses();
    const term = t.page.place('klemme', 90, 200), again = t.page.place('klemme', 130, 200);
    S.setPlain(t.page.doc, A, { kind: 'placements', id: again, field: 'terminalId' }, t.page.model().placements.get(term)!.terminalId!);
    expect(t.connect(pin(a, '2'), pin(term, '1'))).not.toBeNull();
    // Beide Enden an derselben Klemmenseite wären zwei weitere Leiter.
    expect(t.connect(pin(term, '1'), pin(again, '1'))).toBeNull();
    expect(t.connect(pin(b, '2'), pin(again, '1'))).not.toBeNull();
    expect(t.connect(pin(c, '2'), pin(term, '1'))).toBeNull();
  });

  it('nennt die Enden, die wegen der Grenze abweisen', () => {
    const t = setup(), [f, a, b, c] = t.fuses();
    const full = (from: S.WireTarget, to: S.WireTarget) => S.fullEnds(t.page.model(), t.symbols(), from, to);
    const free: S.WireTarget = { type: 'free', point: [20000, 20000] };
    t.connect(pin(f, '2'), pin(a, '1'));
    // Dasselbe Ende zweimal ist kein voller Anschluss.
    expect(full(pin(f, '2'), pin(f, '2'))).toEqual([]);
    t.connect(pin(f, '2'), pin(b, '1'));
    expect(full(pin(f, '2'), free)).toEqual(['from']);
    expect(full(pin(c, '1'), pin(f, '2'))).toEqual(['to']);
    expect(full(pin(f, '2'), pin(f, '2'))).toEqual(['from', 'to']);
    expect(full(pin(c, '1'), free)).toEqual([]);
    // Zwei Darstellungen derselben Klemmenseite: Das Ziel nimmt die Leitung nicht an.
    const term = t.page.place('klemme', 90, 200), again = t.page.place('klemme', 130, 200);
    S.setPlain(t.page.doc, A, { kind: 'placements', id: again, field: 'terminalId' }, t.page.model().placements.get(term)!.terminalId!);
    expect(full(pin(term, '1'), pin(again, '1'))).toEqual([]);
    t.connect(pin(a, '2'), pin(term, '1'));
    expect(full(pin(term, '1'), pin(again, '1'))).toEqual(['to']);
  });

  it('zeichnet beim mehrpoligen Verbinden volle Pole nicht', () => {
    const t = setup();
    const rails = ['L1', 'L2', 'L3'].map((name, i) => t.p.rail(t.page, name, 3000 + i * 750));
    const ls = t.page.place('ls-3p', 100, 150);
    const [a, b] = [t.page.place('sicherung', 200, 120), t.page.place('sicherung', 220, 120)];
    for (const x of [a, b]) t.connect(pin(ls, '3'), pin(x, '1'));
    const plan = S.planPoles(t.page.model(), t.symbols(), S.readIndex(t.p.index), new Map(), { type: 'rail', rail: rails[0]!, x: 10000 }, pin(ls, '1'), 3, []);
    expect(plan.pairs.map((x) => (x.to.target.type === 'pin' ? x.to.target.pin : ''))).toEqual(['1', '5']);
    expect(plan.missing.map((x) => (x.target.type === 'pin' ? x.target.pin : x.target.type))).toEqual(['rail', '3']);
    S.connectPoles(t.page.doc, A, t.symbols(), plan);
    expect(t.page.model().connections.size).toBe(4);
    expect(t.count(ls, '3')).toBe(2);
  });

  it('lässt Schienen und Abzweige unbegrenzt, ohne Hinweis', () => {
    const t = setup();
    const rail = t.p.rail(t.page, 'L1', 3000);
    const placed = t.fuses();
    for (const f of placed) expect(t.connect({ type: 'rail', rail, x: 10000 }, pin(f, '1'))).not.toBeNull();
    const tap = [...t.page.model().junctions.values()][0]!.id;
    expect(S.canConnect(t.page.model(), { type: 'junction', id: tap })).toBe(true);
    expect(t.page.model().connections.size).toBe(4);
    expect(t.p.codes('pin-full')).toEqual([]);
    expect(t.p.codes('terminal-busy')).toEqual([]);
  });

  it('meldet bestehende Überbelegung und löscht nichts, auch nach gleichzeitigem Arbeiten und Einfügen', () => {
    const t = setup(), [f, a, b, c] = t.fuses();
    t.connect(pin(f, '2'), pin(a, '1'));
    const second = new Y.Doc();
    Y.applyUpdate(second, Y.encodeStateAsUpdate(t.page.doc));
    t.connect(pin(f, '2'), pin(b, '1'));
    t.connect(pin(f, '2'), pin(c, '1'), second);
    Y.applyUpdate(t.page.doc, Y.encodeStateAsUpdate(second));
    expect(t.count(f, '2')).toBe(3);
    expect(t.p.codes('pin-full').map((i) => [i.id, i.field, i.pageId])).toEqual([[f, '2', t.page.id]]);
    expect(S.issueText(t.p.codes('pin-full')[0]!)).toBe(`Mehr als 2 Leiter an ${t.page.tag(f)}:2`);
    // Einfügen bleibt vollständig.
    const model = t.page.model();
    const fragment = S.extractFragment(model, t.symbols(), [...model.placements.keys()]);
    const next = t.p.page(t.p.s1, '2');
    S.insertFragment(next.target, A, fragment, [10000, 10000]);
    expect(next.model().connections.size).toBe(3);
    expect(t.page.model().connections.size).toBe(3);
    expect(t.p.codes('pin-full')).toHaveLength(2);
    // Wird eine Leitung gelöscht, verschwindet der Hinweis.
    S.removeElements(t.page.doc, A, [[...t.page.model().connections.keys()][0]!]);
    expect(t.p.codes('pin-full').map((i) => i.pageId)).toEqual([next.id]);
  });
});
