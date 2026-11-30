/** Schienen und Abgriffe. Die Höhe eines Abgriffs gehört der Schiene; `readPage` setzt sie ein. */
import type * as Y from 'yjs';
import { run, type AppliedCommand, type CommandContext, type CreateResult } from './commands';
import { GRID, KINDS } from './entities';
import type { Pt } from './geometry';
import type { Id } from './ids';
import { readPage, type Rail } from './page';

function checked(rail: Omit<Rail, 'id'>): Omit<Rail, 'id'> {
  const onGrid = [rail.y, rail.x1, rail.x2].every((v) => Number.isInteger(v) && v % GRID === 0);
  if (!onGrid || rail.x1 >= rail.x2 || !KINDS.rails.plain.safeParse(rail).success) throw new Error('Ungültige Schiene: Enden und Höhe müssen im Raster liegen, links vor rechts.');
  return rail;
}

export function createRail(doc: Y.Doc, ctx: CommandContext, rail: Omit<Rail, 'id'>): CreateResult {
  const { potentialId, y, x1, x2 } = checked(rail);
  let id = '';
  const applied = run(doc, ctx, 'Schiene einfügen', (r) => { id = r.create('rails', { potentialId, y, x1, x2 }); });
  return { id, applied };
}

/** Senkrecht verschieben. Die gespeicherte Lage der Abgriffe bleibt, damit gleichzeitiges waagrechtes Verschieben nicht verloren geht. */
export function moveRails(doc: Y.Doc, ctx: CommandContext, ids: Id[], dy: number): AppliedCommand {
  const rails = readPage(doc).rails;
  const moved = ids.flatMap((id) => { const rail = rails.get(id); return rail ? [checked({ ...rail, y: rail.y + dy }) as Rail] : []; });
  return run(doc, ctx, 'Verschieben', (r) => { if (dy !== 0) for (const rail of moved) r.plain('rails', rail.id, 'y', rail.y); });
}

/** Verkürzen unter einen Abgriff ist erlaubt; die Prüfung meldet ihn. */
export function resizeRail(doc: Y.Doc, ctx: CommandContext, id: Id, x1: number, x2: number): AppliedCommand {
  const rail = readPage(doc).rails.get(id);
  if (!rail) throw new Error(`Unbekanntes Objekt rails/${id}`);
  checked({ ...rail, x1, x2 });
  return run(doc, ctx, 'Schiene ändern', (r) => { r.plain('rails', id, 'x1', x1); r.plain('rails', id, 'x2', x2); });
}

/** Löscht weich. Leitungen und Abgriffe bleiben stehen. */
export function removeRails(doc: Y.Doc, ctx: CommandContext, ids: Id[]): AppliedCommand {
  const rails = readPage(doc).rails;
  return run(doc, ctx, 'Löschen', (r) => { const now = ctx.now(); for (const id of ids) if (rails.has(id)) r.plain('rails', id, 'deletedAt', now); });
}

/** Verbindungspunkt; mit `railId` ein Abgriff auf der Höhe dieser Schiene. */
export function createJunction(doc: Y.Doc, ctx: CommandContext, pos: Pt, railId?: Id): CreateResult {
  const rail = railId ? readPage(doc).rails.get(railId) : undefined;
  let id = '';
  const applied = run(doc, ctx, 'Verbindungspunkt einfügen', (r) => { id = r.create('junctions', { pos: rail ? [pos[0], rail.y] : pos, railId }); });
  return { id, applied };
}
