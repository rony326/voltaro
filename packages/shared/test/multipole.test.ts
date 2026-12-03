import { describe, expect, it } from 'vitest';
import * as S from '../src';
import { A, plant } from './plant';

type Page = ReturnType<ReturnType<typeof plant>['page']>;

function setup(rails: string[] = ['L1', 'L2', 'L3', 'N']) {
  const p = plant(), page = p.page(p.s1, '1');
  const ids = Object.fromEntries(rails.map((name, i) => [name, p.rail(page, name, 3000 + i * 750)]));
  const symbols = () => S.readSymbols(p.index);
  const index = () => S.readIndex(p.index);
  const terminals = () => S.readTerminals(p.s1.doc);
  /** Setzt die Klemmenart der Darstellung. */
  const kind = (placement: string, value: S.TerminalKind) =>
    S.setPlain(p.s1.doc, A, { kind: 'terminals', id: page.model().placements.get(placement)!.terminalId!, field: 'kind' }, value);
  const name = (pole: S.Pole) => {
    const t = pole.target;
    if (t.type === 'pin') return t.pin;
    if (t.type === 'rail') return index().potentials.get(page.model().rails.get(t.rail)!.potentialId)!.name.value;
    return t.type;
  };
  const plan = (from: S.WireTarget, to: S.WireTarget, count: number, via: S.Pt[] = []) =>
    S.planPoles(page.model(), symbols(), index(), terminals(), from, to, count, via);
  const names = (pl: S.PolePlan) => pl.pairs.map(({ from, to }) => `${name(from)}>${name(to)}`);
  const rail = (n: string, x: number): S.WireTarget => ({ type: 'rail', rail: ids[n]!, x });
  const pin = (placement: string, id: string): S.WireTarget => ({ type: 'pin', placement, pin: id });
  return { p, page, symbols, index, terminals, kind, plan, names, name, rail, pin };
}

/** Zwei Wege überdecken sich, wenn zwei Teilstücke auf derselben Geraden ein Stück gemeinsam haben. */
function overlaps(routes: S.Pt[][]): string[] {
  const segs = routes.map((r) => r.slice(1).map((b, k) => [r[k]!, b] as const));
  const found: string[] = [];
  for (let i = 0; i < segs.length; i++)
    for (let j = i + 1; j < segs.length; j++)
      for (const [a1, b1] of segs[i]!)
        for (const [a2, b2] of segs[j]!) {
          const shared = (axis: 0 | 1) => {
            const o = 1 - axis;
            if (a1[o] !== b1[o] || a2[o] !== b2[o] || a1[o] !== a2[o]) return false;
            const lo = Math.max(Math.min(a1[axis], b1[axis]), Math.min(a2[axis], b2[axis]));
            const hi = Math.min(Math.max(a1[axis], b1[axis]), Math.max(a2[axis], b2[axis]));
            return hi > lo;
          };
          if (shared(0) || shared(1)) found.push(`${i}/${j}: ${JSON.stringify([a1, b1])} ${JSON.stringify([a2, b2])}`);
        }
  return found;
}

const routesOf = (page: Page, symbols: Map<string, S.SymbolDef>) => {
  const model = page.model();
  return [...model.connections.values()].map((c) => S.connectionRoute(model, symbols, c)!);
};

describe('Mehrpolige Leitung', () => {
  it('nennt die Phasen vor dem angeklickten Pol, nicht N und PE', () => {
    const t = setup(['L1', 'L2', 'L3', 'N', 'PE']);
    const skipped = (target: S.WireTarget) => S.skippedPoles(t.page.model(), t.symbols(), t.index(), t.terminals(), target).map(t.name);
    expect(skipped(t.rail('L1', 10000))).toEqual([]);
    expect(skipped(t.rail('L3', 10000))).toEqual(['L1', 'L2']);
    expect(skipped(t.rail('PE', 10000))).toEqual(['L1', 'L2', 'L3']);
    const fi = t.page.place('fi-4p', 100, 100);
    expect(skipped(t.pin(fi, '5'))).toEqual(['1', '3']);
    expect(skipped({ type: 'free', point: [0, 0] })).toEqual([]);
  });
  it('verbindet 4 Pole von den Schienen an den FI', () => {
    const t = setup();
    const fi = t.page.place('fi-4p', 100, 100);
    const plan = t.plan(t.rail('L1', 10000), t.pin(fi, '1'), 4);
    expect(t.names(plan)).toEqual(['L1>1', 'L2>3', 'L3>5', 'N>N']);
    expect(plan.missing).toEqual([]);
    expect(plan.pairs.map((p) => p.from.role)).toEqual(['phase', 'phase', 'phase', 'n']);
  });

  it('2-poliger FI/LS ab L2 verbindet L2 und N', () => {
    const t = setup();
    const fils = t.page.place('fils-2p', 100, 100);
    expect(t.names(t.plan(t.rail('L2', 10000), t.pin(fils, '1'), 2))).toEqual(['L2>1', 'N>N']);
    expect(t.names(t.plan(t.pin(fils, '1'), t.rail('L2', 10000), 2))).toEqual(['1>L2', 'N>N']);
  });

  it('neue Schutzorgane: N geht an N', () => {
    const t = setup();
    const nt = t.page.place('ls-3p-nt', 100, 100), rcbo = t.page.place('fils-4p', 200, 100), one = t.page.place('ls-1p-nt', 300, 100);
    for (const [id, x] of [[nt, 10000], [rcbo, 20000]] as const)
      expect(t.names(t.plan(t.rail('L1', x), t.pin(id, '1'), 4))).toEqual(['L1>1', 'L2>3', 'L3>5', 'N>N']);
    expect(t.names(t.plan(t.rail('L3', 30000), t.pin(one, '1'), 2))).toEqual(['L3>1', 'N>N']);
  });

  it('verbindet 3 Pole vom Leitungsschutz an die Hauptkontakte', () => {
    const t = setup([]);
    const ls = t.page.place('ls-3p', 100, 50), k = t.page.place('hauptkontakte-3p', 100, 100);
    const plan = t.plan(t.pin(ls, '2'), t.pin(k, '1'), 3);
    expect(t.names(plan)).toEqual(['2>1', '4>3', '6>5']);
  });

  it('5 Pole ohne PE am Ziel: 4 Paare, ein fehlender Pol', () => {
    const t = setup(['L1', 'L2', 'L3', 'N', 'PE']);
    const fi = t.page.place('fi-4p', 100, 100);
    const plan = t.plan(t.rail('L1', 10000), t.pin(fi, '1'), 5);
    expect(plan.pairs).toHaveLength(4);
    expect(plan.missing.length).toBe(1);
    expect(t.name(plan.missing[0]!)).toBe('PE');
    expect(plan.missing[0]!.role).toBe('pe');
  });

  it('gedrehtes Gerät: Reihenfolge nach Lage', () => {
    const t = setup();
    const fi = t.page.place('fi-4p', 100, 100);
    S.orientElements(t.page.doc, A, [fi], 'rotate');
    S.orientElements(t.page.doc, A, [fi], 'rotate');
    const plan = t.plan(t.rail('L1', 10000), t.pin(fi, '6'), 4);
    expect(t.names(plan)).toEqual(['L1>6', 'L2>4', 'L3>2', 'N>N2']);
    expect(S.poles(t.page.model(), t.symbols(), t.index(), t.terminals(), t.pin(fi, '6'), 4).map(t.name)).toEqual(['6', '4', '2', 'N2']);
  });

  it('Klemmen derselben Leiste auf gleicher Höhe nach x', () => {
    const t = setup();
    const ks = [130, 100, 115, 145].map((x) => t.page.place('klemme', x, 100));
    t.page.place('klemme', 160, 120);
    const list = S.poles(t.page.model(), t.symbols(), t.index(), t.terminals(), t.pin(ks[1]!, '1'), 5);
    expect(list.map((pole) => (pole.target as { placement: string }).placement)).toEqual([ks[1], ks[2], ks[0], ks[3]]);
  });

  it('Schienen L1..PE an fünf Klemmen (standard×3, n, pe) → 5 Paare', () => {
    const t = setup(['L1', 'L2', 'L3', 'N', 'PE']);
    const ks = Array.from({ length: 5 }, (_, i) => t.page.place('klemme', 100 + i * 7.5, 100));
    t.kind(ks[3]!, 'n');
    t.kind(ks[4]!, 'pe');
    const plan = t.plan(t.rail('L1', 10000), t.pin(ks[0]!, '1'), 5);
    const at = (pole: S.Pole) => ks.indexOf((pole.target as { placement: string }).placement);
    expect(plan.pairs.map((pair) => `${t.name(pair.from)}>${at(pair.to)}`)).toEqual(['L1>0', 'L2>1', 'L3>2', 'N>3', 'PE>4']);
    expect(plan.missing).toEqual([]);
  });

  it('Gerät an Klemmen: N geht an die N-Klemme', () => {
    const t = setup([]);
    const fi = t.page.place('fi-4p', 100, 50);
    const ks = Array.from({ length: 4 }, (_, i) => t.page.place('klemme', 100 + i * 7.5, 100));
    t.kind(ks[3]!, 'n');
    const plan = t.plan(t.pin(fi, '2'), t.pin(ks[0]!, '1'), 4);
    const at = (pole: S.Pole) => ks.indexOf((pole.target as { placement: string }).placement);
    expect(plan.pairs.map((pair) => `${t.name(pair.from)}>${at(pair.to)}`)).toEqual(['2>0', '4>1', '6>2', 'N2>3']);
    expect(plan.pairs.map((pair) => pair.to.role)).toEqual(['phase', 'phase', 'phase', 'n']);
    expect(plan.missing).toEqual([]);
  });

  it('Klemme ohne Art: Rolle aus der Klemmennummer', () => {
    const t = setup([]);
    const k = t.page.place('klemme', 100, 100);
    S.setValue(t.p.s1.doc, A, { kind: 'terminals', id: t.page.model().placements.get(k)!.terminalId!, field: 'number' }, 'PE1');
    expect(S.poles(t.page.model(), t.symbols(), t.index(), t.terminals(), t.pin(k, '1'), 1).map((pole) => pole.role)).toEqual(['pe']);
  });

  it('Rolle aus Anschluss- oder Potenzialname', () => {
    const t = setup(['L1', 'PE', 'N1', 'Nord']);
    const roles = S.poles(t.page.model(), t.symbols(), t.index(), t.terminals(), t.rail('L1', 10000), 4).map((pole) => pole.role);
    expect(roles).toEqual(['phase', 'pe', 'n', 'phase']);
  });

  it('gestaffelte Ecken ohne gemeinsame Teilstücke für 2 bis 5 Pole', () => {
    for (let n = 2; n <= 5; n++) {
      const scenarios: [string, (t: ReturnType<typeof setup>) => void][] = [
        ['Schienen über Ecke an Klemmen', (t) => {
          const ks = Array.from({ length: 5 }, (_, i) => t.page.place('klemme', 200 + i * 7.5, 140));
          S.connectPoles(t.page.doc, A, t.symbols(), t.plan(t.rail('P1', 5000), t.pin(ks[0]!, '1'), n, [[5000, 12000]]));
        }],
        ['Schienen ohne Ecke an Klemmen', (t) => {
          const ks = Array.from({ length: 5 }, (_, i) => t.page.place('klemme', 200 + i * 7.5, 140));
          S.connectPoles(t.page.doc, A, t.symbols(), t.plan(t.rail('P1', 5000), t.pin(ks[0]!, '1'), n));
        }],
        ['Klemmen zu Klemmen versetzt', (t) => {
          const a = Array.from({ length: 5 }, (_, i) => t.page.place('klemme', 50 + i * 7.5, 80));
          const b = Array.from({ length: 5 }, (_, i) => t.page.place('klemme', 200 + i * 7.5, 160));
          S.connectPoles(t.page.doc, A, t.symbols(), t.plan(t.pin(a[0]!, '2'), t.pin(b[0]!, '1'), n));
        }],
        ['Klemmen zu Klemmen gleich gerichtet', (t) => {
          const a = Array.from({ length: 5 }, (_, i) => t.page.place('klemme', 50 + i * 7.5, 120));
          const b = Array.from({ length: 5 }, (_, i) => t.page.place('klemme', 200 + i * 7.5, 140));
          S.connectPoles(t.page.doc, A, t.symbols(), t.plan(t.pin(a[0]!, '1'), t.pin(b[0]!, '1'), n));
        }],
        ['Klemmen zu Klemmen über vier Ecken', (t) => {
          const a = Array.from({ length: 5 }, (_, i) => t.page.place('klemme', 50 + i * 7.5, 80));
          const b = Array.from({ length: 5 }, (_, i) => t.page.place('klemme', 300 + i * 7.5, 160));
          S.connectPoles(t.page.doc, A, t.symbols(), t.plan(t.pin(a[0]!, '2'), t.pin(b[0]!, '1'), n, [[5000, 10000], [25000, 10000], [25000, 12000]]));
        }],
      ];
      for (const [label, build] of scenarios) {
        // Nur Phasen, damit Klemmen ohne N und PE alle Pole erhalten.
        const t = setup(['P1', 'P2', 'P3', 'P4', 'P5']);
        build(t);
        const routes = routesOf(t.page, t.symbols());
        expect(routes, `${label}, ${n} Pole`).toHaveLength(n);
        expect(overlaps(routes), `${label}, ${n} Pole`).toEqual([]);
        for (const r of routes) for (const pt of r) expect(pt.every((v) => Number.isInteger(v) && v % 250 === 0), `${label}: ${JSON.stringify(r)}`).toBe(true);
      }
    }
  });

  it('Z-förmige Führung kreuzt nicht', () => {
    const t = setup([]);
    const a = Array.from({ length: 4 }, (_, i) => t.page.place('klemme', 50 + i * 7.5, 80));
    const b = Array.from({ length: 4 }, (_, i) => t.page.place('klemme', 200 + i * 7.5, 160));
    const plan = t.plan(t.pin(a[0]!, '2'), t.pin(b[0]!, '1'), 4);
    // Waagrechte Teilstücke liegen gestaffelt: der äussere Pol oben.
    const ys = plan.pairs.map((pair) => pair.via.map((v) => v[1]));
    expect(new Set(ys.map((y) => y.join())).size).toBe(4);
    const xs = plan.pairs.map((pair) => pair.to.at[0]);
    expect(xs).toEqual([...xs].sort((p, q) => p - q));
  });

  it('U-Form: jeder Pol läuft zuerst vom Anschluss weg', () => {
    const t = setup([]);
    const a = Array.from({ length: 4 }, (_, i) => t.page.place('klemme', 50 + i * 7.5, 120));
    const b = Array.from({ length: 4 }, (_, i) => t.page.place('klemme', 200 + i * 7.5, 140));
    S.connectPoles(t.page.doc, A, t.symbols(), t.plan(t.pin(a[0]!, '1'), t.pin(b[0]!, '1'), 4));
    const routes = routesOf(t.page, t.symbols());
    expect(routes).toHaveLength(4);
    for (const r of routes) {
      expect(r[1]![1] - r[0]![1]).toBeLessThanOrEqual(-500);
      expect(r.at(-2)![1] - r.at(-1)![1]).toBeLessThanOrEqual(-500);
    }
    expect(overlaps(routes)).toEqual([]);
  });

  it('Schienen ohne Ecke: Abgriffe sitzen über den Anschlüssen', () => {
    const t = setup();
    const fi = t.page.place('fi-4p', 100, 100);
    const plan = t.plan(t.rail('L1', 5000), t.pin(fi, '1'), 4);
    expect(plan.pairs.map((p) => p.from.at[0])).toEqual([9500, 10000, 10500, 11000]);
    expect(plan.pairs.every((p) => p.via.length === 0)).toBe(true);
  });

  it('connectPoles ist ein Rückgängig-Schritt', () => {
    const t = setup();
    const fi = t.page.place('fi-4p', 100, 100);
    const applied = S.connectPoles(t.page.doc, A, t.symbols(), t.plan(t.rail('L1', 10000), t.pin(fi, '1'), 4))!;
    expect(applied).not.toBeNull();
    expect(t.page.model().connections.size).toBe(4);
    expect(t.page.model().junctions.size).toBe(4);
    S.undoCommand(A, applied);
    expect(t.page.model().connections.size).toBe(0);
    expect(t.page.model().junctions.size).toBe(0);
    expect(S.connectPoles(t.page.doc, A, t.symbols(), { pairs: [], missing: [] })).toBeNull();
  });

  it('Gerät mit PE statt N: N der Schienen weicht, nicht die dritte Phase', () => {
    const t = setup(['L1', 'L2', 'L3', 'N', 'PE']);
    const fu = t.page.place('frequenzumrichter', 100, 100);
    for (const [from, to] of [[t.rail('L1', 10000), t.pin(fu, 'L1')], [t.pin(fu, 'L1'), t.rail('L1', 10000)]] as const) {
      const plan = t.plan(from, to, 4);
      expect(t.names(plan).map((n) => n.split('>').sort().join('>'))).toEqual(['L1>L1', 'L2>L2', 'L3>L3', 'PE>PE']);
      expect(plan.missing).toEqual([]);
    }
    expect(t.names(t.plan(t.rail('L1', 10000), t.pin(fu, 'U'), 4))).toEqual(['L1>U', 'L2>V', 'L3>W', 'PE>PE2']);
  });

  it('defaultPoles: Überspannungsableiter und Geräte mit Leiteranschlüssen', () => {
    const t = setup();
    const d = (target: S.WireTarget) => S.defaultPoles(t.page.model(), t.symbols(), target);
    const at = (symbol: string, pin: string, def?: S.SymbolDef) =>
      d(t.pin(def ? S.insertFragment(t.page.target, A, S.symbolFragment(def), [5000, 5000]).ids[0]! : t.page.place(symbol, 100, 100), pin));
    expect([at('ueberspannung-4p', 'L1'), at('ueberspannung-4p', 'PE'), at('ueberspannung-4p-melde', 'N'), at('ueberspannung-4p-melde', '11')]).toEqual([4, 1, 4, 1]);
    expect([at('ueberspannung-3p', 'L2'), at('ueberspannung-2p', 'L'), at('ueberspannung-1p', 'L')]).toEqual([3, 2, 1]);
    // Gerätekästen der Herstellerbibliotheken behalten die alte Vorgabe: Einzelne Leitungen von dort bleiben einpolig.
    const vendor = (id: string) => [...S.LOXONE_LIBRARY, ...S.KNX_LIBRARY].find((s) => s.id === id)!;
    expect([at('', 'L1', vendor('loxone:wallbox-11kw-tree')), at('', 'L', vendor('knx:spannungsversorgung')), at('', 'L', vendor('loxone:nano-dimmer-air'))]).toEqual([1, 1, 1]);
    // Nicht nur Leiter: weiterhin einpolig.
    expect([at('wechsler', '12'), at('motor-3ph', 'U1')]).toEqual([1, 1]);
  });

  it('defaultPoles: Wallbox und KNX-Spannungsversorgung an eine Klemme bleiben eine Leitung', () => {
    const t = setup([]);
    const k = t.page.place('klemme', 50, 150);
    for (const id of ['loxone:wallbox-11kw-tree', 'knx:spannungsversorgung']) {
      const def = [...S.LOXONE_LIBRARY, ...S.KNX_LIBRARY].find((s) => s.id === id)!;
      const box = S.insertFragment(t.page.target, A, S.symbolFragment(def), [10000, 5000]).ids[0]!;
      const pin = def.pins.find((x) => x.name === 'L1' || x.name === 'L')!.id;
      const d = (target: S.WireTarget) => S.defaultPoles(t.page.model(), t.symbols(), target);
      expect(Math.max(d(t.pin(box, pin)), d(t.pin(k, '1'))), id).toBe(1);
    }
  });

  it('defaultPolesBetween: Klemmenblock aus Leiterklemmen an Schienen verbindet alle Leiter ab der angeklickten Klemme', () => {
    const block = (names: string[], rails: string[]) => {
      const t = setup(rails);
      const ids = S.insertFragment(t.page.target, A, S.blockFragment(names, '', false), [9500, 26000]).ids;
      const model = () => t.page.model();
      const pin = (i: number): S.WireTarget => ({ type: 'pin', placement: ids[i]!, pin: '1' });
      const d = (a: S.WireTarget, b: S.WireTarget | null) => S.defaultPolesBetween(model(), t.symbols(), a, b, t.terminals());
      return { t, pin, d };
    };
    const five = block(['L1', 'L2', 'L3', 'N', 'PE'], ['L1', 'L2', 'L3', 'N', 'PE']);
    expect([0, 1, 3, 4].map((i) => five.d(five.pin(i), five.t.rail('L1', 9500)))).toEqual([5, 4, 2, 2]);
    // Ab PE zählen N und PE (wie `poles`: danach die davor liegenden N und PE). In beide Richtungen, ohne Ziel und an eine einzelne Schiene bleibt es bei der Vorgabe.
    expect(five.d(five.t.rail('L1', 9500), five.pin(0))).toBe(5);
    expect(five.d(five.pin(0), null)).toBe(1);
    expect(S.defaultPolesBetween(five.t.page.model(), five.t.symbols(), five.pin(0), five.t.rail('L1', 9500))).toBe(1);
    // Weniger Leiter als Schienen: so viele wie Klemmen. Nummerierte Klemmen bleiben bei einem Pol.
    const three = block(['L1', 'L2', 'L3'], ['L1', 'L2', 'L3', 'N', 'PE']);
    expect(three.d(three.pin(0), three.t.rail('L1', 9500))).toBe(3);
    const numbered = block(['1', '2', '3'], ['L1', 'L2', 'L3']);
    expect(numbered.d(numbered.pin(0), numbered.t.rail('L1', 9500))).toBe(1);
    const lone = block(['L1', 'L2', 'L3'], ['L1']);
    expect(lone.d(lone.pin(0), lone.t.rail('L1', 9500))).toBe(1);
  });

  it('defaultPolesBetween: Gerätekasten mit Leiteranschlüssen an Schienen verbindet alle Pole', () => {
    const t = setup(['L1', 'L2', 'L3', 'N', 'PE']);
    const def = S.POWER_LIBRARY.find((s) => s.name.startsWith('Weidmüller PRO TOP3 480W'))!;
    const box = S.insertFragment(t.page.target, A, S.symbolFragment(def), [10000, 15000]).ids[0]!;
    const k = t.page.place('klemme', 50, 150);
    const id = (name: string) => def.pins.find((x) => x.name === name)!.id;
    const d = (a: S.WireTarget, b: S.WireTarget | null) => S.defaultPolesBetween(t.page.model(), t.symbols(), a, b);
    // An Schienen in beide Richtungen alle vier Leiter, wie beim Ziehen gezeichnet.
    expect([d(t.pin(box, id('L1')), t.rail('L1', 9500)), d(t.rail('L1', 9500), t.pin(box, id('L1')))]).toEqual([4, 4]);
    expect(t.names(t.plan(t.pin(box, id('L1')), t.rail('L1', 9500), 4))).toEqual(['L1>L1', 'L2>L2', 'L3>L3', 'PE>PE']);
    // An eine Klemme, ohne Ziel, von der Gleichstromseite und an eine einzelne Schiene bleibt es eine Leitung.
    expect([d(t.pin(box, id('L1')), t.pin(k, '1')), d(t.pin(box, id('L1')), null), d(t.pin(box, id('1+')), t.rail('L1', 9500))]).toEqual([1, 1, 1]);
    const single = setup(['L1']);
    const lone = S.insertFragment(single.page.target, A, S.symbolFragment(def), [10000, 15000]).ids[0]!;
    expect(S.defaultPolesBetween(single.page.model(), single.symbols(), single.pin(lone, id('L1')), single.rail('L1', 9500))).toBe(1);
  });

  it('defaultPoles: gleichnamige Leiteranschlüsse zählen nicht als Pole', () => {
    const t = setup([]);
    const def: S.SymbolDef = { ...S.LIBRARY.find((s) => s.id === 'basis:ueberspannung-2p')!, id: 'test:doppelt', pins: [
      { id: 'L', name: 'L', x: 0, y: -750, dir: 'up', required: true }, { id: 'L~2', name: 'L', x: 750, y: -750, dir: 'up', required: true },
      { id: 'N', name: 'N', x: 1500, y: -750, dir: 'up', required: true }, { id: 'PE', name: 'PE', x: 0, y: 1000, dir: 'down', required: true },
    ] };
    const id = S.insertFragment(t.page.target, A, S.symbolFragment(def), [10000, 10000]).ids[0]!;
    expect(S.defaultPoles(t.page.model(), t.symbols(), t.pin(id, 'L'))).toBe(1);
  });

  it('Schienen L1, L2, L3, N (, PE) an L1, L2, L3, PE, N mit 4 Polen: drei Phasen und N', () => {
    // Gewählt sind auf der Geräteseite L1, L2, L3, PE, auf der Schienenseite L1, L2, L3, N. Das PE ohne Gegenstück weicht
    // zuerst (vor einer Phase); N wird vor PE eingetauscht, weil die Rollen in der Reihenfolge N, PE geprüft werden. So
    // bleiben alle drei Phasen und N, PE ist rot.
    const def: S.SymbolDef = { ...S.LIBRARY.find((s) => s.id === 'basis:ueberspannung-4p')!, id: 'test:l123-pe-n', pins:
      ['L1', 'L2', 'L3', 'PE', 'N'].map((name, i) => ({ id: name, name, x: i * 750, y: -750, dir: 'up' as const, required: true })) };
    for (const rails of [['L1', 'L2', 'L3', 'N'], ['L1', 'L2', 'L3', 'N', 'PE']]) {
      const t = setup(rails);
      const id = S.insertFragment(t.page.target, A, S.symbolFragment(def), [10000, 15000]).ids[0]!;
      expect(t.names(t.plan(t.rail('L1', 10000), t.pin(id, 'L1'), 4)), rails.join()).toEqual(['L1>L1', 'L2>L2', 'L3>L3', 'N>N']);
      expect(t.names(t.plan(t.pin(id, 'L1'), t.rail('L1', 10000), 4)), rails.join()).toEqual(['L1>L1', 'L2>L2', 'L3>L3', 'N>N']);
    }
  });

  it('defaultPoles', () => {
    const t = setup();
    const ls = t.page.place('ls-3p', 100, 50), k = t.page.place('klemme', 50, 50), fi = t.page.place('fi-4p', 150, 50), sp = t.page.place('schuetz-spule', 200, 50);
    const d = (target: S.WireTarget) => S.defaultPoles(t.page.model(), t.symbols(), target);
    expect([d(t.pin(ls, '1')), d(t.pin(k, '1')), d(t.pin(fi, '2')), d(t.pin(sp, 'A1')), d(t.rail('L1', 10000))]).toEqual([3, 1, 4, 1, 1]);
  });
});

describe('Mehrpolige Leitung an allen Symbolen der Bibliotheken', () => {
  /** Je Symbol und Richtung mit mindestens zwei Anschlüssen: gegen ein zweites gleiches Symbol und gegen L1, L2, L3, N, PE. */
  const groups = [S.LIBRARY, ...Object.values(S.VENDOR_LIBRARIES)].flat().flatMap((def) => (['up', 'down', 'left', 'right'] as const).flatMap((dir) => {
    const pins = def.pins.filter((pin) => pin.dir === dir).sort((a, b) => (dir === 'up' || dir === 'down' ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x));
    return pins.length >= 2 ? [{ def, dir, pins }] : [];
  }));
  it('verbindet so viele Pole, wie beide Seiten nach Rolle hergeben', () => {
    const failures: string[] = [];
    for (const { def, dir, pins } of groups) {
      const t = setup(['L1', 'L2', 'L3', 'N', 'PE']);
      const place = (x: number, y: number) => S.insertFragment(t.page.target, A, S.symbolFragment(def), [x, y]).ids[0]!;
      const a = place(10000, 15000), b = place(25000, 25000);
      const k = Math.min(5, pins.length);
      const first = pins.slice(0, k);
      const has = (role: S.PoleRole) => new Set(first.filter((pin) => S.poleRole(pin.name) === role).map((pin) => pin.name)).size;
      // Schienen: höchstens drei Phasen, der Reihe nach; ein gleichnamiger Anschluss belegt seine Phase, erhält aber keine.
      const phases = first.filter((pin) => S.poleRole(pin.name) === 'phase').slice(0, 3).map((pin) => pin.name);
      const ideal = Math.min(k, new Set(phases).size + Math.min(1, has('n')) + Math.min(1, has('pe')));
      const check = (label: string, plan: S.PolePlan, expected: number) => {
        const wrong = plan.pairs.filter((p) => p.from.role !== p.to.role);
        // Phase i an Phase i: Gleichnamige Anschlüsse erhalten nie zwei verschiedene Phasen.
        const pinName = (pole: S.Pole) => (pole.target.type === 'pin' ? def.pins.find((x) => x.id === (pole.target as { pin: string }).pin)?.name : undefined);
        const seen = new Map<string, string>();
        for (const pair of plan.pairs.filter((x) => x.from.role === 'phase')) for (const [mine, other] of [[pair.from, pair.to], [pair.to, pair.from]] as const) {
          const n = pinName(mine), o = pinName(other) ?? t.name(other);
          if (n === undefined) continue;
          if (seen.has(n) && seen.get(n) !== o) wrong.push(pair);
          seen.set(n, o);
        }
        if (plan.pairs.length < expected || wrong.length) failures.push(`${def.id} ${dir} ${label}: ${t.names(plan).join(' ')} (erwartet ${expected})`);
      };
      check('gleiches Symbol', t.plan(t.pin(a, pins[0]!.id), t.pin(b, pins[0]!.id), k), k);
      check('ab Schiene', t.plan(t.rail('L1', 10000), t.pin(a, pins[0]!.id), k), ideal);
      check('zur Schiene', t.plan(t.pin(a, pins[0]!.id), t.rail('L1', 10000), k), ideal);
    }
    expect(failures).toEqual([]);
  }, 60000);
});
