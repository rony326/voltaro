import { useEffect, useMemo, useState, type RefObject } from 'react';
import {
  asPinTarget, canConnect, connect, connectionRoute, connectPoles, defaultPolesBetween, findRoute, fullEnds, nearestOnPolyline, planPoles, poles,
  resolveEndpoint, route, routedVia, singlePole, skippedPoles, snap as toGrid, snapPoint, splitAtDevice, type PolePlan, type Pt, type RouteEnd, type WireTarget,
} from '@voltaro/shared';
import type { DocHandle, ProjectSession, Snapshot } from '../session';
import { segments } from './gestures';
import type { View } from './pinch';
import { pageRouting } from './routing';
import type { PageState } from './usePage';

/** Begonnene Leitung; `refused`: Ein Abschluss scheiterte an einem vollen Anschluss. */
export interface WireStart { from: WireTarget; at: Pt; via: Pt[]; refused?: boolean }

interface Input {
  session: ProjectSession; snap: Snapshot; state: PageState; handle: DocHandle;
  /** Zeiger in Blattkoordinaten, beim Verbinden nachgeführt. */
  cursor: Pt;
  /** Ausschnitt während der Geste; bestimmt die Fangweite. */
  live: RefObject<View>;
  /** Gezeichnete Wege, auch durchgeschlaufte. */
  paths: Map<string, Pt[]>;
}

/**
 * Werkzeug «Verbinden»: Ziel unter dem Zeiger, Polzahl, Wegsuche, Vorschau samt roten Marken und das Anlegen der
 * Leitungen. Liefert auch die Wegsuche der Seite (`routing`) für Verschieben und Drehen.
 */
export function useWireTool({ session, snap, state, handle, cursor, live, paths }: Input) {
  const { model, symbols, tool } = state;
  const [wire, setWire] = useState<WireStart | null>(null);

  /** Worauf eine Leitung an dieser Stelle trifft: ein Anschluss vor einem Punkt vor Leitung oder Schiene. */
  const targetAt = (at: Pt): { target: WireTarget; at: Pt } => {
    const tolerance = Math.max(160, 8 / live.current.scale);
    const near = (p: Pt) => Math.hypot(p[0] - at[0], p[1] - at[1]);
    let best: { target: WireTarget; at: Pt; d: number } | null = null;
    const offer = (target: WireTarget, p: Pt, d = near(p)) => { if (d <= tolerance && (!best || d < best.d)) best = { target, at: p, d }; };
    for (const p of model.placements.values()) for (const pin of symbols.get(p.symbol)?.pins ?? []) offer({ type: 'pin', placement: p.id, pin: pin.id }, resolveEndpoint(model, symbols, { placement: p.id, pin: pin.id })!.pos);
    if (!best) for (const j of model.junctions.values()) offer({ type: 'junction', id: j.id }, j.pos);
    if (!best) {
      for (const c of model.connections.values()) {
        const path = connectionRoute(model, symbols, c);
        const hit = path && nearestOnPolyline(path, at);
        if (!path || !hit) continue;
        offer({ type: 'wire', connection: c.id, point: hit.point }, hit.point, hit.distance);
        // Durchgeschlaufte Leitungen liegen neben ihrem Weg: Auch dort angefasst, wird auf dem Weg geteilt.
        for (const [a, b] of segments(paths.get(c.id) ?? [])) {
          const seen = a[0] === b[0] || a[1] === b[1] ? nearestOnPolyline([a, b], at) : null;
          const on = seen && seen.distance < hit.distance ? nearestOnPolyline(path, seen.point) : null;
          if (seen && on) offer({ type: 'wire', connection: c.id, point: on.point }, on.point, seen.distance);
        }
      }
      for (const r of model.rails.values()) {
        const x = Math.min(r.x2, Math.max(r.x1, toGrid(at[0])));
        if (at[0] >= r.x1 - tolerance && at[0] <= r.x2 + tolerance) offer({ type: 'rail', rail: r.id, x }, [x, r.y], Math.abs(at[1] - r.y) + Math.abs(at[0] - Math.min(r.x2, Math.max(r.x1, at[0]))));
      }
    }
    const found = best as { target: WireTarget; at: Pt } | null;
    return found ?? { target: { type: 'free', point: snapPoint(at) }, at: snapPoint(at) };
  };

  const terminals = snap.project.terminals;
  const annotations = snap.project.annotations;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const routing = useMemo(() => pageRouting(state, terminals, annotations), [state.page, state.symbols, state.devices, terminals, annotations]);
  /** Hindernisse der Seite, nur beim Verbinden berechnet. */
  const field = useMemo(() => (tool.name === 'wire' ? routing.field(model, new Set()) : null), [tool.name, routing, model]);
  /** Lage und Richtung eines Ziels für die Wegsuche. */
  const routeEnd = (t: WireTarget, at: Pt): RouteEnd => {
    const pin = t.type === 'pin' ? resolveEndpoint(model, symbols, t) : null;
    return pin ? { at: pin.pos, dir: pin.dir } : { at: t.type === 'rail' ? [toGrid(t.x), model.rails.get(t.rail)?.y ?? at[1]] : at, dir: null };
  };
  /** Gesuchter Weg einer einpoligen Leitung; `null` = einfache Führung. */
  const search = (from: WireTarget, fromAt: Pt, to: WireTarget, toAt: Pt, via: Pt[]) => (field ? findRoute(field, routeEnd(from, fromAt), routeEnd(to, toAt), via) : null);
  /** Polzahl: gewählt, sonst aus beiden Zielen (`defaultPolesBetween`). */
  const poleCount = (from: WireTarget, to: WireTarget | null) =>
    (tool.name === 'wire' && tool.poles) || defaultPolesBetween(model, symbols, from, to, terminals);
  const plan = (from: WireTarget, to: WireTarget, via: Pt[]): PolePlan | null => {
    const count = poleCount(from, to);
    if (to.type === 'free') return null;
    const base = count > 1 ? planPoles(model, symbols, snap.index, terminals, from, to, count, via, field ?? undefined) : null;
    // Liegt zwischen Anschluss und Schiene ein Gerät, läuft die Leitung über dessen Anschlüsse.
    const basis = base ?? singlePole(model, symbols, snap.index, terminals, from, to);
    return (basis && splitAtDevice(model, symbols, basis, field ?? undefined)) ?? base;
  };

  /** Der Anschluss unter dem Ziel trägt schon so viele Leiter, wie er aufnimmt. */
  const full = (t: WireTarget) => !canConnect(model, asPinTarget(model, symbols, t));
  /** Von hier lässt sich keine Leitung beginnen: Mehrpolig genügt ein freier Pol. */
  const blocked = (from: WireTarget) => {
    const count = poleCount(from, null);
    return count > 1 ? poles(model, symbols, snap.index, terminals, from, count).every((p) => full(p.target)) : full(from);
  };

  const finishWire = (to: WireTarget, toAt: Pt) => {
    if (!wire) return;
    const link = { indexDoc: session.doc, terminals };
    const planned = plan(wire.from, to, wire.via);
    // Wegen voller Anschlüsse ginge nichts: Die begonnene Leitung bleibt am Zeiger.
    if (planned ? !planned.pairs.length && planned.missing.some((p) => full(p.target)) : fullEnds(model, symbols, wire.from, to).length) { setWire({ ...wire, refused: true }); return; }
    if (planned) session.run(() => connectPoles(handle.doc, session.ctx, symbols, planned, link) ?? { label: '', changes: [] });
    else {
      const path = search(wire.from, wire.at, to, toAt, wire.via);
      session.insert(() => connect(handle.doc, session.ctx, symbols, wire.from, to, path ? routedVia(routeEnd(wire.from, wire.at), routeEnd(to, toAt), wire.via, path) : wire.via, link, { routed: !!path }) ?? { applied: { label: '', changes: [] } });
    }
    setWire(null);
  };

  useEffect(() => { if (tool.name !== 'wire') setWire(null); }, [tool.name]);

  const hover = tool.name === 'wire' ? targetAt(cursor) : null;
  // Mehrpolige Vorschau: alle Leitungen, Pole ohne Gegenstück rot, übersprungene Phasen gestrichelt rot.
  const dirOf = (t: WireTarget) => (t.type === 'pin' ? resolveEndpoint(model, symbols, t)?.dir ?? null : null);
  // Gesucht wird nur, wenn sich Leitung, Ziel oder Hindernisse ändern, nicht bei jeder Mausbewegung.
  const previewKey = wire && hover ? JSON.stringify([wire.from, wire.at, wire.via, hover.target, hover.at, tool.name === 'wire' && tool.poles]) : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const planned = useMemo(() => (wire && hover ? plan(wire.from, hover.target, wire.via) : null), [previewKey, field]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const previewPath = useMemo(() => (wire && hover && !planned ? search(wire.from, wire.at, hover.target, hover.at, wire.via) ?? route(wire.at, dirOf(wire.from), hover.at, dirOf(hover.target), wire.via) : null), [previewKey, field, planned]);
  // Fehlende Schienenpole stehen in der Spalte des ersten Paars, nicht an der ursprünglich angeklickten Stelle.
  const head = planned?.pairs[0];
  const railX = head ? (head.from.target.type === 'rail' ? head.from.at[0] : head.to.target.type === 'rail' ? head.to.at[0] : null) : null;
  const missing = (planned?.missing ?? []).filter((pole) => !full(pole.target)).map((pole): Pt => (pole.target.type === 'rail' && railX !== null ? [railX, pole.at[1]] : pole.at));
  // Volle Anschlüsse unter dem Zeiger und in der Vorschau, jeder einmal.
  const hoverFull = !!hover && full(hover.target);
  // Enden, an denen die begonnene Leitung scheitert. Mehrpolig über freier Fläche (Zwischenpunkte) erst nach einem
  // abgewiesenen Abschluss: Mit einem Ziel entstehen die freien Pole.
  const rejected = wire && hover && !planned && (wire.refused || hover.target.type !== 'free' || poleCount(wire.from, null) === 1)
    ? fullEnds(model, symbols, wire.from, hover.target).map((end) => (end === 'from' ? wire.at : hover.at)) : [];
  const fullAt = [...new Map([...(hoverFull ? [hover.at] : []), ...rejected, ...(planned?.missing ?? []).filter((p) => full(p.target)).map((p) => p.at)].map((p) => [p.join(), p])).values()];
  const autoPoles = tool.name === 'wire' && hover ? poleCount(wire?.from ?? hover.target, wire ? hover.target : null) : null;
  const { setAutoPoles } = state;
  useEffect(() => { setAutoPoles(autoPoles); }, [autoPoles, setAutoPoles]);
  const skipped = planned?.missing.length ? [...skippedPoles(model, symbols, snap.index, terminals, wire!.from), ...skippedPoles(model, symbols, snap.index, terminals, hover!.target)] : [];
  /** Vorschau der Pole als Linienzüge. */
  const polePaths = (planned?.pairs ?? []).map((pair) => route(pair.from.at, dirOf(pair.from.target), pair.to.at, dirOf(pair.to.target), pair.via));

  return { wire, setWire, routing, targetAt, blocked, finishWire, hover, hoverFull, previewPath, polePaths, missing, skipped, fullAt };
}
