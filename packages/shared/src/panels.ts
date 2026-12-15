/** Gehäuse, Ausschnitte und Geräte einer Schrankfront. Geprüft wird immer, bevor etwas geschrieben wird. */
import type * as Y from 'yjs';
import { run, type AppliedCommand, type CommandContext, type CreateResult } from './commands';
import { GRID, KINDS } from './entities';
import type { Pt } from './geometry';
import type { Id } from './ids';
import { readPage, type Cutout, type Panel } from './page';
import { keyFunction } from './symbols';

type Area = 'panels' | 'cutouts';
/** Ein Betriebsmittel steht höchstens einmal auf einer Front. */
export const ALREADY_ON_PAGE = 'Das Betriebsmittel steht schon auf dieser Seite.';
const INVALID: Record<Area, string> = {
  panels: 'Ungültiges Gehäuse: Lage und Mass müssen im Raster liegen.',
  cutouts: 'Ungültiger Ausschnitt: Lage und Mass müssen im Raster liegen.',
};
const onGrid = (values: number[]) => values.every((v) => Number.isInteger(v) && v % GRID === 0);

/** Prüft Lage und Mass eines Gehäuses oder Ausschnitts; wirft bei Abweichung vom Raster oder den Grenzen. */
export function checked<T extends { pos: Pt; w: number; h: number }>(kind: Area, area: T): T {
  if (!onGrid([...area.pos, area.w, area.h]) || !KINDS[kind].plain.safeParse(area).success) throw new Error(INVALID[kind]);
  return area;
}

function create(doc: Y.Doc, ctx: CommandContext, kind: Area | 'placements', label: string, plain: Record<string, unknown>): CreateResult {
  let id = '';
  const applied = run(doc, ctx, label, (r) => { id = r.create(kind, plain); });
  return { id, applied };
}

/** Schreibt einzelne Felder, damit gleichzeitiges Verschieben und Ändern der Grösse beides erhält. */
function change(doc: Y.Doc, ctx: CommandContext, kind: Area, id: Id, label: string, fields: Partial<{ pos: Pt; w: number; h: number }>): AppliedCommand {
  const current: Panel | Cutout | undefined = readPage(doc)[kind].get(id);
  if (!current) throw new Error(`Unbekanntes Objekt ${kind}/${id}`);
  checked(kind, { ...current, ...fields });
  return run(doc, ctx, label, (r) => { for (const [field, value] of Object.entries(fields)) r.plain(kind, id, field, value); });
}

const remove = (doc: Y.Doc, ctx: CommandContext, kind: Area, ids: Id[]) =>
  run(doc, ctx, 'Löschen', (r) => { for (const id of ids) r.plain(kind, id, 'deletedAt', ctx.now()); });

export function createPanel(doc: Y.Doc, ctx: CommandContext, panel: Omit<Panel, 'id'>): CreateResult {
  const { pos, w, h, kind } = checked('panels', panel);
  return create(doc, ctx, 'panels', 'Gehäuse einfügen', { pos, w, h, kind });
}
export const movePanel = (doc: Y.Doc, ctx: CommandContext, id: Id, pos: Pt) => change(doc, ctx, 'panels', id, 'Verschieben', { pos });
export const resizePanel = (doc: Y.Doc, ctx: CommandContext, id: Id, w: number, h: number) => change(doc, ctx, 'panels', id, 'Grösse ändern', { w, h });
export const removePanels = (doc: Y.Doc, ctx: CommandContext, ids: Id[]) => remove(doc, ctx, 'panels', ids);

export function createCutout(doc: Y.Doc, ctx: CommandContext, cutout: Omit<Cutout, 'id'>): CreateResult {
  const { pos, w, h, shape } = checked('cutouts', cutout);
  return create(doc, ctx, 'cutouts', 'Ausschnitt einfügen', { pos, w, h, shape });
}
export const moveCutout = (doc: Y.Doc, ctx: CommandContext, id: Id, pos: Pt) => change(doc, ctx, 'cutouts', id, 'Verschieben', { pos });
export const resizeCutout = (doc: Y.Doc, ctx: CommandContext, id: Id, w: number, h: number) => change(doc, ctx, 'cutouts', id, 'Grösse ändern', { w, h });
export const removeCutouts = (doc: Y.Doc, ctx: CommandContext, ids: Id[]) => remove(doc, ctx, 'cutouts', ids);

/**
 * Setzt ein Betriebsmittel auf die Front; `locationId` ist dessen Schrank. `symbol` ist der Schlüssel `id@version` eines Ansichtssymbols; dieses im
 * Indexdokument einzufrieren ist Sache des Aufrufers.
 */
export function placeFrontDevice(doc: Y.Doc, ctx: CommandContext, { symbol, deviceId, locationId, pos }: { symbol: string; deviceId: Id; locationId: Id; pos: Pt }): CreateResult {
  if (keyFunction(symbol) !== 'view') throw new Error('Auf eine Front gehören nur Ansichtssymbole.');
  const plain = { pos, rot: 0, mirror: false, symbol, deviceId, locationId };
  if (!/@\d+$/.test(symbol) || !onGrid(pos) || !KINDS.placements.plain.safeParse(plain).success) throw new Error('Ungültige Darstellung: Die Lage muss im Raster liegen.');
  if ([...readPage(doc).placements.values()].some((p) => p.deviceId === deviceId)) throw new Error(ALREADY_ON_PAGE);
  return create(doc, ctx, 'placements', 'Gerät platzieren', plain);
}
