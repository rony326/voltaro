import { describe, expect, it } from 'vitest';
import * as S from '../src';
import { plant } from './plant';

/**
 * Leuchttaster und Leuchtschalter (Entwurf 2026-12-08-leuchttaster-design.md): Betätigung, ein oder zwei Kontakte und der
 * Leuchtmelder als ein Symbol, alles nebeneinander im selben Strompfad.
 */
const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`);
const CONTACTS: [suffix: string, name: string, pins: string[]][] = [
  ['s', 'Schliesser', ['13', '14']],
  ['oe', 'Öffner', ['21', '22']],
  ['s-s', 'Schliesser und Schliesser', ['13', '14', '23', '24']],
  ['s-oe', 'Schliesser und Öffner', ['13', '14', '21', '22']],
  ['oe-oe', 'Öffner und Öffner', ['11', '12', '21', '22']],
];
const CASES = [['leuchttaster', 'Leuchttaster'], ['leuchtschalter', 'Leuchtschalter rastend']].flatMap(([id, name]) =>
  CONTACTS.map(([suffix, contacts, pins]) => [`${id}-${suffix}`, `${name} ${contacts}`, pins] as [string, string, string[]]));
type Line = Extract<S.SymbolShape, { t: 'line' }>;
const lines = (s: S.SymbolDef) => s.geometry.filter((g): g is Line => g.t === 'line');
const xs = (s: S.SymbolDef) => s.geometry.flatMap((g) => (g.t === 'line' ? g.pts.map((p) => p[0]) : g.t === 'circle' || g.t === 'arc' ? [g.c[0] - g.r] : []));

describe('Leuchttaster und Leuchtschalter', () => {
  it('zehn Symbole: Taster und rastender Schalter, je mit einem oder zwei Kontakten', () => {
    expect(CASES).toHaveLength(10);
    expect(S.LIBRARY.filter((s) => /^basis:leucht(taster|schalter)-/.test(s.id)).map((s) => s.id).sort()).toEqual(CASES.map(([id]) => `basis:${id}`).sort());
  });

  it.each(CASES)('%s: Name, Gruppe, Kennbuchstabe, Herkunft, Anschlüsse', (id, name, pins) => {
    const s = lib(id);
    expect(s, id).toBeDefined();
    expect([s!.name, s!.category, s!.letter, s!.review, s!.source, s!.version, s!.pathX]).toEqual([name, 'Taster und Schalter', 'S', 'unverified', 'Voltaro, eigene Zeichnung', 1, 0]);
    expect(s!.pins.map((p) => p.name)).toEqual([...pins, 'X1', 'X2']);
    expect(s!.pins.map((p) => p.id)).toEqual([...pins, 'X1', 'X2']);
    expect(S.symbolSchema.safeParse(s).success).toBe(true);
    expect(S.symbolFunction(s)).toBe('other');
    expect(S.passThrough(S.symbolKey(s!))).toEqual([]);
  });

  it.each(CASES)('%s: Kontakte ab der Pfadmitte und Leuchtmelder im Polabstand nebeneinander, Anschlüsse bei ±5 mm', (id, _name, pins) => {
    const s = lib(id)!;
    const count = pins.length / 2;
    // Je Stelle ein Anschluss oben und einer unten: Kontakt 1 auf der Pfadmitte, dann 5 mm, zuletzt der Leuchtmelder.
    expect(s.pins.map((p) => [p.x, p.y, p.dir])).toEqual(Array.from({ length: count + 1 }, (_, i) => [[i * 500, -500, 'up'], [i * 500, 500, 'down']]).flat());
    const lamp = s.geometry.filter((g) => g.t === 'circle');
    expect(lamp).toEqual([{ t: 'circle', c: [count * 500, 0], r: 200 }]);
    // Kreuz im Leuchtmelder und Zuleitungen bis zum Kreis.
    const cross = lines(s).filter((l) => l.pts.length === 2 && l.pts.every((p) => Math.hypot(p[0] - count * 500, p[1]) < 201) && l.pts[0]![0] !== l.pts[1]![0]);
    expect(cross).toHaveLength(2);
    for (const y of [-500, 500]) expect(lines(s).some((l) => l.pts.length === 2 && l.pts.every((p) => p[0] === count * 500) && l.pts.some((p) => p[1] === y) && l.pts.some((p) => p[1] === Math.sign(y) * 200)), `${y}`).toBe(true);
  });

  it.each(CASES)('%s: Wirklinie von der Betätigung bis zum letzten Kontakt, nicht bis zum Leuchtmelder; Kennzeichen links', (id, _name, pins) => {
    const s = lib(id)!;
    const count = pins.length / 2;
    const dashed = lines(s).filter((l) => l.dash);
    expect(dashed).toHaveLength(1);
    const [from, to] = [Math.min(...dashed[0]!.pts.map((p) => p[0])), Math.max(...dashed[0]!.pts.map((p) => p[0]))];
    expect(from).toBe(-500);
    // Endet am Schaltstück des letzten Kontakts (höchstens 2 mm neben dessen Anschluss) und vor dem Leuchtmelder.
    expect(Math.abs(to - (count - 1) * 500)).toBeLessThanOrEqual(200);
    expect(to).toBeLessThan(count * 500 - 200);
    expect(s.tagAt!.at[0]).toBeLessThan(Math.min(...xs(s)) - 50);
    expect(s.tagAt!.anchor).toBe('end');
  });

  it('Taster mit Betätigung durch Drücken, Schalter mit Rastung', () => {
    for (const [suffix] of CONTACTS) {
      const push = lib(`leuchttaster-${suffix}`)!, latch = lib(`leuchtschalter-${suffix}`)!;
      // «E»: Strich mit zwei Haken nach rechts (vier Punkte); Rastung: Dreieckszacke auf der Wirklinie (drei Punkte links der Kontakte).
      const hooks = (s: S.SymbolDef) => lines(s).filter((l) => !l.dash && l.pts.length === 4 && l.pts.every((p) => p[0] <= -440));
      const detent = (s: S.SymbolDef) => lines(s).filter((l) => !l.dash && l.pts.length === 3 && l.pts.every((p) => p[0] <= -250 && p[0] >= -420));
      expect([hooks(push).length, detent(push).length], suffix).toEqual([1, 0]);
      expect([hooks(latch).length, detent(latch).length], suffix).toEqual([0, 1]);
      // Sonst dieselbe Zeichnung: gleiche Anschlüsse.
      expect(push.pins).toEqual(latch.pins);
    }
  });

  it('ist ein Betriebsmittel mit einem Kennzeichen; Kontakte und Leuchtmelder lassen sich einzeln verdrahten', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const s1 = page.place('leuchttaster-s-oe', 100, 100), k = page.place('klemme', 100, 60), n = page.place('klemme', 110, 160);
    expect(page.tag(s1)).toMatch(/^-.*S\d+$/);
    page.wire(k, '2', s1, '13');
    page.wire(s1, 'X2', n, '1');
    const symbols = S.readSymbols(p.index);
    const at = (pin: string) => S.resolveEndpoint(page.model(), symbols, { placement: s1, pin })!.pos;
    expect([at('13'), at('21'), at('X1'), at('X2')]).toEqual([[10000, 9500], [10500, 9500], [11000, 9500], [11000, 10500]]);
    expect(page.model().connections.size).toBe(2);
    // Offene Pflichtanschlüsse: nur der Leuchtmelder verlangt beide Seiten.
    expect(S.LIBRARY.find((x) => x.id === 'basis:leuchttaster-s-oe')!.pins.filter((q) => q.required).map((q) => q.name)).toEqual(['X1', 'X2']);
  });
});

/** Dieselben Taster und Schalter mit zwei Kontakten, ohne Leuchtmelder (Auftraggeber, 08.12.2026). */
const PLAIN = [['taster', 'Taster'], ['schalter', 'Schalter rastend']].flatMap(([id, name]) =>
  CONTACTS.filter(([, , pins]) => pins.length === 4).map(([suffix, contacts, pins]) => [`${id}-${suffix}`, `${name} ${contacts}`, pins] as [string, string, string[]]));

describe('Taster und Schalter mit zwei Kontakten ohne Leuchtmelder', () => {
  it('sechs Symbole: Taster und rastender Schalter, je mit zwei Kontakten', () => {
    expect(PLAIN.map(([id]) => id)).toEqual(['taster-s-s', 'taster-s-oe', 'taster-oe-oe', 'schalter-s-s', 'schalter-s-oe', 'schalter-oe-oe']);
    for (const [id] of PLAIN) expect(lib(id), id).toBeDefined();
  });

  it.each(PLAIN)('%s: Name, Gruppe, Kennbuchstabe, Herkunft, Anschlüsse ohne X1/X2', (id, name, pins) => {
    const s = lib(id)!;
    expect([s.name, s.category, s.letter, s.review, s.source, s.version, s.pathX]).toEqual([name, 'Taster und Schalter', 'S', 'unverified', 'Voltaro, eigene Zeichnung', 1, 0]);
    expect(s.pins.map((p) => p.name)).toEqual(pins);
    expect(s.pins.map((p) => [p.x, p.y, p.dir])).toEqual([[0, -500, 'up'], [0, 500, 'down'], [500, -500, 'up'], [500, 500, 'down']]);
    expect(s.pins.some((p) => p.required)).toBe(false);
    expect(S.symbolSchema.safeParse(s).success).toBe(true);
    expect(S.symbolFunction(s)).toBe('other');
    expect(S.passThrough(S.symbolKey(s))).toEqual([]);
  });

  it.each(PLAIN)('%s: gleiche Zeichnung wie mit Leuchtmelder, nur ohne dessen Kreis, Kreuz und Zuleitungen', (id) => {
    const s = lib(id)!, lit = lib(`leucht${id}`)!;
    expect(s.geometry.some((g) => g.t === 'circle')).toBe(false);
    // Der Leuchtmelder steht an der dritten Stelle (x = 10 mm ± 2 mm); alles links davon ist dieselbe Zeichnung.
    const left = (x: S.SymbolDef) => x.geometry.filter((g) => !(g.t === 'circle' || (g.t === 'line' && g.pts.every((p) => p[0] >= 800))));
    expect(s.geometry).toEqual(left(lit));
    expect(left(lit).length).toBe(lit.geometry.length - 5);
    expect(s.tagAt).toEqual(lit.tagAt);
  });

  it('die bestehenden Taster und Schalter mit einem Kontakt bleiben unverändert', () => {
    expect(['taster-s', 'taster-oe', 'schalter', 'schalter-oe'].map((id) => [lib(id)!.version, lib(id)!.pins.map((p) => p.name).join(' ')])).toEqual([[3, '13 14'], [3, '21 22'], [2, '13 14'], [1, '21 22']]);
  });
});
