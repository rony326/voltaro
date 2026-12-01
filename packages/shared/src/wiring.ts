import type * as Y from 'yjs';
import { combine, run, undoCommand, type AppliedCommand, type CommandContext, type Recorder } from './commands';
import { nearestOnPolyline, route, shiftSegment, simplify, snap, eq, type Pt } from './geometry';
import type { Id } from './ids';
import { readIndex } from './index-doc';
import { autoPotential, endPotentials, endRole, poleRole } from './multipole';
import { canConnect, connectionRoute, endpointKey, LABEL_FIELD, LABEL_KEY, LABEL_STEP, MAX_WIRES, pinSlot, pinWires, readPage, resolveEndpoint, type Connection, type Endpoint, type PageModel } from './page';
import { shiftedRails } from './rails';
import type { SymbolDef } from './symbols';
import type { Terminal } from './terminals';

export type WireTarget =
  | { type: 'pin'; placement: Id; pin: string }
  | { type: 'junction'; id: Id }
  | { type: 'wire'; connection: Id; point: Pt }
  | { type: 'free'; point: Pt }
  /** Abgriff an einer Schiene; `x` wird aufs Raster gesetzt. */
  | { type: 'rail'; rail: Id; x: number };

function createConnection(r: Recorder, a: Endpoint, b: Endpoint, via: Pt[], from?: Connection, core?: Id | null, potentialId?: Id): Id {
  const number = from ? { value: from.number.value, mode: from.number.mode } : { value: '', mode: 'auto' as const };
  return r.create('connections', {
    a, b, via, color: from?.color ?? '', crossSection: from?.crossSection ?? '', splitFrom: from?.id, potentialId: from?.potentialId ?? potentialId, coreId: core ?? undefined,
    lineColor: from?.lineColor ?? undefined, join: from?.join ?? undefined, origin: from ? (from.origin ?? from.id) : undefined,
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
 * Zieht eine Verbindung. `null`, wenn nichts Sinnvolles entsteht (gleicher Endpunkt, schon vorhanden, Ziel weg) oder
 * ein Anschluss schon `MAX_WIRES` Leiter trägt; dann ändert sich nichts.
 * Mit `link` erhält eine Leitung an N oder PE dieses Potenzial; ein dafür angelegtes Potenzial gehört zum selben Rückgängig-Schritt.
 */
export function connect(
  doc: Y.Doc, ctx: CommandContext, symbols: Map<string, SymbolDef>, from: WireTarget, to: WireTarget, via: Pt[] = [], link?: WireLink,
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
  if (!canConnect(model, a) || !canConnect(model, b)) return null;
  // Beide Enden an derselben Klemmenseite (zwei Darstellungen) sind zwei weitere Leiter.
  if (a.type === 'pin' && b.type === 'pin' && pinSlot(model, a.placement, a.pin) === pinSlot(model, b.placement, b.pin)
    && pinWires(model, a.placement, a.pin) + 2 > MAX_WIRES) return null;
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
      if (a && b && endpointKey(a) !== endpointKey(b)) { createConnection(r, a, b, via, undefined, undefined, potential?.id); end = b; }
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
    for (const kind of ['placements', 'texts', 'junctions'] as const)
      for (const id of model[kind].keys()) if (gone.has(id) || (kind === 'junctions' && touched.has(id) && !used.has(id))) r.plain(kind, id, 'deletedAt', now);
  });
}

/** Verschiebt Elemente, Schienen nur senkrecht; Zwischenpunkte wandern mit, wenn beide Enden einer Verbindung mitwandern. */
export function moveElements(doc: Y.Doc, ctx: CommandContext, ids: Selection, delta: Pt): AppliedCommand {
  const model = readPage(doc);
  const moving = new Set(ids);
  const shift = ([x, y]: Pt): Pt => [x + delta[0], y + delta[1]];
  const rails = shiftedRails(model, moving, delta[1]);
  return run(doc, ctx, 'Verschieben', (r) => {
    if (delta[0] === 0 && delta[1] === 0) return;
    for (const rail of rails) r.plain('rails', rail.id, 'y', rail.y);
    for (const kind of ['placements', 'texts'] as const)
      for (const e of model[kind].values()) if (moving.has(e.id)) r.plain(kind, e.id, 'pos', shift(e.pos));
    for (const j of model.junctions.values()) {
      if (!moving.has(j.id)) continue;
      // Die Höhe eines Abgriffs gehört der Schiene. Nur senkrecht wird nichts geschrieben, damit gleichzeitiges waagrechtes Verschieben bleibt.
      if (!j.railId || !model.rails.has(j.railId)) r.plain('junctions', j.id, 'pos', shift(j.pos));
      else if (delta[0] !== 0) r.plain('junctions', j.id, 'pos', [j.pos[0] + delta[0], j.pos[1]]);
    }
    for (const c of model.connections.values())
      if (c.via.length && [c.a, c.b].every((e) => moving.has('junction' in e ? e.junction : e.placement))) r.plain('connections', c.id, 'via', c.via.map(shift));
  });
}

/** So viele Zwischenpunkte fasst eine Verbindung (Schema `via`). */
const MAX_VIA = 200;

/**
 * Zwischenpunkte, nachdem das Teilstück `segment` (gezählt im Weg von `connectionRoute`) quer um `offset` aufs Raster
 * verschoben wurde. `null`, wenn sich nichts ändert oder mehr Punkte entstünden, als eine Verbindung fasst.
 */
export function segmentVia(model: PageModel, symbols: Map<string, SymbolDef>, connectionId: Id, segment: number, offset: number): Pt[] | null {
  const c = model.connections.get(connectionId);
  const a = c && resolveEndpoint(model, symbols, c.a), b = c && resolveEndpoint(model, symbols, c.b);
  if (!c || !a || !b) return null;
  const path = route(a.pos, a.dir, b.pos, b.dir, c.via);
  const by = snap(offset);
  if (by === 0 || !Number.isInteger(segment) || segment < 0 || segment + 1 >= path.length) return null;
  const next = shiftSegment(path, segment, by);
  let via = next.slice(1, -1);
  // Ohne Zwischenpunkt führt die Automatik gleich gerichtete Anschlüsse aussen herum: Ein Punkt hält die Gerade.
  if (!via.length && route(a.pos, a.dir, b.pos, b.dir).length > 2)
    via = [a.pos[0] === b.pos[0] ? [a.pos[0], snap((a.pos[1] + b.pos[1]) / 2)] : [snap((a.pos[0] + b.pos[0]) / 2), a.pos[1]]];
  return via.length > MAX_VIA ? null : via;
}

/** Zieht ein Teilstück einer Leitung quer zu seiner Richtung; die Enden bleiben angeschlossen. */
export function moveSegment(doc: Y.Doc, ctx: CommandContext, symbols: Map<string, SymbolDef>, connectionId: Id, segment: number, offset: number): AppliedCommand {
  const via = segmentVia(readPage(doc), symbols, connectionId, segment, offset);
  return run(doc, ctx, 'Leitung verschieben', (r) => { if (via) r.plain('connections', connectionId, 'via', via); });
}

/** Verwirft die Zwischenpunkte; die Leitungen werden wieder selbsttätig geführt. */
export function resetRoute(doc: Y.Doc, ctx: CommandContext, connectionIds: Id[]): AppliedCommand {
  const model = readPage(doc);
  return run(doc, ctx, 'Verlauf zurücksetzen', (r) => {
    for (const id of connectionIds) if (model.connections.get(id)?.via.length) r.plain('connections', id, 'via', []);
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

export function orientElements(doc: Y.Doc, ctx: CommandContext, ids: Selection, change: 'rotate' | 'mirror'): AppliedCommand {
  const model = readPage(doc);
  return run(doc, ctx, change === 'rotate' ? 'Drehen' : 'Spiegeln', (r) => {
    for (const id of ids) {
      const p = model.placements.get(id);
      if (!p) continue;
      if (change === 'rotate') r.plain('placements', id, 'rot', ((p.rot + 90) % 360));
      else {
        r.plain('placements', id, 'mirror', !p.mirror);
        // Spiegeln wirkt an der senkrechten Achse des Blatts, auch bei gedrehten Symbolen.
        r.plain('placements', id, 'rot', ((360 - p.rot) % 360));
      }
    }
  });
}

export function createText(doc: Y.Doc, ctx: CommandContext, pos: Pt, text: string): { id: Id; applied: AppliedCommand } {
  let id = '';
  const applied = run(doc, ctx, 'Text einfügen', (r) => { id = r.create('texts', { pos, text, size: 350 }); });
  return { id, applied };
}
