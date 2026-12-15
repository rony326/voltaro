/** Front-Seite im Editor: Gehäuse und Ausschnitte zeichnen und bearbeiten, Geräte aus dem Schrank setzen. */
import { useMemo, useState } from 'react';
import {
  combine, createCutout, createPanel, CUTOUT_SHAPES, cutoutShapes, freezeSymbol, FRONT22, frontLabelShapes, PANEL_KINDS, panelShapes, placeFrontDevice, placementShapes,
  resizeCutout, resizePanel, setPlain, snapPoint, symbolKey, T, widen, type CutoutShape, type Device, type Id, type PageModel, type Placement, type Pt, type Shape, type SymbolDef,
} from '@voltaro/shared';
import type { ProjectSession, Snapshot } from '../session';
import { ValueInput } from '../ValueInput';
import { Element, Shapes } from './elements';
import { cabinetDevices, drawnArea, mmText, mmValue } from './front-state';
import { viewBox } from './Palette';
import type { PageState, Tool } from './usePage';

type FrontTool = Extract<Tool, { name: 'front' }>;

/** Darstellung eines Frontgeräts wie im PDF (`pageShapes`): Zeichnung in echten Massen, Linien und Beschriftung in Papiergrösse. */
export const frontPlacementShapes = (p: Placement, symbol: SymbolDef | undefined, device: Device | undefined, scale: number): Shape[] =>
  [...widen(placementShapes(p, symbol, ''), scale), ...frontLabelShapes(p, device, symbol, scale)];

/** Gehäuse und Ausschnitte als wählbare Elemente; angefasst werden Gehäuse an ihrem Rand, Ausschnitte auf ihrer Fläche. */
export function Areas({ model, scale, selection, marks }: { model: PageModel; scale: number; selection: ReadonlySet<Id>; marks: Map<Id, string> }) {
  return <>
    {[...model.panels.values()].map((p) => {
      const [x, y] = p.pos;
      const outline: Pt[] = [[x, y], [x + p.w, y], [x + p.w, y + p.h], [x, y + p.h], [x, y]];
      return <Element key={p.id} id={p.id} kind="panel" shapes={widen(panelShapes(p), scale)} selected={selection.has(p.id)} peer={marks.get(p.id)} hit={outline} box={null} />;
    })}
    {[...model.cutouts.values()].map((c) => (
      <Element key={c.id} id={c.id} kind="cutout" shapes={widen(cutoutShapes(c), scale)} selected={selection.has(c.id)} peer={marks.get(c.id)} hit={null} box={[c.pos[0] - c.w / 2, c.pos[1] - c.h / 2, c.w, c.h]} />
    ))}
  </>;
}

/** Vorschau beim Aufziehen und beim Setzen eines Frontgeräts. */
export function frontGhost(tool: Tool, cursor: Pt, draw: { start: Pt; end: Pt } | null, scale: number): Shape[] | null {
  if (tool.name === 'front') return widen(placementShapes({ id: '', pos: snapPoint(cursor), rot: 0, mirror: false, symbol: symbolKey(tool.symbol), deviceId: null, locationId: null }, tool.symbol, ''), scale);
  if (!draw || (tool.name !== 'panel' && tool.name !== 'cutout')) return null;
  const area = tool.name === 'panel' ? drawnArea('panel', draw.start, draw.end) : drawnArea('cutout', draw.start, draw.end);
  if (!area) return null;
  return widen('kind' in area ? panelShapes({ id: '', ...area }) : cutoutShapes({ id: '', ...area }), scale);
}

/** Legt nach dem Aufziehen Gehäuse oder Ausschnitt an; liefert die neue Id. */
export function drawArea(session: ProjectSession, state: PageState, tool: 'panel' | 'cutout', start: Pt, end: Pt): Id | null {
  const doc = state.handle.doc;
  if (tool === 'panel') {
    const area = drawnArea('panel', start, end);
    return area ? session.insert(() => createPanel(doc, session.ctx, area))?.id ?? null : null;
  }
  const area = drawnArea('cutout', start, end);
  return area ? session.insert(() => createCutout(doc, session.ctx, area))?.id ?? null : null;
}

/** Setzt das Betriebsmittel mit der gewählten Ansicht; das Symbol wird wie beim Platzieren aus der Palette ins Projekt übernommen. */
export function placeOnFront(session: ProjectSession, state: PageState, tool: FrontTool, at: Pt): Id | null {
  // Steht das Gerät inzwischen schon hier (etwa von einer anderen Person gesetzt), lehnt der Befehl ab; dann nichts tun.
  if ([...state.model.placements.values()].some((p) => p.deviceId === tool.deviceId)) return null;
  const made = session.insert(() => {
    freezeSymbol(session.doc, tool.symbol);
    return placeFrontDevice(state.handle.doc, session.ctx, { symbol: symbolKey(tool.symbol), deviceId: tool.deviceId, locationId: tool.locationId, pos: snapPoint(at) });
  });
  return made?.id ?? null;
}

/** Eigenschaften eines Gehäuses oder Ausschnitts: Art bzw. Form und Masse in Millimetern. */
export function AreaDetails({ session, snap, state, id }: { session: ProjectSession; snap: Snapshot; state: PageState; id: Id }) {
  const [problem, setProblem] = useState(false);
  const panel = state.model.panels.get(id), cutout = state.model.cutouts.get(id);
  const area = panel ?? cutout;
  if (!area) return null;
  const { doc } = state.handle;
  const readOnly = snap.readOnly;
  const round = cutout?.shape === 'round';
  const resize = (w: number, h: number) => session.run(() => (panel ? resizePanel(doc, session.ctx, id, w, h) : resizeCutout(doc, session.ctx, id, w, h)));
  const size = (field: 'w' | 'h', label: string) => (
    <label className="plain">{label}<ValueInput label={label} value={mmText(area[field])} readOnly={readOnly} onSave={(text) => {
      const v = mmValue(text);
      setProblem(v === null);
      if (v === null) return;
      if (round) resize(v, v);
      else resize(field === 'w' ? v : area.w, field === 'h' ? v : area.h);
    }} /></label>
  );
  const setShape = (shape: CutoutShape) => session.run(() => {
    const changed = setPlain(doc, session.ctx, { kind: 'cutouts', id, field: 'shape' }, shape);
    // Rund heisst gleich breit wie hoch.
    return shape === 'round' && area.w !== area.h ? combine(T.cutoutShape, changed, resizeCutout(doc, session.ctx, id, area.w, area.w)) : changed;
  });
  return <>
    {panel && <label className="plain">{T.panelKind}<select aria-label={T.panelKind} value={panel.kind} disabled={readOnly}
      onChange={(e) => session.run(() => setPlain(doc, session.ctx, { kind: 'panels', id, field: 'kind' }, e.target.value))}>
      {PANEL_KINDS.map((k) => <option key={k} value={k}>{T.panelKindNames[k]}</option>)}
    </select></label>}
    {cutout && <label className="plain">{T.cutoutShape}<select aria-label={T.cutoutShape} value={cutout.shape} disabled={readOnly} onChange={(e) => setShape(e.target.value as CutoutShape)}>
      {CUTOUT_SHAPES.map((s) => <option key={s} value={s}>{T.cutoutShapeNames[s]}</option>)}
    </select></label>}
    {size('w', round ? T.diameterMm : T.widthMm)}
    {!round && size('h', T.heightMm)}
    {problem && <p className="hint" role="alert">{T.sizeOnGrid}</p>}
    <p className="muted">{T.positionMm(mmText(area.pos[0]), mmText(area.pos[1]))}</p>
  </>;
}

/**
 * «Gerät aus dem Schrank» in der Palette einer Front: Betriebsmittel des Schranks, die noch nicht auf dieser Seite stehen,
 * je mit der vorgeschlagenen Ansicht (`frontSuggestions`); jede andere Ansicht lässt sich wählen.
 */
export function CabinetDevices({ snap, state, onPick }: { snap: Snapshot; state: PageState; onPick: (tool: FrontTool) => void }) {
  const [chosen, setChosen] = useState<Record<Id, string>>({});
  const { project } = snap;
  const list = useMemo(() => cabinetDevices(project.devices.values(), state.page.locationId, state.model, (id) => project.byDevice.get(id)?.[0]?.placement.s),
    [project, state.page.locationId, state.model]);
  const { tool } = state;
  return (
    <div className="cabinet-devices" role="group" aria-label={T.cabinetDevices}>
      <p className="muted">{list.length ? T.cabinetDevicesHint : T.noCabinetDevices}</p>
      {list.map(({ device, suggestions }) => {
        const view = chosen[device.id] ?? suggestions[0] ?? '';
        const symbol = FRONT22.find((s) => s.id === view);
        const tag = device.tag.value || '?';
        const label = device.data?.label?.value ?? '';
        const others = FRONT22.filter((s) => !suggestions.includes(s.id));
        return (
          <div className="cabinet-device" key={device.id}>
            <button className={tool.name === 'front' && tool.deviceId === device.id ? 'symbol active' : 'symbol'} disabled={!symbol} title={label || undefined}
              onClick={() => { if (symbol) onPick({ name: 'front', deviceId: device.id, locationId: device.locationId, symbol, label: tag }); }}>
              {symbol && <svg viewBox={viewBox(symbol)} aria-hidden="true" stroke="currentColor" fill="none"><Shapes shapes={symbol.geometry} /></svg>}
              <span>{tag}{label && ` ${label}`}</span>
            </button>
            <select aria-label={`${T.frontView} ${tag}`} value={view} onChange={(e) => setChosen({ ...chosen, [device.id]: e.target.value })}>
              {!suggestions.length && <option value="">{T.noFrontSuggestion}</option>}
              {[...FRONT22.filter((s) => suggestions.includes(s.id)), ...others].map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        );
      })}
    </div>
  );
}
