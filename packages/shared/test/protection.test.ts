import { describe, expect, it } from 'vitest';
import * as S from '../src';

const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`)!;
const pins = (id: string) => lib(id).pins.map((p) => p.name);
const dashed = (id: string) => lib(id).geometry.filter((g) => g.t === 'line' && g.dash);
const L3 = ['1', '2', '3', '4', '5', '6'], N = ['N', 'N2'];
const PROTECTORS = ['ls-1p', 'ls-3p', 'ls-1p-nt', 'ls-3p-nt', 'ls-3x1p', 'fi-2p', 'fi-4p', 'fils-2p', 'fils-4p'];
const arrowHeads = (id: string) => lib(id).geometry.filter((g) => g.t === 'line' && g.closed && g.fill);
const minX = (id: string) => Math.min(...lib(id).geometry.flatMap((g) => (g.t === 'line' ? g.pts.map((p) => p[0]) : g.t === 'circle' ? [g.c[0] - g.r] : [])));

describe('Schutzorgane', () => {
  it('Anschlüsse, Gruppe und Kennbuchstabe', () => {
    expect(pins('ls-1p-nt')).toEqual(['1', '2', ...N]);
    expect(pins('ls-3p-nt')).toEqual([...L3, ...N]);
    expect(pins('ls-3x1p')).toEqual(L3);
    expect(pins('fi-2p')).toEqual(['1', '2', ...N]);
    expect(pins('fils-4p')).toEqual([...L3, ...N]);
    for (const id of ['ls-1p-nt', 'ls-3p-nt', 'ls-3x1p', 'fi-2p', 'fils-4p'])
      expect([lib(id).category, lib(id).letter, lib(id).review]).toEqual(['Schutzorgane', 'F', 'unverified']);
  });
  it('die Sicherungsgruppe hat keine Wirklinie, der N-Pol schaltet über die Wirklinie mit', () => {
    expect(dashed('ls-3x1p')).toEqual([]);
    for (const [id, nX] of [['ls-1p-nt', 500], ['ls-3p-nt', 1000], ['fi-2p', 500], ['fils-4p', 1000]] as const) {
      const reach = Math.max(...dashed(id).flatMap((g) => (g.t === 'line' ? g.pts.map((p) => p[0]) : [])));
      // Bis zum N-Schaltstück, das auf Höhe der Wirklinie rund 1 mm links des Pols liegt.
      expect(reach, id).toBeGreaterThanOrEqual(nX - 150);
    }
  });
  it.each([
    ['ls-1p', 1], ['ls-3p', 1], ['ls-1p-nt', 1], ['ls-3p-nt', 1], ['ls-3x1p', 3], ['fi-2p', 1], ['fi-4p', 1], ['fils-2p', 1], ['fils-4p', 1],
  ] as const)('%s: Auslösepfeil je Schaltschloss bzw. FI-Teil, kein Kreis, kein Text', (id, arrows) => {
    expect(arrowHeads(id)).toHaveLength(arrows);
    expect(lib(id).geometry.filter((g) => g.t === 'circle' || g.t === 'text')).toEqual([]);
  });
  it.each(PROTECTORS)('%s: Kennzeichen links der Zeichnung, alles innerhalb ±5 mm', (id) => {
    expect(lib(id).tagAt!.at[0]).toBeLessThan(minX(id) - 50);
    const ys = lib(id).geometry.flatMap((g) => (g.t === 'line' ? g.pts.map((p) => p[1]) : []));
    expect(Math.max(...ys.map(Math.abs))).toBeLessThanOrEqual(500);
  });
  it('LS hat ein Schaltschloss ohne FI-Teil, FI den FI-Teil ohne Schaltschloss, FI/LS beides', () => {
    const parts = (id: string) => lib(id).geometry.filter((g) => g.t === 'line' && !g.dash && !g.closed).length;
    expect(parts('fils-2p')).toBe(parts('ls-1p-nt') + 2); // Querstrich und Schwanz
    expect(parts('fi-2p')).toBe(parts('ls-1p-nt') + 1); // Querstrich und Schwanz, ohne Schaltschloss
  });
  it('jeder Pol führt seinen Leiter weiter', () => {
    for (const id of ['ls-1p-nt', 'ls-3p-nt', 'ls-3x1p', 'fi-2p', 'fils-4p']) {
      const pairs = S.passThrough(`basis:${id}@1`);
      expect(pairs.flat()).toEqual(pins(id));
    }
  });
  it('Kenndaten wie beim verwandten Symbol', () => {
    for (const [id, like] of [['ls-1p-nt', 'ls-1p'], ['ls-3p-nt', 'ls-3p'], ['ls-3x1p', 'ls-1p'], ['fi-2p', 'fi-4p'], ['fils-4p', 'fils-2p']]) {
      expect(S.ratingSuggestions(`basis:${id}@1`)).toEqual(S.ratingSuggestions(`basis:${like}@1`));
      expect(S.ratingSuggestions(`basis:${id}@1`).length).toBeGreaterThan(0);
    }
  });
});

describe('Ausführungen', () => {
  const ids = S.SYMBOL_FAMILIES.flatMap((f) => f.variants.flatMap((v) => [v.symbol, ...(v.withOption ? [v.withOption] : [])]));
  it('jede Kennung gibt es, keine doppelt, alle in derselben Gruppe', () => {
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(S.LIBRARY.find((s) => s.id === id)?.category, id).toBe('Schutzorgane');
  });
  it('umfasst alle Ausführungen des Entwurfs', () => {
    expect(S.SYMBOL_FAMILIES.map((f) => [f.name, f.variants.map((v) => v.label).join(' ')])).toEqual([
      ['Leitungsschutzschalter', '1P 1P+NT 2P 3P 3P+NT 4P 3×1P'], ['FI-Schutzschalter', '2P 4P'], ['FI/LS-Schalter', '2P 4P'], ['Sicherung', '1P 1P+N 3P'], ['Überspannungsableiter', '1P 1P+N 3P 3P+N'],
    ]);
    const spd = S.SYMBOL_FAMILIES.at(-1)!;
    expect([spd.option, spd.variants.every((v) => v.withOption === `${v.symbol}-melde`)]).toEqual(['Meldekontakt', true]);
  });
  it('die Sicherung steht vor der Sicherungsgruppe, damit die Suche sie zuerst findet', () => {
    const at = (id: string) => S.LIBRARY.indexOf(lib(id));
    expect(at('sicherung')).toBeLessThan(at('ls-3x1p'));
    expect(at('ls-1p')).toBeLessThan(at('ls-1p-nt'));
    expect(at('ls-3p')).toBeLessThan(at('ls-3p-nt'));
  });
});

describe('Schaltschloss und Fehlerstromauslöser', () => {
  type Line = Extract<S.SymbolShape, { t: 'line' }>;
  const open = (id: string) => lib(id).geometry.filter((g): g is Line => g.t === 'line' && !g.dash && !g.closed);
  const head = (id: string) => lib(id).geometry.find((g): g is Line => g.t === 'line' && !!g.closed && !!g.fill)!;
  // Pfeilschaft: Linie mit zwei Punkten, die am Schaltstück beginnt und nach links unten läuft.
  const shaft = (id: string) => open(id).find((g) => g.pts.length === 2 && g.pts[1]![0] < g.pts[0]![0] && g.pts[1]![1] > g.pts[0]![1] && g.pts[0]![1] > 0)!;
  const dir = (a: number[], b: number[]): [number, number] => { const dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, n = Math.hypot(dx, dy); return [dx / n, dy / n]; };

  it.each(['ls-1p', 'fils-2p', 'ls-3x1p'])('%s: die Rechteckwelle des Schaltschlosses läuft parallel zum Pfeil', (id) => {
    const wave = open(id).find((g) => g.pts.length > 4)!;
    const [wx, wy] = dir(wave.pts[0]!, wave.pts.at(-1)!);
    const s = shaft(id), [ax, ay] = dir(s.pts[0]!, s.pts[1]!);
    expect(Math.abs(wx * ay - wy * ax)).toBeLessThan(0.02);
    expect(wave.pts).toHaveLength(6); // ein Höcker: flach, hoch, flach, runter, flach
  });

  it.each(['fi-2p', 'fi-4p', 'fils-2p', 'fils-4p'])('%s: der Querstrich berührt die Pfeilspitze nicht (mindestens 0,4 mm)', (id) => {
    const tip = head(id).pts[0]!;
    const bar = open(id).filter((g) => g.pts.length === 2).map((g) => g.pts).find((pts) => {
      const [bx, by] = dir(pts[0]!, pts[1]!), s = shaft(id), [ax, ay] = dir(s.pts[0]!, s.pts[1]!);
      return Math.abs(bx * ax + by * ay) < 0.02; // senkrecht zum Pfeil
    })!;
    const mid = [(bar[0]![0] + bar[1]![0]) / 2, (bar[0]![1] + bar[1]![1]) / 2];
    expect(Math.hypot(mid[0]! - tip[0], mid[1]! - tip[1])).toBeGreaterThanOrEqual(40);
  });
});
