/** Schienen, Abgriffe und Schienensätze. Die Höhe eines Abgriffs gehört der Schiene; `readPage` setzt sie ein. */
import type * as Y from 'yjs';
import { appendOrder, combine, createPotential, run, setPlain, setValue, type AppliedCommand, type CommandContext, type CreateResult } from './commands';
import { GRID, KINDS, type PageFormat } from './entities';
import { snap, type Pt } from './geometry';
import { newId, type Id } from './ids';
import { byOrder, readIndex, type ProjectIndex, type RailEntry } from './index-doc';
import { drawingArea, readPage, rowMiddle, type PageModel, type Rail } from './page';
import { templateColorId } from './wire-colors';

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
  const model = readPage(doc);
  const moved = shiftedRails(model, ids, dy);
  return run(doc, ctx, 'Verschieben', (r) => { for (const rail of moved) r.plain('rails', rail.id, 'y', rail.y); });
}

/** Die Schienen unter `ids` in neuer Höhe, geprüft, bevor etwas geschrieben wird. */
export function shiftedRails(model: PageModel, ids: Iterable<Id>, dy: number): Rail[] {
  if (dy === 0) return [];
  return [...ids].flatMap((id) => {
    const rail = model.rails.get(id);
    if (!rail) return [];
    // Nur die neue Höhe prüfen: Eine Schiene ohne Länge (gleichzeitiges Kürzen) darf die Auswahl nicht blockieren.
    const y = rail.y + dy;
    if (y % GRID !== 0 || !KINDS.rails.plain.shape.y.safeParse(y).success) throw new Error('Ungültige Schiene: Die Höhe muss im Raster liegen.');
    return [{ ...rail, y }];
  });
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

/**
 * Hängt die Schiene `railId` auf ein neues Potenzial `name` um (Darstellung vom bisherigen). `later` sind die Seitendokumente
 * der späteren Stromlaufplan-Seiten desselben Schranks; deren lebende Schienen des bisherigen Potenzials folgen.
 * Alles wird geprüft und gesperrt, bevor etwas geschrieben wird.
 */
export function splitRailPotential(
  t: { indexDoc: Y.Doc; pageDoc: Y.Doc; later?: Y.Doc[] }, ctx: CommandContext, railId: Id, name: string,
): { applied: AppliedCommand; potentialId: Id; ids: Id[] } {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 100) throw new Error('Ungültiger Name: 1 bis 100 Zeichen.');
  const rail = readPage(t.pageDoc).rails.get(railId);
  if (!rail) throw new Error(`Unbekanntes Objekt rails/${railId}`);
  const index = readIndex(t.indexDoc);
  const old = index.potentials.get(rail.potentialId);
  if ([...index.potentials.values()].some((p) => !p.deleted && p.name.value === trimmed)) throw new Error('Ein Potenzial mit diesem Namen besteht bereits.');
  const targets: { doc: Y.Doc; id: Id }[] = [{ doc: t.pageDoc, id: railId }];
  for (const doc of new Set(t.later ?? [])) {
    if (doc === t.pageDoc) continue;
    for (const r of readPage(doc).rails.values()) if (r.potentialId === rail.potentialId && r.id !== railId) targets.push({ doc, id: r.id });
  }
  ctx.guard?.(t.indexDoc, 'potentials', null);
  for (const doc of new Set(targets.map((x) => x.doc))) ctx.guard?.(doc, 'rails', null);
  const created = createPotential(t.indexDoc, ctx, trimmed, { ...(old ? { style: old.style, tap: old.tap } : {}), colorId: old?.colorId ?? undefined });
  const commands = [created.applied];
  if (old?.color) commands.push(setPlain(t.indexDoc, ctx, { kind: 'potentials', id: created.id, field: 'color' }, old.color));
  for (const { doc, id } of targets) commands.push(setPlain(doc, ctx, { kind: 'rails', id, field: 'potentialId' }, created.id));
  return { applied: combine('Schiene abtrennen', ...commands), potentialId: created.id, ids: targets.map((x) => x.id) };
}

/** Verbindungspunkt; mit `railId` ein Abgriff auf der Höhe dieser Schiene. */
export function createJunction(doc: Y.Doc, ctx: CommandContext, pos: Pt, railId?: Id): CreateResult {
  const rail = railId ? readPage(doc).rails.get(railId) : undefined;
  let id = '';
  const applied = run(doc, ctx, 'Verbindungspunkt einfügen', (r) => { id = r.create('junctions', { pos: rail ? [pos[0], rail.y] : pos, railId }); });
  return { id, applied };
}

export interface RailSet { id: string; name: string; entries: RailEntry[]; builtIn: boolean }
/** Senkrechter Abstand der Schienen eines Satzes. */
export const RAIL_PITCH = 500;
/** Seitlicher Abstand zum Rand der Zeichenfläche, damit der Verweistext neben dem Pfeil Platz hat. */
const RAIL_INSET = 1500;

const entry = (name: string): RailEntry => ({
  name, style: name === 'N' ? 'dash' : name === 'PE' ? 'dashdot' : 'solid', tap: name.startsWith('LoxLink') ? 'loop' : 'dot',
});

const BUILT_IN: [name: string, potentials: string[]][] = [
  ['3L+N', ['L1', 'L2', 'L3', 'N']],
  ['3L+N+PE', ['L1', 'L2', 'L3', 'N', 'PE']],
  ['L+N+PE', ['L', 'N', 'PE']],
  ['3L', ['L1', 'L2', 'L3']],
  ['N+PE', ['N', 'PE']],
  ['PE', ['PE']],
  ['24V/0V', ['24V DC', '0V']],
  ['KNX', ['KNX +', 'KNX -']],
  ['LoxLink', ['LoxLink BU', 'LoxLink WH']],
  ['Tree', ['Tree WH', 'Tree GN']],
  ['DALI', ['DA+', 'DA-']],
];

/** Eingebaute und eigene Sätze. Die Einträge sind Kopien und dürfen vor dem Platzieren geändert werden. */
export function railSets(index: ProjectIndex): RailSet[] {
  return [
    ...BUILT_IN.map(([name, potentials]) => ({ id: `basis:${name}`, name, entries: potentials.map(entry), builtIn: true })),
    ...[...index.railSets.values()].filter((s) => !s.deleted).sort(byOrder)
      .map((s) => ({ id: s.id, name: s.name.value, entries: s.entries.map(({ name, style, tap }) => ({ name, style, tap })), builtIn: false })),
  ];
}

function checkedEntries(entries: RailEntry[]): RailEntry[] {
  const parsed = KINDS.railSets.plain.shape.entries.safeParse(entries.map((e) => ({ ...e, name: e.name.trim() })));
  if (!parsed.success || parsed.data.some((e) => !e.name)) throw new Error('Ungültiger Schienensatz: 1 bis 10 Schienen mit Namen.');
  return parsed.data;
}

export function createRailSet(indexDoc: Y.Doc, ctx: CommandContext, name: string, entries: RailEntry[]): CreateResult {
  const checkedName = name.trim(), list = checkedEntries(entries);
  if (!checkedName) throw new Error('Ungültiger Schienensatz: Der Name fehlt.');
  let id = '';
  const applied = run(indexDoc, ctx, 'Schienensatz anlegen', (r) => {
    id = r.create('railSets', { order: appendOrder([...readIndex(indexDoc).railSets.values()]), entries: list }, { name: checkedName });
  });
  return { id, applied };
}

/** Eigener Satz; eingebaute und unbekannte lassen sich nicht ändern. */
function ownSet(indexDoc: Y.Doc, id: Id) {
  const set = readIndex(indexDoc).railSets.get(id);
  if (!set) throw new Error('Nur eigene Schienensätze lassen sich ändern.');
  return set;
}

export function renameRailSet(indexDoc: Y.Doc, ctx: CommandContext, id: Id, name: string): AppliedCommand {
  const trimmed = name.trim();
  if (ownSet(indexDoc, id).deleted) throw new Error('Der Schienensatz ist gelöscht.');
  if (!trimmed || trimmed.length > 100) throw new Error('Ungültiger Schienensatz: Name mit 1 bis 100 Zeichen.');
  return setValue(indexDoc, ctx, { kind: 'railSets', id, field: 'name' }, trimmed);
}

/** Löscht einen eigenen Satz weich. Platzierte Schienen und Potenziale bleiben. */
export function deleteRailSet(indexDoc: Y.Doc, ctx: CommandContext, id: Id): AppliedCommand {
  const { deleted } = ownSet(indexDoc, id);
  return run(indexDoc, ctx, 'Schienensatz löschen', (r) => { if (!deleted) r.plain('railSets', id, 'deletedAt', ctx.now()); });
}

/**
 * Bereich, in dem Schienen liegen dürfen: Die Enden lassen links und rechts Platz für Pfeil und Verweis, oben für den
 * Potenzialnamen; unten bleibt das Schriftfeld frei. Alles im Raster.
 */
export function railBounds(format: PageFormat): { x1: number; x2: number; top: number; bottom: number } {
  const area = drawingArea(format);
  return {
    x1: Math.ceil((area.x + RAIL_INSET) / GRID) * GRID, x2: Math.floor((area.right - RAIL_INSET) / GRID) * GRID,
    top: Math.ceil((area.y + 2 * GRID) / GRID) * GRID, bottom: Math.floor((area.bottom - GRID) / GRID) * GRID,
  };
}

/**
 * Oberste Schiene eines Satzes mit `count` Schienen beim Zeiger auf der Höhe `y`, so begrenzt, dass alle auf die
 * Zeichenfläche passen. Mit `rows` > 0 («Zeile mittig») liegt die Mitte des Satzes, aufs Raster gerundet, in der Mitte
 * der Zeile unter dem Zeiger; sonst liegt die oberste Schiene beim Zeiger.
 */
export function railSetY(format: PageFormat, count: number, y: number, rows = 0): number {
  const b = railBounds(format);
  const span = Math.max(0, count - 1) * RAIL_PITCH;
  const snapped = snap(rows > 0 ? rowMiddle(format, rows, y) - span / 2 : y);
  return Math.max(b.top, Math.min(b.bottom - span, snapped));
}

/**
 * Senkrechte Verschiebung `dy` von Schienen auf den Höhen `ys`, so begrenzt, dass sie auf der Zeichenfläche bleiben.
 * Schienen ausserhalb (etwa nach einem Formatwechsel) bewegen sich nie gegen die gewünschte Richtung.
 */
export function railShift(format: PageFormat, ys: number[], dy: number): number {
  if (!ys.length) return dy;
  const b = railBounds(format);
  return Math.max(Math.min(0, b.top - Math.min(...ys)), Math.min(Math.max(0, b.bottom - Math.max(...ys)), dy)) + 0;
}

/** Enden auf den erlaubten Bereich begrenzt; `null`, wenn keine Länge bleibt. */
export function railEnds(format: PageFormat, x1: number, x2: number): [number, number] | null {
  const b = railBounds(format);
  const [a, c] = [Math.max(b.x1, Math.round(x1 / GRID) * GRID), Math.min(b.x2, Math.round(x2 / GRID) * GRID)];
  return a < c ? [a, c] : null;
}

/**
 * Legt die Schienen untereinander ab `y` an. Gleichnamige lebende Potenziale werden verwendet, fehlende angelegt.
 * L1, L2, L3, N und PE ohne jede Farbe erhalten dabei ihren Eintrag der Farbtabelle.
 */
export function placeRailSet(
  t: { indexDoc: Y.Doc; pageDoc: Y.Doc; format: PageFormat }, ctx: CommandContext, entries: RailEntry[], y: number,
): { applied: AppliedCommand; ids: Id[] } {
  const { x1, x2 } = railBounds(t.format);
  // Alles prüfen, bevor etwas geschrieben wird: Potenziale und Schienen liegen in verschiedenen Dokumenten.
  const list = checkedEntries(entries);
  list.forEach((_, i) => checked({ potentialId: newId(), y: y + i * RAIL_PITCH, x1, x2 }));
  ctx.guard?.(t.pageDoc, 'rails', null);
  const commands: AppliedCommand[] = [];
  const ids = list.map(({ name, style, tap }, i) => {
    const index = readIndex(t.indexDoc);
    const existing = [...index.potentials.values()].sort(byOrder).find((p) => !p.deleted && p.name.value === name);
    const colorId = templateColorId(index, name);
    let potentialId = existing?.id;
    if (!potentialId) {
      const created = createPotential(t.indexDoc, ctx, name, { style, tap, colorId });
      commands.push(created.applied);
      potentialId = created.id;
    } else if (colorId && !existing!.colorId && !existing!.color) {
      commands.push(setPlain(t.indexDoc, ctx, { kind: 'potentials', id: potentialId, field: 'colorId' }, colorId));
    }
    const rail = createRail(t.pageDoc, ctx, { potentialId, y: y + i * RAIL_PITCH, x1, x2 });
    commands.push(rail.applied);
    return rail.id;
  });
  return { applied: combine('Schienensatz einfügen', ...commands), ids };
}

/**
 * Übernimmt die lebenden Schienen einer Seite als eigenständige Kopien. Mit `format` (dem der Zielseite) werden sie auf
 * deren Zeichenfläche gekürzt; was ganz ausserhalb liegt, entfällt.
 */
export function copyRails(from: Y.Doc, to: Y.Doc, ctx: CommandContext, format?: PageFormat): { applied: AppliedCommand; ids: Id[] } {
  const bounds = format && railBounds(format);
  const rails = [...readPage(from).rails.values()].sort((a, b) => a.y - b.y || a.x1 - b.x1).flatMap((r) => {
    if (!bounds) return [r];
    const ends = r.y >= bounds.top && r.y <= bounds.bottom ? railEnds(format, r.x1, r.x2) : null;
    return ends ? [{ ...r, x1: ends[0], x2: ends[1] }] : [];
  });
  let ids: Id[] = [];
  const applied = run(to, ctx, 'Schienen übernehmen', (r) => {
    ids = rails.map(({ potentialId, y, x1, x2 }) => r.create('rails', { potentialId, y, x1, x2 }));
  });
  return { applied, ids };
}
