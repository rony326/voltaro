import { describe, expect, it } from 'vitest';
import * as S from '../src';

/** Paket 2 der Symbolergänzung: Symbole für den Schaltschrank (Entwurf 2026-12-02-schaltschrank-symbole-design.md). */
const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`);
const L3 = ['1', '2', '3', '4', '5', '6'];

const CASES: [id: string, category: string, letter: string, pins: string[]][] = [
  ['notaus-oe', 'Taster und Schalter', 'S', ['11', '12']],
  ['notaus-s', 'Taster und Schalter', 'S', ['13', '14']],
  ['endschalter-s', 'Taster und Schalter', 'B', ['13', '14']],
  ['endschalter-oe', 'Taster und Schalter', 'B', ['21', '22']],
  ['schluesselschalter', 'Taster und Schalter', 'S', ['13', '14']],
  ['drehschalter', 'Taster und Schalter', 'S', ['13', '14']],
  ['schluesseltaster', 'Taster und Schalter', 'S', ['13', '14']],
  ['drehtaster', 'Taster und Schalter', 'S', ['13', '14']],
  ['ls-2p', 'Schutzorgane', 'F', ['1', '2', '3', '4']],
  ['ls-4p', 'Schutzorgane', 'F', [...L3, '7', '8']],
  ['sicherung-2p', 'Schutzorgane', 'F', ['1', '2', 'N', 'N2']],
  ['meldeleuchte-blink', 'Meldegeräte', 'P', ['X1', 'X2']],
];

const xs = (s: S.SymbolDef) => s.geometry.flatMap((g) => (g.t === 'line' ? g.pts.map((p) => p[0]) : g.t === 'circle' || g.t === 'arc' ? [g.c[0] - g.r] : []));

describe('Symbole für den Schaltschrank', () => {
  it.each(CASES)('%s: Gruppe, Kennbuchstabe, Anschlüsse, Herkunft', (id, category, letter, pins) => {
    const s = lib(id);
    expect(s, id).toBeDefined();
    expect([s!.category, s!.letter, s!.review, s!.source, s!.version, s!.pathX]).toEqual([category, letter, 'unverified', 'Voltaro, eigene Zeichnung', 1, 0]);
    expect(s!.pins.map((p) => p.name)).toEqual(pins);
    expect(S.symbolSchema.safeParse(s).success).toBe(true);
  });

  it.each(CASES.map((c) => c[0]))('%s: Kennzeichen links der Zeichnung', (id) => {
    const s = lib(id)!;
    expect(s.tagAt!.at[0]).toBeLessThan(Math.min(...xs(s)) - 50);
  });

  it('Schaltglieder haben Anschlüsse bei ±5 mm, Pole auf den festen Plätzen', () => {
    for (const [id] of CASES.filter(([id]) => id !== 'meldeleuchte-blink'))
      expect(new Set(lib(id)!.pins.map((p) => Math.abs(p.y))), id).toEqual(new Set([500]));
    const x = (id: string, pin: string) => lib(id)!.pins.find((p) => p.name === pin)!.x;
    expect(['1', '3', '5', '7'].map((p) => x('ls-4p', p))).toEqual([-500, 0, 500, 1000]);
    expect(['1', '3'].map((p) => x('ls-2p', p))).toEqual([0, 500]);
    expect(['1', 'N'].map((p) => x('sicherung-2p', p))).toEqual([0, 500]);
  });


  it.each([['schluesseltaster', 'schluesselschalter'], ['drehtaster', 'drehschalter']])('%s: wie %s, nur ohne Rastung', (taster, schalter) => {
    const lines = (id: string) => lib(id)!.geometry.filter((g) => g.t === 'line' && !g.dash);
    expect(lines(taster).length).toBe(lines(schalter).length - 1);
    expect(lib(taster)!.pins).toEqual(lib(schalter)!.pins);
  });

  it('LS und Sicherung haben die neuen Ausführungen in ihren Familien', () => {
    const labels = (id: string) => S.SYMBOL_FAMILIES.find((f) => f.id === id)!.variants.map((v) => v.label);
    expect(labels('ls')).toEqual(['1P', '1P+NT', '2P', '3P', '3P+NT', '4P', '3×1P']);
    expect(labels('sicherung')).toEqual(['1P', '1P+N', '3P']);
  });
});
