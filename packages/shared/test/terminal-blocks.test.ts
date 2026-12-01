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
    expect(note(first!.id)).toEqual([['tag', '-12X3', 'end', -400, 100], ['purpose', 'Kombi Dämpfer', 'middle', 500, 800]]);
    expect(note(second!.id)).toEqual([]);
    expect(S.LABEL_KEY.test('purpose')).toBe(true);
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
