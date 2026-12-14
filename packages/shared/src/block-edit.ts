import type * as Y from 'yjs';
import { combine, run, setPlain, setValue, type AppliedCommand, type CommandContext } from './commands';
import type { TerminalKind } from './entities';
import type { Id } from './ids';
import { readPage, type PageModel, type Placement } from './page';
import { BLOCK_MAX, BLOCK_PITCH, blockGroups, parseBlockNames } from './terminal-blocks';
import { isBlockBox } from './symbols';
import { createTerminal, deleteStrip, moveTerminal, readTerminals, stripTerminals } from './terminals';
import { moveElements, removeElements } from './wiring';

/**
 * Klemmen eines gesetzten Blocks ändern: Kästchen und Klemme bleiben beisammen. Nur für Blöcke in einer waagrechten Reihe,
 * wie sie das Formular setzt; ein von Hand verstreuter Block lässt sich hier nicht umbauen.
 */
export interface BlockTarget { pageDoc: Y.Doc; locationDoc: Y.Doc; locationId: Id }

/** Kästchen der Reihe, in der das Kästchen steht, von links nach rechts; `null`, wenn der Block keine waagrechte Reihe ist. */
export function blockRow(model: PageModel, boxId: Id): Placement[] | null {
  const p = model.placements.get(boxId);
  if (!p || !isBlockBox(p.symbol) || !p.deviceId) return null;
  const boxes = [...model.placements.values()].filter((q) => isBlockBox(q.symbol) && q.deviceId === p.deviceId && q.terminalId);
  const row = blockGroups(boxes, (q) => q.deviceId, (q) => q.pos).find((g) => g.some((q) => q.id === boxId));
  return row && row.every((q) => q.pos[1] === p.pos[1]) ? row : null;
}

const kindOf = (name: string): TerminalKind => (name.toUpperCase() === 'N' ? 'n' : name.toUpperCase() === 'PE' ? 'pe' : 'standard');
/** Ein gültiger Name, der in der Leiste noch frei ist (`except`: die Klemme, die ihn schon trägt). */
function freeName(locationDoc: Y.Doc, stripId: Id, name: string, except?: Id): boolean {
  const one = parseBlockNames(name);
  return one.names.length === 1 && one.problem === null && !stripTerminals(locationDoc, stripId).some((t) => t.id !== except && t.number.value === name);
}

/** Neue Klemme vor oder nach einem Kästchen; was dahinter steht, rückt um ein Kästchen nach rechts. */
export function insertBlockTerminal(target: BlockTarget, ctx: CommandContext, boxId: Id, side: 'before' | 'after', name: string): { applied: AppliedCommand; id: Id } | null {
  const row = blockRow(readPage(target.pageDoc), boxId);
  if (!row || row.length >= BLOCK_MAX) return null;
  const stripId = row[0]!.deviceId!;
  if (!freeName(target.locationDoc, stripId, name)) return null;
  const at = row.findIndex((q) => q.id === boxId) + (side === 'after' ? 1 : 0);
  const ref = row[Math.min(at, row.length - 1)]!;
  const following = row.slice(at);
  const terminals = readTerminals(target.locationDoc);
  const shift = moveElements(target.pageDoc, ctx, following.map((q) => q.id), [BLOCK_PITCH, 0]);
  const terminal = createTerminal(target.locationDoc, ctx, { stripId, number: name, kind: kindOf(name) });
  const order = following[0]?.terminalId && terminals.has(following[0].terminalId) ? [moveTerminal(target.locationDoc, ctx, terminal.id, following[0].terminalId)] : [];
  let id = '';
  const placed = run(target.pageDoc, ctx, 'Kästchen einfügen', (r) => {
    id = r.create('placements', { terminalId: terminal.id, pos: [row[0]!.pos[0] + at * BLOCK_PITCH, row[0]!.pos[1]], rot: ref.rot, mirror: false, symbol: ref.symbol, deviceId: stripId, locationId: target.locationId, ...(ref.purposeAt ? { purposeAt: ref.purposeAt } : {}), ...(ref.blockPurposeAt ? { blockPurposeAt: ref.blockPurposeAt } : {}) }, {});
  });
  return { applied: combine('Klemme im Block einfügen', shift, terminal.applied, ...order, placed), id };
}

/** Tauscht ein Kästchen mit seinem Nachbarn (`-1` links, `1` rechts). Leitungen bleiben an ihren Klemmen. */
export function moveBlockTerminal(target: BlockTarget, ctx: CommandContext, boxId: Id, delta: -1 | 1): AppliedCommand | null {
  const row = blockRow(readPage(target.pageDoc), boxId);
  const i = row?.findIndex((q) => q.id === boxId) ?? -1, j = i + delta;
  if (!row || i < 0 || j < 0 || j >= row.length) return null;
  const [a, b] = [row[i]!, row[j]!];
  const swapped = run(target.pageDoc, ctx, 'Kästchen tauschen', (r) => { r.plain('placements', a.id, 'pos', b.pos); r.plain('placements', b.id, 'pos', a.pos); });
  const order = row.map((q) => q.terminalId!);
  [order[i], order[j]] = [order[j]!, order[i]!];
  // Die Klemmen der Reihe ans Ende der Leiste, in der neuen Reihenfolge.
  const moves = order.map((_, k) => order.length - 1 - k).map((k) => moveTerminal(target.locationDoc, ctx, order[k]!, k === order.length - 1 ? null : order[k + 1]!));
  return combine('Klemme im Block verschieben', swapped, ...moves);
}

/** Entfernt Kästchen und Klemme (weich); was dahinter steht, rückt nach links. Die Leitungen des Kästchens gehen mit. */
export function removeBlockTerminal(target: BlockTarget, ctx: CommandContext, boxId: Id): AppliedCommand | null {
  const row = blockRow(readPage(target.pageDoc), boxId);
  const box = row?.find((q) => q.id === boxId);
  if (!row || !box || row.length < 2) return null;
  const following = row.slice(row.indexOf(box) + 1);
  const shift = moveElements(target.pageDoc, ctx, following.map((q) => q.id), [-BLOCK_PITCH, 0]);
  const gone = removeElements(target.pageDoc, ctx, [boxId]);
  const terminal = setPlain(target.locationDoc, ctx, { kind: 'terminals', id: box.terminalId!, field: 'deletedAt' }, ctx.now());
  return combine('Klemme im Block entfernen', gone, shift, terminal);
}

/** Benennt die Klemme um; N und PE ergeben die Klemmenart, jeder andere Name die gewöhnliche. */
export function renameBlockTerminal(locationDoc: Y.Doc, ctx: CommandContext, terminalId: Id, name: string): AppliedCommand | null {
  const terminal = readTerminals(locationDoc).get(terminalId);
  if (!terminal || terminal.deleted || !freeName(locationDoc, terminal.stripId, name, terminalId)) return null;
  return combine('Klemme im Block umbenennen', setValue(locationDoc, ctx, { kind: 'terminals', id: terminalId, field: 'number' }, name), setPlain(locationDoc, ctx, { kind: 'terminals', id: terminalId, field: 'kind' }, kindOf(name)));
}

/**
 * Löscht Elemente. Die Leiste eines Klemmenblocks geht mit (samt Klemmen), wenn danach nichts mehr von ihr gezeichnet ist;
 * `drawings` nennt alle Darstellungen einer Leiste im Projekt.
 */
export function removeWithBlocks(target: BlockTarget, ctx: CommandContext, ids: Id[], drawings: (stripId: Id) => { placement: { id: Id } }[] | undefined): AppliedCommand {
  const model = readPage(target.pageDoc);
  const gone = new Set(ids);
  const strips = new Set(ids.flatMap((i) => { const p = model.placements.get(i); return p && isBlockBox(p.symbol) && p.deviceId ? [p.deviceId] : []; }));
  const dropped = [...strips].filter((s) => (drawings(s) ?? []).every((l) => gone.has(l.placement.id)));
  return combine('Löschen', removeElements(target.pageDoc, ctx, ids), ...dropped.map((s) => deleteStrip(target.locationDoc, ctx, s)));
}
