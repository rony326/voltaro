import { describe, expect, it } from 'vitest';
import * as S from '../src';

const NAMES = ['drucktaster-flach', 'drucktaster-erhaben', 'leuchttaster', 'leuchtschalter', 'wahlschalter-2', 'wahlschalter-3', 'schluesselschalter', 'drehtaster', 'notaus', 'meldeleuchte', 'summer'];
const points = (s: S.SymbolDef): number[] => s.geometry.flatMap((g) => (g.t === 'line' ? g.pts.flat() : g.t === 'text' ? [...g.at, g.size] : [...g.c, g.r]));

describe('Bibliothek «Front 22 mm»', () => {
  it('enthält die elf Ansichten in fester Reihenfolge, eindeutig', () => {
    expect(S.FRONT22.map((s) => s.id)).toEqual(NAMES.map((n) => `front22-view:${n}`));
    expect(new Set(S.FRONT22.map((s) => s.id)).size).toBe(S.FRONT22.length);
  });

  it.each(NAMES)('%s: gültig, ohne Anschlüsse, ungeprüft, Bohrung 22,5 mm um den Einfügepunkt', (name) => {
    const s = S.FRONT22.find((x) => x.id === `front22-view:${name}`)!;
    expect(S.symbolSchema.safeParse(s).error).toBeUndefined();
    expect([s.pins, s.review, s.version, s.category]).toEqual([[], 'unverified', 1, 'Front 22 mm']);
    expect(s.source).toMatch(/eigene Zeichnung/);
    expect(s.license).not.toBe('');
    expect(s.geometry.some((g) => g.t === 'circle' && g.r === 1125 && g.c[0] === 0 && g.c[1] === 0)).toBe(true);
    expect(points(s).every(Number.isInteger)).toBe(true);
    // Betätigung: mindestens eine weitere Form neben der Bohrung.
    expect(s.geometry.length).toBeGreaterThan(1);
    // Kein Text in der Zeichnung: er würde im Massstab der Seite unlesbar klein.
    expect(s.geometry.some((g) => g.t === 'text')).toBe(false);
    expect(S.keyFunction(S.symbolKey(s))).toBe('view');
  });

  it('vergibt die Kennbuchstaben S, Meldeleuchte P, Summer H', () => {
    const letter = (n: string) => S.FRONT22.find((x) => x.id === `front22-view:${n}`)!.letter;
    expect(NAMES.map(letter)).toEqual(['S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'P', 'H']);
  });

  it('unterscheidet die Ansichten in ihrer Zeichnung', () => {
    const drawn = S.FRONT22.map((s) => JSON.stringify(s.geometry));
    expect(new Set(drawn).size).toBe(drawn.length);
  });

  it('gilt als Frontansicht der Szene', () => {
    expect(S.keyFunction('front22-view:notaus')).toBe('view');
    for (const s of S.FRONT22) expect(S.isFrontView(S.symbolKey(s))).toBe(true);
  });

  it('liegt neben den übrigen Bibliotheken, ohne Überschneidung der Kennungen', () => {
    const others = [...S.LIBRARY, S.BLOCK_BOX, ...Object.values(S.VENDOR_LIBRARIES).flat()].map((s) => s.id);
    for (const s of S.FRONT22) expect(others).not.toContain(s.id);
  });
});

describe('Vorschläge für die Front', () => {
  const v = (...n: string[]) => n.map((x) => `front22-view:${x}`);
  it.each([
    ['basis:taster-s', v('drucktaster-flach', 'drucktaster-erhaben')],
    ['basis:taster-oe@3', v('drucktaster-flach', 'drucktaster-erhaben')],
    ['basis:taster-s-oe', v('drucktaster-flach', 'drucktaster-erhaben')],
    ['basis:leuchttaster-s-oe', v('leuchttaster')],
    ['basis:leuchttaster-s@1', v('leuchttaster')],
    ['basis:leuchtschalter-oe', v('leuchtschalter')],
    ['basis:notaus-oe', v('notaus')],
    ['basis:notaus-s@1', v('notaus')],
    ['basis:meldeleuchte@2', v('meldeleuchte')],
    ['basis:meldeleuchte-blink', v('meldeleuchte')],
    ['basis:schluesselschalter', v('schluesselschalter')],
    ['basis:schluesseltaster-w', v('schluesselschalter')],
    ['basis:schluesselschalter-h0a', v('schluesselschalter')],
    ['basis:drehtaster', v('drehtaster')],
    ['basis:drehtaster-w', v('drehtaster')],
    ['basis:drehschalter', v('wahlschalter-2')],
    ['basis:drehschalter-w@1', v('wahlschalter-2')],
    ['basis:drehschalter-102', v('wahlschalter-3')],
    ['basis:drehschalter-h0a', v('wahlschalter-3')],
    ['basis:drehtaster-102', v('wahlschalter-3')],
    ['basis:drehtaster-h0a', v('wahlschalter-3')],
    ['basis:ls-1p', []],
    ['basis:schalter', []],
    ['basis:schliesser', []],
    ['wago:taster-s', []],
    ['', []],
  ])('%s', (key, expected) => {
    expect(S.frontSuggestions(key)).toEqual(expected);
  });

  it('schlägt nur vorhandene Ansichten vor, für jede Taster-, Schalter- und Meldegrundform', () => {
    const ids = new Set(S.FRONT22.map((s) => s.id));
    const suggested = S.LIBRARY.flatMap((s) => S.frontSuggestions(S.symbolKey(s)));
    expect(suggested.length).toBeGreaterThan(0);
    for (const id of suggested) expect(ids.has(id), id).toBe(true);
    // Jede Ansicht ausser dem Summer (kein Schemasymbol) wird irgendwo vorgeschlagen.
    expect([...ids].filter((id) => !suggested.includes(id))).toEqual(['front22-view:summer']);
  });
});
