import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  symbolFunction, blockMembers, removeWithBlocks as sharedRemoveWithBlocks, placementTag, placementRating, placementPurpose, coilRefAt, coreLabel, sheetImages, add, branchShapes, connect, connectPoles, defaultPolesBetween, asPinTarget, canConnect, lineDash, placeRailSet, planPoles, poles, railSets, railBounds, railSetY, RAIL_PITCH, resizeRail, railShift, fullEnds, applySegmentMove, skippedPoles, connectionRoute, connectionShapes, createText, drawingArea, extractFragment, GRID, insertFragment, junctionDegrees, junctionShapes, moveElements, nearestOnPolyline,
  findRoute, routedVia, type RouteEnd, LABEL_STEP, columnOffset, symbolKey, moveLabel, orientElements, placeLabel, placementShapes, railShapes, resolveEndpoint, route, segmentAt, segmentMove, moveSegment, SHEETS, sheetShapes, snap as toGrid, snapPoint, snapToField, T, transform, UNKNOWN_SYMBOL, readWireCodes, wireCodes, wireLooks, wireRoutes, wireStyles,
  type Fragment, type Id, type PageModel, type PolePlan, type Pt, type Rot, type Shape, type TitleInfo, type WireTarget,
} from '@voltaro/shared';
import type { ProjectSession, Snapshot } from '../session';
import { Element, Shapes } from './elements';
import { QuickMenu } from './QuickMenu';
import { quickTarget, shouldOpenAfterInsert } from './quick-menu';
import { noteUsed } from './palette-state';
import { pinch, wheelScale, type Fingers, type View } from './pinch';
import type { PageState } from './usePage';
import { pageRouting } from './routing';

type Gesture =
  | { type: 'pan'; screen: Pt; view: View }
  | { type: 'move'; screen: Pt; start: Pt; delta: Pt; ids: Id[]; anchor: Anchor | null; moved?: boolean }
  /** Ein Teilstück quer ziehen. `path`: der Weg beim Anfassen, in dem `segment` zählt; `axis`: die Richtung des Ziehens. */
  | { type: 'segment'; id: Id; segment: number; path: string; axis: 0 | 1; screen: Pt; start: Pt; offset: number; moved?: boolean }
  | { type: 'box'; start: Pt; end: Pt; add: boolean }
  /** Eine Beschriftung ziehen: `base` ist ihre Verschiebung beim Anfassen, `offset` die neue. Ein Klick springt bei Verweisen (`jump`). */
  | { type: 'label'; id: Id; key: string; screen: Pt; start: Pt; base: Pt; offset: Pt; moved?: boolean; jump?: { pageId: Id; placementId: Id } }
  | { type: 'resize'; id: Id; end: 'x1' | 'x2'; x: number };

/** Welche Richtungen beim Platzieren und Verschieben auf die Feldmitte rasten. */
export interface FieldSnap { row: boolean; column: boolean }
/**
 * Lage des gegriffenen Elements; ein Abgriff einer Schiene behält deren Höhe (`row: false`). `offset`: Abstand des
 * Anschlusses, den «Spalte mittig» einrastet, rechts vom Einfügepunkt.
 */
interface Anchor { pos: Pt; row: boolean; offset: number }

let clipboard: Fragment | null = null;

/** Bis zu so vielen Bildpunkten Bewegung bleibt ein Druck ein Klick (Leitungsteilstück, Einrasten auf Felder). */
const CLICK = 4;
/** Eine Beschriftung wird erst ab so vielen Bildpunkten gezogen; davor ist es ein Klick. */
const LABEL_DRAG = 3;
const toStep = (n: number) => Math.round(n / LABEL_STEP) * LABEL_STEP + 0;

/**
 * Verschiebt eine Vorschau lokal; ins Dokument geschrieben wird erst beim Loslassen. Wie `moveElements`: Schienen nur
 * senkrecht, Abgriffe in der Höhe ihrer Schiene, waagrecht nur, wenn sie selbst ausgewählt sind.
 */
export function shifted(model: PageModel, ids: Set<Id>, delta: Pt): PageModel {
  const move = <E extends { id: Id; pos: Pt }>(map: Map<Id, E>) => new Map([...map].map(([id, e]) => [id, ids.has(id) ? { ...e, pos: add(e.pos, delta) } : e]));
  const rails = new Map([...model.rails].map(([id, r]) => [id, ids.has(id) ? { ...r, y: r.y + delta[1] } : r]));
  const junctions = new Map([...model.junctions].map(([id, j]) => {
    const rail = j.railId ? rails.get(j.railId) : undefined;
    if (!rail) return [id, ids.has(id) ? { ...j, pos: add(j.pos, delta) } : j];
    return [id, { ...j, pos: [j.pos[0] + (ids.has(id) ? delta[0] : 0), rail.y] as Pt }];
  }));
  const connections = new Map([...model.connections].map(([id, c]) => {
    const moving = [c.a, c.b].filter((e) => ids.has('junction' in e ? e.junction : e.placement)).length;
    // Selbsttätig geführte Leitungen werden beim Loslassen neu gesucht; bis dahin die einfache Führung ohne Knicke.
    if (moving === 1 && c.routed === 'auto') return [id, { ...c, via: [] }];
    return [id, moving === 2 ? { ...c, via: c.via.map((p) => add(p, delta)) } : c];
  }));
  return { ...model, placements: move(model.placements), junctions, texts: move(model.texts), connections, rails };
}

function bounds(shapes: Shape[]): [number, number, number, number] {
  const pts = shapes.flatMap((s): Pt[] => (s.t === 'line' ? s.pts : s.t === 'text' ? [] : [[s.c[0] - s.r, s.c[1] - s.r], [s.c[0] + s.r, s.c[1] + s.r]]));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x = Math.min(...xs) - 100, y = Math.min(...ys) - 100;
  return [x, y, Math.max(...xs) - x + 100, Math.max(...ys) - y + 100];
}

export interface Navigation {
  jump: (pageId: Id, element: Id) => void;
  /** Läuft eine Zielwahl per Klick, die Quelle des Verweises. */
  picking: { pageId: Id; placementId: Id } | null;
  pick: (pageId: Id, placementId: Id) => void; cancelPick: () => void; startPick: (pageId: Id, placementId: Id) => void;
}
interface Props { session: ProjectSession; snap: Snapshot; state: PageState; title: TitleInfo; nav: Navigation; fields: FieldSnap }

export function Canvas({ session, snap, state, title, nav, fields }: Props) {
  const { page, handle, location, model, symbols, devices, selection, select, tool, setTool, peers } = state;
  const host = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 0.02 });
  // Während einer Geste gilt `live`; die viewBox wird erst danach gesetzt (CSS-Transform ist flüssiger).
  const live = useRef(view);
  const commitTimer = useRef(0);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const [cursor, setCursor] = useState<Pt>([0, 0]);
  /** Begonnene Leitung; `refused`: Ein Abschluss scheiterte an einem vollen Anschluss. */
  const [wire, setWire] = useState<{ from: WireTarget; at: Pt; via: Pt[]; refused?: boolean } | null>(null);
  const [rotation, setRotation] = useState<Rot>(0);
  const space = useRef(false);
  /** Aufliegende Finger (Bildschirmpunkte) und, solange zwei aufliegen, der Ausschnitt und die Lage beim Auflegen. */
  const touches = useRef(new Map<number, Pt>());
  const pinching = useRef<{ view: View; from: Fingers } | null>(null);
  /** Schnellfenster per Rechtsklick: Darstellung und Bildschirmposition. */
  const [menu, setMenu] = useState<{ id: Id; at: [number, number]; fresh?: boolean } | null>(null);
  /** Frisch gesetztes Symbol: Ids des Einfügens und Bildschirmposition des Klicks, bis es im Modell steht. */
  const [fresh, setFresh] = useState<{ ids: Id[]; at: [number, number] } | null>(null);
  useEffect(() => {
    if (!fresh) return;
    const placed = fresh.ids.map((id) => model.placements.get(id)).find((p) => p);
    if (!placed) return;
    // Betriebsmittel und Darstellung liegen in verschiedenen Dokumenten: warten, bis das Betriebsmittel da ist.
    if (placed.deviceId && !devices.has(placed.deviceId)) return;
    setFresh(null);
    if (!shouldOpenAfterInsert({ placements: [placed] }, snap.readOnly) || !quickTarget(placed, (d) => devices.has(d))) return;
    select([placed.id]);
    setMenu({ id: placed.id, at: fresh.at, fresh: true });
  }, [fresh, model, devices, snap.readOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  const contextMenu = (e: React.MouseEvent) => {
    const id = (e.target as Element_).closest('[data-kind="placement"]')?.getAttribute('data-id');
    const p = id ? model.placements.get(id) : undefined;
    if (!id || !quickTarget(p, (d) => devices.has(d)) || (tool.name === 'wire' && wire)) { setMenu(null); return; }
    e.preventDefault();
    select([id]);
    setMenu({ id, at: [e.clientX, e.clientY] });
  };
  // Ein einzelnes Symbol lässt sich vor dem Setzen drehen.
  const ghost = tool.name === 'place' ? { ...tool.fragment, placements: tool.fragment.placements.map((p) => (tool.fragment.placements.length === 1 ? { ...p, rot: rotation } : p)) } : null;
  /** Abstand des Anschlusses, den «Spalte mittig» beim Setzen einrastet, rechts vom Einfügepunkt. */
  const offset = ghost ? ghost.pathX ?? columnOffset(ghost.placements, new Map(ghost.symbols.map((s) => [symbolKey(s), s]))) : 0;
  /** Einfügepunkt zum Zeiger: aufs Raster oder, je Schalter, nach den Feldmitten. */
  const spot = (at: Pt) => snapToField(at, page.format, state.paths, state.rows, fields, offset);
  /** Oberste Schiene des gewählten Satzes zum Zeiger. */
  const railTop = (count: number, y: number) => railSetY(page.format, count, y, fields.row ? state.rows : 0);
  /** Zeiger in Blattkoordinaten. Das Fadenkreuz folgt ihm direkt am DOM, ohne die Seite neu zu zeichnen. */
  const pointer = useRef<Pt | null>(null);
  const cross = useRef<SVGGElement>(null);
  const drawCross = () => {
    const group = cross.current;
    if (!group) return;
    group.style.display = pointer.current ? '' : 'none';
    if (!pointer.current) return;
    // Beim Setzen läuft das Kreuz durch den Einfügepunkt, mit «Spalte mittig» senkrecht durch den eingerasteten
    // Anschluss; bei Schienen waagrecht durch die oberste.
    const placing = tool.name === 'place' || tool.name === 'text' ? spot(pointer.current) : null;
    const [x, y] = placing ? [placing[0] + (fields.column ? offset : 0), placing[1]]
      : tool.name === 'rail' ? [toGrid(pointer.current[0]), railTop(tool.entries.length, pointer.current[1])] : snapPoint(pointer.current);
    group.children[0]!.setAttribute('transform', `translate(${x} 0)`);
    group.children[1]!.setAttribute('transform', `translate(0 ${y})`);
  };
  useLayoutEffect(drawCross);
  /** Solange nicht selbst verschoben oder gezoomt wurde, bleibt das ganze Blatt eingepasst. */
  const adjusted = useRef(false);

  const apply = useCallback((next: View) => {
    live.current = next;
    clearTimeout(commitTimer.current);
    setView(next);
    if (svg.current) svg.current.style.transform = '';
  }, []);
  const preview = useCallback((next: View, committed: View) => {
    live.current = next;
    const f = next.scale / committed.scale;
    if (svg.current) svg.current.style.transform = `translate(${(committed.x - next.x) * next.scale}px, ${(committed.y - next.y) * next.scale}px) scale(${f})`;
    clearTimeout(commitTimer.current);
    commitTimer.current = window.setTimeout(() => apply(live.current), 150);
  }, [apply]);
  useLayoutEffect(() => { if (svg.current) svg.current.style.transform = ''; }, [view]);

  const fit = useCallback((w: number, h: number) => {
    const sheet = SHEETS[page.format];
    const scale = Math.min((w - 20) / sheet.width, (h - 20) / sheet.height);
    apply({ scale, x: (sheet.width - w / scale) / 2, y: (sheet.height - h / scale) / 2 });
  }, [page.format, apply]);

  useLayoutEffect(() => {
    const el = host.current!;
    adjusted.current = false;
    const measure = () => { setSize({ w: el.clientWidth, h: el.clientHeight }); if (!adjusted.current) fit(el.clientWidth, el.clientHeight); };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, [fit]);

  useEffect(() => {
    const el = host.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      adjusted.current = true;
      const box = el.getBoundingClientRect();
      const [sx, sy] = [e.clientX - box.left, e.clientY - box.top];
      const v = live.current;
      // Das Spreizen auf dem Trackpad kommt als Strg + Rad in kleinen Schritten.
      const scale = wheelScale(v.scale, e.deltaY, e.ctrlKey);
      preview({ scale, x: v.x + sx / v.scale - sx / scale, y: v.y + sy / v.scale - sy / scale }, view);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [view, preview]);

  const world = (e: { clientX: number; clientY: number }): Pt => {
    const box = host.current!.getBoundingClientRect();
    const v = live.current;
    return [Math.round(v.x + (e.clientX - box.left) / v.scale), Math.round(v.y + (e.clientY - box.top) / v.scale)];
  };

  /** Was das Ziehen des Teilstücks ändert; `null`, wenn nichts oder der Weg inzwischen ein anderer ist. */
  const dragged = (g: Extract<Gesture, { type: 'segment' }>) => {
    const c = model.connections.get(g.id);
    return c && JSON.stringify(connectionRoute(model, symbols, c)) === g.path ? segmentMove(model, symbols, g.id, g.segment, g.offset) : null;
  };

  const shown = useMemo(() => {
    if (gesture?.type === 'move') return shifted(model, new Set(gesture.ids), gesture.delta);
    if (gesture?.type === 'segment') {
      const change = dragged(gesture);
      return change ? applySegmentMove(model, change) : model;
    }
    const held = gesture?.type === 'label' && gesture.moved ? model.placements.get(gesture.id) : undefined;
    if (gesture?.type === 'label' && held) return { ...model, placements: new Map(model.placements).set(held.id, { ...held, labels: { ...held.labels, [gesture.key]: gesture.offset } }) };
    const rail = gesture?.type === 'resize' ? model.rails.get(gesture.id) : undefined;
    if (gesture?.type === 'resize' && rail) return { ...model, rails: new Map(model.rails).set(rail.id, { ...rail, [gesture.end]: gesture.x }) };
    return model;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, symbols, gesture]);
  const limits = railBounds(page.format);
  /** Senkrechte Verschiebung, begrenzt so, dass gewählte Schienen auf der Zeichenfläche bleiben. */
  const railDy = (ids: Iterable<Id>, dy: number) => railShift(page.format, [...ids].flatMap((id) => { const r = model.rails.get(id); return r ? [r.y] : []; }), dy);

  const potentials = snap.index.potentials;
  /** Wege, wie sie gezeichnet sind. */
  const routes = useMemo(() => wireRoutes(shown, symbols, potentials), [shown, symbols, potentials]);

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
        for (const [a, b] of segments(routes.paths.get(c.id) ?? [])) {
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
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const routing = useMemo(() => pageRouting(state, terminals), [state.page, state.symbols, state.devices, terminals]);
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
    (tool.name === 'wire' && tool.poles) || defaultPolesBetween(model, symbols, from, to);
  const plan = (from: WireTarget, to: WireTarget, via: Pt[]): PolePlan | null => {
    const count = poleCount(from, to);
    return count > 1 && to.type !== 'free' ? planPoles(model, symbols, snap.index, terminals, from, to, count, via, field ?? undefined) : null;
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

  const removeWithBlocks = (ids: Id[]) => sharedRemoveWithBlocks({ pageDoc: handle.doc, locationDoc: location.doc, locationId: page.locationId }, session.ctx, ids, (s) => snap.project.byDevice.get(s));
  const insert = (fragment: Fragment, at: Pt) => session.insert(() => insertFragment({ indexDoc: session.doc, locationDoc: location.doc, pageDoc: handle.doc, locationId: page.locationId, pageId: page.id }, session.ctx, fragment, at));

  /** Die beiden aufliegenden Finger in Bildpunkten der Zeichenfläche. */
  const fingers = (): Fingers => {
    const box = host.current!.getBoundingClientRect();
    const [a, b] = [...touches.current.values()] as [Pt, Pt];
    return [[a[0] - box.left, a[1] - box.top], [b[0] - box.left, b[1] - box.top]];
  };
  const down = (e: React.PointerEvent) => {
    host.current!.focus();
    // Zwei Finger verschieben und zoomen das Blatt; was der erste Finger begonnen hat, gilt nicht.
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.current.size === 2) {
        update(null);
        adjusted.current = true;
        apply(live.current);
        pinching.current = { view: live.current, from: fingers() };
        host.current!.setPointerCapture(e.pointerId);
        return;
      }
      if (touches.current.size > 2) return;
    }
    const at = world(e);
    if (e.button === 1 || (e.button === 0 && space.current)) {
      adjusted.current = true;
      apply(live.current);
      start({ type: 'pan', screen: [e.clientX, e.clientY], view: live.current }, e);
      return;
    }
    if (e.button !== 0) return;
    if (nav.picking) {
      const hit = (e.target as Element_).closest('[data-kind="placement"]')?.getAttribute('data-id');
      if (hit && hit !== nav.picking.placementId && symbolFunction(symbols.get(model.placements.get(hit)!.symbol)) === 'link') nav.pick(page.id, hit);
      return;
    }
    if (tool.name === 'place' && ghost) {
      const made = insert(ghost, spot(at));
      if (made && tool.symbolId) noteUsed(tool.symbolId);
      // Ein einzelnes Betriebsmittel öffnet das Schnellfenster neben dem Klick; ein Klick bei offenem Fenster schliesst es und setzt weiter.
      setMenu(null);
      setFresh(made && ghost.placements.length === 1 ? { ids: made.ids, at: [e.clientX + 48, e.clientY - 24] } : null);
      return;
    }
    if (tool.name === 'rail') {
      const made = session.insert(() => placeRailSet({ indexDoc: session.doc, pageDoc: handle.doc, format: page.format }, session.ctx, tool.entries, railTop(tool.entries.length, at[1])));
      if (made) select(made.ids);
      return;
    }
    if (tool.name === 'text') {
      const made = session.insert(() => createText(handle.doc, session.ctx, spot(at), T.newText));
      if (made) { select([made.id]); setTool({ name: 'select' }); }
      return;
    }
    if (tool.name === 'wire') {
      const hit = targetAt(at);
      if (!wire) { if (!blocked(hit.target)) setWire({ from: hit.target, at: hit.at, via: [] }); }
      else if (hit.target.type !== 'free' || e.detail === 2) finishWire(hit.target, hit.at);
      else setWire({ from: wire.from, at: wire.at, via: [...wire.via, hit.at] });
      return;
    }
    // Beschriftungen eines Symbols werden für sich gezogen; mit Umschalt wählt der Klick wie gewohnt.
    const label = (e.target as Element_).closest('[data-label]');
    const owner = label?.closest('[data-kind="placement"]')?.getAttribute('data-id');
    if (label && owner && !e.shiftKey && !snap.readOnly) {
      if (!selection.has(owner)) select([owner]);
      grabLabel(owner, label.getAttribute('data-label')!, at, e);
      return;
    }
    const id = (e.target as Element_).closest('[data-id]')?.getAttribute('data-id');
    if (!id) { start({ type: 'box', start: at, end: at, add: e.shiftKey }, e); return; }
    // Ein Klemmenblock wird als Ganzes gewählt.
    const members = blockMembers(model, id);
    const next = new Set(selection);
    if (e.shiftKey) { const on = next.has(id); for (const m of members) { if (on) next.delete(m); else next.add(m); } select(next); return; }
    if (!next.has(id)) { next.clear(); for (const m of members) next.add(m); select(next); }
    if (snap.readOnly) return;
    // Sind nur Leitungen gewählt, wird das angefasste Teilstück gezogen; sonst wandert die Auswahl.
    const wired = [...next].every((i) => model.connections.has(i)) ? model.connections.get(id) : undefined;
    const path = wired && connectionRoute(model, symbols, wired);
    const segment = path ? segmentAt(path, at) : null;
    if (path && segment !== null) start({ type: 'segment', id, segment, path: JSON.stringify(path), axis: path[segment]![1] === path[segment + 1]![1] ? 1 : 0, screen: [e.clientX, e.clientY], start: at, offset: 0 }, e);
    else start({ type: 'move', screen: [e.clientX, e.clientY], start: at, delta: [0, 0], ids: [...next], anchor: anchorOf(id, next) }, e);
  };
  /** Leitungen und Schienen haben keinen Einfügepunkt; wer sie anfasst, verschiebt wie gewohnt aufs Raster. */
  const anchorOf = (id: Id, ids: ReadonlySet<Id>): Anchor | null => {
    const junction = model.junctions.get(id), placement = model.placements.get(id);
    const el = placement ?? model.texts.get(id) ?? junction;
    if (!el) return null;
    const offset = placement ? columnOffset([{ ...placement, pos: [0, 0] }], symbols) : 0;
    return { pos: el.pos, row: !junction?.railId || !model.rails.has(junction.railId) || ids.has(junction.railId), offset };
  };
  /** Verschiebung der Auswahl: Das gegriffene Element rastet ein, alles andere wandert um denselben Betrag. */
  const moveDelta = (g: Extract<Gesture, { type: 'move' }>, at: Pt, screen: Pt): Pt => {
    const raw: Pt = [at[0] - g.start[0], at[1] - g.start[1]];
    const d: Pt = [toGrid(raw[0]), toGrid(raw[1])];
    const column = fields.column, row = !!g.anchor?.row && fields.row && state.rows > 0;
    if (g.anchor && (column || row)) {
      // Erst ab echtem Ziehen: Ein Klick, auch ein zittriger, darf nichts versetzen.
      if (!g.moved && Math.hypot(screen[0] - g.screen[0], screen[1] - g.screen[1]) <= CLICK) return [0, 0];
      const { pos, offset } = g.anchor;
      // Es zählt die Spalte, in die der eingerastete Anschluss gezogen wird.
      const target = snapToField(add(add(pos, raw), [column ? offset : 0, 0]), page.format, state.paths, state.rows, { row, column }, offset);
      if (column) d[0] = target[0] - g.anchor.pos[0];
      if (row) d[1] = target[1] - g.anchor.pos[1];
    }
    return [d[0], railDy(g.ids, d[1])];
  };
  const grabLabel = (id: Id, key: string, at: Pt, e: React.PointerEvent, jump?: { pageId: Id; placementId: Id }) => {
    const base = model.placements.get(id)?.labels?.[key] ?? [0, 0];
    start({ type: 'label', id, key, screen: [e.clientX, e.clientY], start: at, base, offset: base, ...(jump ? { jump } : {}) }, e);
  };
  const start = (g: Gesture, e: React.PointerEvent) => { gestureRef.current = g; setGesture(g); host.current!.setPointerCapture(e.pointerId); };
  const update = (g: Gesture | null) => { gestureRef.current = g; setGesture(g); };

  const lastSent = useRef(0);
  const move = (e: React.PointerEvent) => {
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinching.current && touches.current.size === 2) {
      preview(pinch(pinching.current.view, pinching.current.from, fingers()), view);
      return;
    }
    const g = gestureRef.current;
    if (g?.type === 'pan') {
      preview({ ...g.view, x: g.view.x - (e.clientX - g.screen[0]) / g.view.scale, y: g.view.y - (e.clientY - g.screen[1]) / g.view.scale }, view);
      pointer.current = world(e);
      drawCross();
      return;
    }
    const at = world(e);
    pointer.current = at;
    drawCross();
    if (tool.name !== 'select') setCursor(at);
    if (g?.type === 'resize') {
      const rail = model.rails.get(g.id);
      if (rail) {
        const x = g.end === 'x1' ? Math.max(limits.x1, Math.min(rail.x2 - GRID, toGrid(at[0]))) : Math.min(limits.x2, Math.max(rail.x1 + GRID, toGrid(at[0])));
        if (x !== g.x) update({ ...g, x });
      }
    } else if (g?.type === 'move') {
      const d = moveDelta(g, at, [e.clientX, e.clientY]);
      if (d[0] !== g.delta[0] || d[1] !== g.delta[1]) { update({ ...g, delta: d, moved: true }); handle.present('drag', d); }
    } else if (g?.type === 'segment') {
      const far = g.moved || Math.hypot(e.clientX - g.screen[0], e.clientY - g.screen[1]) > CLICK;
      const offset = far ? toGrid(at[g.axis] - g.start[g.axis]) : 0;
      if (offset !== g.offset) update({ ...g, offset, moved: true });
    } else if (g?.type === 'label') {
      if (g.moved || Math.hypot(e.clientX - g.screen[0], e.clientY - g.screen[1]) >= LABEL_DRAG) {
        const offset: Pt = [toStep(g.base[0] + at[0] - g.start[0]), toStep(g.base[1] + at[1] - g.start[1])];
        if (!g.moved || offset[0] !== g.offset[0] || offset[1] !== g.offset[1]) update({ ...g, offset, moved: true });
      }
    } else if (g?.type === 'box') update({ ...g, end: at });
    if (performance.now() - lastSent.current > 50) { lastSent.current = performance.now(); handle.present('cursor', at); }
  };

  const up = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId);
    if (pinching.current) {
      // Der übrig bleibende Finger beginnt nichts Neues.
      if (touches.current.size < 2) { pinching.current = null; apply(live.current); }
      return;
    }
    const g = gestureRef.current;
    update(null);
    if (g?.type === 'label') {
      if (!g.moved) { if (g.jump) nav.jump(g.jump.pageId, g.jump.placementId); }
      else if (g.offset[0] !== g.base[0] || g.offset[1] !== g.base[1]) session.run(() => moveLabel(handle.doc, session.ctx, g.id, g.key, g.offset));
    }
    if (g?.type === 'move') { handle.present('drag', null); session.run(() => moveElements(handle.doc, session.ctx, g.ids, g.delta, routing)); }
    if (g?.type === 'segment' && dragged(g)) session.run(() => moveSegment(handle.doc, session.ctx, symbols, g.id, g.segment, g.offset));
    if (g?.type === 'resize') {
      const rail = model.rails.get(g.id);
      if (rail && rail[g.end] !== g.x) session.run(() => resizeRail(handle.doc, session.ctx, g.id, g.end === 'x1' ? g.x : rail.x1, g.end === 'x2' ? g.x : rail.x2));
    }
    if (g?.type === 'box') {
      const [x1, x2] = [g.start[0], g.end[0]].sort((a, b) => a - b), [y1, y2] = [g.start[1], g.end[1]].sort((a, b) => a - b);
      const inside = (p: Pt) => p[0] >= x1! && p[0] <= x2! && p[1] >= y1! && p[1] <= y2!;
      const found = [
        ...[...model.placements.values(), ...model.junctions.values(), ...model.texts.values()].filter((el) => inside(el.pos)).map((el) => el.id),
        ...[...model.connections.values()].filter((c) => connectionRoute(model, symbols, c)?.every(inside)).map((c) => c.id),
        ...[...model.rails.values()].filter((r) => inside([r.x1, r.y]) && inside([r.x2, r.y])).map((r) => r.id),
      ];
      const whole = [...new Set(found.flatMap((i) => blockMembers(model, i)))];
      select(g.add ? [...selection, ...whole] : whole);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, dialog')) return;
      if (e.code === 'Space') { space.current = e.type === 'keydown'; if (e.target === host.current) e.preventDefault(); return; }
      if (e.type !== 'keydown') return;
      const key = e.key.toLowerCase();
      const command = e.ctrlKey || e.metaKey;
      const ids = [...selection];
      const done = () => e.preventDefault();
      if (key === 'escape') { done(); if (nav.picking) nav.cancelPick(); else if (wire) setWire(null); else if (tool.name !== 'select') setTool({ name: 'select' }); else select([]); }
      else if (command && key === 'c' && ids.length) { done(); clipboard = extractFragment(model, symbols, ids, devices, terminals); }
      else if (command && key === 'v' && clipboard && !snap.readOnly) { done(); setRotation(0); setTool({ name: 'place', fragment: clipboard, label: T.paste }); }
      else if (command && key === 'a') { done(); select([...model.placements.keys(), ...model.connections.keys(), ...model.junctions.keys(), ...model.texts.keys(), ...model.rails.keys()]); }
      else if (command || e.altKey) return;
      else if (key === 'f') { done(); adjusted.current = false; fit(size.w, size.h); }
      else if (snap.readOnly) return;
      else if (key === 'w') { done(); if (tool.name !== 'wire') setTool({ name: 'wire', poles: null }); }
      else if (key === 's') { done(); setWire(null); if (tool.name !== 'rail') setTool({ name: 'rail', entries: railSets(snap.index)[0]!.entries }); }
      else if (tool.name === 'wire' && /^[0-5]$/.test(key)) { done(); setTool({ name: 'wire', poles: Number(key) || null }); }
      else if (key === 't') { done(); setTool({ name: 'text' }); }
      else if (key === 'v') { done(); setWire(null); setTool({ name: 'select' }); }
      else if (key === 'r' || key === 'x') {
        done();
        if (tool.name === 'place') setRotation((r) => ((r + 90) % 360) as Rot);
        else if (ids.length) session.run(() => orientElements(handle.doc, session.ctx, ids, key === 'r' ? 'rotate' : 'mirror', routing));
      } else if ((key === 'delete' || key === 'backspace') && ids.length) { done(); session.run(() => removeWithBlocks(ids)); }
      else if (key === 'enter' && wire) { done(); finishWire({ type: 'free', point: snapPoint(cursor) }, snapPoint(cursor)); }
      else if (key.startsWith('arrow') && ids.length) {
        done();
        const d: Record<string, Pt> = { arrowleft: [-GRID, 0], arrowright: [GRID, 0], arrowup: [0, -GRID], arrowdown: [0, GRID] };
        const delta: Pt = [d[key]![0], railDy(ids, d[key]![1])];
        if (delta[0] !== 0 || delta[1] !== 0) session.run(() => moveElements(handle.doc, session.ctx, ids, delta, routing));
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); };
  });
  useEffect(() => { if (tool.name !== 'wire') setWire(null); }, [tool.name]);

  const sheet = SHEETS[page.format];
  const crossing = tool.name !== 'select' || ((gesture?.type === 'move' || gesture?.type === 'segment') && !!gesture.moved);
  const frame = useMemo(() => sheetShapes(page.format, state.paths, title, state.rows), [page.format, state.paths, title, state.rows]);
  const images = useMemo(() => sheetImages(page.format, title), [page.format, title]);
  const marks = new Map<Id, string>();
  for (const peer of peers) for (const id of peer.selected ?? []) marks.set(id, peer.color);
  const degrees = junctionDegrees(shown);
  const styles = useMemo(() => wireStyles(shown, potentials), [shown, potentials]);
  const wireColorTable = snap.index.wireColors;
  const looks = useMemo(() => wireLooks(shown, { potentials, wireColors: wireColorTable }), [shown, potentials, wireColorTable]);
  const codesOn = readWireCodes(session.doc);
  const codes = useMemo(() => wireCodes(shown, looks, routes.paths, codesOn), [shown, looks, routes, codesOn]);
  // Schienen mit Fortsetzung; die Verweise springen wie Querverweise zur Nachbarseite.
  const rails = [...shown.rails.values()].map((rail) => {
    const next = snap.project.continuation(rail.id);
    const shapes = railShapes(rail, potentials.get(rail.potentialId), next, wireColorTable);
    const jumps = shapes.flatMap((s) => (s.t === 'text' && s.to ? [{ shape: s, to: s.to === next.left?.pageId ? next.left : next.right! }] : []));
    return { rail, shapes: shapes.filter((s) => !(s.t === 'text' && s.to)), jumps };
  });
  // Offene Kommentare am Element.
  const marked = [...new Set(snap.comments.flatMap((c) => (c.pageId === page.id && !c.doneAt && c.elementId ? [c.elementId] : [])))].flatMap((id): [Id, Pt][] => {
    const element = shown.placements.get(id) ?? shown.texts.get(id) ?? shown.junctions.get(id);
    if (element) return [[id, element.pos]];
    const rail = shown.rails.get(id);
    if (rail) return [[id, [rail.x1, rail.y]]];
    const connection = shown.connections.get(id);
    const path = connection && connectionRoute(shown, symbols, connection);
    return path ? [[id, path[Math.floor(path.length / 2)]!]] : [];
  });
  const area = drawingArea(page.format);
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
  const branches = useMemo(() => branchShapes(shown, symbols, looks, routes), [shown, symbols, looks, routes]);
  const branchAt = new Set(branches.flatMap((b) => (b.t === 'circle' ? [b.c.join()] : [])));
  const railGhost = tool.name === 'rail' ? tool.entries.flatMap((e, i): Shape[] => {
    const y = railTop(tool.entries.length, cursor[1]) + i * RAIL_PITCH;
    const dash = lineDash(e.style);
    return [{ t: 'line', pts: [[limits.x1, y], [limits.x2, y]], ...(dash ? { dash } : {}) }, { t: 'text', at: [limits.x1 + 100, y - 80], text: e.name || '?', size: 220, anchor: 'start' }];
  }) : null;
  const resizable = tool.name === 'select' && !snap.readOnly && selection.size === 1 ? shown.rails.get([...selection][0]!) : undefined;
  const grip = 10 / view.scale;
  const ghostShapes = ghost ? [
    ...ghost.placements.flatMap((p) => placementShapes({ id: p.ref, pos: add(p.pos, spot(cursor)), rot: p.rot, mirror: p.mirror, symbol: p.symbol, deviceId: null, locationId: null, ...(p.labels ? { labels: p.labels } : {}) }, ghost.symbols.find((s) => `${s.id}@${s.version}` === p.symbol) ?? UNKNOWN_SYMBOL, p.terminalNumber ?? '')),
    ...ghost.connections.flatMap((c): Shape[] => {
      const end = (e: (typeof c)['a']): Pt | null => {
        if ('junction' in e) return ghost.junctions.find((j) => j.ref === e.junction)?.pos ?? null;
        const p = ghost.placements.find((x) => x.ref === e.placement);
        const pin = p && ghost.symbols.find((s) => `${s.id}@${s.version}` === p.symbol)?.pins.find((x) => x.id === e.pin);
        return p && pin ? add(p.pos, transform([pin.x, pin.y], p.rot, p.mirror)) : null;
      };
      const a = end(c.a), b = end(c.b), o = spot(cursor);
      return a && b ? [{ t: 'line', pts: route(add(a, o), null, add(b, o), null, c.via.map((p) => add(p, o))) }] : [];
    }),
  ] : null;

  return (
    <>
    <div className={`canvas tool-${tool.name}${snap.readOnly ? ' readonly' : ''}`} ref={host} tabIndex={0} data-testid="canvas" aria-label={T.sheet} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={contextMenu}
      onPointerLeave={() => { pointer.current = null; drawCross(); handle.present('cursor', null); }}>
      <svg ref={svg} width={size.w} height={size.h} viewBox={`${view.x} ${view.y} ${size.w / view.scale} ${size.h / view.scale}`} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"
        data-view={`${view.x},${view.y},${view.scale}`}>
        <defs><pattern id="grid" width={GRID} height={GRID} patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r="18" className="grid-dot" /></pattern></defs>
        <rect className="paper" width={sheet.width} height={sheet.height} />
        <rect x={area.x} y={area.y} width={area.right - area.x} height={area.bottom - area.y} fill="url(#grid)" stroke="none" />
        <g className="frame"><Shapes shapes={frame} />{images.map((m, i) => <image key={i} x={m.x} y={m.y} width={m.w} height={m.h} href={m.data} preserveAspectRatio="none" />)}</g>
        {rails.map(({ rail, shapes }) => <Element key={rail.id} id={rail.id} kind="rail" shapes={shapes} selected={selection.has(rail.id)} peer={marks.get(rail.id)} hit={[[rail.x1, rail.y], [rail.x2, rail.y]]} box={null} />)}
        {[...shown.connections.values()].map((c) => {
          const path = routes.paths.get(c.id);
          return path && <Element key={c.id} id={c.id} kind="connection" shapes={connectionShapes(c, path, (c.potentialId && potentials.get(c.potentialId)?.name.value) || '', coreLabel(c.coreId, snap.index), styles.get(c.id), looks.get(c.id), codes.get(c.id))} selected={selection.has(c.id)} peer={marks.get(c.id)} hit={path} box={null} />;
        })}
        {[...shown.junctions.values()].map((j) => {
          // Ein Abgriff, der zugleich Verzweigung ist, trägt nur deren Punkt.
          const shapes = branchAt.has(j.pos.join()) ? [] : junctionShapes(shown, potentials, j, degrees.get(j.id) === 1, wireColorTable);
          return <Element key={j.id} id={j.id} kind="junction" shapes={shapes} selected={selection.has(j.id)} peer={marks.get(j.id)} hit={null} box={[j.pos[0] - 120, j.pos[1] - 120, 240, 240]} />;
        })}
        <g className="branches"><Shapes shapes={branches} /></g>
        {[...shown.placements.values()].map((p) => {
          const symbol = symbols.get(p.symbol);
          const shapes = placementShapes(p, symbol, placementTag(p, devices, snap.project.terminals), placementRating(p, devices), coilRefAt(snap.project.annotations.get(p.id)), placementPurpose(p, devices));
          return <Element key={p.id} id={p.id} kind="placement" shapes={shapes} selected={selection.has(p.id)} peer={marks.get(p.id)} hit={null} box={bounds((symbol ?? UNKNOWN_SYMBOL).geometry.length ? placementShapes(p, symbol, '') : shapes)} />;
        })}
        {[...shown.texts.values()].map((t) => <Element key={t.id} id={t.id} kind="text" shapes={[{ t: 'text', at: t.pos, text: t.text, size: t.size, anchor: 'start' }]} selected={selection.has(t.id)} peer={marks.get(t.id)} hit={null} box={[t.pos[0] - 50, t.pos[1] - t.size, Math.max(500, t.text.length * t.size * 0.55), t.size * 1.3]} />)}
        {marked.map(([id, at]) => <circle key={id} className="comment-mark" data-testid="comment-mark" cx={at[0] + 400} cy={at[1] - 400} r={180}><title>{T.comments}</title></circle>)}
        <g className="annotations">
          {[...shown.placements.values()].flatMap((p) => (snap.project.annotations.get(p.id) ?? []).map((a, i) => (
            <g key={`${p.id}${i}`} className={a.jump ? `note ${a.kind} link` : `note ${a.kind}`} data-testid="note"
              onPointerDown={(e) => {
                // Ohne Sprungziel gehört der Hinweis nur beim Auswählen sich selbst; sonst gilt der Klick der Zeichnung.
                if (e.button !== 0 || (!a.jump && (snap.readOnly || tool.name !== 'select' || nav.picking))) return;
                e.stopPropagation();
                // Bearbeitbar: ziehen verschiebt, ein Klick springt weiterhin zum Ziel.
                if (snap.readOnly || tool.name !== 'select' || nav.picking) { if (a.jump) nav.jump(a.jump.pageId, a.jump.placementId); return; }
                host.current!.focus();
                grabLabel(p.id, a.key, world(e), e, a.jump);
              }}>
              <Shapes shapes={[placeLabel(a.shape, a.key, p)]} />
            </g>)))}
          {rails.flatMap(({ rail, jumps }) => jumps.map(({ shape, to }) => (
            <g key={`${rail.id}${to.pageId}`} className="note ref link" data-testid="rail-ref"
              onPointerDown={(e) => { e.stopPropagation(); if (e.button === 0) nav.jump(to.pageId, to.railId); }}>
              <Shapes shapes={[shape]} />
            </g>)))}
        </g>
        <g className="overlay">
          {crossing && <g ref={cross} className="crosshair" data-testid="crosshair"><line y2={sheet.height} /><line x2={sheet.width} /></g>}
          {previewPath && <polyline className="preview" data-testid="wire-preview" points={previewPath.map((p) => p.join(',')).join(' ')} />}
          {planned?.pairs.map((pair, i) => <polyline key={i} className="preview" data-testid="pole-preview" points={route(pair.from.at, dirOf(pair.from.target), pair.to.at, dirOf(pair.to.target), pair.via).map((p) => p.join(',')).join(' ')} />)}
          {missing.map((at, i) => <circle key={i} className="pole-missing" data-testid="pole-missing" cx={at[0]} cy={at[1]} r={180} />)}
          {skipped.map((pole, i) => <circle key={i} className="pole-skipped" data-testid="pole-skipped" cx={pole.at[0]} cy={pole.at[1]} r={180} />)}
          {fullAt.map(([x, y], i) => (
            <g key={i} className="pin-full" data-testid="pin-full">
              <circle cx={x} cy={y} r={180} />
              {i === 0 && <text x={x + 300} y={y - 250} fontSize={13 / view.scale}>{T.pinFull}</text>}
            </g>))}
          {railGhost && <g className="ghost"><Shapes shapes={railGhost} /></g>}
          {hover && hover.target.type !== 'free' && !hoverFull && <circle className="snap" cx={hover.at[0]} cy={hover.at[1]} r={150} />}
          {ghostShapes && <g className="ghost"><Shapes shapes={ghostShapes} /></g>}
          {resizable && (['x1', 'x2'] as const).map((end) => (
            <rect key={end} className="rail-end" data-testid="rail-end" aria-label={T.railEnd} x={resizable[end] - grip / 2} y={resizable.y - grip / 2} width={grip} height={grip}
              onPointerDown={(e) => { if (e.button !== 0) return; e.stopPropagation(); host.current!.focus(); start({ type: 'resize', id: resizable.id, end, x: resizable[end] }, e); }} />))}
          {gesture?.type === 'box' && <rect className="box" x={Math.min(gesture.start[0], gesture.end[0])} y={Math.min(gesture.start[1], gesture.end[1])} width={Math.abs(gesture.end[0] - gesture.start[0])} height={Math.abs(gesture.end[1] - gesture.start[1])} />}
          {peers.map((peer) => peer.drag && peer.selected?.map((id) => {
            const el = model.placements.get(id) ?? model.texts.get(id);
            return el && <rect key={`${peer.clientId}${id}`} className="peer-mark" x={el.pos[0] + peer.drag![0] - 500} y={el.pos[1] + peer.drag![1] - 750} width={1000} height={1500} style={{ stroke: peer.color }} />;
          }))}
          {peers.map((peer) => peer.cursor && (
            <g key={peer.clientId} className="cursor" data-testid={`cursor-${peer.name}`} transform={`translate(${peer.cursor[0]} ${peer.cursor[1]}) scale(${1 / view.scale})`} style={{ color: peer.color }}>
              <path d="M0 0L0 15L4 11L10 11Z" fill="currentColor" stroke="white" strokeWidth="1" />
              <text x="10" y="24" fontSize="12" fill="currentColor" stroke="none">{peer.name}</text>
            </g>))}
        </g>
      </svg>
      {(missing.length > 0 || skipped.length > 0) && <div className="pole-hints" data-testid="pole-hints" role="status">
        {missing.length > 0 && <p>{T.polesMissing(missing.length)}</p>}
        {skipped.length > 0 && <p>{T.polesSkipped}</p>}
      </div>}
    </div>
    {menu && <QuickMenu session={session} snap={snap} state={state} placementId={menu.id} at={menu.at} focusPurpose={menu.fresh === true} onClose={() => setMenu(null)} onAll={() => document.querySelector(`[aria-label="${T.properties}"]`)?.scrollIntoView()} />}
    </>
  );
}
type Element_ = globalThis.Element;
const segments = (path: Pt[]) => path.slice(1).map((b, i) => [path[i]!, b] as const);
