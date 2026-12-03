/**
 * Leitung von einem Anschluss zu einer Schiene über ein Gerät dazwischen (Kontakt, Schutzorgan): Statt einer
 * durchgehenden Leitung entstehen Anschluss → Gerät und Gerät → Schiene. Rein geometrisch, es wird nichts gespeichert.
 */
import type { Id } from './ids';
import type { ProjectIndex } from './index-doc';
import { MAX_WIRES, pinWires, resolveEndpoint, type PageModel } from './page';
import { passThrough } from './pass-through';
import { route } from './geometry';
import { findRoute, withPaths, type RouteEnd, type RouteField } from './routing';
import { poleRole, poles, type Pole, type PolePair, type PolePlan } from './multipole';
import { isBlockBox, keyFunction, type SymbolDef } from './symbols';
import type { Terminal } from './terminals';
import type { WireTarget } from './wiring';

/** Einpolige Leitung als Plan, damit sie wie eine mehrpolige über ein Gerät geteilt werden kann; ohne Pol `null`. */
export function singlePole(
  model: PageModel, symbols: Map<string, SymbolDef>, index: ProjectIndex, terminals: Map<Id, Terminal>, from: WireTarget, to: WireTarget,
): PolePlan | null {
  const a = poles(model, symbols, index, terminals, from, 1)[0], b = poles(model, symbols, index, terminals, to, 1)[0];
  return a && b ? { pairs: [{ from: a, to: b, via: [], routed: false }], missing: [] } : null;
}

/** Kontakte und Schutzorgane der Grundbibliothek; Klemmen und Klemmenblöcke nie. */
const isDevice = (symbol: string, terminalId: unknown) =>
  !terminalId && keyFunction(symbol) !== 'terminal' && !isBlockBox(symbol) && (keyFunction(symbol) === 'contact' || passThrough(symbol).length > 0);

/** Spielraum neben den Spalten der Pole, in dem ein Gerät noch als «dazwischen» gilt (10 mm). */
const SLACK = 1000;

/**
 * Teilt die Paare, die auf einer Schiene enden und zwischen denen ein Gerät liegt, an dessen Anschlüssen. Pole in
 * derselben Spalte wie ein Anschluss des Geräts gehören zusammen; die übrigen folgen der Reihenfolge der Spalten
 * (Klemmen und Geräteanschlüsse haben nicht immer denselben Abstand). Ein N-Pol geht nur an einen N-Anschluss, PE
 * bleibt direkt. Pole ohne freien Anschluss bleiben, wie sie sind. `null`, wenn nichts zu teilen ist. Mehrere
 * Geräte: das mit den meisten Treffern, dann das nächste zum Anfang.
 */
export function splitAtDevice(model: PageModel, symbols: Map<string, SymbolDef>, plan: PolePlan, field?: RouteField): PolePlan | null {
  const isRail = (p: Pole) => p.target.type === 'rail';
  const eligible = (pair: PolePair) => isRail(pair.from) !== isRail(pair.to) && pair.from.role !== 'pe' && pair.to.role !== 'pe';
  const pinEnd = (pair: PolePair) => (isRail(pair.from) ? pair.to : pair.from);
  const own = new Set(plan.pairs.flatMap((p) => [p.from, p.to]).flatMap((p) => (p.target.type === 'pin' ? [p.target.placement] : [])));
  const candidates = plan.pairs.filter(eligible).sort((a, b) => pinEnd(a).at[0] - pinEnd(b).at[0]);
  if (!candidates.length) return null;
  const [minX, maxX] = [pinEnd(candidates[0]!).at[0] - SLACK, pinEnd(candidates.at(-1)!).at[0] + SLACK];

  /** Treffer je Paar: der Anschluss des Geräts zum Anfang hin und der zum Ende hin. */
  const hits = (placement: Id, symbol: SymbolDef) => {
    const here = new Map([[model.placements.get(placement)!.symbol, symbol]]);
    const pins = symbol.pins.flatMap((pin) => {
      const e = resolveEndpoint(model, here, { placement, pin: pin.id });
      return e ? [{ id: pin.id, name: pin.name, at: e.pos }] : [];
    });
    const byX = new Map<number, typeof pins>();
    for (const pin of pins) byX.set(pin.at[0], [...(byX.get(pin.at[0]) ?? []), pin]);
    const columns = [...byX].filter(([x]) => x >= minX && x <= maxX).map(([x, list]) => ({ x, list, role: poleRole(...list.map((p) => p.name)) })).sort((a, b) => a.x - b.x);
    /** Anschlüsse einer Spalte zwischen den Enden des Paars, nah und fern vom Anfang; `null`, wenn sie nicht taugen. */
    const across = (pair: PolePair, column: (typeof columns)[number]) => {
      const [lo, hi] = [Math.min(pair.from.at[1], pair.to.at[1]), Math.max(pair.from.at[1], pair.to.at[1])];
      const between = column.list.filter((p) => p.at[1] > lo && p.at[1] < hi).sort((a, b) => Math.abs(a.at[1] - pair.from.at[1]) - Math.abs(b.at[1] - pair.from.at[1]));
      const [near, far] = [between[0], between.at(-1)];
      if (!near || !far || near.at[1] === far.at[1] || [near, far].some((c) => pinWires(model, placement, c.id) >= MAX_WIRES)) return null;
      return [near, far] as const;
    };
    const found = new Map<PolePair, [Pole, Pole]>();
    const used = new Set<(typeof columns)[number]>();
    const take = (pair: PolePair, column: (typeof columns)[number]) => {
      const ends = across(pair, column);
      if (!ends) return false;
      const pole = (c: (typeof ends)[number], role: Pole['role']): Pole => ({ target: { type: 'pin', placement, pin: c.id }, at: c.at, role });
      found.set(pair, [pole(ends[0], pair.from.role), pole(ends[1], pair.to.role)]);
      used.add(column);
      return true;
    };
    // Ein N-Anschluss gehört nur einem N-Pol.
    const fits = (pair: PolePair, column: (typeof columns)[number]) => !used.has(column) && (column.role !== 'n' || pinEnd(pair).role === 'n');
    // 1. Pole genau über einem Anschluss des Geräts.
    for (const pair of candidates) {
      const column = columns.find((c) => c.x === pinEnd(pair).at[0] && fits(pair, c));
      if (column) take(pair, column);
    }
    // 2. Der Rest in der Reihenfolge der Spalten; N sucht zuerst einen N-Anschluss. Ein Pol über einer Spalte des Geräts
    // (die aber voll ist) bleibt direkt, er springt nicht in eine andere.
    for (const pair of candidates.filter((p) => !found.has(p) && !columns.some((c) => c.x === pinEnd(p).at[0] && (c.role !== 'n' || pinEnd(p).role === 'n')))) {
      const open = columns.filter((c) => fits(pair, c) && across(pair, c));
      const column = pinEnd(pair).role === 'n' ? open.find((c) => c.role === 'n') : open.find((c) => c.role !== 'n');
      if (column) take(pair, column);
    }
    return found;
  };
  let best: Map<PolePair, [Pole, Pole]> | null = null, bestDistance = Infinity;
  const start = plan.pairs[0]?.from.at;
  for (const p of model.placements.values()) {
    const symbol = symbols.get(p.symbol);
    if (!symbol || own.has(p.id) || !isDevice(p.symbol, p.terminalId)) continue;
    const found = hits(p.id, symbol);
    if (!found.size) continue;
    const first = [...found.values()][0]![0].at;
    const distance = start ? Math.abs(first[1] - start[1]) : 0;
    if (!best || found.size > best.size || (found.size === best.size && distance < bestDistance)) { best = found; bestDistance = distance; }
  }
  if (!best) return null;
  const chosen = best;
  const pairs = plan.pairs.flatMap((pair): PolePair[] => {
    const via = chosen.get(pair);
    return via ? [{ from: pair.from, to: via[0], via: [], routed: false }, { from: via[1], to: pair.to, via: [], routed: false }] : [pair];
  });
  return { pairs: field ? straightened(model, symbols, pairs, chosen, field) : pairs, missing: plan.missing };
}

/** Lage und Richtung eines Pols für die Wegsuche. */
function endOf(model: PageModel, symbols: Map<string, SymbolDef>, pole: Pole): RouteEnd {
  const e = pole.target.type === 'pin' ? resolveEndpoint(model, symbols, pole.target) : null;
  return { at: e?.pos ?? pole.at, dir: e?.dir ?? null };
}

/**
 * Pole, die am Gerät vorbeilaufen (PE), folgten dem Weg der ungeteilten Leitungen um das Gerät herum. Nach dem Teilen
 * werden sie neu geführt, hinter den Wegen der geteilten; ohne freien Weg bleibt die einfache Führung.
 */
function straightened(model: PageModel, symbols: Map<string, SymbolDef>, pairs: PolePair[], split: ReadonlyMap<PolePair, unknown>, field: RouteField): PolePair[] {
  // Geteilte Teilstücke haben `via` leer und `routed` falsch; es bleiben die ungeteilten mit eigenem Umweg.
  const direct = new Set(pairs.filter((p) => !split.has(p) && (p.via.length > 0 || p.routed)));
  if (!direct.size) return pairs;
  const [done, rest] = [pairs.filter((p) => !direct.has(p)), pairs.filter((p) => direct.has(p))];
  let planned = withPaths(field, done.map((p) => route(p.from.at, endOf(model, symbols, p.from).dir, p.to.at, endOf(model, symbols, p.to).dir, p.via)));
  const redone = new Map<PolePair, PolePair>();
  for (const pair of rest) {
    const [a, b] = [endOf(model, symbols, pair.from), endOf(model, symbols, pair.to)];
    const found = findRoute(planned, a, b);
    const next: PolePair = found ? { ...pair, via: found.slice(1, -1), routed: true } : { ...pair, via: [], routed: false };
    redone.set(pair, next);
    planned = withPaths(planned, [found ?? route(a.at, a.dir, b.at, b.dir, [])]);
  }
  return pairs.map((p) => redone.get(p) ?? p);
}
