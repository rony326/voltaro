import { describe, expect, it } from 'vitest';
import * as S from '../src';
import { plant } from './plant';

const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`)!;
const pins = (id: string) => lib(id).pins.map((p) => p.name);
const NEW = ['switch-5', 'switch-8', 'ueberspannung-2p', 'ueberspannung-2p-melde', 'ueberspannung-4p-melde'];

describe('Switches und Überspannungsableiter', () => {
  it('haben die vereinbarten Anschlüsse, Kategorien und Kennbuchstaben', () => {
    expect(pins('switch-5')).toEqual(['+', '-', '1', '2', '3', '4', '5']);
    expect(pins('switch-8')).toEqual(['+', '-', '1', '2', '3', '4', '5', '6', '7', '8']);
    expect(pins('ueberspannung-2p')).toEqual(['L', 'N', 'PE']);
    expect(pins('ueberspannung-2p-melde')).toEqual(['L', 'N', 'PE', '11', '12', '14']);
    expect(pins('ueberspannung-4p-melde')).toEqual(['L1', 'L2', 'L3', 'N', 'PE', '11', '12', '14']);
    expect(NEW.map((id) => [lib(id).category, lib(id).letter])).toEqual([['Netzwerk', 'K'], ['Netzwerk', 'K'], ...Array.from({ length: 3 }, () => ['Schutzorgane', 'F'])]);
    // Switches in Fassung 2, Überspannungsableiter in Fassung 3 (kompakt und mittig).
    for (const id of NEW) expect([lib(id).version, lib(id).review, S.symbolFunction(lib(id))], id).toEqual([id.startsWith('switch') ? 2 : 3, 'unverified', 'other']);
  });
  it('gibt es auch 1- und 3-polig ohne N, je mit und ohne Meldekontakt', () => {
    const signal = ['11', '12', '14'];
    expect(pins('ueberspannung-1p')).toEqual(['L', 'PE']);
    expect(pins('ueberspannung-1p-melde')).toEqual(['L', 'PE', ...signal]);
    expect(pins('ueberspannung-3p')).toEqual(['L1', 'L2', 'L3', 'PE']);
    expect(pins('ueberspannung-3p-melde')).toEqual(['L1', 'L2', 'L3', 'PE', ...signal]);
    for (const n of ['1p', '1p-melde', '3p', '3p-melde']) {
      const s = lib(`ueberspannung-${n}`);
      expect([s.category, s.letter, s.version, s.review], n).toEqual(['Schutzorgane', 'F', 3, 'unverified']);
      for (const g of s.geometry) if (g.t === 'line') expect(new Set(g.pts.map(String)).size, n).toBeGreaterThan(1);
      for (const q of s.pins) expect(q.dir, `${n} ${q.name}`).toBe(q.name === 'PE' ? 'down' : signal.includes(q.name) ? 'right' : 'up');
    }
  });
  it('lassen das bestehende Symbol ohne Meldekontakt unverändert', () => {
    expect([pins('ueberspannung-4p'), lib('ueberspannung-4p').version]).toEqual([['L1', 'L2', 'L3', 'N', 'PE'], 3]);
    for (const n of ['L1', 'L2', 'L3', 'N', 'PE']) {
      const at = (id: string) => { const { x, y, dir } = lib(id).pins.find((p) => p.name === n)!; return { x, y, dir }; };
      expect(at('ueberspannung-4p-melde'), n).toEqual(at('ueberspannung-4p'));
    }
  });
  it('legen beim mehrpoligen Verbinden keine Phase auf den Meldekontakt', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const rails = Object.fromEntries(['L1', 'L2', 'L3', 'N', 'PE'].map((n, i) => [n, p.rail(page, n, 3000 + i * 750)]));
    const link = (id: string, pin: string) => {
      const placement = page.place(id, 100, 150);
      const plan = S.planPoles(page.model(), S.readSymbols(p.index), S.readIndex(p.index), S.readTerminals(p.s1.doc), { type: 'rail', rail: rails.L1!, x: 10000 }, { type: 'pin', placement, pin }, 5, []);
      return plan.pairs.map(({ to }) => (to.target.type === 'pin' ? to.target.pin : to.target.type));
    };
    expect(link('ueberspannung-2p-melde', 'L')).toEqual(['L', 'N']);
    expect(link('ueberspannung-4p-melde', 'L1')).toEqual(['L1', 'L2', 'L3', 'N']);
  });
});
