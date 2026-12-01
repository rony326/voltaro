import { describe, expect, it } from 'vitest';
import * as S from '../src';

const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`)!;
const pins = (id: string) => lib(id).pins.map((p) => p.name);
const dashed = (id: string) => lib(id).geometry.filter((g) => g.t === 'line' && g.dash);
const L3 = ['1', '2', '3', '4', '5', '6'], N = ['N', 'N2'];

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
  it('die Sicherungsgruppe hat keine Schaltverbindung, der Neutralleitertrenner hängt nicht an den Polen', () => {
    expect(dashed('ls-3x1p')).toEqual([]);
    // Gestrichelt ist nur der Handantrieb rechts vom Trenner.
    for (const [id, x] of [['ls-1p-nt', 750], ['ls-3p-nt', 2250]] as const) {
      const toN = dashed(id).filter((g) => g.t === 'line' && Math.min(...g.pts.map((p) => p[0])) < x - 300 && Math.max(...g.pts.map((p) => p[0])) > x - 300);
      expect(toN).toEqual([]);
    }
    expect(dashed('ls-3p-nt').length).toBeGreaterThan(dashed('ls-1p-nt').length);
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
      ['Leitungsschutzschalter', '1P 1P+NT 3P 3P+NT 3×1P'], ['FI-Schutzschalter', '2P 4P'], ['FI/LS-Schalter', '2P 4P'], ['Sicherung', '1P 3P'], ['Überspannungsableiter', '1P 1P+N 3P 3P+N'],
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
