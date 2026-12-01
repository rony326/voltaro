import type * as Y from 'yjs';
import { DEVICE_DATA, GRID, readColor, type DeviceData, type EntityKind, type PageFormat } from './entities';
import { entityMap, readEntities, type InvalidEntity, type Location } from './index-doc';
import { route, snap, snapPoint, transform, transformDir, add, type Dir, type Pt, type Rot } from './geometry';
import type { Id } from './ids';
import { flatEntries, resolveMv, type MvValue } from './mv';
import type { SymbolDef } from './symbols';

export type Endpoint = { placement: Id; pin: string } | { junction: Id };
export interface Device { id: Id; tag: MvValue; deleted: boolean; data?: Partial<Record<DeviceData, MvValue>> }
export interface Placement {
  id: Id; pos: Pt; rot: Rot; mirror: boolean; symbol: string; deviceId: Id | null; locationId: Id | null;
  potentialId?: Id | null;
  terminalId?: Id | null;
  /** Verweis: `@Seite/Element` oder Freitext. */
  ref?: MvValue;
  /** Von Hand gesetzte Anschlussbezeichnungen je Anschluss-ID. */
  pinNames?: Record<string, MvValue>;
}
/** Mit `railId` ein Abgriff; dessen Höhe kommt aus der Schiene. */
export interface Junction { id: Id; pos: Pt; railId?: Id | null }
export interface Rail { id: Id; potentialId: Id; y: number; x1: number; x2: number }
export interface Connection { id: Id; a: Endpoint; b: Endpoint; via: Pt[]; color: string; crossSection: string; number: MvValue; splitFrom: Id | null; potentialId?: Id | null; coreId?: Id | null; lineColor?: string | null }
export interface PageText { id: Id; pos: Pt; text: string; size: number }
export interface PageModel {
  placements: Map<Id, Placement>; junctions: Map<Id, Junction>; connections: Map<Id, Connection>; texts: Map<Id, PageText>; rails: Map<Id, Rail>; invalid: InvalidEntity[];
}
export const emptyPage = (): PageModel => ({ placements: new Map(), junctions: new Map(), connections: new Map(), texts: new Map(), rails: new Map(), invalid: [] });

export function readDevices(doc: Y.Doc): Map<Id, Device> {
  return new Map(readEntities(doc, 'devices', []).map((e) => {
    const data = Object.fromEntries(DEVICE_DATA.flatMap((f) => { const v = e.mv(f); return v.candidates.length ? [[f, v]] : []; }));
    return [e.id, { id: e.id, tag: e.mv('tag'), deleted: e.plain.deletedAt != null, ...(Object.keys(data).length ? { data } : {}) }];
  }));
}

/** Nur lebende Objekte. */
export function readPage(doc: Y.Doc): PageModel {
  const model = emptyPage();
  const live = (kind: EntityKind) => readEntities(doc, kind, model.invalid).filter((e) => e.plain.deletedAt == null);
  // Auch gelöschte Schienen: Ihre letzte Höhe gilt für die Abgriffe weiter.
  const railY = new Map<Id, number>();
  for (const { id, plain } of readEntities(doc, 'rails', model.invalid)) {
    railY.set(id, plain.y as number);
    if (plain.deletedAt == null) model.rails.set(id, { id, potentialId: plain.potentialId as Id, y: plain.y as number, x1: plain.x1 as number, x2: plain.x2 as number });
  }
  for (const { id, plain, mv } of live('placements')) {
    const raw = entityMap(doc, 'placements').get(id)!;
    const pins = [...new Set([...raw.keys()].filter((k) => k.startsWith('pin:')).map((k) => k.split('#')[0]!))];
    model.placements.set(id, {
      id, pos: plain.pos as Pt, rot: plain.rot as Rot, mirror: plain.mirror as boolean, symbol: plain.symbol as string,
      deviceId: (plain.deviceId as Id | undefined) ?? null, locationId: (plain.locationId as Id | undefined) ?? null,
      potentialId: (plain.potentialId as Id | undefined) ?? null, terminalId: (plain.terminalId as Id | undefined) ?? null, ref: mv('ref'),
      pinNames: Object.fromEntries(pins.map((k) => [k.slice(4), resolveMv(flatEntries(raw, k))])),
    });
  }
  for (const { id, plain } of live('junctions')) {
    const pos = plain.pos as Pt, railId = plain.railId as Id | null | undefined, y = railId ? railY.get(railId) : undefined;
    model.junctions.set(id, { id, pos: y === undefined ? pos : [pos[0], y], ...(railId ? { railId } : {}) });
  }
  for (const { id, plain, mv } of live('connections'))
    model.connections.set(id, { id, a: plain.a as Endpoint, b: plain.b as Endpoint, via: plain.via as Pt[], color: plain.color as string, crossSection: plain.crossSection as string, number: mv('number'), splitFrom: (plain.splitFrom as Id | undefined) ?? null, potentialId: (plain.potentialId as Id | undefined) ?? null, coreId: (plain.coreId as Id | undefined) ?? null, lineColor: readColor(plain.lineColor) });
  for (const { id, plain } of live('texts')) model.texts.set(id, { id, pos: plain.pos as Pt, text: plain.text as string, size: plain.size as number });
  return model;
}

export const endpointKey = (e: Endpoint) => ('junction' in e ? `j:${e.junction}` : `p:${e.placement}:${e.pin}`);

/** Ersatz für Symbole, die im Projekt fehlen: sichtbar, ohne Anschlüsse. */
export const UNKNOWN_SYMBOL: SymbolDef = {
  format: 1, id: 'system:unbekannt', version: 1, name: 'Unbekanntes Symbol', category: '', letter: '', pins: [],
  geometry: [{ t: 'line', closed: true, pts: [[-500, -500], [500, -500], [500, 500], [-500, 500]] }, { t: 'text', at: [0, 150], text: '?', size: 500, anchor: 'middle' }],
  source: '', license: '', author: '', review: 'unverified',
};

export function resolveEndpoint(model: PageModel, symbols: Map<string, SymbolDef>, e: Endpoint): { pos: Pt; dir: Dir | null } | null {
  if ('junction' in e) {
    const j = model.junctions.get(e.junction);
    return j ? { pos: j.pos, dir: null } : null;
  }
  const placement = model.placements.get(e.placement);
  const pin = placement && symbols.get(placement.symbol)?.pins.find((p) => p.id === e.pin);
  return placement && pin ? { pos: add(placement.pos, transform([pin.x, pin.y], placement.rot, placement.mirror)), dir: transformDir(pin.dir, placement.rot, placement.mirror) } : null;
}

export function connectionRoute(model: PageModel, symbols: Map<string, SymbolDef>, c: Connection): Pt[] | null {
  const a = resolveEndpoint(model, symbols, c.a), b = resolveEndpoint(model, symbols, c.b);
  return a && b ? route(a.pos, a.dir, b.pos, b.dir, c.via) : null;
}

export function junctionDegrees(model: PageModel): Map<Id, number> {
  const degrees = new Map<Id, number>();
  for (const c of model.connections.values()) for (const e of [c.a, c.b]) if ('junction' in e) degrees.set(e.junction, (degrees.get(e.junction) ?? 0) + 1);
  return degrees;
}

/**
 * Potenzial je Verbindung: Leitungen, die über Verbindungspunkte zusammenhängen, bilden bis zum nächsten Gerät ein
 * Netz. Es trägt das Potenzial der Schienen seiner Abgriffe und die von Hand gesetzten Potenziale. Nur Netze mit
 * genau einem Potenzial erscheinen.
 */
export function netPotentials(model: PageModel): Map<Id, Id> {
  const parent = new Map<string, string>();
  const find = (k: string): string => { let root = k; while (parent.has(root)) root = parent.get(root)!; if (root !== k) parent.set(k, root); return root; };
  const union = (a: string, b: string) => { const [x, y] = [find(a), find(b)]; if (x !== y) parent.set(x, y); };
  for (const c of model.connections.values()) for (const e of [c.a, c.b]) if ('junction' in e) union(`c:${c.id}`, `j:${e.junction}`);
  const found = new Map<string, Set<Id>>();
  const mark = (key: string, potential: Id) => { const root = find(key); const set = found.get(root); if (set) set.add(potential); else found.set(root, new Set([potential])); };
  for (const j of model.junctions.values()) { const rail = j.railId ? model.rails.get(j.railId) : undefined; if (rail) mark(`j:${j.id}`, rail.potentialId); }
  for (const c of model.connections.values()) if (c.potentialId) mark(`c:${c.id}`, c.potentialId);
  const result = new Map<Id, Id>();
  for (const c of model.connections.values()) {
    const set = found.get(find(`c:${c.id}`));
    if (set?.size === 1) result.set(c.id, [...set][0]!);
  }
  return result;
}

export interface Net { pins: { placement: Id; pin: string }[]; connections: Id[] }

/** Netzliste einer Seite: verbundene Endpunkte, unabhängig von der Zeichnung. */
export function computeNets(model: PageModel, symbols: Map<string, SymbolDef>): Net[] {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    const p = parent.get(k) ?? k;
    if (p === k) return k;
    const root = find(p);
    parent.set(k, root);
    return root;
  };
  const valid = [...model.connections.values()].filter((c) => resolveEndpoint(model, symbols, c.a) && resolveEndpoint(model, symbols, c.b));
  for (const c of valid) parent.set(find(endpointKey(c.a)), find(endpointKey(c.b)));
  const nets = new Map<string, { net: Net; seen: Set<string> }>();
  for (const c of valid) {
    const root = find(endpointKey(c.a));
    const entry = nets.get(root) ?? { net: { pins: [], connections: [] }, seen: new Set<string>() };
    nets.set(root, entry);
    entry.net.connections.push(c.id);
    for (const e of [c.a, c.b])
      if ('placement' in e && !entry.seen.has(endpointKey(e))) { entry.seen.add(endpointKey(e)); entry.net.pins.push(e); }
  }
  return [...nets.values()].map((n) => n.net);
}

/**
 * Punkte, an denen sich die Leitungen eines Netzes verzweigen (mindestens drei Richtungen): dort steht ein
 * Verbindungspunkt, ob an einem eigenen Objekt oder dort, wo sich zwei Leitungen eines Anschlusses trennen.
 */
export function branchPoints(model: PageModel, symbols: Map<string, SymbolDef>): Pt[] {
  const result: Pt[] = [];
  for (const net of computeNets(model, symbols)) {
    if (net.connections.length < 2) continue;
    // Segmente nach ihrer Geraden gruppiert: [Achse][Koordinate] -> Intervalle.
    type Lines = Map<number, [number, number][]>;
    const lines: [Lines, Lines] = [new Map<number, [number, number][]>(), new Map<number, [number, number][]>()];
    const vertices = new Map<string, Pt>();
    for (const id of net.connections) {
      const path = connectionRoute(model, symbols, model.connections.get(id)!)!;
      for (const p of path) vertices.set(p.join(), p);
      for (let i = 0; i + 1 < path.length; i++) {
        const [a, b] = [path[i]!, path[i + 1]!];
        const axis = a[0] === b[0] ? 0 : 1;
        const other = 1 - axis;
        const list = lines[axis].get(a[axis]) ?? [];
        list.push([Math.min(a[other]!, b[other]!), Math.max(a[other]!, b[other]!)]);
        lines[axis].set(a[axis], list);
      }
    }
    for (const p of vertices.values()) {
      const directions = [0, 1].reduce((sum, axis) => {
        const at = p[1 - axis]!;
        const on = lines[axis as 0 | 1].get(p[axis]!) ?? [];
        return sum + Number(on.some(([from, to]) => from < at && at <= to)) + Number(on.some(([from, to]) => from <= at && at < to));
      }, 0);
      if (directions >= 3) result.push(p);
    }
  }
  return result;
}

export const SHEETS: Record<PageFormat, { width: number; height: number }> = {
  A3L: { width: 42000, height: 29700 }, A4P: { width: 21000, height: 29700 }, A4L: { width: 29700, height: 21000 },
};
export const FRAME = { left: 2000, top: 1000, right: 1000, bottom: 1000, pathHeader: 500, titleBlock: 2000 };
export const MAX_PATHS = 10;

/** Schrank übersteuert Projekt, sonst 10. */
export function pathCount(indexDoc: Y.Doc, location: Location | undefined, format: PageFormat): number {
  const project: unknown = indexDoc.getMap('settings').get(`paths${format}`);
  const value = location?.paths[format] ?? (typeof project === 'number' ? project : MAX_PATHS);
  return Number.isInteger(value) && value >= 1 && value <= MAX_PATHS ? value : MAX_PATHS;
}

/** Vorgabe der Zeilen A.. je Format. */
export const DEFAULT_ROWS: Record<PageFormat, number> = { A3L: 6, A4P: 6, A4L: 4 };
export const MAX_ROWS = 10;

/** Zeilen im Heftrand: Schrank übersteuert Projekt, sonst die Vorgabe; 0 = aus. */
export function rowCount(indexDoc: Y.Doc, location: Location | undefined, format: PageFormat): number {
  const valid = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_ROWS;
  const own = location?.rows[format], project: unknown = indexDoc.getMap('settings').get(`rows${format}`);
  return valid(own) ? own : valid(project) ? project : DEFAULT_ROWS[format];
}

/** Pfad (1-basiert) zur waagrechten Lage; wird berechnet, nie gespeichert. */
export function pathAt(x: number, format: PageFormat, count: number): number {
  const width = SHEETS[format].width - FRAME.left - FRAME.right;
  return Math.min(count, Math.max(1, Math.floor(((x - FRAME.left) / width) * count) + 1));
}

const split = (from: number, to: number, count: number) => Array.from({ length: count + 1 }, (_, i) => Math.round(from + ((to - from) * i) / count));
/** Grenzen der Pfade (Spalten) von links nach rechts, eine mehr als Pfade. */
export const pathEdges = (format: PageFormat, count: number) => split(FRAME.left, SHEETS[format].width - FRAME.right, count);
/** Grenzen der Zeilen von oben nach unten, eine mehr als Zeilen. */
export const rowEdges = (format: PageFormat, rows: number) => split(FRAME.top + FRAME.pathHeader, SHEETS[format].height - FRAME.bottom - FRAME.titleBlock, rows);

/**
 * Rastet einen Einfügepunkt je eingeschalteter Richtung auf die Mitte der Spalte bzw. Zeile (aufs Raster gerundet),
 * sonst wie gewohnt aufs Raster. Ausserhalb gilt das nächste Feld; ohne Zeilen bleibt es in der Höhe beim Raster.
 */
export function snapToField(point: Pt, format: PageFormat, paths: number, rows: number, mode: { row: boolean; column: boolean }): Pt {
  const middle = (edges: number[], i: number) => snap((edges[i]! + edges[i + 1]!) / 2);
  const [x, y] = snapPoint(point);
  const column = mode.column ? middle(pathEdges(format, paths), pathAt(point[0], format, paths) - 1) : x;
  if (!mode.row || rows <= 0) return [column, y];
  const edges = rowEdges(format, rows);
  const below = edges.findIndex((edge) => point[1] < edge);
  return [column, middle(edges, below < 0 ? rows - 1 : Math.min(rows - 1, Math.max(0, below - 1)))];
}

export const drawingArea = (format: PageFormat) => ({
  x: Math.ceil(FRAME.left / GRID) * GRID, y: Math.ceil((FRAME.top + FRAME.pathHeader) / GRID) * GRID,
  right: SHEETS[format].width - FRAME.right, bottom: SHEETS[format].height - FRAME.bottom - FRAME.titleBlock,
});
