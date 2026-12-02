import { describe, expect, it } from 'vitest';
import * as S from '../src';
import { A, plant } from './plant';

function setup() {
  const p = plant(), page = p.page(p.s1, '12');
  const terminals = () => S.readTerminals(p.s1.doc);
  const insert = (names: string[], purpose = '', at: S.Pt = [10000, 10000], externalUp = false, source: S.Fragment = S.blockFragment(names, purpose, externalUp)) => S.insertFragment(page.target, A, source, at);
  const placed = () => [...page.model().placements.values()].filter((q) => S.isBlockBox(q.symbol)).sort((a, b) => a.pos[0] - b.pos[0] || a.pos[1] - b.pos[1]);
  const strips = () => [...new Set(placed().map((q) => q.deviceId!))];
  const device = (id: string) => S.readDevices(p.s1.doc).get(id)!;
  const own = () => placed().map((q) => terminals().get(q.terminalId!)!);
  return { p, page, terminals, insert, placed, strips, device, own };
}

describe('Klemmenblock: Pfadmitte', () => {
  it.each([
    ['L1 L2 L3 N PE', 500], ['L1 L2 L3 PE', 500], ['L N PE', 0], ['N PE', 250], ['1 2 3', 500], ['1 2 3 4', 750], ['L2 L3', 0], ['L3', -500],
  ])('Block «%s» legt pathX %i', (text, x) => {
    expect(S.blockFragment(text.split(' '), '', false).pathX).toBe(x);
  });
  it('zeichnet das Kästchen 5 × 5 mm', () => {
    expect(S.BLOCK_BOX.version).toBe(2);
    expect(S.BLOCK_BOX.pins.map((p) => p.y)).toEqual([-250, 250]);
  });
  it('erkennt alte und neue Kästchen als Block', () => {
    expect(S.isBlockBox('basis:klemmenkasten@1')).toBe(true);
    expect(S.isBlockBox('basis:klemmenkasten@2')).toBe(true);
    expect(S.isBlockBox(S.symbolKey(S.BLOCK_BOX))).toBe(true);
    expect(S.isBlockBox('basis:klemme@1')).toBe(false);
  });
});

describe('Klemmenblock: Kopie mit Pfadmitte', () => {
  const copy = (s: ReturnType<typeof setup>, ids = [...s.page.model().placements.keys()]) => S.extractFragment(s.page.model(), S.readSymbols(s.p.index), ids, S.readDevices(s.p.s1.doc), s.terminals());
  it('ein kopierter Block rastet wie frisch gesetzt ein', () => {
    const s = setup();
    s.insert(['L1', 'L2', 'L3', 'N', 'PE'], '', [10000, 10000], true);
    expect(copy(s).pathX).toBe(500);
    expect(copy(s).pathX).toBe(S.blockFragment(['L1', 'L2', 'L3', 'N', 'PE'], '', false).pathX);
  });
  it('Namen gelten unabhängig von Gross- und Kleinschreibung', () => {
    expect(S.blockFragment(['l1', 'l2', 'l3'], '', false).pathX).toBe(500);
    expect(S.blockFragment(['l2', 'l3'], '', false).pathX).toBe(0);
    expect(S.blockFragment(['l', 'n', 'pe'], '', false).pathX).toBe(0);
  });
  it('eine Spalte aus LS und Block richtet sich nach dem LS, nicht nach dem ersten Kästchen', () => {
    const s = setup();
    const ls = S.LIBRARY.find((x) => x.id === 'basis:ls-3p-nt')!;
    S.insertFragment(s.page.target, A, S.symbolFragment(ls), [10000, 8000]);
    s.insert(['L1', 'L2', 'L3', 'N', 'PE'], '', [9500, 10000]);
    const model = s.page.model();
    expect(S.columnOffset(model.placements.values(), S.readSymbols(s.p.index))).toBe(10000);
    expect(copy(s).pathX).toBe(500);
  });
  it('ein einzelnes kopiertes Symbol trägt keine feste Pfadmitte, damit sie der Drehung vor dem Absetzen folgt', () => {
    const s = setup();
    const ls = S.LIBRARY.find((x) => x.id === 'basis:ls-3p-nt')!;
    S.insertFragment(s.page.target, A, S.symbolFragment(ls), [10000, 8000]);
    expect(copy(s).pathX).toBeUndefined();
  });
  it('ein einzelnes Gerät mit Pfadmitte neben dem Einfügepunkt folgt beim Drehen columnOffset', () => {
    const s = setup();
    const box = S.LOXONE_LIBRARY.find((x) => x.pathX !== undefined && x.pathX !== 0)!;
    S.insertFragment(s.page.target, A, S.symbolFragment(box), [20000, 8000]);
    const fragment = copy(s);
    const symbols = new Map(fragment.symbols.map((x) => [S.symbolKey(x), x]));
    const offset = (rot: S.Rot) => fragment.pathX ?? S.columnOffset(fragment.placements.map((p) => ({ ...p, rot })), symbols);
    expect(offset(0)).not.toBe(offset(180));
  });
});

describe('Klemmenblock: Namen', () => {
  it('trennt an Leerzeichen und prüft Anzahl, Länge und Doppelte', () => {
    expect(S.parseBlockNames('L N  1 2 DA+ DA- PE ')).toEqual({ names: ['L', 'N', '1', '2', 'DA+', 'DA-', 'PE'], problem: null, duplicates: [] });
    expect(S.parseBlockNames('   ')).toMatchObject({ names: [], problem: 'empty' });
    expect(S.parseBlockNames(Array.from({ length: S.BLOCK_MAX + 1 }, (_, i) => String(i)).join(' '))).toMatchObject({ problem: 'many' });
    expect(S.parseBlockNames(`L ${'x'.repeat(S.BLOCK_NAME_MAX + 1)}`)).toMatchObject({ problem: 'long' });
    expect(S.parseBlockNames('L N L PE N')).toMatchObject({ problem: 'duplicate', duplicates: ['L', 'N'] });
    expect(S.parseBlockNames(Array.from({ length: S.BLOCK_MAX }, (_, i) => String(i)).join(' ')).problem).toBeNull();
  });
  it('Vorlagen sind gültig', () => {
    expect(S.BLOCK_TEMPLATES.map((t) => t.names.join(' '))).toEqual(['L N PE', 'L1 L2 L3 PE', 'L1 L2 L3 N PE']);
    for (const t of S.BLOCK_TEMPLATES) expect(S.parseBlockNames(t.names.join(' ')).problem).toBeNull();
  });
});

describe('Klemmenblock: Einfügen', () => {
  it('legt eine eigene Leiste mit echten Klemmen an: Name als Nummer, N und PE mit Klemmenart, Zweck an der Leiste', () => {
    const s = setup();
    s.insert(['L1', 'L2', 'L3', 'N', 'PE'], 'VCC 112T Multikocher');
    expect(s.strips()).toHaveLength(1);
    expect(s.own().map((t) => [t.number.value, t.kind, t.number.mode])).toEqual([['L1', 'standard', 'manual'], ['L2', 'standard', 'manual'], ['L3', 'standard', 'manual'], ['N', 'n', 'manual'], ['PE', 'pe', 'manual']]);
    const strip = s.device(s.strips()[0]!);
    expect([strip.tag.value, strip.data?.purpose?.value]).toEqual(['-12X3', 'VCC 112T Multikocher']);
    expect(S.readIndex(s.p.index).potentials.size).toBe(0);
  });
  it('stellt die Kästchen im Abstand von 5 mm nebeneinander; extern oben dreht sie um 180 Grad', () => {
    for (const [up, rot] of [[false, 0], [true, 180]] as const) {
      const s = setup();
      s.insert(['L', 'N', 'PE'], '', [10000, 10000], up);
      expect(s.placed().map((q) => [q.pos[0] - 10000, q.pos[1] - 10000, q.rot])).toEqual([[0, 0, rot], [500, 0, rot], [1000, 0, rot]]);
      const model = s.page.model(), symbols = S.readSymbols(s.p.index);
      for (const q of s.placed()) expect(S.resolveEndpoint(model, symbols, { placement: q.id, pin: '2' })!.dir).toBe(up ? 'up' : 'down');
    }
  });
  it('jeder Block ist eine neue Leiste mit eigenem Kennzeichen, auch beim zweiten Einfügen', () => {
    const s = setup();
    s.insert(['L', 'N', 'PE']);
    s.insert(['L', 'N', 'PE'], '', [20000, 10000]);
    const tags = s.strips().map((id) => s.device(id).tag.value);
    expect(tags).toHaveLength(2);
    expect(new Set(tags).size).toBe(2);
  });
  it('Kopieren erzeugt eine neue Leiste mit denselben Namen, Zweck und Klemmenart', () => {
    const s = setup();
    s.insert(['L1', 'N', 'PE'], 'Küche');
    const copy = S.extractFragment(s.page.model(), S.readSymbols(s.p.index), s.placed().map((q) => q.id), S.readDevices(s.p.s1.doc), s.terminals());
    s.insert([], '', [20000, 10000], false, copy);
    expect(s.strips()).toHaveLength(2);
    const [a, b] = s.strips().map((id) => ({ tag: s.device(id).tag.value, purpose: s.device(id).data?.purpose?.value, names: [...s.terminals().values()].filter((t) => t.stripId === id).sort((x, y) => (x.order < y.order ? -1 : 1)).map((t) => `${t.number.value}:${t.kind}`) }));
    expect(a!.tag).not.toBe(b!.tag);
    expect([b!.purpose, b!.names]).toEqual(['Küche', ['L1:standard', 'N:n', 'PE:pe']]);
    expect(b!.names).toEqual(a!.names);
  });
  it('eine gewöhnliche Klemme bleibt eine gewöhnliche Klemme und zählt weiter, ohne die Namen des Blocks zu stören', () => {
    const s = setup();
    s.insert(['L', 'N']);
    const single = S.insertFragment(s.page.target, A, S.symbolFragment(S.LIBRARY.find((x) => x.id === 'basis:klemme')!), [30000, 10000]);
    const placement = s.page.model().placements.get(single.ids[0]!)!;
    expect(S.isBlockBox(placement.symbol)).toBe(false);
    expect(s.terminals().get(placement.terminalId!)!.number.value).toBe('1');
  });
});

describe('Klemmenblock: Gruppen', () => {
  it('nur nebeneinanderliegende Kästchen derselben Leiste gehören zusammen', () => {
    const s = setup();
    s.insert(['A', 'B', 'C'], '', [10000, 10000]);
    s.insert(['D', 'E'], '', [20000, 10000]);
    const model = s.page.model();
    const groups = S.blockGroups([...model.placements.values()].filter((q) => S.isBlockBox(q.symbol)), (q) => q.deviceId, (q) => q.pos);
    expect(groups.map((g) => g.length).sort()).toEqual([2, 3]);
    const first = s.placed()[0]!;
    expect(S.blockMembers(model, first.id)).toHaveLength(3);
    const lone = [...model.placements.values()].find((q) => !S.isBlockBox(q.symbol));
    expect(lone).toBeUndefined();
    expect(S.blockMembers(model, 'unbekannt')).toEqual(['unbekannt']);
  });
  it('eine Lücke trennt die Gruppe, auch bei derselben Leiste', () => {
    const items = [{ d: 'x', pos: [0, 0] as S.Pt }, { d: 'x', pos: [500, 0] as S.Pt }, { d: 'x', pos: [1500, 0] as S.Pt }, { d: 'x', pos: [500, 500] as S.Pt }];
    const groups = S.blockGroups(items, (i) => i.d, (i) => i.pos);
    expect(groups.map((g) => g.length).sort()).toEqual([1, 3]);
  });
});

describe('Klemmenblock: Löschen und Drehen', () => {
  it('Drehen wendet den Block um 180 Grad, Spiegeln ändert nichts', () => {
    const s = setup();
    s.insert(['L', 'N']);
    const ids = s.placed().map((q) => q.id);
    S.orientElements(s.page.doc, A, ids, 'rotate');
    expect(s.placed().map((q) => [q.rot, q.mirror])).toEqual([[180, false], [180, false]]);
    S.orientElements(s.page.doc, A, ids, 'mirror');
    expect(s.placed().map((q) => [q.rot, q.mirror])).toEqual([[180, false], [180, false]]);
  });
  it('deleteStrip löscht die Leiste samt Klemmen weich', () => {
    const s = setup();
    s.insert(['L', 'N']);
    const strip = s.strips()[0]!;
    const applied = S.deleteStrip(s.p.s1.doc, A, strip);
    expect(s.device(strip).deleted).toBe(true);
    expect([...s.terminals().values()].every((t) => t.deleted)).toBe(true);
    S.undoCommand(A, applied);
    expect(s.device(strip).deleted).toBe(false);
    expect([...s.terminals().values()].every((t) => !t.deleted)).toBe(true);
  });
});

describe('Klemmenblock: Anzeige', () => {
  it('Nummer im Kästchen, Kennzeichen links vom ersten, Zweck mittig darunter; beides verschiebbar', () => {
    const s = setup();
    s.insert(['L1', 'L2', 'L3'], 'Kombi Dämpfer');
    const project = s.p.project();
    const [first, second] = s.placed();
    const note = (id: string) => (project.annotations.get(id) ?? []).map((a) => [a.key, a.shape.text, a.shape.anchor, a.shape.at[0] - 10000, a.shape.at[1] - 10000] as const);
    expect(note(first!.id)).toEqual([['tag', '-12X3', 'end', -400, 100], ['purpose', 'Kombi Dämpfer', 'middle', 500, 675]]);
    expect(note(second!.id)).toEqual([]);
    expect(S.LABEL_KEY.test('purpose')).toBe(true);
  });
  it('Zweck unter alten Kästchen (7,5 mm hoch) bleibt, wo er war', () => {
    const s = setup();
    const fresh = S.blockFragment(['1', '2'], 'Alt', false);
    const old: S.SymbolDef = { ...S.BLOCK_BOX, version: 1, pins: S.BLOCK_BOX.pins.map((p) => ({ ...p, y: p.y * 2 })) };
    s.insert(['1', '2'], 'Alt', [10000, 10000], false, { ...fresh, symbols: [old], placements: fresh.placements.map((q) => ({ ...q, symbol: S.symbolKey(old) })) });
    const [first] = s.placed();
    expect(first!.symbol).toBe('basis:klemmenkasten@1');
    const purpose = (s.p.project().annotations.get(first!.id) ?? []).find((a) => a.key === 'purpose');
    expect(purpose?.shape.at[1]).toBe(10000 + 800);
  });
  it.each([[3, 2, 800], [11, 1, 675]])('Zweck richtet sich nach der Höhe des Kästchens, nicht nach der Version (Version %i)', (version, scale, below) => {
    const s = setup();
    const fresh = S.blockFragment(['1', '2'], 'Zweck', false);
    const box: S.SymbolDef = { ...S.BLOCK_BOX, version, pins: S.BLOCK_BOX.pins.map((p) => ({ ...p, y: p.y * scale })) };
    s.insert(['1', '2'], 'Zweck', [10000, 10000], false, { ...fresh, symbols: [box], placements: fresh.placements.map((q) => ({ ...q, symbol: S.symbolKey(box) })) });
    const [first] = s.placed();
    const purpose = (s.p.project().annotations.get(first!.id) ?? []).find((a) => a.key === 'purpose');
    expect(purpose?.shape.at[1]).toBe(10000 + below);
  });
  it('das Kästchen zeigt die Nummer, ein langer Name wird kleiner und zuletzt gekürzt', () => {
    const s = setup();
    s.insert(['L1', 'Steuerspannung24V']);
    const symbols = S.readSymbols(s.p.index), [a, b] = s.placed();
    const inside = (q: S.Placement, name: string) => S.placementShapes(q, symbols.get(q.symbol), name).flatMap((g) => (g.t === 'text' ? [g] : []));
    const short = inside(a!, 'L1'), long = inside(b!, 'Steuerspannung24V');
    expect(short.map((g) => [g.text, g.anchor])).toEqual([['L1', 'middle']]);
    expect(long).toHaveLength(1);
    expect(long[0]!.size).toBeLessThan(short[0]!.size);
    expect(S.textWidth(long[0]!.text, long[0]!.size)).toBeLessThanOrEqual(450);
    expect(long[0]!.text.endsWith('…')).toBe(true);
    // Auch gedreht bleibt der Text waagrecht und in der Mitte.
    expect(inside({ ...a!, rot: 180 }, 'L1')[0]!.at).toEqual(short[0]!.at);
  });
  it('placementTag liefert für Kästchen nur die Nummer, sonst das volle Kennzeichen', () => {
    const s = setup();
    s.insert(['L1']);
    const q = s.placed()[0]!, devices = S.readDevices(s.p.s1.doc);
    expect(S.placementTag(q, devices, s.terminals())).toBe('L1');
    const single = S.insertFragment(s.page.target, A, S.symbolFragment(S.LIBRARY.find((x) => x.id === 'basis:klemme')!), [30000, 10000]);
    expect(S.placementTag(s.page.model().placements.get(single.ids[0]!)!, devices, S.readTerminals(s.p.s1.doc))).toMatch(/^-12X\d:\d+$/);
  });
});

describe('Klemmenblock bearbeiten', () => {
  const edit = (s: ReturnType<typeof setup>) => ({ pageDoc: s.page.doc, locationDoc: s.p.s1.doc, locationId: s.p.s1.id });
  const row = (s: ReturnType<typeof setup>) => s.placed().map((q) => ({ x: q.pos[0] - 10000, n: s.terminals().get(q.terminalId!)!.number.value, k: s.terminals().get(q.terminalId!)!.kind }));
  /** Namen der Klemmen der Leiste in ihrer Reihenfolge. */
  const stripOrder = (s: ReturnType<typeof setup>) => S.stripTerminals(s.p.s1.doc, s.strips()[0]!).map((t) => t.number.value);

  it('fügt nach einem Kästchen ein: die folgenden rücken nach rechts, Leitungen bleiben an ihren Klemmen', () => {
    const s = setup();
    s.insert(['L1', 'L3']);
    const [a, c] = s.placed();
    const lone = s.page.place('ls-1p', 50, 40);
    s.page.wire(lone, '2', c!.id, '1');
    const made = S.insertBlockTerminal(edit(s), A, a!.id, 'after', 'L2')!;
    expect(made).not.toBeNull();
    expect(row(s)).toEqual([{ x: 0, n: 'L1', k: 'standard' }, { x: 500, n: 'L2', k: 'standard' }, { x: 1000, n: 'L3', k: 'standard' }]);
    expect(stripOrder(s)).toEqual(['L1', 'L2', 'L3']);
    const model = s.page.model();
    expect([...model.connections.values()].filter((w) => 'placement' in w.b && w.b.placement === c!.id)).toHaveLength(1);
    expect(model.placements.get(c!.id)!.pos[0]).toBe(11000);
    expect(model.placements.get(made.id)!.deviceId).toBe(s.strips()[0]);
    expect(S.blockMembers(model, a!.id)).toHaveLength(3);
  });
  it('fügt vor dem ersten und hinter dem letzten ein, N und PE bekommen die Klemmenart', () => {
    const s = setup();
    s.insert(['L']);
    const first = s.placed()[0]!;
    S.insertBlockTerminal(edit(s), A, first.id, 'before', 'N');
    S.insertBlockTerminal(edit(s), A, s.placed().at(-1)!.id, 'after', 'PE');
    expect(row(s)).toEqual([{ x: 0, n: 'N', k: 'n' }, { x: 500, n: 'L', k: 'standard' }, { x: 1000, n: 'PE', k: 'pe' }]);
    expect(stripOrder(s)).toEqual(['N', 'L', 'PE']);
    expect(s.placed()[1]!.id).toBe(first.id);
  });
  it('weist ungültige, doppelte und zu viele Namen ab und ändert nichts', () => {
    const s = setup();
    s.insert(['L', 'N']);
    const id = s.placed()[0]!.id;
    for (const bad of ['', 'L', 'a b', 'x'.repeat(S.BLOCK_NAME_MAX + 1)]) expect(S.insertBlockTerminal(edit(s), A, id, 'after', bad), bad).toBeNull();
    expect(row(s)).toHaveLength(2);
    const full = setup();
    full.insert(Array.from({ length: S.BLOCK_MAX }, (_, i) => `K${i}`));
    expect(S.insertBlockTerminal(edit(full), A, full.placed()[0]!.id, 'after', 'Neu')).toBeNull();
    expect(full.placed()).toHaveLength(S.BLOCK_MAX);
  });
  it('tauscht mit dem Nachbarn samt Reihenfolge der Leiste; am Rand geschieht nichts', () => {
    const s = setup();
    s.insert(['A', 'B', 'C']);
    const [a, b] = s.placed();
    expect(S.moveBlockTerminal(edit(s), A, a!.id, -1)).toBeNull();
    expect(S.moveBlockTerminal(edit(s), A, s.placed()[2]!.id, 1)).toBeNull();
    expect(S.moveBlockTerminal(edit(s), A, b!.id, -1)).not.toBeNull();
    expect(row(s).map((r) => r.n)).toEqual(['B', 'A', 'C']);
    expect(stripOrder(s)).toEqual(['B', 'A', 'C']);
  });
  it('entfernt Kästchen und Klemme, der Rest rückt nach links, Rückgängig stellt alles her', () => {
    const s = setup();
    s.insert(['A', 'B', 'C']);
    const [, b] = s.placed();
    expect(S.removeBlockTerminal(edit(s), A, 'unbekannt')).toBeNull();
    const done = S.removeBlockTerminal(edit(s), A, b!.id)!;
    expect(row(s)).toEqual([{ x: 0, n: 'A', k: 'standard' }, { x: 500, n: 'C', k: 'standard' }]);
    expect(stripOrder(s)).toEqual(['A', 'C']);
    S.undoCommand(A, done);
    expect(row(s).map((r) => [r.x, r.n])).toEqual([[0, 'A'], [500, 'B'], [1000, 'C']]);
    expect(stripOrder(s)).toEqual(['A', 'B', 'C']);
  });
  it('das letzte Kästchen lässt sich nicht einzeln entfernen', () => {
    const s = setup();
    s.insert(['A']);
    expect(S.removeBlockTerminal(edit(s), A, s.placed()[0]!.id)).toBeNull();
  });
  it('benennt um, prüft Namen und setzt die Klemmenart', () => {
    const s = setup();
    s.insert(['A', 'B']);
    const [a, b] = s.placed();
    expect(S.renameBlockTerminal(s.p.s1.doc, A, b!.terminalId!, 'A')).toBeNull();
    expect(S.renameBlockTerminal(s.p.s1.doc, A, b!.terminalId!, 'x y')).toBeNull();
    expect(S.renameBlockTerminal(s.p.s1.doc, A, a!.terminalId!, 'A')).not.toBeNull();
    S.renameBlockTerminal(s.p.s1.doc, A, b!.terminalId!, 'PE');
    expect(row(s)).toEqual([{ x: 0, n: 'A', k: 'standard' }, { x: 500, n: 'PE', k: 'pe' }]);
    S.renameBlockTerminal(s.p.s1.doc, A, b!.terminalId!, 'L2');
    expect(row(s)[1]).toEqual({ x: 500, n: 'L2', k: 'standard' });
  });
  it('ein senkrecht gestapelter Block ist keine Reihe und lässt sich hier nicht umbauen', () => {
    const s = setup();
    s.insert(['A', 'B']);
    const [a, b] = s.placed();
    S.moveElements(s.page.doc, A, [b!.id], [-500, 500]);
    expect(S.blockMembers(s.page.model(), a!.id)).toHaveLength(2);
    expect(S.blockRow(s.page.model(), a!.id)).toBeNull();
    expect(S.insertBlockTerminal(edit(s), A, a!.id, 'after', 'C')).toBeNull();
    expect(S.moveBlockTerminal(edit(s), A, a!.id, 1)).toBeNull();
    expect(S.removeBlockTerminal(edit(s), A, a!.id)).toBeNull();
  });
});
