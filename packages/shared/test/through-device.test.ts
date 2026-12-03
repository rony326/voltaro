import { describe, expect, it } from 'vitest';
import * as S from '../src';
import { A, plant } from './plant';

/** Klemmen unten, Schienen oben, ein Gerät dazwischen: Leitungen von der Klemme zur Schiene laufen über das Gerät. */
function setup(device = 'ls-3p-nt', rails = ['L1', 'L2', 'L3', 'N', 'PE']) {
  const p = plant(), page = p.page(p.s1, '1');
  const railIds = Object.fromEntries(rails.map((name, i) => [name, p.rail(page, name, 3000 + i * 750)]));
  const symbols = () => S.readSymbols(p.index);
  const dev = page.place(device, 100, 150);
  const pos = (pin: string) => S.resolveEndpoint(page.model(), symbols(), { placement: dev, pin })!.pos;
  /** Klemme unter dem Gerät in der Spalte des Anschlusses `pin`; `kind` bestimmt N und PE. */
  const terminal = (pin: string, kind?: S.TerminalKind, dx = 0) => {
    const id = page.place('klemme', pos(pin)[0] / 100 + dx, 260);
    if (kind) S.setPlain(p.s1.doc, A, { kind: 'terminals', id: page.model().placements.get(id)!.terminalId!, field: 'kind' }, kind);
    return id;
  };
  const plan = (from: S.WireTarget, to: S.WireTarget, count: number) => {
    const base = S.planPoles(page.model(), symbols(), S.readIndex(p.index), S.readTerminals(p.s1.doc), from, to, count, []);
    return S.splitAtDevice(page.model(), symbols(), base);
  };
  const rail = (n: string, x = 10000): S.WireTarget => ({ type: 'rail', rail: railIds[n]!, x });
  const pin = (placement: string, id: string): S.WireTarget => ({ type: 'pin', placement, pin: id });
  const label = (pole: S.Pole, names: Record<string, string>) => {
    const t = pole.target;
    return t.type === 'pin' ? `${names[t.placement] ?? '?'}${names[t.placement] === 'F' ? t.pin : ''}` : t.type === 'rail' ? [...Object.entries(railIds)].find(([, id]) => id === t.rail)![0] : t.type;
  };
  return { p, page, dev, symbols, terminal, plan, rail, pin, label, railIds };
}

describe('Leitung über ein Gerät', () => {
  it('teilt vier Pole und lässt PE direkt: Klemme → Gerät und Gerät → Schiene', () => {
    const t = setup();
    const terms = [t.terminal('1'), t.terminal('3'), t.terminal('5'), t.terminal('N', 'n'), t.terminal('N', 'pe', 7.5)];
    const names = Object.fromEntries([...terms.map((id, i) => [id, `X${i}`]), [t.dev, 'F']]);
    const plan = t.plan(t.pin(terms[0]!, '1'), t.rail('L1'), 5);
    expect(plan).not.toBeNull();
    expect(plan!.pairs.map(({ from, to }) => `${t.label(from, names)}>${t.label(to, names)}`)).toEqual([
      'X0>F2', 'F1>L1', 'X1>F4', 'F3>L2', 'X2>F6', 'F5>L3', 'X3>FN2', 'FN>N', 'X4>PE',
    ]);
    S.connectPoles(t.page.doc, A, t.symbols(), plan!);
    expect(t.page.model().connections.size).toBe(9);
  });

  it('teilt mehrere Pole auch, wenn Klemmen und Geräteanschlüsse nicht in denselben Spalten liegen', () => {
    const t = setup();
    // Klemmen im Abstand von 7,5 mm, nur die erste liegt unter Pol 1 des Geräts (Pole im Abstand von 5 mm).
    const x0 = S.resolveEndpoint(t.page.model(), t.symbols(), { placement: t.dev, pin: '1' })!.pos[0] / 100;
    const terms = [0, 1, 2, 3, 4].map((i) => {
      const id = t.page.place('klemme', x0 + i * 7.5, 260);
      const kind = i === 3 ? 'n' : i === 4 ? 'pe' : null;
      if (kind) S.setPlain(t.p.s1.doc, A, { kind: 'terminals', id: t.page.model().placements.get(id)!.terminalId!, field: 'kind' }, kind);
      return id;
    });
    const names = Object.fromEntries([...terms.map((id, i) => [id, `X${i}`]), [t.dev, 'F']]);
    const plan = t.plan(t.pin(terms[0]!, '1'), t.rail('L1'), 5);
    expect(plan!.pairs.map(({ from, to }) => `${t.label(from, names)}>${t.label(to, names)}`)).toEqual([
      'X0>F2', 'F1>L1', 'X1>F4', 'F3>L2', 'X2>F6', 'F5>L3', 'X3>FN2', 'FN>N', 'X4>PE',
    ]);
  });

  it('führt PE gerade an Gerät und Beschriftungen vorbei, statt dem Umweg der durchgehenden Leitungen zu folgen', () => {
    const t = setup('ls-3p-nt', ['L1', 'L2', 'L3', 'N', 'PE']);
    const terms = [t.terminal('1'), t.terminal('3'), t.terminal('5'), t.terminal('N', 'n'), t.terminal('N', 'pe', 5)];
    const area = S.drawingArea('A3L');
    const field = S.routeField(t.page.model(), t.symbols(), () => ({ tag: '-1F1', rating: '', purpose: '', notes: [] }), [area.x, area.y, area.right, area.bottom], new Set());
    const base = S.planPoles(t.page.model(), t.symbols(), S.readIndex(t.p.index), S.readTerminals(t.p.s1.doc), t.pin(terms[0]!, '1'), t.rail('L1'), 5, [], field);
    // Ohne Aufteilen umgehen alle Pole das Gerät, auch PE.
    expect(base.pairs.at(-1)!.via.length).toBeGreaterThan(0);
    const plan = S.splitAtDevice(t.page.model(), t.symbols(), base, field)!;
    const pe = plan.pairs.at(-1)!;
    expect(pe.from.role).toBe('pe');
    expect(pe.via).toEqual([]);
  });

  it('teilt auch eine einzelne Leitung und nimmt das Gerät in der Spalte', () => {
    const t = setup('hauptkontakte-3p', ['L1', 'L2', 'L3']);
    const term = t.terminal('3');
    const plan = S.splitAtDevice(t.page.model(), t.symbols(), S.singlePole(t.page.model(), t.symbols(), S.readIndex(t.p.index), S.readTerminals(t.p.s1.doc), t.pin(term, '1'), t.rail('L2'))!);
    expect(plan!.pairs).toHaveLength(2);
    expect(plan!.pairs[0]!.to.target).toEqual({ type: 'pin', placement: t.dev, pin: '4' });
    expect(plan!.pairs[1]!.from.target).toEqual({ type: 'pin', placement: t.dev, pin: '3' });
  });

  it('teilt eine einzelne Leitung auch, wenn die Klemme leicht neben dem Anschluss des Geräts liegt', () => {
    const t = setup();
    for (const dx of [-3, 2.5, 4]) {
      const term = t.terminal('1', undefined, dx);
      const plan = S.splitAtDevice(t.page.model(), t.symbols(), S.singlePole(t.page.model(), t.symbols(), S.readIndex(t.p.index), S.readTerminals(t.p.s1.doc), t.pin(term, '1'), t.rail('L1'))!);
      expect(plan?.pairs, `dx ${dx}`).toHaveLength(2);
    }
  });

  it('lässt alles beim Alten ohne Gerät in der Spalte, bei Schienen auf beiden Seiten und bei vollen Anschlüssen', () => {
    const t = setup();
    const off = t.page.place('klemme', 300, 260);
    expect(t.plan(t.pin(off, '1'), t.rail('L1'), 1)).toBeNull();
    const term = t.terminal('1');
    // Anschluss 2 des Geräts trägt schon die höchste Zahl an Leitungen.
    const full = [t.page.place('sicherung', 200, 120), t.page.place('sicherung', 220, 120)];
    for (const f of full) S.connect(t.page.doc, A, t.symbols(), t.pin(t.dev, '2'), t.pin(f, '1'));
    const plan = t.plan(t.pin(term, '1'), t.rail('L1'), 1);
    expect(plan).toBeNull();
  });
});
