import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  symbolFunction, placementTag, coreLabel, sheetImages, add, branchShapes, connect, connectionRoute, connectionShapes, createText, drawingArea, extractFragment, GRID, insertFragment, junctionDegrees, junctionShapes, moveElements, nearestOnPolyline,
  orientElements, placementShapes, railShapes, removeElements, resolveEndpoint, route, SHEETS, sheetShapes, snap as toGrid, snapPoint, T, transform, UNKNOWN_SYMBOL, wireColors, wirePath, wireStyles,
  type Fragment, type Id, type PageModel, type Pt, type Rot, type Shape, type TitleInfo, type WireTarget,
} from '@voltaro/shared';
import type { ProjectSession, Snapshot } from '../session';
import { Element, Shapes } from './elements';
import type { PageState } from './usePage';

interface View { x: number; y: number; scale: number }
type Gesture =
  | { type: 'pan'; screen: Pt; view: View }
  | { type: 'move'; start: Pt; delta: Pt; ids: Id[] }
  | { type: 'box'; start: Pt; end: Pt; add: boolean };

let clipboard: Fragment | null = null;

/** Verschiebt eine Vorschau lokal; ins Dokument geschrieben wird erst beim Loslassen. */
function shifted(model: PageModel, ids: Set<Id>, delta: Pt): PageModel {
  const move = <E extends { id: Id; pos: Pt }>(map: Map<Id, E>) => new Map([...map].map(([id, e]) => [id, ids.has(id) ? { ...e, pos: add(e.pos, delta) } : e]));
  const connections = new Map([...model.connections].map(([id, c]) => {
    const both = [c.a, c.b].every((e) => ids.has('junction' in e ? e.junction : e.placement));
    return [id, both ? { ...c, via: c.via.map((p) => add(p, delta)) } : c];
  }));
  return { ...model, placements: move(model.placements), junctions: move(model.junctions), texts: move(model.texts), connections };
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
interface Props { session: ProjectSession; snap: Snapshot; state: PageState; title: TitleInfo; nav: Navigation }

export function Canvas({ session, snap, state, title, nav }: Props) {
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
  const [wire, setWire] = useState<{ from: WireTarget; at: Pt; via: Pt[] } | null>(null);
  const [rotation, setRotation] = useState<Rot>(0);
  const space = useRef(false);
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
      const scale = Math.min(0.5, Math.max(0.005, v.scale * Math.exp(-e.deltaY * 0.0015)));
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

  const shown = useMemo(() => (gesture?.type === 'move' ? shifted(model, new Set(gesture.ids), gesture.delta) : model), [model, gesture]);

  /** Worauf eine Leitung an dieser Stelle trifft. */
  const targetAt = (at: Pt): { target: WireTarget; at: Pt } => {
    const tolerance = Math.max(160, 8 / live.current.scale);
    const near = (p: Pt) => Math.hypot(p[0] - at[0], p[1] - at[1]);
    let best: { target: WireTarget; at: Pt; d: number } | null = null;
    const offer = (target: WireTarget, p: Pt, d = near(p)) => { if (d <= tolerance && (!best || d < best.d)) best = { target, at: p, d }; };
    for (const p of model.placements.values()) for (const pin of symbols.get(p.symbol)?.pins ?? []) offer({ type: 'pin', placement: p.id, pin: pin.id }, resolveEndpoint(model, symbols, { placement: p.id, pin: pin.id })!.pos);
    for (const j of model.junctions.values()) offer({ type: 'junction', id: j.id }, j.pos);
    if (!best) for (const c of model.connections.values()) {
      const path = connectionRoute(model, symbols, c);
      const hit = path && nearestOnPolyline(path, at);
      if (hit) offer({ type: 'wire', connection: c.id, point: hit.point }, hit.point, hit.distance);
    }
    const found = best as { target: WireTarget; at: Pt } | null;
    return found ?? { target: { type: 'free', point: snapPoint(at) }, at: snapPoint(at) };
  };

  const finishWire = (to: WireTarget) => {
    if (!wire) return;
    session.insert(() => connect(handle.doc, session.ctx, symbols, wire.from, to, wire.via, { indexDoc: session.doc, terminals: snap.project.terminals }) ?? { applied: { label: '', changes: [] } });
    setWire(null);
  };

  const insert = (fragment: Fragment, at: Pt) => session.insert(() => insertFragment({ indexDoc: session.doc, locationDoc: location.doc, pageDoc: handle.doc, locationId: page.locationId, pageId: page.id }, session.ctx, fragment, at));
  const ghost = tool.name === 'place' ? { ...tool.fragment, placements: tool.fragment.placements.map((p) => (tool.fragment.placements.length === 1 ? { ...p, rot: rotation } : p)) } : null;

  const down = (e: React.PointerEvent) => {
    host.current!.focus();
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
    if (tool.name === 'place' && ghost) { insert(ghost, snapPoint(at)); return; }
    if (tool.name === 'text') {
      const made = session.insert(() => createText(handle.doc, session.ctx, snapPoint(at), T.newText));
      if (made) { select([made.id]); setTool({ name: 'select' }); }
      return;
    }
    if (tool.name === 'wire') {
      const hit = targetAt(at);
      if (!wire) setWire({ from: hit.target, at: hit.at, via: [] });
      else if (hit.target.type !== 'free' || e.detail === 2) finishWire(hit.target);
      else setWire({ ...wire, via: [...wire.via, hit.at] });
      return;
    }
    const id = (e.target as Element_).closest('[data-id]')?.getAttribute('data-id');
    if (!id) { start({ type: 'box', start: at, end: at, add: e.shiftKey }, e); return; }
    const next = new Set(selection);
    if (e.shiftKey) { if (next.has(id)) next.delete(id); else next.add(id); select(next); return; }
    if (!next.has(id)) { next.clear(); next.add(id); select(next); }
    if (!snap.readOnly) start({ type: 'move', start: at, delta: [0, 0], ids: [...next] }, e);
  };
  const start = (g: Gesture, e: React.PointerEvent) => { gestureRef.current = g; setGesture(g); host.current!.setPointerCapture(e.pointerId); };
  const update = (g: Gesture | null) => { gestureRef.current = g; setGesture(g); };

  const lastSent = useRef(0);
  const move = (e: React.PointerEvent) => {
    const g = gestureRef.current;
    if (g?.type === 'pan') {
      preview({ ...g.view, x: g.view.x - (e.clientX - g.screen[0]) / g.view.scale, y: g.view.y - (e.clientY - g.screen[1]) / g.view.scale }, view);
      return;
    }
    const at = world(e);
    if (tool.name !== 'select') setCursor(at);
    if (g?.type === 'move') {
      const d: Pt = [toGrid(at[0] - g.start[0]), toGrid(at[1] - g.start[1])];
      if (d[0] !== g.delta[0] || d[1] !== g.delta[1]) { update({ ...g, delta: d }); handle.present('drag', d); }
    } else if (g?.type === 'box') update({ ...g, end: at });
    if (performance.now() - lastSent.current > 50) { lastSent.current = performance.now(); handle.present('cursor', at); }
  };

  const up = () => {
    const g = gestureRef.current;
    update(null);
    if (g?.type === 'move') { handle.present('drag', null); session.run(() => moveElements(handle.doc, session.ctx, g.ids, g.delta)); }
    if (g?.type === 'box') {
      const [x1, x2] = [g.start[0], g.end[0]].sort((a, b) => a - b), [y1, y2] = [g.start[1], g.end[1]].sort((a, b) => a - b);
      const inside = (p: Pt) => p[0] >= x1! && p[0] <= x2! && p[1] >= y1! && p[1] <= y2!;
      const found = [
        ...[...model.placements.values(), ...model.junctions.values(), ...model.texts.values()].filter((el) => inside(el.pos)).map((el) => el.id),
        ...[...model.connections.values()].filter((c) => connectionRoute(model, symbols, c)?.every(inside)).map((c) => c.id),
      ];
      select(g.add ? [...selection, ...found] : found);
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
      else if (command && key === 'c' && ids.length) { done(); clipboard = extractFragment(model, symbols, ids, devices); }
      else if (command && key === 'v' && clipboard && !snap.readOnly) { done(); setRotation(0); setTool({ name: 'place', fragment: clipboard, label: T.paste }); }
      else if (command && key === 'a') { done(); select([...model.placements.keys(), ...model.connections.keys(), ...model.junctions.keys(), ...model.texts.keys()]); }
      else if (command || e.altKey) return;
      else if (key === 'f') { done(); adjusted.current = false; fit(size.w, size.h); }
      else if (snap.readOnly) return;
      else if (key === 'w') { done(); setTool({ name: 'wire' }); }
      else if (key === 't') { done(); setTool({ name: 'text' }); }
      else if (key === 'v') { done(); setWire(null); setTool({ name: 'select' }); }
      else if (key === 'r' || key === 'x') {
        done();
        if (tool.name === 'place') setRotation((r) => ((r + 90) % 360) as Rot);
        else if (ids.length) session.run(() => orientElements(handle.doc, session.ctx, ids, key === 'r' ? 'rotate' : 'mirror'));
      } else if ((key === 'delete' || key === 'backspace') && ids.length) { done(); session.run(() => removeElements(handle.doc, session.ctx, ids)); }
      else if (key === 'enter' && wire) { done(); finishWire({ type: 'free', point: snapPoint(cursor) }); }
      else if (key.startsWith('arrow') && ids.length) {
        done();
        const d: Record<string, Pt> = { arrowleft: [-GRID, 0], arrowright: [GRID, 0], arrowup: [0, -GRID], arrowdown: [0, GRID] };
        session.run(() => moveElements(handle.doc, session.ctx, ids, d[key]!));
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); };
  });
  useEffect(() => { if (tool.name !== 'wire') setWire(null); }, [tool.name]);

  const sheet = SHEETS[page.format];
  const frame = useMemo(() => sheetShapes(page.format, state.paths, title, state.rows), [page.format, state.paths, title, state.rows]);
  const images = useMemo(() => sheetImages(page.format, title), [page.format, title]);
  const marks = new Map<Id, string>();
  for (const peer of peers) for (const id of peer.selected ?? []) marks.set(id, peer.color);
  const degrees = junctionDegrees(shown);
  const potentials = snap.index.potentials;
  const styles = useMemo(() => wireStyles(shown, potentials), [shown, potentials]);
  const colors = useMemo(() => wireColors(shown, potentials), [shown, potentials]);
  // Schienen mit Fortsetzung; die Verweise springen wie Querverweise zur Nachbarseite.
  const rails = [...shown.rails.values()].map((rail) => {
    const next = snap.project.continuation(rail.id);
    const shapes = railShapes(rail, potentials.get(rail.potentialId), next);
    const jumps = shapes.flatMap((s) => (s.t === 'text' && s.to ? [{ shape: s, to: s.to === next.left?.pageId ? next.left : next.right! }] : []));
    return { rail, shapes: shapes.filter((s) => !(s.t === 'text' && s.to)), jumps };
  });
  // Offene Kommentare am Element.
  const marked = [...new Set(snap.comments.flatMap((c) => (c.pageId === page.id && !c.doneAt && c.elementId ? [c.elementId] : [])))].flatMap((id): [Id, Pt][] => {
    const element = shown.placements.get(id) ?? shown.texts.get(id) ?? shown.junctions.get(id);
    if (element) return [[id, element.pos]];
    const connection = shown.connections.get(id);
    const path = connection && connectionRoute(shown, symbols, connection);
    return path ? [[id, path[Math.floor(path.length / 2)]!]] : [];
  });
  const area = drawingArea(page.format);
  const hover = tool.name === 'wire' ? targetAt(cursor) : null;
  const ghostShapes = ghost ? [
    ...ghost.placements.flatMap((p) => placementShapes({ id: p.ref, pos: add(p.pos, snapPoint(cursor)), rot: p.rot, mirror: p.mirror, symbol: p.symbol, deviceId: null, locationId: null }, ghost.symbols.find((s) => `${s.id}@${s.version}` === p.symbol) ?? UNKNOWN_SYMBOL, '')),
    ...ghost.connections.flatMap((c): Shape[] => {
      const end = (e: (typeof c)['a']): Pt | null => {
        if ('junction' in e) return ghost.junctions.find((j) => j.ref === e.junction)?.pos ?? null;
        const p = ghost.placements.find((x) => x.ref === e.placement);
        const pin = p && ghost.symbols.find((s) => `${s.id}@${s.version}` === p.symbol)?.pins.find((x) => x.id === e.pin);
        return p && pin ? add(p.pos, transform([pin.x, pin.y], p.rot, p.mirror)) : null;
      };
      const a = end(c.a), b = end(c.b), o = snapPoint(cursor);
      return a && b ? [{ t: 'line', pts: route(add(a, o), null, add(b, o), null, c.via.map((p) => add(p, o))) }] : [];
    }),
  ] : null;

  return (
    <div className={`canvas tool-${tool.name}`} ref={host} tabIndex={0} data-testid="canvas" aria-label={T.sheet} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onPointerLeave={() => handle.present('cursor', null)}>
      <svg ref={svg} width={size.w} height={size.h} viewBox={`${view.x} ${view.y} ${size.w / view.scale} ${size.h / view.scale}`} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"
        data-view={`${view.x},${view.y},${view.scale}`}>
        <defs><pattern id="grid" width={GRID} height={GRID} patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r="18" className="grid-dot" /></pattern></defs>
        <rect className="paper" width={sheet.width} height={sheet.height} />
        <rect x={area.x} y={area.y} width={area.right - area.x} height={area.bottom - area.y} fill="url(#grid)" stroke="none" />
        <g className="frame"><Shapes shapes={frame} />{images.map((m, i) => <image key={i} x={m.x} y={m.y} width={m.w} height={m.h} href={m.data} preserveAspectRatio="none" />)}</g>
        {rails.map(({ rail, shapes }) => <Element key={rail.id} id={rail.id} kind="rail" shapes={shapes} selected={selection.has(rail.id)} peer={marks.get(rail.id)} hit={[[rail.x1, rail.y], [rail.x2, rail.y]]} box={null} />)}
        {[...shown.connections.values()].map((c) => {
          const path = wirePath(shown, symbols, potentials, c);
          return path && <Element key={c.id} id={c.id} kind="connection" shapes={connectionShapes(c, path, (c.potentialId && potentials.get(c.potentialId)?.name.value) || '', coreLabel(c.coreId, snap.index), styles.get(c.id), colors.get(c.id))} selected={selection.has(c.id)} peer={marks.get(c.id)} hit={path} box={null} />;
        })}
        {[...shown.junctions.values()].map((j) => {
          const shapes = junctionShapes(shown, potentials, j, degrees.get(j.id) === 1);
          return <Element key={j.id} id={j.id} kind="junction" shapes={shapes} selected={selection.has(j.id)} peer={marks.get(j.id)} hit={null} box={[j.pos[0] - 120, j.pos[1] - 120, 240, 240]} />;
        })}
        <g className="branches"><Shapes shapes={branchShapes(shown, symbols, colors)} /></g>
        {[...shown.placements.values()].map((p) => {
          const symbol = symbols.get(p.symbol);
          const shapes = placementShapes(p, symbol, placementTag(p, devices, snap.project.terminals));
          return <Element key={p.id} id={p.id} kind="placement" shapes={shapes} selected={selection.has(p.id)} peer={marks.get(p.id)} hit={null} box={bounds((symbol ?? UNKNOWN_SYMBOL).geometry.length ? placementShapes(p, symbol, '') : shapes)} />;
        })}
        {[...shown.texts.values()].map((t) => <Element key={t.id} id={t.id} kind="text" shapes={[{ t: 'text', at: t.pos, text: t.text, size: t.size, anchor: 'start' }]} selected={selection.has(t.id)} peer={marks.get(t.id)} hit={null} box={[t.pos[0] - 50, t.pos[1] - t.size, Math.max(500, t.text.length * t.size * 0.55), t.size * 1.3]} />)}
        {marked.map(([id, at]) => <circle key={id} className="comment-mark" data-testid="comment-mark" cx={at[0] + 400} cy={at[1] - 400} r={180}><title>{T.comments}</title></circle>)}
        <g className="annotations">
          {[...shown.placements.keys()].flatMap((id) => (snap.project.annotations.get(id) ?? []).map((a, i) => (
            <g key={`${id}${i}`} className={a.jump ? `note ${a.kind} link` : `note ${a.kind}`} data-testid="note"
              onPointerDown={a.jump ? (e) => { e.stopPropagation(); if (e.button === 0) nav.jump(a.jump!.pageId, a.jump!.placementId); } : undefined}>
              <Shapes shapes={[a.shape]} />
            </g>)))}
          {rails.flatMap(({ rail, jumps }) => jumps.map(({ shape, to }) => (
            <g key={`${rail.id}${to.pageId}`} className="note ref link" data-testid="rail-ref"
              onPointerDown={(e) => { e.stopPropagation(); if (e.button === 0) nav.jump(to.pageId, to.railId); }}>
              <Shapes shapes={[shape]} />
            </g>)))}
        </g>
        <g className="overlay">
          {wire && hover && <polyline className="preview" points={route(wire.at, wire.from.type === 'pin' ? resolveEndpoint(model, symbols, wire.from)?.dir ?? null : null, hover.at, hover.target.type === 'pin' ? resolveEndpoint(model, symbols, hover.target)?.dir ?? null : null, wire.via).map((p) => p.join(',')).join(' ')} />}
          {hover && hover.target.type !== 'free' && <circle className="snap" cx={hover.at[0]} cy={hover.at[1]} r={150} />}
          {ghostShapes && <g className="ghost"><Shapes shapes={ghostShapes} /></g>}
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
    </div>
  );
}
type Element_ = globalThis.Element;
