import type * as Y from 'yjs';
import { DEVICE_DATA, GRID, readColor, readPurposeSide, type CutoutShape, type DeviceData, type EntityKind, type PageFormat, type PageScale, type PanelKind, type PurposeSide, type TapStyle, TAP_STYLES } from './entities';
import { entityMap, readEntities, type InvalidEntity, type Location } from './index-doc';
import { route, snap, snapPoint, transform, transformDir, add, type Dir, type Pt, type Rot } from './geometry';
import { isId, type Id } from './ids';
import { flatEntries, resolveMv, type MvValue } from './mv';
import { isBlockBox, type SymbolDef } from './symbols';
import type { WireTarget } from './wiring';

export type Endpoint = { placement: Id; pin: string } | { junction: Id };
export interface Device { id: Id; tag: MvValue; deleted: boolean; data?: Partial<Record<DeviceData, MvValue>> }
export interface Placement {
  id: Id; pos: Pt; rot: Rot; mirror: boolean; symbol: string; deviceId: Id | null; locationId: Id | null;
  potentialId?: Id | null;
  terminalId?: Id | null;
  /** Verweis: `@Seite/Element` oder Freitext. */
  ref?: MvValue;
  /** Lage des Verwendungszwecks an einer Klemme; ohne Angabe rechts daneben. */
  purposeAt?: PurposeSide;
  /** Nur an Kästchen eines Klemmenblocks: Verwendungszweck des Blocks darüber statt darunter. */
  blockPurposeAt?: 'top';
  /** Von Hand gesetzte Anschlussbezeichnungen je Anschluss-ID. */
  pinNames?: Record<string, MvValue>;
  /** Verschobene Beschriftungen: Versatz in Blattrichtung gegenüber der Vorgabelage, je Schlüssel (`LABEL_KEY`). */
  labels?: Record<string, Pt>;
}
/** Mit `railId` ein Abgriff; dessen Höhe kommt aus der Schiene. */
export interface Junction { id: Id; pos: Pt; railId?: Id | null }
export interface Rail { id: Id; potentialId: Id; y: number; x1: number; x2: number }
export interface Connection { id: Id; a: Endpoint; b: Endpoint; via: Pt[]; color: string; crossSection: string; number: MvValue; splitFrom: Id | null; potentialId?: Id | null; coreId?: Id | null; lineColor?: string | null;
  /** Eintrag der Farbtabelle. */
  colorId?: Id | null;
  /** Darstellung an Anschlüssen mit mehreren Leitungen; `null` = Vorgabe. */
  join?: TapStyle | null;
  /** Beim Teilen entstandene Hälften: die ursprüngliche Verbindung. */
  origin?: Id | null;
  /** `auto`: Zwischenpunkte von der Wegsuche gesetzt, beim Verschieben neu gesucht. */
  routed?: 'auto' | null }
export interface PageText { id: Id; pos: Pt; text: string; size: number }
/** Fläche einer Schrankfront; `pos` ist die linke obere Ecke. */
export interface Panel { id: Id; pos: Pt; w: number; h: number; kind: PanelKind }
/** Ausschnitt in einer Schrankfront; `pos` ist die Mitte (wie der Einfügepunkt eines Frontgeräts in der Mitte seiner Bohrung), anders als beim Gehäuse. */
export interface Cutout { id: Id; pos: Pt; shape: CutoutShape; w: number; h: number }
export interface PageModel {
  placements: Map<Id, Placement>; junctions: Map<Id, Junction>; connections: Map<Id, Connection>; texts: Map<Id, PageText>; rails: Map<Id, Rail>; panels: Map<Id, Panel>; cutouts: Map<Id, Cutout>; invalid: InvalidEntity[];
}
/**
 * Schlüssel einer verschiebbaren Beschriftung: Kennzeichen, Anschlussname, Potenzialname einer Abbruchstelle,
 * Querverweis je Ziel, Freitextverweis, Kontaktspiegelzeile je Kontakt und Rückverweis am Kontakt. Gespeichert als
 * flaches Feld `label:<Schlüssel>` an der Darstellung, damit zwei Benutzer verschiedene Texte gleichzeitig verschieben.
 */
export const LABEL_KEY = /^(tag|rating|purpose|boxPurpose|potential|note|coil|pin:[^#]{1,40}|(ref|mirror):[0-9a-f-]{36})$/;
export const LABEL_FIELD = 'label:';
/** Schrittweite der Verschiebung: 0,5 mm. */
export const LABEL_STEP = 50;
/** So weit darf eine Beschriftung von ihrer Vorgabelage wegrücken (in jeder Richtung 1 m). */
const LABEL_LIMIT = 100_000;
const isOffset = (v: unknown): v is Pt => Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && Math.abs(n as number) <= LABEL_LIMIT) && (v[0] !== 0 || v[1] !== 0);

/** Verschiebungen einer Darstellung; ungültige Schlüssel und Werte werden übergangen. */
export function readLabels(entity: Y.Map<unknown>): Record<string, Pt> | undefined {
  const result: Record<string, Pt> = {};
  for (const [field, value] of entity) {
    if (!field.startsWith(LABEL_FIELD)) continue;
    const key = field.slice(LABEL_FIELD.length);
    if (LABEL_KEY.test(key) && isOffset(value)) result[key] = [value[0], value[1]];
  }
  return Object.keys(result).length ? result : undefined;
}

export const emptyPage = (): PageModel => ({ placements: new Map(), junctions: new Map(), connections: new Map(), texts: new Map(), rails: new Map(), panels: new Map(), cutouts: new Map(), invalid: [] });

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
    const labels = readLabels(raw);
    model.placements.set(id, {
      id, pos: plain.pos as Pt, rot: plain.rot as Rot, mirror: plain.mirror as boolean, symbol: plain.symbol as string,
      deviceId: (plain.deviceId as Id | undefined) ?? null, locationId: (plain.locationId as Id | undefined) ?? null,
      potentialId: (plain.potentialId as Id | undefined) ?? null, terminalId: (plain.terminalId as Id | undefined) ?? null, ref: mv('ref'),
      pinNames: Object.fromEntries(pins.map((k) => [k.slice(4), resolveMv(flatEntries(raw, k))])),
      ...(labels ? { labels } : {}),
      ...(readPurposeSide(plain.purposeAt) ? { purposeAt: readPurposeSide(plain.purposeAt)! } : {}),
      ...(plain.blockPurposeAt === 'top' ? { blockPurposeAt: 'top' as const } : {}),
    });
  }
  for (const { id, plain } of live('junctions')) {
    const pos = plain.pos as Pt, railId = plain.railId as Id | null | undefined, y = railId ? railY.get(railId) : undefined;
    model.junctions.set(id, { id, pos: y === undefined ? pos : [pos[0], y], ...(railId ? { railId } : {}) });
  }
  for (const { id, plain, mv } of live('connections'))
    model.connections.set(id, { id, a: plain.a as Endpoint, b: plain.b as Endpoint, via: plain.via as Pt[], color: plain.color as string, crossSection: plain.crossSection as string, number: mv('number'), splitFrom: (plain.splitFrom as Id | undefined) ?? null, potentialId: (plain.potentialId as Id | undefined) ?? null, coreId: (plain.coreId as Id | undefined) ?? null, lineColor: readColor(plain.lineColor), colorId: (plain.colorId as Id | undefined) ?? null, join: TAP_STYLES.find((s) => s === plain.join) ?? null, origin: isId(plain.origin) ? plain.origin : null, routed: plain.routed === 'auto' ? 'auto' : null });
  for (const { id, plain } of live('texts')) model.texts.set(id, { id, pos: plain.pos as Pt, text: plain.text as string, size: plain.size as number });
  for (const { id, plain } of live('panels')) model.panels.set(id, { id, pos: plain.pos as Pt, w: plain.w as number, h: plain.h as number, kind: plain.kind as PanelKind });
  for (const { id, plain } of live('cutouts')) model.cutouts.set(id, { id, pos: plain.pos as Pt, w: plain.w as number, h: plain.h as number, shape: plain.shape as CutoutShape });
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

/** Anlagereihenfolge: Kennungen steigen mit der Zeit (UUIDv7). Geteilte Leitungen zählen wie ihr Ursprung. */
export function byAge(a: Connection, b: Connection): number {
  const [x, y] = [a.origin ?? a.id, b.origin ?? b.id];
  return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Leitungsenden, die durchgeschlauft gezeichnet werden. Hängen mehrere Verbindungen am selben Anschluss, läuft die
 * älteste, die nicht auf «durchgeschlauft» steht (sonst die älteste), normal; jede weitere ohne «Punkt» schräg.
 */
export function pinLoops(model: PageModel, symbols: Map<string, SymbolDef>): Map<Id, ('a' | 'b')[]> {
  const pins = new Map<string, { c: Connection; end: 'a' | 'b' }[]>();
  for (const c of [...model.connections.values()].sort(byAge)) {
    if (!resolveEndpoint(model, symbols, c.a) || !resolveEndpoint(model, symbols, c.b)) continue;
    for (const end of ['a', 'b'] as const) {
      const e = c[end];
      if (!('placement' in e)) continue;
      const key = endpointKey(e);
      const list = pins.get(key);
      if (list) list.push({ c, end }); else pins.set(key, [{ c, end }]);
    }
  }
  const result = new Map<Id, ('a' | 'b')[]>();
  for (const list of pins.values()) {
    const lead = list.find((x) => x.c.join !== 'loop') ?? list[0]!;
    for (const x of list) if (x !== lead && x.c.join !== 'dot') result.set(x.c.id, [...(result.get(x.c.id) ?? []), x.end].sort());
  }
  return result;
}

/** So viele Leiter nimmt ein Geräteanschluss bzw. eine Klemmenseite auf. Schienen und Verbindungspunkte sind unbegrenzt. */
export const MAX_WIRES = 2;

/** Schlüssel des Anschlusses: Darstellungen derselben Klemme teilen sich ihre Seiten. */
export const pinSlot = (model: PageModel, placementId: Id, pin: string) => `${model.placements.get(placementId)?.terminalId ?? placementId}:${pin}`;

/** Leiter an einem Anschluss auf dieser Seite; Leitungen, denen ein Ende fehlt, zählen nicht. */
export function pinWires(model: PageModel, placementId: Id, pin: string): number {
  const slot = pinSlot(model, placementId, pin);
  const exists = (e: Endpoint) => ('junction' in e ? model.junctions.has(e.junction) : model.placements.has(e.placement));
  let count = 0;
  for (const c of model.connections.values()) {
    if (!exists(c.a) || !exists(c.b)) continue;
    for (const e of [c.a, c.b]) if ('placement' in e && e.pin === pin && pinSlot(model, e.placement, e.pin) === slot) count++;
  }
  return count;
}

/** Ob das Ziel eine weitere Leitung aufnimmt. Ein Leitungsende am Anschluss zuvor mit `asPinTarget` auflösen. */
export const canConnect = (model: PageModel, target: WireTarget): boolean => target.type !== 'pin' || pinWires(model, target.placement, target.pin) < MAX_WIRES;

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
 * `paths` sind die Wege, nach denen gezählt wird, sonst die logischen; schräge Stücke zählen nicht.
 */
export function branchPoints(model: PageModel, symbols: Map<string, SymbolDef>, paths?: Map<Id, Pt[]>): Pt[] {
  const result: Pt[] = [];
  for (const net of computeNets(model, symbols)) {
    if (net.connections.length < 2) continue;
    // Segmente nach ihrer Geraden gruppiert: [Achse][Koordinate] -> Intervalle.
    type Lines = Map<number, [number, number][]>;
    const lines: [Lines, Lines] = [new Map<number, [number, number][]>(), new Map<number, [number, number][]>()];
    const vertices = new Map<string, Pt>();
    for (const id of net.connections) {
      const path = paths?.get(id) ?? connectionRoute(model, symbols, model.connections.get(id)!)!;
      for (const p of path) vertices.set(p.join(), p);
      for (let i = 0; i + 1 < path.length; i++) {
        const [a, b] = [path[i]!, path[i + 1]!];
        if (a[0] !== b[0] && a[1] !== b[1]) continue;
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

/** Zeichenfläche je Format. A4 wird auf A3-grosser Fläche gezeichnet (Spec 01.12.2026) und im PDF verkleinert. */
export const SHEETS: Record<PageFormat, { width: number; height: number }> = {
  A3L: { width: 42000, height: 29700 }, A4P: { width: 29700, height: 42000 }, A4L: { width: 42000, height: 29700 },
};
/** Echtes Papier je Format. */
export const PAPER: Record<PageFormat, { width: number; height: number }> = {
  A3L: { width: 42000, height: 29700 }, A4P: { width: 21000, height: 29700 }, A4L: { width: 29700, height: 21000 },
};
/**
 * Druckmassstab: das kleinere Verhältnis von Papier zu Zeichenfläche (A3 quer = 1, A4 ≈ 0,707), damit der Inhalt nie über das Papier ragt.
 * `scale`: Massstabsnenner der Seite (`PageScale`); die Zeichenfläche ist dann `scale`-mal grösser (`sheetSize`) und wird entsprechend verkleinert.
 */
export const printScale = (format: PageFormat, scale: PageScale = 1): number => Math.min(PAPER[format].width / SHEETS[format].width, PAPER[format].height / SHEETS[format].height) / scale;
/**
 * Gesamtmassstab auf dem Papier, etwa «1:5»: Seitenmassstab geteilt durch den Druckmassstab des Formats, auf eine Dezimale gerundet,
 * mit Dezimalkomma und ohne «,0». A3 quer, Nenner 5 → «1:5»; A4 quer oder hoch, Nenner 5 → 5 / 0,707 → «1:7,1».
 */
export const scaleText = (format: PageFormat, scale: PageScale): string => `1:${String(Math.round((10 * scale) / printScale(format)) / 10).replace('.', ',')}`;
export const FRAME = { left: 2000, top: 1000, right: 1000, bottom: 1000, pathHeader: 500, titleBlock: 2000 };
export const MAX_PATHS = 10;

/** Schrank übersteuert Projekt, sonst 10. */
export function pathCount(indexDoc: Y.Doc, location: Location | undefined, format: PageFormat): number {
  const project: unknown = indexDoc.getMap('settings').get(`paths${format}`);
  const value = location?.paths[format] ?? (typeof project === 'number' ? project : MAX_PATHS);
  return Number.isInteger(value) && value >= 1 && value <= MAX_PATHS ? value : MAX_PATHS;
}

/** Vorgabe der Zeilen A.. je Format. */
export const DEFAULT_ROWS: Record<PageFormat, number> = { A3L: 6, A4P: 6, A4L: 6 };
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

/** Mitte (ungerundet) der Zeile bei `y`; ausserhalb gilt die nächste. `rows` muss grösser als 0 sein. */
export function rowMiddle(format: PageFormat, rows: number, y: number): number {
  const edges = rowEdges(format, rows);
  const below = edges.findIndex((edge) => y < edge);
  const i = below < 0 ? rows - 1 : Math.min(rows - 1, Math.max(0, below - 1));
  return (edges[i]! + edges[i + 1]!) / 2;
}

/**
 * Waagrechte Lage, die «Spalte mittig» in die Spaltenmitte legt, gemessen wie die Lagen der Darstellungen: tragen
 * Symbole ein `pathX`, gilt das linkeste davon (nach Drehung und Spiegelung), Klemmenkästchen nur, wenn sonst keines
 * eines trägt; sonst der linkeste unter allen
 * Anschlüssen, die nach Drehung und Spiegelung nach oben oder unten zeigen, sonst der linkeste Anschluss; ohne
 * Anschluss 0 (Einfügepunkt).
 */
export function columnOffset(placements: Iterable<Pick<Placement, 'pos' | 'rot' | 'mirror' | 'symbol'>>, symbols: ReadonlyMap<string, Pick<SymbolDef, 'pins' | 'pathX'>>): number {
  let path = Infinity, box = Infinity, vertical = Infinity, any = Infinity;
  for (const p of placements) {
    const symbol = symbols.get(p.symbol);
    if (symbol?.pathX !== undefined) {
      const x = p.pos[0] + transform([symbol.pathX, 0], p.rot, p.mirror)[0];
      if (isBlockBox(p.symbol)) box = Math.min(box, x); else path = Math.min(path, x);
    }
    for (const pin of symbol?.pins ?? []) {
      const x = p.pos[0] + transform([pin.x, pin.y], p.rot, p.mirror)[0];
      const dir = transformDir(pin.dir, p.rot, p.mirror);
      any = Math.min(any, x);
      if (dir === 'up' || dir === 'down') vertical = Math.min(vertical, x);
    }
  }
  return [path, box, vertical, any].find(Number.isFinite) ?? 0;
}

/**
 * Rastet einen Einfügepunkt je eingeschalteter Richtung auf die Mitte der Spalte bzw. Zeile (aufs Raster gerundet),
 * sonst wie gewohnt aufs Raster. Ausserhalb gilt das nächste Feld; ohne Zeilen bleibt es in der Höhe beim Raster.
 * In der Spalte unter `point` liegt nicht der Einfügepunkt selbst, sondern die Stelle `offset` rechts davon
 * (`columnOffset`); die Zeile gilt für den Einfügepunkt.
 */
export function snapToField(point: Pt, format: PageFormat, paths: number, rows: number, mode: { row: boolean; column: boolean }, offset = 0): Pt {
  const [x, y] = snapPoint(point);
  let column = x;
  if (mode.column) {
    const edges = pathEdges(format, paths), i = pathAt(point[0], format, paths) - 1;
    column = snap(snap((edges[i]! + edges[i + 1]!) / 2) - offset);
  }
  return [column, mode.row && rows > 0 ? snap(rowMiddle(format, rows, point[1])) : y];
}

export const drawingArea = (format: PageFormat) => ({
  x: Math.ceil(FRAME.left / GRID) * GRID, y: Math.ceil((FRAME.top + FRAME.pathHeader) / GRID) * GRID,
  right: SHEETS[format].width - FRAME.right, bottom: SHEETS[format].height - FRAME.bottom - FRAME.titleBlock,
});
