import * as Y from 'yjs';
import { generateKeyBetween } from 'fractional-indexing';
import { newId, type Id } from './ids';
import { flatEntries, readMvEntries, resolveMv, writeFlat, writeMv, type MvArray, type MvEntry } from './mv';
import { isLazyField, isMvField, readPageScale, type EntityKind, type IndexKind, type LineStyle, type PageFormat, type PageType, type TapStyle } from './entities';
import { buildTree, byOrder, entityMap, mvSource, readIndex } from './index-doc';

export interface CommandContext {
  userId: string; now: () => number;
  /** Wirft `LockedError`, bevor ein gesperrtes Objekt beschrieben wird. `id` ist bei neuen Objekten leer. */
  guard?: (doc: Y.Doc, kind: EntityKind | 'setting', id: string | null, plain?: Record<string, unknown>) => void;
}
export class LockedError extends Error {
  constructor() { super('Gesperrt: Der Schrank ist freigegeben.'); }
}

type Change = { doc: Y.Doc } & (
  | { type: 'create'; kind: EntityKind; id: Id }
  | { type: 'plain'; kind: EntityKind; id: Id; field: string; before: unknown; after: unknown }
  /** `after: null`: Ein flach gespeichertes Feld wurde entfernt (Umkehrung seines ersten Setzens). */
  | { type: 'mv'; kind: EntityKind; id: Id; field: string; before: MvEntry[]; after: MvEntry | null }
  | { type: 'setting'; key: string; before: unknown; after: unknown }
);

export interface AppliedCommand { label: string; changes: Change[] }
export interface UndoResult { applied: AppliedCommand; skipped: number }

/** Herkunft lokaler Befehle in Yjs-Transaktionen. */
export const LOCAL_ORIGIN = 'local-command';

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

export class Recorder {
  readonly changes: Change[] = [];
  constructor(readonly doc: Y.Doc, readonly ctx: CommandContext) {}

  entity(kind: EntityKind, id: Id): Y.Map<unknown> {
    const entity = entityMap(this.doc, kind).get(id);
    if (!(entity instanceof Y.Map)) throw new Error(`Unbekanntes Objekt ${kind}/${id}`);
    return entity;
  }

  create(kind: EntityKind, plain: Record<string, unknown>, mv: Record<string, string | { value: string; mode: MvEntry['mode'] }> = {}, mode: MvEntry['mode'] = 'manual'): Id {
    this.ctx.guard?.(this.doc, kind, null, plain);
    const id = newId();
    const entity = new Y.Map<unknown>();
    for (const [field, value] of Object.entries(plain)) if (value !== undefined) entity.set(field, value);
    for (const [field, value] of Object.entries(mv)) {
      if (isLazyField(kind, field)) {
        writeFlat(entity, field, typeof value === 'string' ? this.entry(value, mode) : this.entry(value.value, value.mode));
        continue;
      }
      const array: MvArray = new Y.Array();
      array.push([typeof value === 'string' ? this.entry(value, mode) : this.entry(value.value, value.mode)]);
      entity.set(field, array);
    }
    entityMap(this.doc, kind).set(id, entity);
    this.changes.push({ doc: this.doc, type: 'create', kind, id });
    return id;
  }

  plain(kind: EntityKind, id: Id, field: string, after: unknown): void {
    this.ctx.guard?.(this.doc, kind, id);
    const entity = this.entity(kind, id);
    const before = entity.get(field) ?? null;
    if (same(before, after)) return;
    entity.set(field, after);
    this.changes.push({ doc: this.doc, type: 'plain', kind, id, field, before, after });
  }

  mv(kind: EntityKind, id: Id, field: string, entry: MvEntry): void {
    this.ctx.guard?.(this.doc, kind, id);
    const entity = this.entity(kind, id);
    const before = readMvEntries(mvSource(entity, kind, field));
    if (isLazyField(kind, field)) writeFlat(entity, field, entry);
    else writeMv(mvArray(entity, field), entry);
    this.changes.push({ doc: this.doc, type: 'mv', kind, id, field, before, after: entry });
  }

  /**
   * Entfernt alle Einträge eines flach gespeicherten Felds: für die Umkehrung seines ersten Setzens und «kein Kanal»
   * (`channels.ts`), wo das Feld wieder den Namen aus dem Symbol zeigen soll.
   */
  clearFlat(kind: EntityKind, id: Id, field: string): void {
    if (!isLazyField(kind, field)) throw new Error(`Kein flaches Feld: ${field}`);
    this.ctx.guard?.(this.doc, kind, id);
    const entity = this.entity(kind, id);
    const before = readMvEntries(flatEntries(entity, field));
    if (!before.length) return;
    for (const key of [...entity.keys()]) if (key.startsWith(`${field}#`)) entity.delete(key);
    this.changes.push({ doc: this.doc, type: 'mv', kind, id, field, before, after: null });
  }

  setting(key: string, after: unknown): void {
    this.ctx.guard?.(this.doc, 'setting', key);
    const map = this.doc.getMap('settings');
    const before = map.get(key) ?? null;
    if (same(before, after)) return;
    map.set(key, after);
    this.changes.push({ doc: this.doc, type: 'setting', key, before, after });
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

export function run(doc: Y.Doc, ctx: CommandContext, label: string, body: (r: Recorder) => void): AppliedCommand {
  const recorder = new Recorder(doc, ctx);
  doc.transact(() => body(recorder), LOCAL_ORIGIN);
  return { label, changes: recorder.changes };
}

/** Fasst Befehle über mehrere Dokumente zu einem Undo-Schritt zusammen. */
export const combine = (label: string, ...commands: AppliedCommand[]): AppliedCommand => ({ label, changes: commands.flatMap((c) => c.changes) });

export function appendOrder(siblings: { order: string; id: Id }[]): string {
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

export function createPotential(doc: Y.Doc, ctx: CommandContext, name: string, look: { style?: LineStyle; tap?: TapStyle; colorId?: Id | undefined } = {}): CreateResult {
  return creating(doc, ctx, 'Potenzial anlegen', (r) =>
    r.create('potentials', { order: appendOrder([...readIndex(doc).potentials.values()]), style: look.style, tap: look.tap, colorId: look.colorId }, { name }));
}

/** Neues Betriebsmittel im Schrankdokument, mit vorgeschlagenem Kennzeichen. */
export function createDevice(doc: Y.Doc, ctx: CommandContext, tag: string): CreateResult {
  return creating(doc, ctx, 'Betriebsmittel anlegen', (r) => r.create('devices', {}, { tag }, 'auto'));
}

/** Setzt einen von der Automatik vorgeschlagenen Wert. Fixierte und widersprüchliche Werte bleiben unberührt. */
export function suggestValue(doc: Y.Doc, ctx: CommandContext, target: { kind: EntityKind; id: Id; field: string }, value: string): AppliedCommand {
  return run(doc, ctx, 'Neu nummerieren', (r) => {
    const current = resolveMv(mvSource(r.entity(target.kind, target.id), target.kind, target.field));
    if (current.conflict || current.mode === 'manual' || current.value === value) return;
    r.mv(target.kind, target.id, target.field, r.entry(value, 'auto'));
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
      // Eine Front beginnt im Massstab 1:5; andere Seitenarten haben keinen.
      scale: input.type === 'front' ? 5 : undefined,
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
  if (!isMvField(target.kind, target.field)) throw new Error(`Kein Mehrwertfeld: ${target.field}`);
  return run(doc, ctx, 'Wert ändern', (r) => {
    const current = resolveMv(mvSource(r.entity(target.kind, target.id), target.kind, target.field));
    if (!current.conflict && current.value === value && current.mode === 'manual' && !reason) return;
    r.mv(target.kind, target.id, target.field, r.entry(value, 'manual', reason));
  });
}

/** Gibt ein fixiertes Feld wieder für die Automatik frei. */
export function unlockValue(doc: Y.Doc, ctx: CommandContext, target: { kind: EntityKind; id: Id; field: string }): AppliedCommand {
  return run(doc, ctx, 'Fixierung aufheben', (r) => {
    const current = resolveMv(mvSource(r.entity(target.kind, target.id), target.kind, target.field));
    if (current.conflict || current.mode === 'auto') return;
    r.mv(target.kind, target.id, target.field, r.entry(current.value, 'auto'));
  });
}

/** Löscht weich, samt allen zu diesem Zeitpunkt lebenden Kindern. */
export function deleteEntity(doc: Y.Doc, ctx: CommandContext, kind: IndexKind, id: Id): AppliedCommand {
  return run(doc, ctx, 'Löschen', (r) => {
    const index = readIndex(doc);
    const now = ctx.now();
    const locations = kind === 'plants' ? [...index.locations.values()].filter((l) => l.plantId === id && !l.deleted).map((l) => l.id) : kind === 'locations' ? [id] : [];
    const pages = [...index.pages.values()].filter((p) => locations.includes(p.locationId) && !p.deleted).map((p) => p.id);
    // Alles prüfen, bevor etwas geschrieben wird.
    r.ctx.guard?.(doc, kind, id);
    for (const l of locations) r.ctx.guard?.(doc, 'locations', l);
    for (const p of pages) r.ctx.guard?.(doc, 'pages', p);
    r.plain(kind, id, 'deletedAt', now);
    for (const l of locations) if (l !== id) r.plain('locations', l, 'deletedAt', now);
    for (const p of pages) r.plain('pages', p, 'deletedAt', now);
  });
}

/** Verschiebt ein Objekt vor ein Geschwister oder ans Ende; bei Bedarf unter ein neues Elternteil. */
export function moveEntity(
  doc: Y.Doc, ctx: CommandContext, kind: IndexKind, id: Id, to: { parentId?: Id; beforeId?: Id },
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

export function setPlain(doc: Y.Doc, ctx: CommandContext, target: { kind: EntityKind; id: Id; field: string }, value: unknown): AppliedCommand {
  if (target.kind === 'pages' && target.field === 'scale' && value != null && readPageScale(value) !== value) throw new Error('Ungültiger Massstab.');
  return run(doc, ctx, 'Wert ändern', (r) => r.plain(target.kind, target.id, target.field, value));
}

export function setSetting(doc: Y.Doc, ctx: CommandContext, key: string, value: unknown): AppliedCommand {
  return run(doc, ctx, 'Einstellung ändern', (r) => r.setting(key, value));
}

/**
 * Kehrt einen Befehl um. Ein Feld wird nur zurückgesetzt, wenn es noch den eigenen Wert enthält.
 * Fremde Änderungen bleiben stehen und werden als `skipped` gezählt.
 */
export function undoCommand(ctx: CommandContext, command: AppliedCommand, keepIds = false): UndoResult {
  let skipped = 0;
  const undone: Change[] = [];
  // Zusammenhängende Änderungen desselben Dokuments in einer Transaktion, in umgekehrter Reihenfolge.
  const reversed = [...command.changes].reverse();
  for (let start = 0; start < reversed.length; ) {
    const doc = reversed[start]!.doc;
    let end = start;
    while (reversed[end]?.doc === doc) end++;
    const applied = run(doc, ctx, command.label, (r) => {
      for (const change of reversed.slice(start, end)) {
        if (change.type === 'setting') {
          if (same(doc.getMap('settings').get(change.key) ?? null, change.after)) r.setting(change.key, change.before);
          else skipped++;
          continue;
        }
        const entity = entityMap(doc, change.kind).get(change.id);
        if (!(entity instanceof Y.Map)) { skipped++; continue; }
        if (change.type === 'create') {
          if (entity.get('deletedAt') == null) r.plain(change.kind, change.id, 'deletedAt', ctx.now());
          else skipped++;
        } else if (change.type === 'plain') {
          if (same(entity.get(change.field) ?? null, change.after)) r.plain(change.kind, change.id, change.field, change.before);
          else skipped++;
        } else {
          const entries = readMvEntries(mvSource(entity, change.kind, change.field));
          const previous = resolveMv(change.before).candidates[0];
          // Nur wenn der eigene Eintrag allein dasteht (oder das Feld noch fehlt). Der alte Wert wird als neuer Eintrag geschrieben.
          const own = change.after ? entries.length === 1 && entries[0]!.id === change.after.id : entries.length === 0;
          // Ein geleertes Feld (`clearFlat`) erhält seinen Eintrag unverändert zurück: So findet ein späteres Undo des
          // Befehls davor seinen eigenen Eintrag wieder.
          if (own && previous) r.mv(change.kind, change.id, change.field, change.after === null || keepIds ? previous : { ...previous, id: newId(), at: ctx.now(), by: ctx.userId });
          // Ein flaches Feld, das es vorher nicht gab, wird wieder entfernt.
          else if (own && change.after && change.before.length === 0 && isLazyField(change.kind, change.field)) r.clearFlat(change.kind, change.id, change.field);
          else skipped++;
        }
      }
    });
    undone.push(...applied.changes);
    start = end;
  }
  return { applied: { label: command.label, changes: undone }, skipped };
}

/** Sitzungsweiter Undo-/Redo-Stapel eines Benutzers über alle Dokumente. */
export class CommandHistory {
  private undoStack: AppliedCommand[] = [];
  private redoStack: AppliedCommand[] = [];
  constructor(private readonly ctx: CommandContext, private readonly limit = 200) {}

  /** Schlüssel des obersten Eintrags, solange weitere Übernahmen desselben Felds ihn fortschreiben dürfen. */
  private mergeKey: string | undefined;

  /**
   * Mit `merge` verschmelzen aufeinanderfolgende Übernahmen eines Felds zu einem Schritt: Gleicher Schlüssel, nichts
   * dazwischen (auch kein Undo/Redo) und beide Befehle ändern genau dasselbe Mehrwert- oder einfache Feld.
   * Der Eintrag behält `before` der ersten und übernimmt `after` der letzten Änderung. Mehrwertänderungen werden nicht
   * aneinandergehängt, denn `undoCommand` schreibt den alten Wert als neuen Eintrag und prüft den letzten Eintrag.
   */
  push(command: AppliedCommand, merge?: string): void {
    if (command.changes.length === 0) return;
    const top = this.undoStack.at(-1);
    const last = top?.changes[0];
    const next = command.changes[0]!;
    if (merge !== undefined && merge === this.mergeKey && top && top.changes.length === 1 && last && command.changes.length === 1
      && last.doc === next.doc && last.type === next.type && (last.type === 'mv' || last.type === 'plain')
      && next.type === last.type && last.kind === next.kind && last.id === next.id && last.field === next.field) {
      top.changes[0] = { ...last, after: next.after } as Change;
      top.label = command.label;
      this.redoStack = [];
      return;
    }
    this.undoStack.push(command);
    this.mergeKey = merge;
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
  }
  /**
   * Nimmt die zusammengefassten Übernahmen mit diesem Schlüssel zurück (Esc im Feld), ohne Wiederholen-Eintrag.
   * Der alte Eintrag kommt mit seiner Kennung zurück, ein früheres Rückgängig findet ihn wieder.
   * Wurde das Feld inzwischen fremd geändert, bleibt alles stehen. Liefert, ob etwas zurückgenommen wurde.
   */
  revert(merge: string): boolean {
    const top = this.undoStack.at(-1);
    if (!top || merge !== this.mergeKey) return false;
    this.undoStack.pop();
    this.mergeKey = undefined;
    return undoCommand(this.ctx, top, true).skipped === 0;
  }
  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }
  /** Was der nächste Schritt anfasst, um es vorab zu prüfen. */
  next(direction: 'undo' | 'redo'): AppliedCommand | undefined { return (direction === 'undo' ? this.undoStack : this.redoStack).at(-1); }
  undo(): UndoResult | null { return this.step(this.undoStack, this.redoStack); }
  redo(): UndoResult | null { return this.step(this.redoStack, this.undoStack); }

  private step(from: AppliedCommand[], to: AppliedCommand[]): UndoResult | null {
    const command = from.pop();
    if (!command) return null;
    this.mergeKey = undefined;
    const result = undoCommand(this.ctx, command);
    if (result.applied.changes.length > 0) to.push(result.applied);
    return result;
  }
}

/** Zum Wiedereinhängen: erstes lebendes Elternteil für verwaiste Objekte. */
export function firstParent(doc: Y.Doc, kind: 'locations' | 'pages'): Id | undefined {
  const tree = buildTree(readIndex(doc));
  return kind === 'locations' ? tree.plants[0]?.id : tree.plants.flatMap((p) => p.locations)[0]?.id;
}
