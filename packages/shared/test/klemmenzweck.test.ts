import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import * as S from '../src';
import { A, plant } from './plant';

describe('Verwendungszweck je Klemme, Schemaversion 12', () => {
  it('liest Version 11 unverändert, Klemmen ohne eigenen Zweck', () => {
    const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v11.voltaro', import.meta.url))));
    const index = S.readIndex(docs.index);
    expect([index.invalid, index.schemaVersion]).toEqual([[], S.SCHEMA_VERSION]);
    const terminals = [...docs.locations.values()].flatMap((d) => [...S.readTerminals(d).values()]);
    expect(terminals.length).toBeGreaterThan(0);
    for (const t of terminals) expect(t.purpose.value).toBe('');
  });

  it('speichert den eigenen Zweck flach und nimmt ihn mit Rückgängig zurück', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const k = page.place('klemme', 50, 50);
    const id = page.model().placements.get(k)!.terminalId!;
    const applied = S.setValue(p.s1.doc, A, { kind: 'terminals', id, field: 'purpose' }, 'Reserve');
    expect(S.readTerminals(p.s1.doc).get(id)!.purpose).toMatchObject({ value: 'Reserve', mode: 'manual' });
    expect(S.isLazyField('terminals', 'purpose')).toBe(true);
    S.undoCommand(A, applied);
    expect(S.readTerminals(p.s1.doc).get(id)!.purpose.value).toBe('');
  });
});

describe('Verwendungszweck der Klemme aus dem Schutzorgan', () => {
  const setup = () => {
    const p = plant(), one = p.page(p.s1, '1');
    const symbols = () => S.readSymbols(p.index);
    const purpose = (page: typeof one, placement: string, text: string) =>
      S.setValue(p.s1.doc, A, { kind: 'devices', id: page.model().placements.get(placement)!.deviceId!, field: 'purpose' }, text);
    const terminal = (page: typeof one, placement: string) => page.model().placements.get(placement)!.terminalId!;
    const of = (page: typeof one, placement: string) => p.project().terminalPurpose(terminal(page, placement));
    return { p, one, symbols, purpose, terminal, of };
  };

  it('direkt, über eine zweite Klemme und über einen Verbindungspunkt', () => {
    const t = setup();
    const ls = t.one.place('ls-1p', 50, 50), k1 = t.one.place('klemme', 50, 100), k2 = t.one.place('klemme', 50, 150), k3 = t.one.place('klemme', 100, 150);
    t.purpose(t.one, ls, 'Steckdosen Küche');
    t.one.wire(ls, '2', k1, '1');
    t.one.wire(k1, '2', k2, '1');
    const j = S.createJunction(t.one.doc, A, [10000, 12000]).id;
    S.connect(t.one.doc, A, t.symbols(), { type: 'pin', placement: k1, pin: '2' }, { type: 'junction', id: j });
    S.connect(t.one.doc, A, t.symbols(), { type: 'junction', id: j }, { type: 'pin', placement: k3, pin: '1' });
    for (const k of [k1, k2, k3]) expect(t.of(t.one, k)).toEqual({ text: 'Steckdosen Küche', derived: true });
    // Ändert sich der Zweck am LS, folgt die Klemme.
    t.purpose(t.one, ls, 'Licht Bad');
    expect(t.of(t.one, k2).text).toBe('Licht Bad');
  });

  it('nicht durch andere Geräte und nicht über Schienen', () => {
    const t = setup();
    const ls = t.one.place('ls-1p', 50, 50), s = t.one.place('schliesser', 50, 100), k = t.one.place('klemme', 50, 150);
    t.purpose(t.one, ls, 'Motor');
    t.one.wire(ls, '2', s, '13');
    t.one.wire(s, '14', k, '1');
    expect(t.of(t.one, k)).toEqual({ text: '', derived: true });
    const rail = t.p.rail(t.one, 'L1', 25000);
    const [ls2, k2] = [t.one.place('ls-1p', 150, 200), t.one.place('klemme', 200, 200)];
    t.purpose(t.one, ls2, 'Licht');
    t.one.tap(rail, 15000, ls2, '1');
    t.one.tap(rail, 20000, k2, '1');
    expect(t.of(t.one, k2).text).toBe('');
  });

  it('über eine verknüpfte Abbruchstelle auf eine andere Seite', () => {
    const t = setup();
    const two = t.p.page(t.p.s1, '2');
    const ls = t.one.place('ls-1p', 50, 50), out = t.one.place('abbruch', 50, 100);
    const back = two.place('abbruch', 50, 50), k = two.place('klemme', 50, 100);
    t.purpose(t.one, ls, 'Aussenbeleuchtung');
    t.one.wire(ls, '2', out, '1');
    two.wire(back, '1', k, '1');
    S.setValue(two.doc, A, { kind: 'placements', id: back, field: 'ref' }, S.linkValue(t.one.id, out));
    expect(t.of(two, k).text).toBe('Aussenbeleuchtung');
  });

  it('eigener Text übersteuert, leer gilt wieder der abgeleitete; zwei Schutzorgane in Blattreihenfolge', () => {
    const t = setup();
    const [a, b, k] = [t.one.place('ls-1p', 50, 50), t.one.place('ls-1p', 100, 50), t.one.place('klemme', 75, 120)];
    t.purpose(t.one, a, 'Küche');
    t.purpose(t.one, b, 'Bad');
    t.one.wire(a, '2', k, '1');
    t.one.wire(b, '2', k, '2');
    expect(t.of(t.one, k)).toEqual({ text: 'Küche / Bad', derived: true });
    S.setValue(t.p.s1.doc, A, { kind: 'terminals', id: t.terminal(t.one, k), field: 'purpose' }, 'Reserve');
    expect(t.of(t.one, k)).toEqual({ text: 'Reserve', derived: false });
    S.setValue(t.p.s1.doc, A, { kind: 'terminals', id: t.terminal(t.one, k), field: 'purpose' }, '');
    expect(t.of(t.one, k)).toEqual({ text: 'Küche / Bad', derived: true });
    // «Fixierung aufheben» gibt ebenfalls frei.
    S.setValue(t.p.s1.doc, A, { kind: 'terminals', id: t.terminal(t.one, k), field: 'purpose' }, 'Reserve');
    S.unlockValue(t.p.s1.doc, A, { kind: 'terminals', id: t.terminal(t.one, k), field: 'purpose' });
    expect(t.of(t.one, k)).toEqual({ text: 'Küche / Bad', derived: true });
  });
});

describe('Verwendungszweck der Klemme im Schema', () => {
  it('steht rechts neben einer einzelnen Klemme, verschiebbar; Kästchen eines Klemmenblocks zeigen ihn nicht', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const ls = page.place('ls-1p', 50, 50), k = page.place('klemme', 50, 100);
    S.setValue(p.s1.doc, A, { kind: 'devices', id: page.model().placements.get(ls)!.deviceId!, field: 'purpose' }, 'Steckdosen Küche');
    page.wire(ls, '2', k, '1');
    const note = p.project().annotations.get(k)?.find((a) => a.key === 'purpose');
    expect(note?.shape).toMatchObject({ text: 'Steckdosen Küche', at: [5300, 10080], anchor: 'start' });
    expect(S.LABEL_KEY.test('purpose')).toBe(true);
    // Ohne Zweck keine Beschriftung.
    const lone = page.place('klemme', 150, 100);
    expect(p.project().annotations.get(lone)?.some((a) => a.key === 'purpose') ?? false).toBe(false);
    // Kästchen eines Blocks: Zweck nur in Klemmenplan und Eigenschaften, im Schema bleibt der Zweck des Blocks.
    S.insertFragment(page.target, A, S.blockFragment(['1', '2'], 'Abgänge', false), [30000, 10000]);
    const box = [...page.model().placements.values()].find((q) => S.isBlockBox(q.symbol))!;
    page.wire(ls, '2', box.id, '1');
    expect(p.project().terminalPurpose(box.terminalId!).text).toBe('Steckdosen Küche');
    expect((p.project().annotations.get(box.id) ?? []).filter((a) => a.key === 'purpose').map((a) => a.shape.text)).toEqual(['Abgänge']);
  });
});

describe('Verwendungszweck im Klemmenplan', () => {
  it('eigene Spalte «Zweck» am Ende, eigener Text vor abgeleitetem', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const ls = page.place('ls-1p', 50, 50), k = page.place('klemme', 50, 100), r = page.place('klemme', 100, 100);
    S.setValue(p.s1.doc, A, { kind: 'devices', id: page.model().placements.get(ls)!.deviceId!, field: 'purpose' }, 'Steckdosen Küche');
    page.wire(ls, '2', k, '1');
    const strip = page.model().placements.get(k)!.deviceId!;
    S.setValue(p.s1.doc, A, { kind: 'terminals', id: page.model().placements.get(r)!.terminalId!, field: 'purpose' }, 'Reserve Garten');
    // Beide Klemmen landen in derselben Leiste.
    expect(page.model().placements.get(r)!.deviceId).toBe(strip);
    const rows = S.terminalPlan(p.project(), strip);
    expect(rows.map((row) => row.purpose)).toEqual([{ text: 'Steckdosen Küche', derived: true }, { text: 'Reserve Garten', derived: false }]);
    const texts = (sheet: { shapes: S.Shape[] }) => sheet.shapes.flatMap((s) => (s.t === 'text' ? [s] : []));
    const sheet = S.terminalPlanSheets(S.terminalPlan(p.project(), strip), { project: '', plant: '', location: '' }, '-X1')[0]!;
    const head = texts(sheet).find((t) => t.text === 'Zweck')!, value = texts(sheet).find((t) => t.text === 'Steckdosen Küche')!;
    expect(head.at[0]).toBe(value.at[0]);
    // Letzte Spalte, innerhalb der Linien des Plans.
    expect(Math.max(...texts(sheet).filter((t) => t.at[1] < head.at[1] + 1).map((t) => t.at[0]))).toBe(head.at[0]);
    expect(head.at[0]).toBeLessThan(41000);
  });
});

describe('Zweck unter dem Klemmenblock', () => {
  it('übernimmt den Zweck der Kästchen, wenn die Leiste keinen eigenen hat; ein eigener Text übersteuert', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const device = (id: string) => page.model().placements.get(id)!.deviceId!;
    const [a, b] = [page.place('ls-1p', 50, 50), page.place('ls-1p', 100, 50)];
    S.setValue(p.s1.doc, A, { kind: 'devices', id: device(a), field: 'purpose' }, 'Licht Allgemein');
    S.setValue(p.s1.doc, A, { kind: 'devices', id: device(b), field: 'purpose' }, 'Licht Korridor');
    S.insertFragment(page.target, A, S.blockFragment(['L1', 'L2', 'N', 'PE'], '', false), [30000, 20000]);
    const boxes = [...page.model().placements.values()].filter((q) => S.isBlockBox(q.symbol)).sort((x, y) => x.pos[0] - y.pos[0]);
    const shown = () => boxes.flatMap((q) => (p.project().annotations.get(q.id) ?? []).filter((n) => n.key === 'purpose').map((n) => n.shape.text));
    expect(shown()).toEqual([]);
    page.wire(a, '2', boxes[0]!.id, '1');
    page.wire(a, '2', boxes[2]!.id, '1');
    expect(shown()).toEqual(['Licht Allgemein']);
    page.wire(b, '2', boxes[1]!.id, '1');
    expect(shown()).toEqual(['Licht Allgemein / Licht Korridor']);
    expect(p.project().blockPurpose(boxes.map((q) => q.terminalId!))).toBe('Licht Allgemein / Licht Korridor');
    // Steht dort, wo der Zweck der Leiste stünde: mittig unter dem Block.
    const strip = boxes[0]!.deviceId!;
    const at = () => p.project().annotations.get(boxes[0]!.id)!.find((n) => n.key === 'purpose')!.shape.at;
    const derivedAt = at();
    S.setValue(p.s1.doc, A, { kind: 'devices', id: strip, field: 'purpose' }, 'Abgänge');
    expect(shown()).toEqual(['Abgänge']);
    expect(at()).toEqual(derivedAt);
    S.setValue(p.s1.doc, A, { kind: 'devices', id: strip, field: 'purpose' }, '');
    expect(shown()).toEqual(['Licht Allgemein / Licht Korridor']);
  });
});
