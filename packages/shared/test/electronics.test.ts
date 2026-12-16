import { describe, expect, it } from 'vitest';
import * as S from '../src';

/** Grundbauteile der Elektronik (Entwurf 2026-12-15-elektronik-design.md). */
const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`);

const CASES: [id: string, letter: string, pins: string[]][] = [
  ['widerstand', 'R', ['1', '2']],
  ['potentiometer', 'R', ['1', '2', '3']],
  ['kondensator', 'C', ['1', '2']],
  ['elko', 'C', ['+', '-']],
  ['spule', 'R', ['1', '2']],
  ['diode', 'R', ['A', 'K']],
  ['z-diode', 'R', ['A', 'K']],
  ['led', 'P', ['A', 'K']],
];

const xs = (s: S.SymbolDef) => s.geometry.flatMap((g) => (g.t === 'line' ? g.pts.map((p) => p[0]) : g.t === 'circle' || g.t === 'arc' ? [g.c[0] - g.r] : []));

describe('Elektronik-Bauteile', () => {
  it.each(CASES)('%s: Gruppe, Kennbuchstabe, Anschlüsse, Herkunft', (id, letter, pins) => {
    const s = lib(id);
    expect(s, id).toBeDefined();
    expect([s!.category, s!.letter, s!.review, s!.version, s!.pathX]).toEqual(['Elektronik', letter, 'unverified', 1, 0]);
    expect(s!.pins.map((p) => p.name)).toEqual(pins);
    expect(S.keyFunction(`basis:${id}@1`)).toBe('other');
    expect(S.symbolSchema.safeParse(s).success).toBe(true);
  });

  it.each(CASES.map((c) => c[0]))('%s: oben und unten bei ±5 mm, verbindet die Potenziale nicht', (id) => {
    expect(lib(id)!.pins.slice(0, 2).map((p) => [p.x, p.y, p.dir])).toEqual([[0, -500, 'up'], [0, 500, 'down']]);
    expect(S.passThrough(`basis:${id}@1`)).toEqual([]);
  });

  it.each(CASES.map((c) => c[0]))('%s: Kennzeichen links der Zeichnung', (id) => {
    const s = lib(id)!;
    expect(s.tagAt!.at[0]).toBeLessThan(Math.min(...xs(s)) - 50);
  });

  it('Schleifer des Potentiometers zeigt nach rechts', () => {
    expect(lib('potentiometer')!.pins[2]).toMatchObject({ x: 500, y: 0, dir: 'right' });
  });
});
