/** Leitungen einer Auswertung (Teil von `refs.ts`): Gegenstellen, Ziele hinter Abgriffen, Adern und ihre Enden. */
import type { Id } from '../ids';
import type { ViewContext } from './context';
import type { RailViews } from './rails';
import { parseRef, wireKey, type CoreEnd, type CoreUse, type Located, type PotentialUse, type Project, type WireEnd, type WireGoal } from './types';

export function wireViews(v: ViewContext, { railTargets }: RailViews) {
  const { pages, ordered, where, fn, incoming, qualify, refText, endName } = v;
  const wiresAt = (l: Located, pin: string): WireEnd[] => {
    const entry = pages.get(l.pageId)!;
    return (entry.wires.get(wireKey(l.placement.id, pin)) ?? []).map((w) =>
      (w.to === -2 ? { far: undefined, farPin: '', rail: w.toPin, number: w.n, core: w.core } : { far: entry.list[w.to], farPin: w.toPin, number: w.n, core: w.core }));
  };
  let cores: Map<Id, CoreUse[]> | null = null;
  const coreUses = () => {
    if (!cores) {
      cores = new Map();
      for (const pageId of ordered) {
        const entry = pages.get(pageId)!;
        for (const [coreId, connectionId] of entry.extract.c) {
          const use = { pageId, locationId: entry.locationId, connectionId };
          const list = cores.get(coreId);
          if (list) list.push(use); else cores.set(coreId, [use]);
        }
      }
    }
    return cores;
  };

  const goalsAt = (at: Located, pin: string): WireGoal[] =>
    wiresAt(at, pin).flatMap((w) => (w.rail ? railTargets(at, pin, w.rail) : w.far ? [{ at: w.far, pin: w.farPin }] : []));
  const behind = (at: Located) => (at.symbol?.pins ?? []).flatMap((p) => goalsAt(at, p.id));
  const goalLabel: Project['goalLabel'] = (fromPage, goal) =>
    ('next' in goal ? `→ ${qualify(fromPage, goal.next.pageId, goal.next.text)}` : goal.label);

  /** Abbruchstellen sind keine Anschlüsse: Statt ihrer zählt, was dahinter angeschlossen ist. */
  const coreEnds = (coreId: Id) => {
    const ends = new Map<string, CoreEnd>();
    const add = (name: string, at: Located, label?: boolean) => ends.set(`${at.locationId} ${name}`, { name, locationId: at.locationId, pageId: at.pageId, ...(label ? { label } : {}) });
    for (const pageId of new Set((coreUses().get(coreId) ?? []).map((u) => u.pageId))) for (const l of pages.get(pageId)!.list) for (const pin of l.symbol?.pins ?? []) {
      if (!wiresAt(l, pin.id).some((w) => w.core === coreId)) continue;
      if (fn(l) !== 'link') { add(endName(l, pin.id), l); continue; }
      const ref = parseRef(l.placement.r ?? '');
      const linked = ref.type === 'link' ? where.get(ref.placementId) : undefined;
      for (const other of new Set([...(linked ? [linked] : []), ...(incoming(l.placement.id) ?? [])])) {
        const goals = behind(other);
        // Von der Seite der Schiene aus gelesen: Den Schrank setzt die Kabelliste selbst davor.
        for (const goal of goals) if ('at' in goal) add(endName(goal.at, goal.pin), goal.at); else add(goalLabel(other.pageId, goal), other, true);
        if (!goals.length) add(`→ ${refText(l.pageId, other)}`, other);
      }
      if (ref.type === 'text') add(`→ ${ref.text} (ungeprüft)`, l);
    }
    return [...ends.values()];
  };
  let potentials: Map<Id, PotentialUse[]> | null = null;
  /** Aus Schienen und Netzen der Seitenauszüge, in Blattreihenfolge; je Element nur die erste Nennung. */
  const potentialUses = (potentialId: Id): PotentialUse[] => {
    if (!potentials) {
      potentials = new Map();
      const kinds = ['placements', 'connections', 'rails'] as const;
      const add = (potential: Id, use: PotentialUse) => {
        const list = potentials!.get(potential) ?? [];
        if (!list.some((u) => u.id === use.id)) list.push(use);
        potentials!.set(potential, list);
      };
      for (const pageId of ordered) {
        const { extract } = pages.get(pageId)!;
        // Schienen auch ohne Abgriff (sie stehen nur in `r`), danach die Netze.
        for (const [id, potential] of extract.r) add(potential, { pageId, kind: 'rails', id });
        for (const [, entries] of extract.n) for (const [potential, id, source] of entries) add(potential, { pageId, kind: kinds[source] ?? 'placements', id });
      }
    }
    return potentials.get(potentialId) ?? [];
  };
  return { wiresAt, coreUses, behind, goalLabel, coreEnds, potentialUses };
}

export type WireViews = ReturnType<typeof wireViews>;
