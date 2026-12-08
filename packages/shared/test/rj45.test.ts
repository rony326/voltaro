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

  it('landet beim Setzen als Klemme in der Leiste und bekommt die nächste Nummer', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const k = page.place('klemme', 50, 100), a = page.place('rj45', 55, 100), b = page.place('rj45', 60, 100);
    expect(page.stripOf(a)).toBe(page.stripOf(k));
    expect(page.stripOf(b)).toBe(page.stripOf(k));
    expect(S.stripTerminals(p.s1.doc, page.stripOf(k)).map((t) => t.number.value)).toEqual(['1', '2', '3']);
    expect(S.placementTag(page.model().placements.get(b)!, S.readDevices(p.s1.doc), S.readTerminals(p.s1.doc))).toBe(`${page.tag(k)}:3`);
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
