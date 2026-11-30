import * as Y from 'yjs';
import { z } from 'zod';
import { isId, type Id } from './ids';
import { resolveMv, type MvValue } from './mv';

export const SCHEMA_VERSION = 1;

/** Welche Felder jede Objektart im Strukturdokument hat. */
export const ENTITY_FIELDS = {
  plants: { mv: ['tag', 'name'], plain: ['order', 'deletedAt'] },
  locations: { mv: ['tag', 'name'], plain: ['plantId', 'order', 'deletedAt'] },
  pages: { mv: ['number', 'name'], plain: ['locationId', 'order', 'deletedAt', 'type', 'format'] },
} as const;
export type EntityKind = keyof typeof ENTITY_FIELDS;
export const ENTITY_KINDS = Object.keys(ENTITY_FIELDS) as EntityKind[];

export const PAGE_TYPES = ['schematic', 'terminals', 'cover', 'toc', 'parts', 'cables'] as const;
export const PAGE_FORMATS = ['A3L', 'A4P', 'A4L'] as const;
export type PageType = (typeof PAGE_TYPES)[number];
export type PageFormat = (typeof PAGE_FORMATS)[number];

const base = { order: z.string().min(1).max(200), deletedAt: z.number().nullish() };
export const plainSchemas = {
  plants: z.looseObject(base),
  locations: z.looseObject({ ...base, plantId: z.uuid() }),
  pages: z.looseObject({ ...base, locationId: z.uuid(), type: z.enum(PAGE_TYPES), format: z.enum(PAGE_FORMATS) }),
};

export interface Plant { kind: 'plants'; id: Id; tag: MvValue; name: MvValue; order: string; deleted: boolean }
export interface Location { kind: 'locations'; id: Id; plantId: Id; tag: MvValue; name: MvValue; order: string; deleted: boolean }
export interface Page {
  kind: 'pages'; id: Id; locationId: Id; number: MvValue; name: MvValue; order: string; deleted: boolean; type: PageType; format: PageFormat;
}
export interface InvalidEntity { kind: EntityKind; id: string }

export interface ProjectIndex {
  schemaVersion: number;
  plants: Map<Id, Plant>;
  locations: Map<Id, Location>;
  pages: Map<Id, Page>;
  /** Nicht schemakonforme Objekte: werden gemeldet, nicht dargestellt und nicht gelöscht. */
  invalid: InvalidEntity[];
}

export const entityMap = (doc: Y.Doc, kind: EntityKind) => doc.getMap<Y.Map<unknown>>(kind);

export function initIndexDoc(doc: Y.Doc): void {
  doc.transact(() => {
    doc.getMap('meta').set('schemaVersion', SCHEMA_VERSION);
  });
}

export function readIndex(doc: Y.Doc): ProjectIndex {
  const version = doc.getMap('meta').get('schemaVersion');
  const result: ProjectIndex = {
    schemaVersion: typeof version === 'number' ? version : 0,
    plants: new Map(), locations: new Map(), pages: new Map(), invalid: [],
  };
  for (const kind of ENTITY_KINDS) {
    for (const [id, raw] of entityMap(doc, kind)) {
      const plain: Record<string, unknown> = {};
      if (raw instanceof Y.Map) for (const field of ENTITY_FIELDS[kind].plain) plain[field] = raw.get(field) ?? undefined;
      if (!isId(id) || !(raw instanceof Y.Map) || !plainSchemas[kind].safeParse(plain).success) {
        result.invalid.push({ kind, id });
        continue;
      }
      const common = { id, order: plain.order as string, deleted: plain.deletedAt != null };
      const mv = (field: string) => resolveMv(raw.get(field));
      if (kind === 'plants') result.plants.set(id, { kind, ...common, tag: mv('tag'), name: mv('name') });
      else if (kind === 'locations')
        result.locations.set(id, { kind, ...common, plantId: plain.plantId as Id, tag: mv('tag'), name: mv('name') });
      else
        result.pages.set(id, {
          kind, ...common, locationId: plain.locationId as Id, number: mv('number'), name: mv('name'),
          type: plain.type as PageType, format: plain.format as PageFormat,
        });
    }
  }
  return result;
}

export interface LocationNode extends Location { pages: Page[] }
export interface PlantNode extends Plant { locations: LocationNode[] }
export interface ProjectTree {
  plants: PlantNode[];
  /** Lebende Objekte mit fehlendem oder gelöschtem Elternteil, z. B. nach gleichzeitigem Löschen. */
  orphans: (Location | Page)[];
}

export const byOrder = (a: { order: string; id: string }, b: { order: string; id: string }) =>
  a.order < b.order ? -1 : a.order > b.order ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

export function buildTree(index: ProjectIndex): ProjectTree {
  const orphans: (Location | Page)[] = [];
  const plants = new Map<Id, PlantNode>();
  const locations = new Map<Id, LocationNode>();
  for (const p of index.plants.values()) if (!p.deleted) plants.set(p.id, { ...p, locations: [] });
  for (const l of index.locations.values()) {
    if (l.deleted) continue;
    const node = { ...l, pages: [] };
    locations.set(l.id, node);
    const parent = plants.get(l.plantId);
    if (parent) parent.locations.push(node);
    else orphans.push(l);
  }
  for (const page of index.pages.values()) {
    if (page.deleted) continue;
    const parent = locations.get(page.locationId);
    if (parent) parent.pages.push(page);
    else orphans.push(page);
  }
  const list = [...plants.values()].sort(byOrder);
  for (const p of list) {
    p.locations.sort(byOrder);
    for (const l of p.locations) l.pages.sort(byOrder);
  }
  return { plants: list, orphans: orphans.sort(byOrder) };
}
