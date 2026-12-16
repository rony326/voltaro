import * as Y from 'yjs';
import { isLazyField, KINDS, readColor, ENTITY_KINDS, mvFields, plainFields, PROJECT_FORMATS, readPageScale, sheetFormat, type EntityKind, type LineStyle, type PageFormat, type PageScale, type PageType, type ProjectFormat, type TapStyle } from './entities';
import { isId, type Id } from './ids';
import { flatEntries, resolveMv, type MvValue } from './mv';

export const SCHEMA_VERSION = 15;
/**
 * Ältester Programmstand, der sich verbinden darf. Wird nur bei einer brechenden Änderung erhöht; dann müssen
 * auch die lokalen Speichernamen getrennt werden, damit alte Offline-Daten nicht eingespielt werden.
 */
export const MIN_CLIENT_SCHEMA = 6;
/** Der Client nennt beim Verbinden seinen Stand. */
export const clientToken = (version = SCHEMA_VERSION) => `schema:${version}`;
export const isCurrentClient = (token: string) => { const match = /^schema:(\d{1,6})$/.exec(token); return match !== null && Number(match[1]) >= MIN_CLIENT_SCHEMA; };

export interface Plant { kind: 'plants'; id: Id; tag: MvValue; name: MvValue; order: string; deleted: boolean }
export interface Location {
  kind: 'locations'; id: Id; plantId: Id; tag: MvValue; name: MvValue; order: string; deleted: boolean;
  /** Standort: Gebäude, Gebäudeteil, Raum; ohne Angabe leer. */
  building: MvValue; section: MvValue; room: MvValue;
  /** Übersteuerte Pfadanzahl je Format; fehlt ein Format, gilt der Projektwert. */
  paths: Partial<Record<PageFormat, number>>;
  /** Übersteuerte Zeilenzahl je Format (0 = aus); fehlt ein Format, gilt der Projektwert. */
  rows: Partial<Record<PageFormat, number>>;
}
export interface Page {
  kind: 'pages'; id: Id; locationId: Id; number: MvValue; name: MvValue; order: string; deleted: boolean; type: PageType;
  /** Geltendes Format: mit festem Projektformat dieses (ausser bei A4 hoch), sonst das gespeicherte. */
  format: PageFormat;
  /** Format, wie es an der Seite gespeichert ist. */
  storedFormat: PageFormat;
  /** Massstab (Nenner) einer Frontseite; ohne gültige Angabe 1. */
  scale: PageScale;
}
export interface Potential { kind: 'potentials'; id: Id; name: MvValue; order: string; deleted: boolean; style: LineStyle; tap: TapStyle; color: string | null; colorId: Id | null }
/** Eintrag der Farbtabelle. Ein ungültiger Farbwert wird übergangen: `color` ist dann leer, `color2` null. */
export interface WireColor { kind: 'wireColors'; id: Id; code: MvValue; color: string; color2: string | null; usage: string; order: string; deleted: boolean }
export interface RailEntry { name: string; style: LineStyle; tap: TapStyle }
/** Eigener Satz, wie gespeichert. Zusammen mit den eingebauten liefert ihn `railSets`. */
export interface StoredRailSet { kind: 'railSets'; id: Id; name: MvValue; order: string; deleted: boolean; entries: RailEntry[] }
export interface Cable { kind: 'cables'; id: Id; tag: MvValue; type: string; order: string; deleted: boolean }
export interface Core { kind: 'cores'; id: Id; cableId: Id; name: MvValue; color: string; crossSection: string; order: string; deleted: boolean }
export interface InvalidEntity { kind: EntityKind; id: string }

export interface ProjectIndex {
  schemaVersion: number;
  plants: Map<Id, Plant>;
  locations: Map<Id, Location>;
  pages: Map<Id, Page>;
  potentials: Map<Id, Potential>;
  cables: Map<Id, Cable>;
  cores: Map<Id, Core>;
  railSets: Map<Id, StoredRailSet>;
  wireColors: Map<Id, WireColor>;
  /** Nicht schemakonforme Objekte: werden gemeldet, nicht dargestellt und nicht gelöscht. */
  invalid: InvalidEntity[];
}

export const entityMap = (doc: Y.Doc, kind: EntityKind) => doc.getMap<Y.Map<unknown>>(kind);

export function initDoc(doc: Y.Doc): void {
  doc.transact(() => {
    doc.getMap('meta').set('schemaVersion', SCHEMA_VERSION);
  });
}
export const initIndexDoc = initDoc;

/** Quelle eines Mehrwertfelds, unabhängig von der Speicherform. */
export const mvSource = (entity: Y.Map<unknown>, kind: EntityKind, field: string): unknown =>
  isLazyField(kind, field) ? flatEntries(entity, field) : entity.get(field);

export interface RawEntity { id: Id; plain: Record<string, unknown>; mv: (field: string) => MvValue }

/** Liest alle schemakonformen Objekte einer Art. Anderes wird gemeldet. */
export function readEntities(doc: Y.Doc, kind: EntityKind, invalid: InvalidEntity[]): RawEntity[] {
  const result: RawEntity[] = [];
  const fields = plainFields(kind);
  for (const [id, raw] of entityMap(doc, kind)) {
    const plain: Record<string, unknown> = {};
    if (raw instanceof Y.Map) for (const field of fields) plain[field] = raw.get(field) ?? undefined;
    if (!isId(id) || !(raw instanceof Y.Map) || !KINDS[kind].plain.safeParse(plain).success) {
      invalid.push({ kind, id });
      continue;
    }
    const values = new Map(mvFields(kind).map((f) => [f, resolveMv(mvSource(raw, kind, f))]));
    result.push({ id, plain, mv: (f) => values.get(f) ?? resolveMv(undefined) });
  }
  return result;
}

/** Fest eingestelltes Blattformat des Projekts (`sheetFormat`); ohne Eintrag oder mit ungültigem Wert `null`: Format je Seite. */
export function projectFormat(doc: Y.Doc): ProjectFormat | null {
  const value: unknown = doc.getMap('settings').get('sheetFormat');
  return (PROJECT_FORMATS as readonly unknown[]).includes(value) ? (value as ProjectFormat) : null;
}

export function readIndex(doc: Y.Doc): ProjectIndex {
  const fixed = projectFormat(doc);
  const version = doc.getMap('meta').get('schemaVersion');
  const result: ProjectIndex = {
    schemaVersion: typeof version === 'number' ? version : 0,
    plants: new Map(), locations: new Map(), pages: new Map(), potentials: new Map(), cables: new Map(), cores: new Map(), railSets: new Map(), wireColors: new Map(), invalid: [],
  };
  for (const kind of ENTITY_KINDS) {
    for (const { id, plain, mv } of readEntities(doc, kind, result.invalid)) {
      const common = { id, order: plain.order as string, deleted: plain.deletedAt != null };
      if (kind === 'potentials') result.potentials.set(id, { kind, ...common, name: mv('name'), style: (plain.style as LineStyle | undefined) ?? 'solid', tap: (plain.tap as TapStyle | undefined) ?? 'dot', color: readColor(plain.color), colorId: (plain.colorId as Id | undefined) ?? null });
      else if (kind === 'wireColors') result.wireColors.set(id, { kind, ...common, code: mv('code'), color: readColor(plain.color) ?? '', color2: readColor(plain.color2), usage: plain.usage as string });
      else if (kind === 'railSets') result.railSets.set(id, { kind, ...common, name: mv('name'), entries: plain.entries as RailEntry[] });
      else if (kind === 'cables') result.cables.set(id, { kind, ...common, tag: mv('tag'), type: plain.type as string });
      else if (kind === 'cores') result.cores.set(id, { kind, ...common, cableId: plain.cableId as Id, name: mv('name'), color: plain.color as string, crossSection: plain.crossSection as string });
      else if (kind === 'plants') result.plants.set(id, { kind, ...common, tag: mv('tag'), name: mv('name') });
      else if (kind === 'locations') {
        const paths: Location['paths'] = {}, rows: Location['rows'] = {};
        for (const f of ['A3L', 'A4P', 'A4L'] as const) {
          if (typeof plain[`paths${f}`] === 'number') paths[f] = plain[`paths${f}`] as number;
          if (typeof plain[`rows${f}`] === 'number') rows[f] = plain[`rows${f}`] as number;
        }
        result.locations.set(id, { kind, ...common, plantId: plain.plantId as Id, tag: mv('tag'), name: mv('name'), building: mv('building'), section: mv('section'), room: mv('room'), paths, rows });
      } else
        result.pages.set(id, {
          kind, ...common, locationId: plain.locationId as Id, number: mv('number'), name: mv('name'),
          type: plain.type as PageType, format: sheetFormat(plain.format as PageFormat, fixed), storedFormat: plain.format as PageFormat,
          // Der Massstab gilt nur auf einer Front; jede andere Seite zeichnet 1:1, auch wenn ein fremder Stand etwas anderes speichert.
          scale: plain.type === 'front' ? readPageScale(plain.scale) : 1,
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
