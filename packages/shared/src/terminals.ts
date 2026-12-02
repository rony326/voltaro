import type * as Y from 'yjs';
import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';
import { combine, run, type AppliedCommand, type CommandContext, type CreateResult } from './commands';
import type { TerminalKind } from './entities';
import { byOrder, readEntities, readIndex } from './index-doc';
import { newId, type Id } from './ids';
import type { MvValue } from './mv';

export interface Terminal { id: Id; stripId: Id; number: MvValue;
  /** Eigener Verwendungszweck; leer gilt der abgeleitete (`Project.terminalPurpose`). */
  purpose: MvValue; order: string; kind: TerminalKind; level: number; reserve: boolean; bridge: string | null; deleted: boolean }

export function readTerminals(doc: Y.Doc): Map<Id, Terminal> {
  return new Map(readEntities(doc, 'terminals', []).map(({ id, plain, mv }) => [id, {
    id, stripId: plain.stripId as Id, number: mv('number'), purpose: mv('purpose'), order: plain.order as string, kind: plain.kind as TerminalKind,
    level: plain.level as number, reserve: plain.reserve as boolean, bridge: (plain.bridge as string | undefined) ?? null, deleted: plain.deletedAt != null,
  }]));
}

/** Lebende Klemmen einer Leiste in Reihenfolge. */
export const stripTerminals = (doc: Y.Doc, stripId: Id) => [...readTerminals(doc).values()].filter((t) => t.stripId === stripId && !t.deleted).sort(byOrder);

export function nextTerminalNumber(terminals: Terminal[]): string {
  const used = new Set(terminals.map((t) => t.number.value));
  let n = Math.max(0, ...terminals.map((t) => (/^\d+$/.test(t.number.value) ? Number(t.number.value) : 0))) + 1;
  while (used.has(String(n))) n++;
  return String(n);
}

/** Schlüssel zwischen zwei Nachbarn; gleiche Schlüssel (gleichzeitiges Anfügen) werden übersprungen. */
function between(list: { order: string }[], after: number): string {
  const lower = list[after]?.order ?? null;
  const upper = list.slice(after + 1).find((t) => lower === null || t.order > lower)?.order ?? null;
  return generateKeyBetween(lower, upper);
}

export interface TerminalInput { stripId: Id; afterId?: Id; number?: string; kind?: TerminalKind; level?: number; reserve?: boolean }

export function createTerminal(doc: Y.Doc, ctx: CommandContext, input: TerminalInput): CreateResult {
  const list = stripTerminals(doc, input.stripId);
  const at = input.afterId ? list.findIndex((t) => t.id === input.afterId) : list.length - 1;
  let id = '';
  const applied = run(doc, ctx, 'Klemme anlegen', (r) => {
    id = r.create('terminals',
      { stripId: input.stripId, order: between(list, at), kind: input.kind ?? 'standard', level: input.level ?? 0, reserve: input.reserve ?? false },
      { number: { value: input.number ?? nextTerminalNumber(list), mode: input.number === undefined ? 'auto' : 'manual' } });
  });
  return { id, applied };
}

/** Legt eine leere Leiste samt erster Klemme an. */
export function createStrip(doc: Y.Doc, ctx: CommandContext, tag: string): CreateResult {
  let id = '';
  const device = run(doc, ctx, 'Klemmenleiste anlegen', (r) => { id = r.create('devices', {}, { tag }, 'auto'); });
  return { id, applied: combine('Klemmenleiste anlegen', device, createTerminal(doc, ctx, { stripId: id }).applied) };
}

/** Löscht eine Leiste samt ihren Klemmen (weich). */
export function deleteStrip(doc: Y.Doc, ctx: CommandContext, stripId: Id): AppliedCommand {
  const now = ctx.now();
  return run(doc, ctx, 'Klemmenleiste löschen', (r) => {
    r.plain('devices', stripId, 'deletedAt', now);
    for (const t of stripTerminals(doc, stripId)) r.plain('terminals', t.id, 'deletedAt', now);
  });
}

/** Verschiebt vor eine andere Klemme der Leiste oder ans Ende. */
export function moveTerminal(doc: Y.Doc, ctx: CommandContext, id: Id, beforeId: Id | null): AppliedCommand {
  const self = readTerminals(doc).get(id);
  if (!self) throw new Error('Unbekannte Klemme');
  const list = stripTerminals(doc, self.stripId).filter((t) => t.id !== id);
  const at = beforeId ? list.findIndex((t) => t.id === beforeId) : -1;
  const lower = at < 0 ? list.at(-1)?.order ?? null : list.slice(0, at).reverse().find((t) => t.order < list[at]!.order)?.order ?? null;
  const order = generateKeyBetween(lower, at < 0 ? null : list[at]!.order);
  return run(doc, ctx, 'Klemme verschieben', (r) => r.plain('terminals', id, 'order', order));
}

export function sortTerminals(doc: Y.Doc, ctx: CommandContext, stripId: Id): AppliedCommand {
  const list = stripTerminals(doc, stripId).sort((a, b) => a.number.value.localeCompare(b.number.value, 'de-CH', { numeric: true }) || a.level - b.level);
  const keys = generateNKeysBetween(null, null, list.length);
  return run(doc, ctx, 'Klemmen sortieren', (r) => list.forEach((t, i) => r.plain('terminals', t.id, 'order', keys[i])));
}

/** Weiteres Stockwerk direkt unter einer Klemme. */
export function addLevel(doc: Y.Doc, ctx: CommandContext, id: Id): CreateResult | null {
  const self = readTerminals(doc).get(id);
  if (!self) return null;
  const level = Math.max(self.level, 1) + 1;
  if (level > 4) return null;
  const raise = run(doc, ctx, 'Stock', (r) => { if (self.level === 0) r.plain('terminals', id, 'level', 1); });
  const made = createTerminal(doc, ctx, { stripId: self.stripId, afterId: id, level, kind: self.kind });
  return { id: made.id, applied: combine('Stock hinzufügen', raise, made.applied) };
}

export function bridgeTerminals(doc: Y.Doc, ctx: CommandContext, ids: Id[], bridged: boolean): AppliedCommand {
  const group = bridged ? newId() : null;
  return run(doc, ctx, bridged ? 'Brücken' : 'Brücke lösen', (r) => { for (const id of ids) r.plain('terminals', id, 'bridge', group); });
}

export interface TerminalRenumbering { id: Id; from: string; to: string }
/** Zählt die automatischen Nummern in Leistenreihenfolge durch; fixierte bleiben belegt. */
export function planTerminalRenumber(list: Terminal[], start = 1): TerminalRenumbering[] {
  const taken = new Set(list.filter((t) => t.number.mode === 'manual' || t.number.conflict).map((t) => t.number.value));
  let n = start;
  return list.flatMap((t) => {
    if (t.number.mode === 'manual' || t.number.conflict) return [];
    while (taken.has(String(n))) n++;
    const to = String(n++);
    return to === t.number.value ? [] : [{ id: t.id, from: t.number.value, to }];
  });
}

export interface CableInput { tag?: string; type: string; cores: number; crossSection?: string }

export function createCable(indexDoc: Y.Doc, ctx: CommandContext, input: CableInput): CreateResult {
  const cables = [...readIndex(indexDoc).cables.values()];
  const taken = new Set(cables.filter((c) => !c.deleted).map((c) => c.tag.value));
  let n = 1;
  while (taken.has(`-W${n}`)) n++;
  const count = Math.min(Math.max(Math.trunc(input.cores), 0), 200);
  const keys = generateNKeysBetween(null, null, count);
  let id = '';
  const applied = run(indexDoc, ctx, 'Kabel anlegen', (r) => {
    id = r.create('cables', { order: generateKeyBetween(cables.map((c) => c.order).sort().at(-1) ?? null, null), type: input.type },
      { tag: { value: input.tag || `-W${n}`, mode: input.tag ? 'manual' : 'auto' } });
    keys.forEach((order, i) => r.create('cores', { order, cableId: id, color: '', crossSection: input.crossSection ?? '' }, { name: { value: String(i + 1), mode: 'auto' } }));
  });
  return { id, applied };
}

export const cableCores = (index: { cores: Map<Id, import('./index-doc').Core> }, cableId: Id) => [...index.cores.values()].filter((c) => c.cableId === cableId && !c.deleted).sort(byOrder);

export function addCore(indexDoc: Y.Doc, ctx: CommandContext, cableId: Id): CreateResult {
  const list = cableCores(readIndex(indexDoc), cableId);
  const used = new Set(list.map((c) => c.name.value));
  let n = list.length + 1;
  while (used.has(String(n))) n++;
  let id = '';
  const applied = run(indexDoc, ctx, 'Ader anfügen', (r) => {
    id = r.create('cores', { order: generateKeyBetween(list.at(-1)?.order ?? null, null), cableId, color: '', crossSection: list.at(-1)?.crossSection ?? '' }, { name: { value: String(n), mode: 'auto' } });
  });
  return { id, applied };
}
