import type * as Y from 'yjs';
import { combine, run, undoCommand, type AppliedCommand, type CommandContext, type Recorder } from './commands';
import { nearestOnPolyline, route, shiftSegment, simplify, snap, eq, type Pt } from './geometry';
import type { PurposeSide } from './entities';
import type { Id } from './ids';
import { readIndex } from './index-doc';
import { autoPotential, endPotentials, endRole, poleRole } from './multipole';
import { canConnect, connectionRoute, endpointKey, LABEL_FIELD, LABEL_KEY, LABEL_STEP, MAX_WIRES, pinSlot, pinWires, readPage, resolveEndpoint, type Connection, type Endpoint, type PageModel } from './page';
import { shiftedRails } from './rails';
import { checked } from './panels';
import { findRoute, routedVia, withPaths, type RouteEnd, type Routing } from './routing';
import { isBlockBox, keyFunction, type SymbolDef } from './symbols';
import type { Terminal } from './terminals';

export type WireTarget =
  | { type: 'pin'; placement: Id; pin: string }
  | { type: 'junction'; id: Id }
  | { type: 'wire'; connection: Id; point: Pt }
  | { type: 'free'; point: Pt }
  /** Abgriff an einer Schiene; `x` wird aufs Raster gesetzt. */
  | { type: 'rail'; rail: Id; x: number };

function createConnection(r: Recorder, a: Endpoint, b: Endpoint, via: Pt[], from?: Connection, core?: Id | null, potentialId?: Id, routed = false): Id {
  const number = from ? { value: from.number.value, mode: from.number.mode } : { value: '', mode: 'auto' as const };
  return r.create('connections', {
    a, b, via, color: from?.color ?? '', crossSection: from?.crossSection ?? '', splitFrom: from?.id, potentialId: from?.potentialId ?? potentialId, coreId: core ?? undefined,
    lineColor: from?.lineColor ?? undefined, colorId: from?.colorId ?? undefined, join: from?.join ?? undefined, origin: from ? (from.origin ?? from.id) : undefined,
    routed: (from ? from.routed === 'auto' : routed) ? 'auto' : undefined,
  }, { number });
}

/** Projektangaben, mit denen eine neue Leitung N und PE selbst übernimmt. */
export interface WireLink { indexDoc: Y.Doc; terminals: Map<Id, Terminal> }

/** Teilt eine Verbindung am Punkt; die Hälften übernehmen Aderdaten und den bisherigen Verlauf. */
function split(r: Recorder, model: PageModel, symbols: Map<string, SymbolDef>, id: Id, point: Pt): Endpoint | null {
  const c = model.connections.get(id);
  const path = c && connectionRoute(model, symbols, c);
  const hit = path && nearestOnPolyline(path, point);
  if (!c || !path || !hit) return null;
  if (eq(hit.point, path[0]!)) return c.a;
  if (eq(hit.point, path.at(-1)!)) return c.b;
  const junction: Endpoint = { junction: r.create('junctions', { pos: hit.point }) };
  const inner = (pts: Pt[]) => simplify(pts).slice(1, -1);
  // Die Aderbelegung bleibt an einem Stück, damit die Ader nicht doppelt belegt erscheint.
  createConnection(r, c.a, junction, inner([...path.slice(0, hit.segment + 1), hit.point]), c, c.coreId);
  createConnection(r, junction, c.b, inner([hit.point, ...path.slice(hit.segment + 1)]), c);
  r.plain('connections', id, 'deletedAt', r.ctx.now());
  return junction;
}

/** Ein Ziel auf einer Leitung, das auf deren Ende an einem Anschluss fällt, ist dieser Anschluss. */
export function asPinTarget(model: PageModel, symbols: Map<string, SymbolDef>, t: WireTarget): WireTarget {
  if (t.type !== 'wire') return t;
  const c = model.connections.get(t.connection);
  const path = c && connectionRoute(model, symbols, c);
  const hit = path && nearestOnPolyline(path, t.point);
  if (!c || !path || !hit) return t;
  const end = eq(hit.point, path[0]!) ? c.a : eq(hit.point, path.at(-1)!) ? c.b : null;
  return end && 'placement' in end ? { type: 'pin', placement: end.placement, pin: end.pin } : t;
}

/**
 * Die Enden, wegen derer die Grenze von `MAX_WIRES` Leitern eine Leitung abweist. Beide Enden an derselben Klemmenseite
 * (zwei Darstellungen) sind zwei weitere Leiter; dann zählt das Ziel.
 */
export function fullEnds(model: PageModel, symbols: Map<string, SymbolDef>, from: WireTarget, to: WireTarget): ('from' | 'to')[] {
  const [a, b] = [asPinTarget(model, symbols, from), asPinTarget(model, symbols, to)];
  const full = ([['from', a], ['to', b]] as const).flatMap(([end, t]) => (canConnect(model, t) ? [] : [end]));
  if (full.length || a.type !== 'pin' || b.type !== 'pin' || (a.placement === b.placement && a.pin === b.pin)) return full;
  return pinSlot(model, a.placement, a.pin) === pinSlot(model, b.placement, b.pin) && pinWires(model, a.placement, a.pin) + 2 > MAX_WIRES ? ['to'] : [];
}

/**
 * Zieht eine Verbindung. `null`, wenn nichts Sinnvolles entsteht (gleicher Endpunkt, schon vorhanden, Ziel weg) oder
 * ein Anschluss schon `MAX_WIRES` Leiter trägt; dann ändert sich nichts.
 * Mit `link` erhält eine Leitung an N oder PE dieses Potenzial; ein dafür angelegtes Potenzial gehört zum selben Rückgängig-Schritt.
 * `routed`: Die Zwischenpunkte stammen aus der Wegsuche (`routing.ts`); die Leitung erhält den Merker `auto`.
 */
export function connect(
  doc: Y.Doc, ctx: CommandContext, symbols: Map<string, SymbolDef>, from: WireTarget, to: WireTarget, via: Pt[] = [], link?: WireLink, opts: { routed?: boolean } = {},
): { applied: AppliedCommand; end: Endpoint } | null {
  const model = readPage(doc);
  const snapped = (t: WireTarget): WireTarget => (t.type === 'rail' ? { ...t, x: snap(t.x) } : t);
  [from, to] = [snapped(from), snapped(to)];
  const exists = (t: WireTarget) => {
    switch (t.type) {
      case 'pin': return model.placements.has(t.placement);
      case 'junction': return model.junctions.has(t.id);
      case 'wire': return model.connections.has(t.connection);
      case 'rail': { const rail = model.rails.get(t.rail); return !!rail && t.x >= rail.x1 && t.x <= rail.x2; }
      case 'free': return true;
    }
  };
  if (!exists(from) || !exists(to)) return null;
  const tapAt = (page: PageModel, t: { rail: Id; x: number }) => [...page.junctions.values()].find((j) => j.railId === t.rail && j.pos[0] === t.x);
  const known = (t: WireTarget): Endpoint | null => {
    if (t.type === 'pin') return { placement: t.placement, pin: t.pin };
    const id = t.type === 'junction' ? t.id : t.type === 'rail' ? tapAt(model, t)?.id : undefined;
    return id ? { junction: id } : null;
  };
  const [ka, kb] = [known(from), known(to)];
  if (ka && kb) {
    const keys = [endpointKey(ka), endpointKey(kb)].sort().join();
    if (endpointKey(ka) === endpointKey(kb) || [...model.connections.values()].some((c) => [endpointKey(c.a), endpointKey(c.b)].sort().join() === keys)) return null;
  }
  const [a, b] = [asPinTarget(model, symbols, from), asPinTarget(model, symbols, to)];
  if (fullEnds(model, symbols, a, b).length) return null;
  if (a.type === 'pin' && b.type === 'pin' && a.placement === b.placement && a.pin === b.pin) return null;
  if (from.type === 'wire' && to.type === 'wire' && from.connection === to.connection) return null;
  if (from.type === 'free' && to.type === 'free' && eq(from.point, to.point)) return null;
  if (from.type === 'rail' && to.type === 'rail' && from.rail === to.rail && from.x === to.x) return null;
  let potential: { id: Id; applied: AppliedCommand } | null = null;
  if (link) {
    const index = readIndex(link.indexDoc);
    const roles = [from, to].map((t) => endRole(model, symbols, index, link.terminals, t));
    const n = roles.includes('n'), pe = roles.includes('pe');
    if (n !== pe) {
      const ends = [from, to].map((t) => endPotentials(model, symbols, t));
      const present = new Set(ends.flatMap((e) => [...e.potentials]));
      if (present.size === 0) {
        // Erst die Seite prüfen: Das Potenzial liegt im Strukturdokument und darf nicht allein stehen bleiben.
        ctx.guard?.(doc, 'connections', null);
        potential = autoPotential(link.indexDoc, ctx, roles);
      } else if (present.size === 1 && !ends.some((e) => e.inherited)) {
        // Nur über einen Anschluss erreichbar: Das Netz gibt es der neuen Leitung nicht, also passendes N/PE speichern.
        const id = [...present][0]!;
        const name = index.potentials.get(id)?.name.value;
        if (name !== undefined && poleRole(name) === (n ? 'n' : 'pe')) potential = { id, applied: { label: 'Verbinden', changes: [] } };
      }
      // Sonst gilt, was das Netz mitbringt, oder der Widerspruch bleibt sichtbar; selbsttätig wird nichts gesetzt.
    }
  }
  const created = potential?.applied.changes.length ? potential.applied : null;
  let end: Endpoint | null = null as Endpoint | null;
  let applied: AppliedCommand;
  try {
    applied = run(doc, ctx, 'Verbinden', (r) => {
      const resolve = (t: WireTarget): Endpoint | null => {
        if (t.type === 'free') return { junction: r.create('junctions', { pos: t.point }) };
        if (t.type === 'wire') return split(r, readPage(doc), symbols, t.connection, t.point);
        if (t.type === 'rail') return known(t) ?? { junction: r.create('junctions', { pos: [t.x, model.rails.get(t.rail)!.y], railId: t.rail }) };
        return known(t);
      };
      const a = resolve(from), b = resolve(to);
      if (a && b && endpointKey(a) !== endpointKey(b)) { createConnection(r, a, b, via, undefined, undefined, potential?.id, !!opts.routed); end = b; }
    });
  } catch (error) {
    // Kein Potenzial ohne Leitung stehen lassen.
    if (created) undoCommand(ctx, created);
    throw error;
  }
  if (!end) {
    if (created) undoCommand(ctx, created);
    return null;
  }
  return { applied: created ? combine('Verbinden', created, applied) : applied, end };
}

export type Selection = Iterable<Id>;

const eqPath = (p: Pt[], q: Pt[]) => p.length === q.length && p.every((x, i) => eq(x, q[i]!));

/**
 * Löscht Elemente weich, samt allen daran hängenden Verbindungen und danach ungenutzten Verbindungspunkten.
 * Bei Schienen bleiben Leitungen und Abgriffe stehen.
 */
export function removeElements(doc: Y.Doc, ctx: CommandContext, ids: Selection): AppliedCommand {
  const model = readPage(doc);
  const gone = new Set(ids);
  return run(doc, ctx, 'Löschen', (r) => {
    const now = ctx.now();
    const used = new Set<Id>();
    const touched = new Set<Id>();
    for (const c of model.connections.values()) {
      const ends = [c.a, c.b].map((e) => ('junction' in e ? e.junction : e.placement));
      if (gone.has(c.id) || ends.some((e) => gone.has(e))) {
        r.plain('connections', c.id, 'deletedAt', now);
        for (const e of ends) touched.add(e);
      } else for (const e of ends) used.add(e);
    }
    for (const id of model.rails.keys()) if (gone.has(id)) r.plain('rails', id, 'deletedAt', now);
    for (const kind of ['panels', 'cutouts'] as const) for (const id of model[kind].keys()) if (gone.has(id)) r.plain(kind, id, 'deletedAt', now);
    for (const kind of ['placements', 'texts', 'junctions'] as const)
      for (const id of model[kind].keys()) if (gone.has(id) || (kind === 'junctions' && touched.has(id) && !used.has(id))) r.plain(kind, id, 'deletedAt', now);
  });
}

/**
 * Verschiebt Elemente, Schienen nur senkrecht; Zwischenpunkte wandern mit, wenn beide Enden einer Verbindung mitwandern.
 * Mit `routing` werden selbsttätig geführte Leitungen, deren Enden sich sonst verschieben, im selben Schritt neu gesucht.
 */
export function moveElements(doc: Y.Doc, ctx: CommandContext, ids: Selection, delta: Pt, routing?: Routing): AppliedCommand {
  const model = readPage(doc);
  const moving = new Set(ids);
  const shift = ([x, y]: Pt): Pt => [x + delta[0], y + delta[1]];
  const rails = shiftedRails(model, moving, delta[1]);
  // Gehäuse und Ausschnitte bleiben im Raster: geprüft, bevor etwas geschrieben wird.
  const areas = (['panels', 'cutouts'] as const).flatMap((kind) => [...model[kind].values()].filter((a) => moving.has(a.id)).map((a) => ({ kind, id: a.id, pos: checked(kind, { ...a, pos: shift(a.pos) }).pos })));
  return rerouted(doc, ctx, model, routing, run(doc, ctx, 'Verschieben', (r) => {
    if (delta[0] === 0 && delta[1] === 0) return;
    for (const rail of rails) r.plain('rails', rail.id, 'y', rail.y);
    for (const kind of ['placements', 'texts'] as const)
      for (const e of model[kind].values()) if (moving.has(e.id)) r.plain(kind, e.id, 'pos', shift(e.pos));
    for (const a of areas) r.plain(a.kind, a.id, 'pos', a.pos);
    for (const j of model.junctions.values()) {
      if (!moving.has(j.id)) continue;
      // Die Höhe eines Abgriffs gehört der Schiene. Nur senkrecht wird nichts geschrieben, damit gleichzeitiges waagrechtes Verschieben bleibt.
      if (!j.railId || !model.rails.has(j.railId)) r.plain('junctions', j.id, 'pos', shift(j.pos));
      else if (delta[0] !== 0) r.plain('junctions', j.id, 'pos', [j.pos[0] + delta[0], j.pos[1]]);
    }
    for (const c of model.connections.values())
      if (c.via.length && [c.a, c.b].every((e) => moving.has('junction' in e ? e.junction : e.placement))) r.plain('connections', c.id, 'via', c.via.map(shift));
  }));
}

/** Enden einer Verbindung als Ziele der Wegsuche; `null`, wenn eines fehlt. */
function routeEnds(model: PageModel, symbols: Map<string, SymbolDef>, c: Connection): [RouteEnd, RouteEnd] | null {
  const a = resolveEndpoint(model, symbols, c.a), b = resolveEndpoint(model, symbols, c.b);
  return a && b ? [{ at: a.pos, dir: a.dir }, { at: b.pos, dir: b.dir }] : null;
}

/**
 * Sucht die Wege der Leitungen `ids` neu, eine nach der anderen; die gefundenen sind für die nächsten Hindernis.
 * Liefert je Leitung die zu speichernden Zwischenpunkte (`routedVia`), `null` ohne Weg.
 */
function searchRoutes(model: PageModel, routing: Routing, ids: Id[]): Map<Id, Pt[] | null> {
  let field = routing.field(model, new Set(ids));
  const out = new Map<Id, Pt[] | null>();
  for (const id of ids) {
    const c = model.connections.get(id);
    const ends = c && routeEnds(model, routing.symbols, c);
    if (!c || !ends) continue;
    const path = findRoute(field, ...ends);
    out.set(id, path ? routedVia(...ends, [], path) : null);
    field = withPaths(field, [path ?? connectionRoute(model, routing.symbols, { ...c, via: [] })!]);
  }
  return out;
}

/**
 * Nach einer Änderung von Lage oder Drehung: Selbsttätig geführte Leitungen, deren Enden sich anders als ihre
 * Zwischenpunkte bewegt haben, werden neu gesucht; ohne Weg gilt die einfache Führung. Ein Rückgängig-Schritt.
 */
function rerouted(doc: Y.Doc, ctx: CommandContext, before: PageModel, routing: Routing | undefined, applied: AppliedCommand): AppliedCommand {
  if (!routing || !applied.changes.length) return applied;
  const after = readPage(doc);
  const same = (p: Pt[], q: Pt[]) => p.length === q.length && p.every((x, i) => eq(x, q[i]!));
  const stale: Id[] = [];
  for (const c of after.connections.values()) {
    const old = before.connections.get(c.id);
    if (c.routed !== 'auto' || !old) continue;
    const [was, now] = [routeEnds(before, routing.symbols, old), routeEnds(after, routing.symbols, c)];
    if (!was || !now) continue;
    const delta = (i: 0 | 1): Pt => [now[i].at[0] - was[i].at[0], now[i].at[1] - was[i].at[1]];
    const [da, db] = [delta(0), delta(1)];
    const unmoved = eq(da, [0, 0]) && eq(db, [0, 0]) && now[0].dir === was[0].dir && now[1].dir === was[1].dir;
    // Beide Enden und die Zwischenpunkte gleich verschoben: Der Weg wandert als Ganzes mit.
    const carried = eq(da, db) && now[0].dir === was[0].dir && now[1].dir === was[1].dir && same(c.via, old.via.map(([x, y]) => [x + da[0], y + da[1]]));
    if (!unmoved && !carried) stale.push(c.id);
  }
  if (!stale.length) return applied;
  const paths = searchRoutes(after, routing, stale);
  const again = run(doc, ctx, applied.label, (r) => {
    for (const [id, via] of paths) r.plain('connections', id, 'via', via ?? []);
  });
  return combine(applied.label, applied, again);
}

/** So viele Zwischenpunkte fasst eine Verbindung (Schema `via`). */
const MAX_VIA = 200;

export interface SegmentMove {
  /** Neue Zwischenpunkte je Verbindung. */
  via: Map<Id, Pt[]>;
  /** Neue Lage der mitgewanderten Schienenabgriffe. */
  junctions: Map<Id, Pt>;
}

/** Der Abgriff an einem Leitungsende samt seiner Schiene; ohne lebende Schiene `null`. */
function tapEnd(model: PageModel, e: Endpoint) {
  const junction = 'junction' in e ? model.junctions.get(e.junction) : undefined;
  const rail = junction?.railId ? model.rails.get(junction.railId) : undefined;
  return junction && rail ? { junction, rail } : null;
}

/**
 * Was sich ändert, wenn das Teilstück `segment` (gezählt im Weg von `connectionRoute`) quer um `offset` aufs Raster
 * verschoben wird. Endet es waagrecht verschoben an einem Schienenabgriff, wandert der Abgriff mit, höchstens bis zum
 * Schienenende; die übrigen Leitungen dort folgen. `null`, wenn sich nichts ändert oder mehr Zwischenpunkte entstünden,
 * als eine Verbindung fasst.
 */
export function segmentMove(model: PageModel, symbols: Map<string, SymbolDef>, connectionId: Id, segment: number, offset: number): SegmentMove | null {
  const c = model.connections.get(connectionId);
  const a = c && resolveEndpoint(model, symbols, c.a), b = c && resolveEndpoint(model, symbols, c.b);
  if (!c || !a || !b) return null;
  const path = route(a.pos, a.dir, b.pos, b.dir, c.via);
  let by = snap(offset);
  if (by === 0 || !Number.isInteger(segment) || segment < 0 || segment + 1 >= path.length) return null;
  const upright = path[segment]![0] === path[segment + 1]![0];
  const taps = [segment === 0 ? c.a : null, segment + 2 === path.length ? c.b : null].map((e) => (e && upright ? tapEnd(model, e) : null));
  // Ein Abgriff ausserhalb seiner Schiene lässt sich nur auf sie zu bewegen.
  for (const t of taps) if (t) by = Math.max(Math.min(0, t.rail.x1 - t.junction.pos[0]), Math.min(Math.max(0, t.rail.x2 - t.junction.pos[0]), by));
  if (by === 0) return null;
  const junctions = new Map<Id, Pt>(taps.flatMap((t) => (t ? [[t.junction.id, [t.junction.pos[0] + by, t.junction.pos[1]] as Pt]] : [])));
  const next = shiftSegment(path, segment, by, [!!taps[0], !!taps[1]]);
  const [from, to] = [next[0]!, next.at(-1)!];
  let via = next.slice(1, -1);
  // Ohne Zwischenpunkt führt die Automatik gleich gerichtete Anschlüsse aussen herum: Ein Punkt hält die Gerade.
  if (!via.length && route(from, a.dir, to, b.dir).length > 2)
    via = [from[0] === to[0] ? [from[0], snap((from[1] + to[1]) / 2)] : [snap((from[0] + to[0]) / 2), from[1]]];
  if (via.length > MAX_VIA) return null;
  const result: SegmentMove = { via: new Map([[c.id, via]]), junctions };
  if (junctions.size) followTaps(model, symbols, result, c.id, by);
  return result;
}

/**
 * Führt die übrigen Leitungen an mitgewanderten Abgriffen nach: Ein senkrechtes Teilstück am Abgriff wandert mit, damit
 * die Leitung weiter von dort senkrecht abgeht. Sonst genügt die neue Lage des Abgriffs.
 */
function followTaps(model: PageModel, symbols: Map<string, SymbolDef>, result: SegmentMove, dragged: Id, by: number): void {
  const carried = (e: Endpoint) => 'junction' in e && result.junctions.has(e.junction);
  const upright = (p: Pt[], i: number) => p[i]![0] === p[i + 1]![0];
  const moved: PageModel = { ...model, junctions: new Map(model.junctions) };
  for (const [id, pos] of result.junctions) moved.junctions.set(id, { ...moved.junctions.get(id)!, pos });
  for (const c of model.connections.values()) {
    const [atA, atB] = [carried(c.a), carried(c.b)];
    if (c.id === dragged || (!atA && !atB)) continue;
    let path = connectionRoute(model, symbols, c);
    if (!path || path.length < 2) continue;
    const straight = path.length === 2;
    let changed = false;
    if (atA && upright(path, 0)) { path = shiftSegment(path, 0, by, [true, atB && straight]); changed = true; }
    if (atB && !(changed && straight) && upright(path, path.length - 2)) { path = shiftSegment(path, path.length - 2, by, [false, true]); changed = true; }
    if (!changed) continue;
    const via = path.slice(1, -1);
    // Führt die Automatik ohnehin so, bleibt die Leitung selbsttätig geführt.
    if (!c.via.length && JSON.stringify(connectionRoute(moved, symbols, c)) === JSON.stringify(path)) continue;
    if (via.length <= MAX_VIA) result.via.set(c.id, via);
  }
}

/** Die Seite mit verschobenem Teilstück, als Vorschau. */
export function applySegmentMove(model: PageModel, move: SegmentMove): PageModel {
  const junctions = new Map(model.junctions), connections = new Map(model.connections);
  for (const [id, pos] of move.junctions) junctions.set(id, { ...junctions.get(id)!, pos });
  for (const [id, via] of move.via) connections.set(id, { ...connections.get(id)!, via });
  return { ...model, junctions, connections };
}

/** Zieht ein Teilstück einer Leitung quer zu seiner Richtung; die Enden bleiben angeschlossen, Schienenabgriffe wandern mit. */
export function moveSegment(doc: Y.Doc, ctx: CommandContext, symbols: Map<string, SymbolDef>, connectionId: Id, segment: number, offset: number): AppliedCommand {
  const move = segmentMove(readPage(doc), symbols, connectionId, segment, offset);
  return run(doc, ctx, 'Leitung verschieben', (r) => {
    if (!move) return;
    for (const [id, pos] of move.junctions) r.plain('junctions', id, 'pos', pos);
    for (const [id, via] of move.via) {
      r.plain('connections', id, 'via', via);
      // Von Hand geführt: Beim Verschieben von Symbolen bleibt der Weg.
      if (readPage(doc).connections.get(id)?.routed) r.plain('connections', id, 'routed', null);
    }
  });
}

/**
 * Verwirft die Zwischenpunkte; die Leitungen werden wieder selbsttätig geführt. Mit `routing` wird jeder Weg neu
 * gesucht und die Leitung erhält den Merker `auto`; ohne Weg, und ohne `routing`, gilt die einfache Führung.
 */
export function resetRoute(doc: Y.Doc, ctx: CommandContext, connectionIds: Id[], routing?: Routing): AppliedCommand {
  const model = readPage(doc);
  const ids = connectionIds.filter((id) => model.connections.has(id));
  const paths = routing ? searchRoutes(model, routing, ids) : new Map<Id, Pt[] | null>();
  return run(doc, ctx, 'Verlauf zurücksetzen', (r) => {
    for (const id of ids) {
      const c = model.connections.get(id)!;
      const found = paths.get(id);
      const via = found ?? [];
      if (!eqPath(c.via, via)) r.plain('connections', id, 'via', via);
      const routed = found ? 'auto' : null;
      if ((c.routed ?? null) !== routed) r.plain('connections', id, 'routed', routed);
    }
  });
}

/**
 * Verschiebt eine Beschriftung einer Darstellung um `offset` (Blattrichtung, auf 0,5 mm gerundet) gegenüber ihrer
 * Vorgabelage; `null` stellt die Vorgabe wieder her. Jeder Text hat sein eigenes Feld, gleichzeitiges Verschieben
 * verschiedener Texte verliert nichts.
 */
export function moveLabel(doc: Y.Doc, ctx: CommandContext, placementId: Id, key: string, offset: Pt | null): AppliedCommand {
  if (!LABEL_KEY.test(key)) throw new Error(`Keine verschiebbare Beschriftung: ${key}`);
  const step = (n: number) => Math.round(n / LABEL_STEP) * LABEL_STEP + 0;
  const value: Pt | null = offset ? [step(offset[0]), step(offset[1])] : null;
  return run(doc, ctx, 'Beschriftung verschieben', (r) => {
    if (!readPage(doc).placements.has(placementId)) return;
    r.plain('placements', placementId, `${LABEL_FIELD}${key}`, value && (value[0] !== 0 || value[1] !== 0) ? value : null);
  });
}

/**
 * Setzt den Verwendungszweck von Klemmen über (`top`) oder unter (`bottom`) die Klemme, `null` wieder an die Vorgabe
 * (lose Klemme: rechts daneben; Kästchen eines Blocks: oben).
 * Eine Verschiebung von Hand bezog sich auf die alte Lage und entfällt. Andere Darstellungen bleiben; ein Undo-Schritt.
 */
export function setPurposeSide(doc: Y.Doc, ctx: CommandContext, placementIds: Id[], side: PurposeSide | null): AppliedCommand {
  const model = readPage(doc);
  return run(doc, ctx, 'Lage des Verwendungszwecks', (r) => {
    for (const id of placementIds) {
      const p = model.placements.get(id);
      if (!p?.terminalId || keyFunction(p.symbol) !== 'terminal' || (p.purposeAt ?? null) === side) continue;
      r.plain('placements', id, 'purposeAt', side);
      if (p.labels?.purpose) r.plain('placements', id, `${LABEL_FIELD}purpose`, null);
    }
  });
}

/**
 * Setzt den Verwendungszweck eines Klemmenblocks über (`top`) oder unter (`null`) den Block; die Angabe steht an jedem
 * Kästchen. Eine Verschiebung des Textes von Hand entfällt. Ein Undo-Schritt.
 */
export function setBlockPurposeSide(doc: Y.Doc, ctx: CommandContext, boxIds: Id[], side: 'top' | null): AppliedCommand {
  const model = readPage(doc);
  return run(doc, ctx, 'Lage des Verwendungszwecks', (r) => {
    for (const id of boxIds) {
      const p = model.placements.get(id);
      if (!p || !isBlockBox(p.symbol) || (p.blockPurposeAt ?? null) === side) continue;
      r.plain('placements', id, 'blockPurposeAt', side);
      if (p.labels?.purpose) r.plain('placements', id, `${LABEL_FIELD}purpose`, null);
    }
  });
}

/** Stellt alle Beschriftungen der Darstellungen an ihre Vorgabelage zurück; ein Undo-Schritt. */
export function resetLabels(doc: Y.Doc, ctx: CommandContext, placementIds: Id[]): AppliedCommand {
  const model = readPage(doc);
  return run(doc, ctx, 'Beschriftungen zurücksetzen', (r) => {
    for (const id of placementIds) {
      if (!model.placements.has(id)) continue;
      const entity = r.entity('placements', id);
      for (const field of [...entity.keys()]) if (field.startsWith(LABEL_FIELD) && entity.get(field) != null) r.plain('placements', id, field, null);
    }
  });
}

export function orientElements(doc: Y.Doc, ctx: CommandContext, ids: Selection, change: 'rotate' | 'mirror', routing?: Routing): AppliedCommand {
  const model = readPage(doc);
  return rerouted(doc, ctx, model, routing, run(doc, ctx, change === 'rotate' ? 'Drehen' : 'Spiegeln', (r) => {
    for (const id of ids) {
      const p = model.placements.get(id);
      if (!p) continue;
      // Kästchen eines Klemmenblocks wenden nur (intern oben oder unten) und lassen sich nicht spiegeln.
      if (isBlockBox(p.symbol)) { if (change === 'rotate') r.plain('placements', id, 'rot', ((p.rot + 180) % 360)); }
      else if (change === 'rotate') r.plain('placements', id, 'rot', ((p.rot + 90) % 360));
      else {
        r.plain('placements', id, 'mirror', !p.mirror);
        // Spiegeln wirkt an der senkrechten Achse des Blatts, auch bei gedrehten Symbolen.
        r.plain('placements', id, 'rot', ((360 - p.rot) % 360));
      }
    }
  }));
}

export function createText(doc: Y.Doc, ctx: CommandContext, pos: Pt, text: string): { id: Id; applied: AppliedCommand } {
  let id = '';
  const applied = run(doc, ctx, 'Text einfügen', (r) => { id = r.create('texts', { pos, text, size: 350 }); });
  return { id, applied };
}
