/** Wiederherstellen: Der alte Stand wird als neue Änderung geschrieben. Parallele Arbeit und Historie bleiben. */
import * as Y from 'yjs';
import { isLazyField, isMvField, kindsOf, type DocKind, type EntityKind } from './entities';
import { newId, type Id } from './ids';
import { entityMap, mvSource, readIndex } from './index-doc';
import { resolveMv, writeFlat, writeMv, type MvArray, type MvEntry } from './mv';
import type { CommandContext } from './commands';
import type { ProjectDocs } from './project-file';

export interface RestoreOptions {
  /** Nur dieser Schrank. */
  location?: Id;
  /** Freigegebene Schränke bleiben unberührt. */
  locked?: ReadonlySet<Id>;
}
export interface RestoreStep {
  type: DocKind; id?: Id; source: Y.Doc;
  include: (kind: EntityKind, id: Id) => boolean;
  /** Welche Einstellungen des Strukturdokuments zurückgesetzt werden. */
  setting: (key: string) => boolean;
}

/** Welche Dokumente und Objekte wiederhergestellt werden, das Strukturdokument zuerst. */
export function restorePlan(old: ProjectDocs, live: ProjectDocs, options: RestoreOptions = {}): RestoreStep[] {
  const { location, locked = new Set<Id>() } = options;
  const indexes = [readIndex(old.index), readIndex(live.index)];
  const pagesOf = (ids: (locationId: Id) => boolean) => new Set(indexes.flatMap((i) => [...i.pages.values()].filter((p) => ids(p.locationId)).map((p) => p.id)));
  const frozen = pagesOf((l) => locked.has(l));
  const locations = new Set([...indexes.flatMap((i) => [...i.locations.keys()]), ...old.locations.keys(), ...live.locations.keys()]
    .filter((id) => (!location || id === location) && !locked.has(id)));
  const scoped = location ? pagesOf((l) => l === location) : new Set([...pagesOf(() => true), ...old.pages.keys(), ...live.pages.keys()]);
  const pages = new Set([...scoped].filter((id) => !frozen.has(id)));
  const all = () => true, none = () => false;
  return [
    {
      type: 'index', source: old.index,
      include: (kind, id) => (kind === 'locations' ? locations.has(id) : kind === 'pages' ? pages.has(id) : !location),
      // Revisionseinträge sind Historie.
      setting: (key) => !location && !key.startsWith('rev:') && ![...locked].some((l) => key.startsWith(`loc:${l}:`)),
    },
    ...[...locations].map((id): RestoreStep => ({ type: 'loc', id, source: old.locations.get(id) ?? new Y.Doc(), include: all, setting: none })),
    ...[...pages].map((id): RestoreStep => ({ type: 'page', id, source: old.pages.get(id) ?? new Y.Doc(), include: all, setting: none })),
  ];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function restoreEntity(target: Y.Map<unknown>, source: Y.Map<unknown>, kind: EntityKind, ctx: CommandContext): void {
  const fields = new Set([...source.keys(), ...target.keys()].map((k) => k.split('#')[0]!));
  for (const field of fields) {
    if (!isMvField(kind, field)) {
      if (!source.has(field)) target.delete(field);
      else if (!same(source.get(field), target.get(field))) target.set(field, source.get(field));
      continue;
    }
    const wanted = resolveMv(mvSource(source, kind, field)).candidates;
    const present = resolveMv(mvSource(target, kind, field)).candidates;
    const first = wanted[0];
    if (!first) {
      if (isLazyField(kind, field)) { for (const key of [...target.keys()]) if (key.startsWith(`${field}#`)) target.delete(key); }
      else target.delete(field);
      continue;
    }
    if (present.length === 1 && present[0]!.v === first.v) continue;
    const entry: MvEntry = { id: newId(), v: first.v, mode: resolveMv(mvSource(source, kind, field)).mode, by: ctx.userId, at: ctx.now() };
    if (isLazyField(kind, field)) { writeFlat(target, field, entry); continue; }
    const existing = target.get(field);
    if (existing instanceof Y.Array) writeMv(existing as MvArray, entry);
    else { const array: MvArray = new Y.Array(); array.push([entry]); target.set(field, array); }
  }
}

export function restoreDoc(target: Y.Doc, step: RestoreStep, ctx: CommandContext): void {
  target.transact(() => {
    for (const kind of kindsOf(step.type)) {
      const old = entityMap(step.source, kind), now = entityMap(target, kind);
      for (const id of new Set([...old.keys(), ...now.keys()])) {
        if (!step.include(kind, id)) continue;
        const source = old.get(id), existing = now.get(id);
        if (!(source instanceof Y.Map)) {
          // Erst nach dem Stand entstanden: weich löschen.
          if (existing instanceof Y.Map && existing.get('deletedAt') == null) existing.set('deletedAt', ctx.now());
        } else if (existing instanceof Y.Map) restoreEntity(existing, source, kind, ctx);
        else {
          const created = new Y.Map<unknown>();
          now.set(id, created);
          restoreEntity(created, source, kind, ctx);
        }
      }
    }
    if (step.type !== 'index') return;
    // Eingefrorene Symbole und Makros nur ergänzen: Spätere Platzierungen brauchen die neueren weiterhin.
    for (const name of ['symbols', 'macros']) for (const [key, value] of step.source.getMap(name)) if (!target.getMap(name).has(key)) target.getMap(name).set(key, value);
    const old = step.source.getMap('settings'), now = target.getMap('settings');
    for (const key of new Set([...old.keys(), ...now.keys()])) {
      if (!step.setting(key) || same(old.get(key), now.get(key))) continue;
      if (old.has(key)) now.set(key, old.get(key)); else now.delete(key);
    }
  });
}
