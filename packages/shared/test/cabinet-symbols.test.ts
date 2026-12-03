import { describe, expect, it } from 'vitest';
import * as S from '../src';

/** Paket 2 der Symbolergänzung: Symbole für den Schaltschrank (Entwurf 2026-12-02-schaltschrank-symbole-design.md). */
const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`);
const L3 = ['1', '2', '3', '4', '5', '6'];

const CASES: [id: string, category: string, letter: string, pins: string[]][] = [
  ['notaus-oe', 'Taster und Schalter', 'S', ['11', '12']],
  ['notaus-s', 'Taster und Schalter', 'S', ['13', '14']],
  ['schalter-oe', 'Taster und Schalter', 'S', ['21', '22']],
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

describe('Dreh- und Schlüsselschalter bzw. -taster mit Wechselkontakt', () => {
  it.each([['drehschalter-w', 'drehschalter'], ['drehtaster-w', 'drehtaster'], ['schluesselschalter-w', 'schluesselschalter'], ['schluesseltaster-w', 'schluesseltaster']])(
    '%s: Anschlüsse wie der Wechsler, Betätigung wie %s', (id, like) => {
      const s = lib(id)!;
      expect(s, id).toBeDefined();
      expect([s.category, s.letter, s.version, s.pathX, s.review]).toEqual(['Taster und Schalter', 'S', 1, 0, 'unverified']);
      expect(s.pins.map((p) => [p.name, p.x, p.y, p.dir])).toEqual(lib('wechsler')!.pins.map((p) => [p.name, p.x, p.y, p.dir]));
      expect(s.tagAt!.at[0]).toBeLessThan(Math.min(...xs(s)) - 50);
      // Gleiche Betätigung: gleich viele Teile links von x = −4 mm wie das Symbol mit Schliesser.
      const left = (d: S.SymbolDef) => d.geometry.filter((g) => (g.t === 'line' ? Math.min(...g.pts.map((p) => p[0])) : g.t === 'circle' ? g.c[0] : 0) < -400).length;
      expect(left(s)).toBe(left(lib(like)!));
    });
});

describe('Dreh- und Schlüsselschalter bzw. -taster mit drei Stellungen', () => {
  const VARIANTS = ['dreh', 'schluessel'].flatMap((d) => ['schalter', 'taster'].flatMap((k) => ['102', 'h0a'].map((pos) => `${d}${k}-${pos}`)));
  const texts = (id: string) => lib(id)!.geometry.flatMap((g) => (g.t === 'text' ? [g.text] : []));

  it('gibt es achtfach: Dreh/Schlüssel × rastend/tastend × 1-0-2/Hand-0-Auto', () => {
    expect(VARIANTS.map((id) => lib(id) !== undefined)).toEqual(VARIANTS.map(() => true));
  });

  it.each(VARIANTS)('%s: Wahlschalter mit Mittelstellung nach S2 (TBZ): Zuleitung 11 oben, 12 links (Stellung 1/H), 14 rechts (Stellung 2/A)', (id) => {
    const s = lib(id)!;
    expect([s.category, s.letter, s.version, s.pathX, s.review]).toEqual(['Taster und Schalter', 'S', 1, 0, 'unverified']);
    expect(s.pins.map((p) => [p.name, p.x, p.y, p.dir])).toEqual([['11', 0, -500, 'up'], ['12', -250, 500, 'down'], ['14', 250, 500, 'down']]);
    expect(texts(id)).toEqual(id.endsWith('102') ? ['1', '0', '2'] : ['H', '0', 'A']);
    expect(s.tagAt!.at[0]).toBeLessThan(Math.min(...xs(s)) - 50);
    expect(Math.max(...s.geometry.flatMap((g) => (g.t === 'line' ? g.pts.map((p) => Math.abs(p[1])) : [])))).toBeLessThanOrEqual(500);
    // In Stellung 0 berührt das Schaltstück keinen der beiden Festkontakte.
    const blade = s.geometry.find((g) => g.t === 'line' && !g.dash && g.pts[0]![0] === 0 && g.pts[0]![1] === -500)!;
    expect(blade.t === 'line' && blade.pts.at(-1)![1]).toBeLessThan(150);
  });

  it('rastend hat einen Rastzacken mehr als tastend', () => {
    const lines = (id: string) => lib(id)!.geometry.filter((g) => g.t === 'line' && !g.dash).length;
    for (const d of ['dreh', 'schluessel']) for (const pos of ['102', 'h0a'])
      expect(lines(`${d}schalter-${pos}`)).toBe(lines(`${d}taster-${pos}`) + 1);
  });
});
