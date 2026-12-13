import { describe, expect, it } from 'vitest';
import * as S from '../src';
import { A, plant } from './plant';

/** RJ45-Buchse als Klemme (Entwurf 2026-12-08-rj45-design.md): einpolig, eine Linie steht für das ganze Kabel. */
const rj45 = () => S.LIBRARY.find((s) => s.id === 'basis:rj45');

describe('RJ45-Buchse', () => {
  it('Gruppe, Kennbuchstabe, Anschlüsse, Herkunft', () => {
    const s = rj45();
    expect(s).toBeDefined();
    expect([s!.name, s!.category, s!.letter, s!.review, s!.source, s!.version, s!.pathX]).toEqual(['RJ45-Buchse', 'Klemmen und Stecker', 'X', 'unverified', 'Voltaro, eigene Zeichnung', 1, 0]);
    expect(s!.pins.map((p) => [p.id, p.name, p.x, p.y, p.dir])).toEqual([['1', '1', 0, -250, 'up'], ['2', '2', 0, 250, 'down']]);
    expect(S.symbolSchema.safeParse(s).success).toBe(true);
  });

  it('Zeichnung im Kästchen 5 × 5 mm, Kennzeichen links davon', () => {
    const s = rj45()!;
    const pts = s.geometry.flatMap((g) => (g.t === 'line' ? g.pts : []));
    expect(s.geometry.every((g) => g.t === 'line')).toBe(true);
    expect([Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))]).toEqual([-250, 250, -250, 250]);
    expect(s.tagAt!.at[0]).toBeLessThan(-250 - 50);
    expect(s.tagAt!.anchor).toBe('end');
  });

  it('ist eine Klemme und führt das Potenzial von 1 nach 2', () => {
    expect(S.keyFunction('basis:rj45@1')).toBe('terminal');
    expect(S.symbolFunction(rj45())).toBe('terminal');
    expect(S.passThrough('basis:rj45@1')).toEqual([['1', '2']]);
    expect(S.isBlockBox('basis:rj45@1')).toBe(false);
  });

  it('ist je Buchse ein eigenes Betriebsmittel, benannt nach Seite und Pfad; am Symbol steht nur das Kennzeichen (Auftraggeber, 13.12.2026)', () => {
    const p = plant(), one = p.page(p.s1, '1'), two = p.page(p.s1, '2');
    const k = one.place('klemme', 50, 100), a = one.place('rj45', 55, 100), b = one.place('rj45', 60, 100), c = two.place('rj45', 55, 100);
    // Jede Buchse hat ihre eigene Leiste mit einer Klemme; die Seitenzahl steht im Kennzeichen, die zweite im selben Pfad erhält `.1`.
    expect(new Set([one.stripOf(k), one.stripOf(a), one.stripOf(b), two.stripOf(c)]).size).toBe(4);
    expect([one.tag(k), one.tag(a), one.tag(b), two.tag(c)]).toEqual(['-1X1', '-1X1.1', '-1X2', '-2X1']);
    for (const [page, id] of [[one, a], [one, b], [two, c]] as const) expect(S.stripTerminals(p.s1.doc, page.stripOf(id)).map((t) => t.number.value)).toEqual(['1']);
    const shown = (page: typeof one, id: string) => S.placementTag(page.model().placements.get(id)!, S.readDevices(p.s1.doc), S.readTerminals(p.s1.doc));
    // Ohne Doppelpunkt und Klemmennummer; die gewöhnliche Klemme behält beides.
    expect([shown(one, a), shown(one, b), shown(two, c), shown(one, k)]).toEqual(['-1X1.1', '-1X2', '-2X1', '-1X1:1']);
    expect(S.isJack('basis:rj45@1')).toBe(true);
    expect(S.isJack('basis:klemme@2')).toBe(false);
  });

  it('nimmt keine gewöhnliche Klemme in die Leiste einer Buchse auf', () => {
    const p = plant(), one = p.page(p.s1, '1'), two = p.page(p.s1, '2');
    const k = one.place('klemme', 50, 100), a = one.place('rj45', 55, 100);
    // Auf derselben Seite erkennt das Einfügen die Buchse selbst.
    const k2 = one.place('klemme', 65, 100);
    expect(one.stripOf(k2)).toBe(one.stripOf(k));
    expect(one.stripOf(k2)).not.toBe(one.stripOf(a));
    // Buchsen anderer Seiten nennt der Aufrufer aus der Auswertung.
    const c = two.place('rj45', 55, 100);
    expect(S.jackStrips(p.project())).toEqual(new Set([one.stripOf(a), two.stripOf(c)]));
    const k3 = S.insertFragment({ ...one.target, jackStrips: S.jackStrips(p.project()) }, A, S.symbolFragment(S.LIBRARY.find((s) => s.id === 'basis:klemme')!), [7000, 10000]).ids[0]!;
    expect(one.stripOf(k3)).toBe(one.stripOf(k));
    expect(S.stripTerminals(p.s1.doc, one.stripOf(k)).map((t) => t.number.value)).toEqual(['1', '2', '3']);
    // Gibt es im Schrank nur Buchsen, entsteht für die Klemme eine neue Leiste.
    const other = p.page(p.s2, '1');
    const jack = other.place('rj45', 55, 100), first = other.place('klemme', 95, 100);
    expect(other.stripOf(first)).not.toBe(other.stripOf(jack));
    expect([other.tag(jack), other.tag(first)]).toEqual(['-1X1', '-1X2']);
  });

  it('heisst als Ziel einer Leitung wie ihr Kennzeichen, ohne Klemmennummer', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const k = page.place('klemme', 50, 60), jack = page.place('rj45', 50, 100);
    page.wire(k, '2', jack, '1');
    const rows = S.terminalPlan(p.project(), page.stripOf(k));
    expect(rows[0]!.external.targets).toEqual([page.tag(jack)]);
    expect(page.tag(jack)).not.toContain(':');
  });

  it('steht im Klemmenplan mit internem Ziel an Anschluss 1 und externem an Anschluss 2', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const sw = page.place('switch-5', 100, 60), jack = page.place('rj45', 100, 100), far = page.place('switch-5', 100, 160);
    page.wire(sw, '3', jack, '1');
    page.wire(jack, '2', far, '+');
    const rows = S.terminalPlan(p.project(), page.stripOf(jack));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.internal.targets).toEqual([`${page.tag(sw)}:3`]);
    expect(rows[0]!.external.targets).toEqual([`${page.tag(far)}:+`]);
  });

  it('zeigt den Verwendungszweck 2 mm rechts des Kästchens, wie die Klemme rechts ihres Kreises', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const ls = page.place('ls-1p', 50, 50), jack = page.place('rj45', 50, 100), k = page.place('klemme', 100, 100);
    S.setValue(p.s1.doc, A, { kind: 'devices', id: page.model().placements.get(ls)!.deviceId!, field: 'purpose' }, 'Büro 1. OG');
    page.wire(ls, '2', jack, '1');
    S.setValue(p.s1.doc, A, { kind: 'terminals', id: page.model().placements.get(k)!.terminalId!, field: 'purpose' }, 'Reserve');
    const note = (id: string) => p.project().annotations.get(id)?.find((a) => a.key === 'purpose')?.shape;
    expect(note(jack)).toMatchObject({ text: 'Büro 1. OG', at: [5450, 10080], anchor: 'start' });
    expect(note(k)).toMatchObject({ text: 'Reserve', at: [10300, 10080], anchor: 'start' });
  });

  it('gilt nie als Gerät, über das eine Leitung zur Schiene geteilt wird', () => {
    // Zwischen Klemme und Schiene steht in der Spalte einmal die Buchse, einmal zur Gegenprobe eine Sicherung.
    const split = (between: string) => {
      const p = plant(), page = p.page(p.s1, '1');
      const rail = p.rail(page, 'L1', 3000);
      page.place(between, 100, 150);
      const k = page.place('klemme', 100, 260);
      const symbols = S.readSymbols(p.index);
      const plan = S.singlePole(page.model(), symbols, S.readIndex(p.index), S.readTerminals(p.s1.doc), { type: 'pin', placement: k, pin: '1' }, { type: 'rail', rail, x: 10000 })!;
      return S.splitAtDevice(page.model(), symbols, plan);
    };
    expect(split('sicherung')?.pairs).toHaveLength(2);
    expect(split('rj45')).toBeNull();
  });
});
