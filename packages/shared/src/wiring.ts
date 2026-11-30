import type * as Y from 'yjs';
import { run, type AppliedCommand, type CommandContext, type Recorder } from './commands';
import { nearestOnPolyline, simplify, eq, type Pt } from './geometry';
import type { Id } from './ids';
import { connectionRoute, endpointKey, readPage, type Connection, type Endpoint, type PageModel } from './page';
import type { SymbolDef } from './symbols';

export type WireTarget =
  | { type: 'pin'; placement: Id; pin: string }
  | { type: 'junction'; id: Id }
  | { type: 'wire'; connection: Id; point: Pt }
  | { type: 'free'; point: Pt };

function createConnection(r: Recorder, a: Endpoint, b: Endpoint, via: Pt[], from?: Connection, core?: Id | null): Id {
  const number = from ? { value: from.number.value, mode: from.number.mode } : { value: '', mode: 'auto' as const };
  return r.create('connections', { a, b, via, color: from?.color ?? '', crossSection: from?.crossSection ?? '', splitFrom: from?.id, potentialId: from?.potentialId ?? undefined, coreId: core ?? undefined }, { number });
}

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

/** Zieht eine Verbindung. `null`, wenn nichts Sinnvolles entsteht (gleicher Endpunkt, schon vorhanden, Ziel weg). */
export function connect(
  doc: Y.Doc, ctx: CommandContext, symbols: Map<string, SymbolDef>, from: WireTarget, to: WireTarget, via: Pt[] = [],
): { applied: AppliedCommand; end: Endpoint } | null {
  const model = readPage(doc);
  const exists = (t: WireTarget) =>
    t.type === 'free' || (t.type === 'pin' ? model.placements.has(t.placement) : t.type === 'junction' ? model.junctions.has(t.id) : model.connections.has(t.connection));
  if (!exists(from) || !exists(to)) return null;
  const known = (t: WireTarget): Endpoint | null => (t.type === 'pin' ? { placement: t.placement, pin: t.pin } : t.type === 'junction' ? { junction: t.id } : null);
  const [ka, kb] = [known(from), known(to)];
  if (ka && kb) {
    const keys = [endpointKey(ka), endpointKey(kb)].sort().join();
    if (endpointKey(ka) === endpointKey(kb) || [...model.connections.values()].some((c) => [endpointKey(c.a), endpointKey(c.b)].sort().join() === keys)) return null;
  }
  if (from.type === 'wire' && to.type === 'wire' && from.connection === to.connection) return null;
  if (from.type === 'free' && to.type === 'free' && eq(from.point, to.point)) return null;
  let end: Endpoint | null = null;
  const applied = run(doc, ctx, 'Verbinden', (r) => {
    const resolve = (t: WireTarget): Endpoint | null =>
      t.type === 'free' ? { junction: r.create('junctions', { pos: t.point }) } : t.type === 'wire' ? split(r, readPage(doc), symbols, t.connection, t.point) : known(t);
    const a = resolve(from), b = resolve(to);
    if (a && b && endpointKey(a) !== endpointKey(b)) { createConnection(r, a, b, via); end = b; }
  });
  return end ? { applied, end } : null;
}

export type Selection = Iterable<Id>;

/** Löscht Elemente weich, samt allen daran hängenden Verbindungen und danach ungenutzten Verbindungspunkten. */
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
    for (const kind of ['placements', 'texts', 'junctions'] as const)
      for (const id of model[kind].keys()) if (gone.has(id) || (kind === 'junctions' && touched.has(id) && !used.has(id))) r.plain(kind, id, 'deletedAt', now);
  });
}

/** Verschiebt Elemente; Zwischenpunkte wandern mit, wenn beide Enden einer Verbindung mitwandern. */
export function moveElements(doc: Y.Doc, ctx: CommandContext, ids: Selection, delta: Pt): AppliedCommand {
  const model = readPage(doc);
  const moving = new Set(ids);
  const shift = ([x, y]: Pt): Pt => [x + delta[0], y + delta[1]];
  return run(doc, ctx, 'Verschieben', (r) => {
    if (delta[0] === 0 && delta[1] === 0) return;
    for (const kind of ['placements', 'texts', 'junctions'] as const)
      for (const e of model[kind].values()) if (moving.has(e.id)) r.plain(kind, e.id, 'pos', shift(e.pos));
    for (const c of model.connections.values())
      if (c.via.length && [c.a, c.b].every((e) => moving.has('junction' in e ? e.junction : e.placement))) r.plain('connections', c.id, 'via', c.via.map(shift));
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
