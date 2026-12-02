import type { TerminalKind } from './entities';
import type { Fragment } from './fragment';
import type { Pt } from './geometry';
import type { Id } from './ids';
import { BLOCK_BOX } from './library';
import { SLOT_3PH } from './symbol-style';
import type { PageModel } from './page';
import { isBlockBox, symbolKey } from './symbols';

/**
 * Klemmenblock: eine eigene Klemmenleiste (ein Kennzeichen), deren Klemmen als Kästchen nebeneinanderstehen. Jedes Kästchen
 * ist eine gewöhnliche Klemme mit dem Namen als Nummer; Potenziale setzt der Block keine.
 */
export const BLOCK_PITCH = 500, BLOCK_MAX = 50, BLOCK_NAME_MAX = 12;
export type BlockProblem = 'empty' | 'many' | 'long' | 'duplicate';

export const BLOCK_TEMPLATES: { id: string; name: string; names: string[] }[] = [
  { id: 'lnpe', name: 'LNPE', names: ['L', 'N', 'PE'] },
  { id: '3lpe', name: '3LPE', names: ['L1', 'L2', 'L3', 'PE'] },
  { id: '3lnpe', name: '3LNPE', names: ['L1', 'L2', 'L3', 'N', 'PE'] },
];

/** Namen, durch Leerzeichen getrennt. */
export function parseBlockNames(text: string): { names: string[]; problem: BlockProblem | null; duplicates: string[] } {
  const names = text.split(/\s+/).filter(Boolean);
  const seen = new Set<string>(), duplicates = new Set<string>();
  for (const n of names) { if (seen.has(n)) duplicates.add(n); seen.add(n); }
  const problem: BlockProblem | null = !names.length ? 'empty' : names.length > BLOCK_MAX ? 'many' : names.some((n) => n.length > BLOCK_NAME_MAX) ? 'long' : duplicates.size ? 'duplicate' : null;
  return { names, problem, duplicates: [...duplicates] };
}

const kindOf = (name: string): TerminalKind => (name.toUpperCase() === 'N' ? 'n' : name.toUpperCase() === 'PE' ? 'pe' : 'standard');

/**
 * Pfadmitte des Blocks, gemessen ab dem ersten Kästchen: `L1`–`L3` am Platz des ersten Namens, `L` auf der Mitte, sonst die
 * Mitte der Reihe auf dem Raster 250. Gross- und Kleinschreibung zählt nicht.
 */
export function blockPathX(names: string[]): number {
  const first = names[0]?.toUpperCase();
  if (first === 'L1' || first === 'L2' || first === 'L3') return -SLOT_3PH[first] || 0; // L2 ergäbe sonst -0.
  if (first === 'L') return 0;
  return Math.round(((names.length - 1) * BLOCK_PITCH) / 2 / 250) * 250;
}

/** Ausschnitt eines Blocks, links oben am Einfügepunkt. `externalUp`: Anschluss 2 (extern) oben, sonst unten. */
export function blockFragment(names: string[], purpose: string, externalUp: boolean): Fragment {
  const text = purpose.trim().slice(0, 200);
  return {
    ...(text ? { data: { block: { purpose: text } } } : {}),
    pathX: blockPathX(names),
    symbols: [BLOCK_BOX], junctions: [], connections: [], texts: [],
    placements: names.map((name, i) => ({
      ref: `k${i + 1}`, pos: [i * BLOCK_PITCH, 0], rot: externalUp ? 180 : 0, mirror: false, symbol: symbolKey(BLOCK_BOX), device: 'block', terminalKind: kindOf(name), terminalNumber: name,
    })),
  };
}

/** Zusammenhängende Gruppen: dieselbe Leiste und im Abstand eines Kästchens waagrecht oder senkrecht benachbart. Je Gruppe nach x, dann y. */
export function blockGroups<T>(items: T[], strip: (item: T) => unknown, at: (item: T) => Pt): T[][] {
  const byStrip = new Map<unknown, T[]>();
  for (const item of items) { const list = byStrip.get(strip(item)); if (list) list.push(item); else byStrip.set(strip(item), [item]); }
  const groups: T[][] = [];
  for (const list of byStrip.values()) {
    const where = new Map(list.map((item) => [at(item).join(), item]));
    const seen = new Set<T>();
    for (const start of list) {
      if (seen.has(start)) continue;
      const group: T[] = [];
      for (const queue = [start]; queue.length; ) {
        const item = queue.pop()!;
        if (seen.has(item)) continue;
        seen.add(item);
        group.push(item);
        const [x, y] = at(item);
        for (const next of [[x - BLOCK_PITCH, y], [x + BLOCK_PITCH, y], [x, y - BLOCK_PITCH], [x, y + BLOCK_PITCH]]) { const other = where.get(next.join()); if (other && !seen.has(other)) queue.push(other); }
      }
      groups.push(group.sort((a, b) => at(a)[0] - at(b)[0] || at(a)[1] - at(b)[1]));
    }
  }
  return groups;
}

/** Alle Kästchen des Blocks, zu dem das Element gehört; sonst nur das Element selbst. */
export function blockMembers(model: PageModel, id: Id): Id[] {
  const p = model.placements.get(id);
  if (!p || !isBlockBox(p.symbol) || !p.deviceId) return [id];
  const boxes = [...model.placements.values()].filter((q) => isBlockBox(q.symbol) && q.deviceId === p.deviceId);
  return (blockGroups(boxes, (q) => q.deviceId, (q) => q.pos).find((g) => g.some((q) => q.id === id)) ?? [p]).map((q) => q.id);
}
