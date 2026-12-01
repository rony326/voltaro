import { describe, expect, it } from 'vitest';
import * as S from '../src';
import { A, plant } from './plant';

function setup() {
  const p = plant(), page = p.page(p.s1, '1');
  const terminals = () => S.readTerminals(p.s1.doc);
  const insert = (fragment: S.Fragment, at: S.Pt = [10000, 10000]) => S.insertFragment(page.target, A, fragment, at);
  const block = (id: string) => S.TERMINAL_BLOCKS.find((b) => b.id === id)!;
  const placed = () => [...page.model().placements.values()].sort((a, b) => a.pos[0] - b.pos[0]);
  const kinds = () => placed().map((q) => terminals().get(q.terminalId!)!.kind);
  return { p, page, terminals, insert, block, placed, kinds };
}

describe('Klemmenblöcke', () => {
  it('gibt es je Leiterzahl als Ein- und Ausspeisung', () => {
    expect(S.TERMINAL_BLOCKS.map((b) => b.name)).toEqual([
      'LNPE Einspeisung', 'LNPE Ausspeisung', '3LPE Einspeisung', '3LPE Ausspeisung', '3LNPE Einspeisung', '3LNPE Ausspeisung',
    ]);
    for (const b of S.TERMINAL_BLOCKS) {
      expect(S.fragmentSchema.safeParse(b.fragment).error, b.id).toBeUndefined();
      expect(b.fragment.placements.every((q) => !q.potential), b.id).toBe(true);
    }
    const texts = (id: string) => S.TERMINAL_BLOCKS.find((b) => b.id === id)!.fragment.texts.map((t) => t.text);
    expect([texts('lnpe-ein'), texts('3lpe-aus'), texts('3lnpe-ein')]).toEqual([['L', 'N', 'PE'], ['L1', 'L2', 'L3', 'PE'], ['L1', 'L2', 'L3', 'N', 'PE']]);
  });
  it('legt echte Klemmen derselben Leiste mit laufender Nummer und Klemmenart an', () => {
    const s = setup();
    s.insert(s.block('3lnpe-aus').fragment);
    expect(s.kinds()).toEqual(['standard', 'standard', 'standard', 'n', 'pe']);
    s.insert(s.block('lnpe-ein').fragment, [20000, 10000]);
    expect(s.kinds()).toEqual(['standard', 'standard', 'standard', 'n', 'pe', 'standard', 'n', 'pe']);
    const own = s.placed().map((q) => s.terminals().get(q.terminalId!)!);
    expect(new Set(own.map((t) => t.stripId)).size).toBe(1);
    expect(own.map((t) => t.number.value)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
    expect(S.readIndex(s.p.index).potentials.size).toBe(0);
  });
  it('zeigt extern (Anschluss 2) bei der Einspeisung nach oben, bei der Ausspeisung nach unten; die Texte stehen dort', () => {
    for (const [id, dir, side] of [['3lpe-ein', 'up', -1], ['3lpe-aus', 'down', 1]] as const) {
      const s = setup();
      s.insert(s.block(id).fragment);
      const model = s.page.model(), symbols = S.readSymbols(s.p.index);
      for (const q of s.placed()) expect(S.resolveEndpoint(model, symbols, { placement: q.id, pin: '2' })!.dir, id).toBe(dir);
      const texts = [...model.texts.values()].sort((a, b) => a.pos[0] - b.pos[0]);
      expect(texts.map((t) => t.text)).toEqual(['L1', 'L2', 'L3', 'PE']);
      for (const t of texts) expect(Math.sign(t.pos[1] - 10000), id).toBe(side);
    }
  });
  it('stellt das Kennzeichen neben jede Klemme, ohne sie oder die Nachbarin zu überdecken', () => {
    for (const [id, y] of [['3lnpe-ein', 300], ['3lnpe-aus', -100]] as const) {
      const s = setup();
      s.insert(s.block(id).fragment);
      const placed = s.placed(), symbols = S.readSymbols(s.p.index);
      for (const q of placed) {
        const tag = S.placementShapes(q, symbols.get(q.symbol), '-12X1:13').flatMap((g) => (g.t === 'text' && g.text === '-12X1:13' ? [g] : []))[0]!;
        expect([tag.anchor, tag.at[0] - q.pos[0], tag.at[1] - q.pos[1]], id).toEqual(['end', -200, y]);
      }
      // Rand der Klemme 1 mm neben ihrer Mitte.
      expect(S.textWidth('-12X1:13', 300) + 200 + 100, id).toBeLessThanOrEqual(placed[1]!.pos[0] - placed[0]!.pos[0]);
    }
  });
  it('verbindet mehrpolig mit einer Schienengruppe, N und PE richtig', () => {
    const s = setup();
    const rails = Object.fromEntries(['L1', 'L2', 'L3', 'N', 'PE'].map((n, i) => [n, s.p.rail(s.page, n, 3000 + i * 750)]));
    s.insert(s.block('3lnpe-aus').fragment);
    const plan = S.planPoles(s.page.model(), S.readSymbols(s.p.index), S.readIndex(s.p.index), s.terminals(), { type: 'rail', rail: rails.L1!, x: 10000 }, { type: 'pin', placement: s.placed()[0]!.id, pin: '1' }, 5, []);
    const order = s.placed().map((q) => q.id);
    expect(plan.pairs.map(({ to }) => (to.target.type === 'pin' ? order.indexOf(to.target.placement) : -1))).toEqual([0, 1, 2, 3, 4]);
    expect(plan.missing).toEqual([]);
  });
  it('nimmt Einfügen als einen Schritt zurück', () => {
    const s = setup();
    const { applied } = s.insert(s.block('lnpe-aus').fragment);
    const h = new S.CommandHistory(A);
    h.push(applied);
    h.undo();
    expect([s.page.model().placements.size, [...s.terminals().values()].filter((t) => !t.deleted).length]).toEqual([0, 0]);
  });
});

describe('Klemmenart beim Kopieren', () => {
  it('bleibt in Ausschnitt und Makro erhalten', () => {
    const s = setup();
    const ids = ['standard', 'n', 'pe'].map((kind, i) => {
      const id = s.page.place('klemme', 100 + i * 10, 100);
      S.setPlain(s.p.s1.doc, A, { kind: 'terminals', id: s.page.model().placements.get(id)!.terminalId!, field: 'kind' }, kind);
      return id;
    });
    const fragment = S.extractFragment(s.page.model(), S.readSymbols(s.p.index), ids, undefined, s.terminals());
    S.saveMacro(s.p.index, 'Eigener Block', fragment);
    s.insert(S.readMacros(s.p.index)[0]!.fragment, [20000, 10000]);
    expect(s.kinds()).toEqual(['standard', 'n', 'pe', 'standard', 'n', 'pe']);
  });
  it('fehlt sie im Ausschnitt, entstehen gewöhnliche Klemmen', () => {
    const s = setup();
    const id = s.page.place('klemme', 100, 100);
    s.insert(S.extractFragment(s.page.model(), S.readSymbols(s.p.index), [id]), [20000, 10000]);
    expect(s.kinds()).toEqual(['standard', 'standard']);
  });
});
