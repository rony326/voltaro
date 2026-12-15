/**
 * Gemeinsame Grundlage einer Auswertung (Teil von `refs.ts`): Blattreihenfolge, Darstellungen je Betriebsmittel,
 * Verweistexte und Anschlussnamen. Die übrigen Teile (`rails.ts`, `wires.ts`, `annotations.ts`, `issues.ts`) bauen
 * darauf auf und greifen nicht selbst in den Resolver.
 */
import type { CheckIssue } from '../checks';
import type { Id } from '../ids';
import type { ProjectIndex } from '../index-doc';
import { isJack, keyFunction, symbolFunction } from '../symbols';
import { NO_TERMINALS, qualifiedRef, refFormat, type Located, type NetEntry, type PageEntry, type Project, type ProjectDevice, type ProjectTerminal, type RailRow, type ResolveInput } from './types';

/** Was der Resolver einer Auswertung mitgibt: seine Verzeichnisse und die Dienste, die seinen Zustand pflegen. */
export interface ResolverParts {
  pages: Map<Id, PageEntry>;
  where: Map<Id, Located>;
  devicePages: Map<Id, Map<Id, Located[]>>;
  incomingAt: Map<Id, Map<Id, Located>>;
  /** Alle Seiten in Blattreihenfolge, auch solche ohne Auszug. */
  order: Id[];
  railPage: Map<Id, { pageId: Id; key: string }>;
  railDir: Map<string, Map<Id, RailRow[]>>;
  /** Seiten mit Schienen eines Schranks und Potenzials in Seitenreihenfolge, mit Platz je Seite. */
  railPages: (key: string) => { list: Id[]; at: Map<Id, number> };
  plainDir: Map<string, Map<Id, NetEntry>>;
  netPages: Set<Id>;
  /** Prüfungen der Struktur, je Stand des Index einmal. */
  indexChecks: (index: ProjectIndex) => CheckIssue[];
  /** Doppelte Anschlussnummern je Gerät, nur für Geräte mit geänderten Kontakten neu bestimmt. */
  contactDuplicates: (byDevice: (deviceId: Id) => Located[] | undefined) => { at: Located; names: string[] }[];
  deviceCandidates: (devices: Map<Id, ProjectDevice>) => { conflicts: ProjectDevice[]; groups: ProjectDevice[][] };
  terminalCandidates: (terminals: Map<Id, ProjectTerminal>) => { conflicts: ProjectTerminal[]; groups: ProjectTerminal[][] };
}

export function viewContext(r: ResolverParts, { indexDoc, index, devices, terminals = NO_TERMINALS }: ResolveInput) {
  const { where, devicePages, incomingAt, pages } = r;
  const ordered = r.order.filter((id) => pages.has(id));
  const rank = new Map(ordered.map((id, i) => [id, i]));
  const position = (a: Located, b: Located) => rank.get(a.pageId)! - rank.get(b.pageId)! || a.placement.y - b.placement.y || a.placement.x - b.placement.x || (a.placement.id < b.placement.id ? -1 : 1);
  const fn = (l: Located) => symbolFunction(l.symbol);
  // Die Spule führt das Gerät an, Ansichten stehen zuletzt. Die Ansicht folgt aus der Kennung, damit sie auch ohne
  // eingefrorenes Symbol nie vor einem Schemasymbol steht.
  const order = (l: Located) => (keyFunction(l.placement.s) === 'view' ? 2 : fn(l) === 'coil' ? 0 : 1);
  const representations = new Map<Id, Located[]>();
  const byDeviceGet = (deviceId: Id) => {
    let list = representations.get(deviceId);
    if (!list) {
      const source = devicePages.get(deviceId);
      if (!source) return undefined;
      list = [...source.values()].flat().sort((a, b) => order(a) - order(b) || position(a, b));
      representations.set(deviceId, list);
    }
    return list;
  };
  const byDevice: Project['byDevice'] = {
    get: byDeviceGet, has: (id) => devicePages.has(id),
    values: function* () { for (const id of devicePages.keys()) yield byDeviceGet(id)!; },
    [Symbol.iterator]: function* () { for (const id of devicePages.keys()) yield [id, byDeviceGet(id)!] as [Id, Located[]]; },
  };
  const placements: Project['placements'] = {
    get: (id) => where.get(id), has: (id) => where.has(id),
    values: function* () { for (const id of ordered) yield* [...pages.get(id)!.list].sort(position); },
  };
  const incoming = (id: Id) => { const sources = incomingAt.get(id); return sources && [...sources.values()].sort(position); };

  const format = refFormat(indexDoc);
  const pageRef = (pageId: Id, path: number) => `${index.pages.get(pageId)?.number.value ?? '?'}${format}${path}`;
  /** Stellt einem Verweis den fremden Schrank (und die fremde Anlage) voran. */
  const qualify = (fromPage: Id, toPage: Id, short: string) => {
    const from = index.pages.get(fromPage), target = index.pages.get(toPage)!;
    if (!from || from.locationId === target.locationId) return short;
    const here = index.locations.get(from.locationId), there = index.locations.get(target.locationId)!;
    const plant = here && here.plantId !== there.plantId ? (index.plants.get(there.plantId)?.tag.value ?? '') : '';
    return qualifiedRef(format, `${plant}${there.tag.value}`, short);
  };
  const refText = (fromPage: Id, to: Located) => qualify(fromPage, to.pageId, pageRef(to.pageId, to.path));
  const designation = (deviceId: Id) => {
    const device = devices.get(deviceId);
    const location = device && index.locations.get(device.locationId);
    return device ? `${(location && index.plants.get(location.plantId)?.tag.value) ?? ''}${location?.tag.value ?? ''}${device.tag.value}` : '?';
  };
  const tagOf = (l: Located) => devices.get(l.placement.d ?? '')?.tag.value;
  const terminalOf = (l: Located) => { const t = l.placement.t ? terminals.get(l.placement.t) : undefined; return t && !t.deleted ? t : undefined; };
  const pinName = (l: Located, pin: string) => l.placement.pn?.[pin] ?? terminalOf(l)?.number.value ?? l.symbol?.pins.find((p) => p.id === pin)?.name ?? pin;
  // Eine Buchse heisst wie ihr Kennzeichen, ohne Klemmennummer.
  const endName = (l: Located, pin: string) => (isJack(l.placement.s) && tagOf(l) ? tagOf(l)! : `${tagOf(l) ?? l.symbol?.name ?? '?'}:${pinName(l, pin)}`);

  return {
    ...r, indexDoc, index, devices, terminals, ordered, rank, position, fn, byDeviceGet, byDevice, placements, incoming,
    pageRef, qualify, refText, designation, tagOf, terminalOf, pinName, endName,
  };
}

export type ViewContext = ReturnType<typeof viewContext>;
