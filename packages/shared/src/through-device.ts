/**
 * Leitung von einem Anschluss zu einer Schiene über ein Gerät dazwischen (Kontakt, Schutzorgan): Statt einer
 * durchgehenden Leitung entstehen Anschluss → Gerät und Gerät → Schiene. Rein geometrisch, es wird nichts gespeichert.
 */
import type { Pt } from './geometry';
import type { Id } from './ids';
import type { ProjectIndex } from './index-doc';
import { MAX_WIRES, pinWires, resolveEndpoint, type PageModel } from './page';
import { passThrough } from './pass-through';
import { poles, type Pole, type PolePair, type PolePlan } from './multipole';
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

/**
 * Teilt die Paare, die auf einer Schiene enden und zwischen denen in ihrer Spalte ein Gerät liegt, an dessen
 * Anschlüssen. PE und Paare ohne Gerät oder mit vollem Anschluss bleiben, wie sie sind. `null`, wenn nichts zu teilen
 * ist. Mehrere Geräte: das mit den meisten Treffern, dann das nächste zum Anfang.
 */
export function splitAtDevice(model: PageModel, symbols: Map<string, SymbolDef>, plan: PolePlan): PolePlan | null {
  const isRail = (p: Pole) => p.target.type === 'rail';
  const eligible = (pair: PolePair) => isRail(pair.from) !== isRail(pair.to) && pair.from.role !== 'pe' && pair.to.role !== 'pe';
  const own = new Set(plan.pairs.flatMap((p) => [p.from, p.to]).flatMap((p) => (p.target.type === 'pin' ? [p.target.placement] : [])));
  /** Anschlüsse eines Geräts je Paar: der nähere zum Anfang, der weitere zum Ende. */
  const hits = (placement: Id, symbol: SymbolDef) => {
    const found = new Map<PolePair, [Pole, Pole]>();
    for (const pair of plan.pairs) {
      if (!eligible(pair)) continue;
      const x = (isRail(pair.from) ? pair.to : pair.from).at[0];
      const [lo, hi] = [Math.min(pair.from.at[1], pair.to.at[1]), Math.max(pair.from.at[1], pair.to.at[1])];
      const column = symbol.pins
        .flatMap((pin) => { const e = resolveEndpoint(model, new Map([[model.placements.get(placement)!.symbol, symbol]]), { placement, pin: pin.id }); return e && e.pos[0] === x && e.pos[1] > lo && e.pos[1] < hi ? [{ pin: pin.id, at: e.pos }] : []; })
        .sort((a, b) => Math.abs(a.at[1] - pair.from.at[1]) - Math.abs(b.at[1] - pair.from.at[1]));
      if (column.length < 2) continue;
      const [near, far] = [column[0]!, column.at(-1)!];
      if (near.at[1] === far.at[1] || [near, far].some((c) => pinWires(model, placement, c.pin) >= MAX_WIRES)) continue;
      const pole = (c: { pin: string; at: Pt }, role: Pole['role']): Pole => ({ target: { type: 'pin', placement, pin: c.pin }, at: c.at, role });
      found.set(pair, [pole(near, pair.from.role), pole(far, pair.to.role)]);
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
  return { pairs, missing: plan.missing };
}
