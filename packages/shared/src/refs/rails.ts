/** Schienen einer Auswertung (Teil von `refs.ts`): Fortsetzung auf Nachbarseiten, Abgriffe, Ziele am Abgriff. */
import type { Id } from '../ids';
import { pathAt } from '../page';
import type { ViewContext } from './context';
import type { Located, ProjectRail, RailContinuation, RailEnd, RailRow, RailTap, WireGoal } from './types';

export function railViews(v: ViewContext) {
  const { pages, index, pageRef } = v;
  const outer = (list: RailRow[], side: 'left' | 'right') => list.reduce((best, r) =>
    (side === 'left' ? r.x1 < best.x1 || (r.x1 === best.x1 && r.id < best.id) : r.x2 > best.x2 || (r.x2 === best.x2 && r.id < best.id)) ? r : best);
  const railEnd = (pageId: Id, rail: RailRow, x: number): RailEnd => {
    const entry = pages.get(pageId)!;
    return { text: pageRef(pageId, pathAt(x / entry.scale, entry.format, entry.paths)), pageId, railId: rail.id };
  };
  const continuation = (railId: Id): RailContinuation => {
    const found = v.railPage.get(railId);
    const on = found && v.railDir.get(found.key)?.get(found.pageId);
    if (!found || !on) return {};
    const { list, at } = v.railPages(found.key);
    const i = at.get(found.pageId)!;
    const result: RailContinuation = {};
    const before = list[i - 1], after = list[i + 1];
    const dir = v.railDir.get(found.key)!;
    if (before && outer(on, 'left').id === railId) { const r = outer(dir.get(before)!, 'right'); result.left = railEnd(before, r, r.x2); }
    if (after && outer(on, 'right').id === railId) { const r = outer(dir.get(after)!, 'left'); result.right = railEnd(after, r, r.x1); }
    return result;
  };
  const rail = (pageId: Id, railId: Id): ProjectRail | undefined => {
    const row = pages.get(pageId)?.rails.find((r) => r.id === railId);
    return row && { ...row, pageId };
  };
  const railTargets = (at: Located, pin: string, railId: Id): WireGoal[] => {
    const row = rail(at.pageId, railId);
    if (!row) return [];
    const potential = index.potentials.get(row.potentialId);
    if (potential?.tap !== 'loop') return [{ label: potential?.name.value ?? '?' }];
    const mine = (t: RailTap) => t.at.placement.id === at.placement.id && t.pin === pin;
    const others = row.taps.filter((t) => !mine(t));
    const next = continuation(railId);
    const goals: WireGoal[] = [];
    for (const own of row.taps.filter(mine)) {
      const left = others.filter((t) => t.x < own.x).at(-1)?.x, right = others.find((t) => t.x > own.x)?.x;
      for (const t of others) if (t.x === own.x || t.x === left || t.x === right) goals.push({ at: t.at, pin: t.pin });
      if (left === undefined && next.left) goals.push({ next: next.left });
      if (right === undefined && next.right) goals.push({ next: next.right });
    }
    return goals;
  };
  return { continuation, rail, railTargets };
}

export type RailViews = ReturnType<typeof railViews>;
