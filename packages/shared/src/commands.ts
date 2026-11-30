import * as Y from 'yjs';
import { generateKeyBetween } from 'fractional-indexing';
import { newId, type Id } from './ids';
import { readMvEntries, resolveMv, writeMv, type MvArray, type MvEntry } from './mv';
import { buildTree, byOrder, entityMap, readIndex, ENTITY_FIELDS, type EntityKind, type PageFormat, type PageType } from './index-doc';

export interface CommandContext { userId: string; now: () => number }

type Change =
  | { type: 'create'; kind: EntityKind; id: Id }
  | { type: 'plain'; kind: EntityKind; id: Id; field: string; before: unknown; after: unknown }
  | { type: 'mv'; kind: EntityKind; id: Id; field: string; before: MvEntry[]; after: MvEntry };

export interface AppliedCommand { label: string; changes: Change[] }
export interface UndoResult { applied: AppliedCommand; skipped: number }

/** Herkunft lokaler Befehle in Yjs-Transaktionen. */
export const LOCAL_ORIGIN = 'local-command';

class Recorder {
  readonly changes: Change[] = [];
  constructor(readonly doc: Y.Doc, readonly ctx: CommandContext) {}

  entity(kind: EntityKind, id: Id): Y.Map<unknown> {
    const entity = entityMap(this.doc, kind).get(id);
    if (!(entity instanceof Y.Map)) throw new Error(`Unbekanntes Objekt ${kind}/${id}`);
    return entity;
  }

  create(kind: EntityKind, plain: Record<string, unknown>, mv: Record<string, string>, mode: MvEntry['mode']): Id {
    const id = newId();
    const entity = new Y.Map<unknown>();
    for (const [field, value] of Object.entries(plain)) entity.set(field, value);
    for (const [field, value] of Object.entries(mv)) {
      const array: MvArray = new Y.Array();
      array.push([this.entry(value, mode)]);
      entity.set(field, array);
    }
    entityMap(this.doc, kind).set(id, entity);
    this.changes.push({ type: 'create', kind, id });
    return id;
  }

  plain(kind: EntityKind, id: Id, field: string, after: unknown): void {
    const entity = this.entity(kind, id);
    const before = entity.get(field) ?? null;
    if (before === after) return;
    entity.set(field, after);
    this.changes.push({ type: 'plain', kind, id, field, before, after });
  }

  mv(kind: EntityKind, id: Id, field: string, entry: MvEntry): void {
    const array = mvArray(this.entity(kind, id), field);
    const before = readMvEntries(array);
    writeMv(array, entry);
    this.changes.push({ type: 'mv', kind, id, field, before, after: entry });
  }

  entry(v: string, mode: MvEntry['mode'], reason?: string): MvEntry {
    return { id: newId(), v, mode, by: this.ctx.userId, at: this.ctx.now(), ...(reason ? { reason } : {}) };
  }
}

function mvArray(entity: Y.Map<unknown>, field: string): MvArray {
  const existing = entity.get(field);
  if (existing instanceof Y.Array) return existing as MvArray;
  const created: MvArray = new Y.Array();
  entity.set(field, created);
  return created;
}

function run(doc: Y.Doc, ctx: CommandContext, label: string, body: (r: Recorder) => void): AppliedCommand {
  const recorder = new Recorder(doc, ctx);
  doc.transact(() => body(recorder), LOCAL_ORIGIN);
  return { label, changes: recorder.changes };
}

function appendOrder(siblings: { order: string; id: Id }[]): string {
  const last = [...siblings].sort(byOrder).at(-1);
  try {
    return generateKeyBetween(last?.order ?? null, null);
  } catch {
    return `${last?.order ?? 'a'}V`;
  }
}

export interface CreateResult { id: Id; applied: AppliedCommand }

function creating(doc: Y.Doc, ctx: CommandContext, label: string, body: (r: Recorder) => Id): CreateResult {
  let id = '';
  const applied = run(doc, ctx, label, (r) => { id = body(r); });
  return { id, applied };
}

/** `mode: 'auto'` für vom Programm vorgeschlagene Werte; nur von Hand gesetzte sind fixiert. */
export function createPlant(doc: Y.Doc, ctx: CommandContext, input: { tag: string; name: string }, mode: MvEntry['mode'] = 'manual'): CreateResult {
  return creating(doc, ctx, 'Anlage anlegen', (r) =>
    r.create('plants', { order: appendOrder([...readIndex(doc).plants.values()]) }, input, mode));
}

export function createLocation(doc: Y.Doc, ctx: CommandContext, input: { plantId: Id; tag: string; name: string }, mode: MvEntry['mode'] = 'manual'): CreateResult {
  const { plantId, ...mv } = input;
  return creating(doc, ctx, 'Schrank anlegen', (r) => {
    const siblings = [...readIndex(doc).locations.values()].filter((l) => l.plantId === plantId);
    return r.create('locations', { plantId, order: appendOrder(siblings) }, mv, mode);
  });
}

/** Ohne Nummer wird die nächste freie vorgeschlagen und als automatisch markiert. */
export function createPage(
  doc: Y.Doc, ctx: CommandContext,
  input: { locationId: Id; name: string; number?: string; type?: PageType; format?: PageFormat },
  nameMode: MvEntry['mode'] = 'manual',
): CreateResult {
  return creating(doc, ctx, 'Seite anlegen', (r) => {
    const siblings = [...readIndex(doc).pages.values()].filter((p) => p.locationId === input.locationId);
    const used = new Set(siblings.filter((p) => !p.deleted).map((p) => p.number.value));
    let next = 1;
    while (used.has(String(next))) next++;
    const id = r.create('pages', {
      locationId: input.locationId, order: appendOrder(siblings), type: input.type ?? 'schematic', format: input.format ?? 'A3L',
    }, { name: input.name }, nameMode);
    const number: MvArray = new Y.Array();
    number.push([r.entry(input.number ?? String(next), input.number === undefined ? 'auto' : 'manual')]);
    r.entity('pages', id).set('number', number);
    return id;
  });
}

/** Setzt ein Mehrwertfeld von Hand. Löst damit auch einen Konflikt auf. */
export function setValue(
  doc: Y.Doc, ctx: CommandContext,
  target: { kind: EntityKind; id: Id; field: string }, value: string, reason?: string,
): AppliedCommand {
  if (!(ENTITY_FIELDS[target.kind].mv as readonly string[]).includes(target.field)) throw new Error(`Kein Mehrwertfeld: ${target.field}`);
  return run(doc, ctx, 'Wert ändern', (r) => {
    const current = resolveMv(r.entity(target.kind, target.id).get(target.field));
    if (!current.conflict && current.value === value && current.mode === 'manual' && !reason) return;
    r.mv(target.kind, target.id, target.field, r.entry(value, 'manual', reason));
  });
}

/** Gibt ein fixiertes Feld wieder für die Automatik frei. */
export function unlockValue(doc: Y.Doc, ctx: CommandContext, target: { kind: EntityKind; id: Id; field: string }): AppliedCommand {
  return run(doc, ctx, 'Fixierung aufheben', (r) => {
    const current = resolveMv(r.entity(target.kind, target.id).get(target.field));
    if (current.conflict || current.mode === 'auto') return;
    r.mv(target.kind, target.id, target.field, r.entry(current.value, 'auto'));
  });
}

/** Löscht weich, samt allen zu diesem Zeitpunkt lebenden Kindern. */
export function deleteEntity(doc: Y.Doc, ctx: CommandContext, kind: EntityKind, id: Id): AppliedCommand {
  return run(doc, ctx, 'Löschen', (r) => {
    const index = readIndex(doc);
    const now = ctx.now();
    const locations = kind === 'plants' ? [...index.locations.values()].filter((l) => l.plantId === id && !l.deleted).map((l) => l.id) : kind === 'locations' ? [id] : [];
    const pages = [...index.pages.values()].filter((p) => locations.includes(p.locationId) && !p.deleted).map((p) => p.id);
    r.plain(kind, id, 'deletedAt', now);
    for (const l of locations) if (l !== id) r.plain('locations', l, 'deletedAt', now);
    for (const p of pages) r.plain('pages', p, 'deletedAt', now);
  });
}

/** Verschiebt ein Objekt vor ein Geschwister oder ans Ende; bei Bedarf unter ein neues Elternteil. */
export function moveEntity(
  doc: Y.Doc, ctx: CommandContext, kind: EntityKind, id: Id, to: { parentId?: Id; beforeId?: Id },
): AppliedCommand {
  return run(doc, ctx, 'Verschieben', (r) => {
    const index = readIndex(doc);
    const parentField = kind === 'locations' ? 'plantId' : kind === 'pages' ? 'locationId' : null;
    const parentOf = (e: object) => (parentField ? (e as Record<string, unknown>)[parentField] : null);
    const self = index[kind].get(id);
    if (!self) throw new Error('Unbekanntes Objekt');
    const parent = to.parentId ?? parentOf(self);
    const siblings = [...index[kind].values()].filter((e) => e.id !== id && parentOf(e) === parent).sort(byOrder);
    const at = to.beforeId ? siblings.findIndex((s) => s.id === to.beforeId) : -1;
    let order: string;
    if (at < 0) order = appendOrder(siblings);
    else {
      const upper = siblings[at]!.order;
      const lower = siblings.slice(0, at).reverse().find((s) => s.order < upper)?.order ?? null;
      order = generateKeyBetween(lower, upper);
    }
    if (parentField && to.parentId) r.plain(kind, id, parentField, to.parentId);
    r.plain(kind, id, 'order', order);
  });
}

/**
 * Kehrt einen Befehl um. Ein Feld wird nur zurückgesetzt, wenn es noch den eigenen Wert enthält.
 * Fremde Änderungen bleiben stehen und werden als `skipped` gezählt.
 */
export function undoCommand(doc: Y.Doc, ctx: CommandContext, command: AppliedCommand): UndoResult {
  let skipped = 0;
  const applied = run(doc, ctx, command.label, (r) => {
    for (const change of [...command.changes].reverse()) {
      const entity = entityMap(doc, change.kind).get(change.id);
      if (!(entity instanceof Y.Map)) { skipped++; continue; }
      if (change.type === 'create') {
        if (entity.get('deletedAt') == null) r.plain(change.kind, change.id, 'deletedAt', ctx.now());
        else skipped++;
      } else if (change.type === 'plain') {
        if ((entity.get(change.field) ?? null) === change.after) r.plain(change.kind, change.id, change.field, change.before);
        else skipped++;
      } else {
        const entries = readMvEntries(entity.get(change.field));
        const previous = resolveMv(change.before).candidates[0];
        // Nur wenn der eigene Eintrag allein dasteht. Der alte Wert wird als neuer Eintrag geschrieben.
        if (entries.length === 1 && entries[0]!.id === change.after.id && previous)
          r.mv(change.kind, change.id, change.field, { ...previous, id: newId(), at: ctx.now(), by: ctx.userId });
        else skipped++;
      }
    }
  });
  return { applied, skipped };
}

/** Sitzungsweiter Undo-/Redo-Stapel eines Benutzers. */
export class CommandHistory {
  private undoStack: AppliedCommand[] = [];
  private redoStack: AppliedCommand[] = [];
  constructor(private readonly doc: Y.Doc, private readonly ctx: CommandContext, private readonly limit = 200) {}

  push(command: AppliedCommand): void {
    if (command.changes.length === 0) return;
    this.undoStack.push(command);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
  }
  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }
  undo(): UndoResult | null { return this.step(this.undoStack, this.redoStack); }
  redo(): UndoResult | null { return this.step(this.redoStack, this.undoStack); }

  private step(from: AppliedCommand[], to: AppliedCommand[]): UndoResult | null {
    const command = from.pop();
    if (!command) return null;
    const result = undoCommand(this.doc, this.ctx, command);
    if (result.applied.changes.length > 0) to.push(result.applied);
    return result;
  }
}

/** Zum Wiedereinhängen: erstes lebendes Elternteil für verwaiste Objekte. */
export function firstParent(doc: Y.Doc, kind: 'locations' | 'pages'): Id | undefined {
  const tree = buildTree(readIndex(doc));
  return kind === 'locations' ? tree.plants[0]?.id : tree.plants.flatMap((p) => p.locations)[0]?.id;
}
