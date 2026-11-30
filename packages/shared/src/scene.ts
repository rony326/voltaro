import { transform, type Pt } from './geometry';
import type { PageFormat } from './entities';
import { branchPoints, connectionRoute, FRAME, SHEETS, UNKNOWN_SYMBOL, type Connection, type Device, type PageModel, type Placement } from './page';
import type { Id } from './ids';
import type { Cable, Core, Potential } from './index-doc';
import { titleBlock, type Image } from './layout';
import { DEFAULT_TITLE, type Logo, type TitleCell } from './project-data';
import type { Terminal } from './terminals';
import type { Shape, SymbolDef } from './symbols';

/** Gemeinsame Formen für Bildschirm (SVG) und PDF. */
export const LINE_WIDTH = 35;
export const FONT_FAMILY = 'Liberation Sans';

export function arcPath({ c, r, from, to }: Extract<Shape, { t: 'arc' }>): string {
  const at = (deg: number) => `${(c[0] + r * Math.cos((deg * Math.PI) / 180)).toFixed(1)} ${(c[1] + r * Math.sin((deg * Math.PI) / 180)).toFixed(1)}`;
  const sweep = ((to - from) % 360 + 360) % 360;
  return `M ${at(from)} A ${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${at(to)}`;
}

function transformShape(s: Shape, p: Placement, along = false): Shape {
  const at = (q: Pt): Pt => { const [x, y] = transform(q, p.rot, p.mirror); return [x + p.pos[0], y + p.pos[1]]; };
  if (s.t === 'line') return { ...s, pts: s.pts.map(at) };
  if (s.t === 'circle') return { ...s, c: at(s.c) };
  if (s.t === 'arc') {
    const flip = (a: number) => (p.mirror ? 180 - a : a);
    const [from, to] = p.mirror ? [flip(s.to), flip(s.from)] : [s.from, s.to];
    return { ...s, c: at(s.c), from: from + p.rot, to: to + p.rot };
  }
  const swap = s.anchor === 'start' ? 'end' : 'start';
  if (!along) return { ...s, at: at(s.at), anchor: p.mirror && s.anchor !== 'middle' ? swap : s.anchor }; // Text bleibt aufrecht.
  // Beschriftungen eines Gerätekastens drehen mit, bleiben aber von links oder unten lesbar.
  const { vertical, ...rest } = s;
  const [dx, dy] = transform(vertical ? [0, -1] : [1, 0], p.rot, p.mirror);
  const turned = dx === 0;
  const reversed = turned ? dy > 0 : dx < 0;
  return { ...rest, ...(turned ? { vertical: true } : {}), at: at(s.at), anchor: reversed && s.anchor !== 'middle' ? swap : s.anchor };
}

/** Symbol samt Anschlussbezeichnungen und Kennzeichen. */
export function placementShapes(p: Placement, symbol: SymbolDef | undefined, tag: string): Shape[] {
  const s = symbol ?? UNKNOWN_SYMBOL;
  const shapes = s.geometry.map((g) => transformShape(g, p, s.pinLabels === 'none'));
  for (const pin of s.pins) {
    const name = p.pinNames?.[pin.id]?.value ?? pin.name;
    // Klemmen zeigen ihre Nummer im Kennzeichen; die Anschlüsse 1 und 2 nur, wenn sie benannt sind.
    if (!name || ((!s.letter || p.terminalId || s.pinLabels === 'none') && !p.pinNames?.[pin.id])) continue;
    const inward = { up: [0, 180], down: [0, -40], left: [100, -40], right: [-100, -40] }[pin.dir];
    shapes.push(transformShape({ t: 'text', at: [pin.x + 50 + inward[0]!, pin.y + inward[1]!], text: name, size: 180, anchor: 'start' }, p));
  }
  if (tag && s.tagAt) shapes.push(transformShape({ t: 'text', at: s.tagAt.at, text: tag, size: 300, anchor: s.tagAt.anchor }, p));
  return shapes;
}

export function connectionShapes(c: Connection, path: Pt[], potential = '', core = ''): Shape[] {
  const shapes: Shape[] = [{ t: 'line', pts: path }];
  const label = [potential, core, c.number.value, c.color, c.crossSection && `${c.crossSection} mm²`].filter(Boolean).join(' ');
  if (label) {
    let best = 0, length = -1;
    for (let i = 0; i + 1 < path.length; i++) {
      const l = Math.abs(path[i + 1]![0] - path[i]![0]) + Math.abs(path[i + 1]![1] - path[i]![1]);
      if (l > length) [best, length] = [i, l];
    }
    const a = path[best]!, b = path[best + 1]!;
    const mx = Math.round((a[0] + b[0]) / 2), my = Math.round((a[1] + b[1]) / 2);
    shapes.push(a[0] === b[0]
      ? { t: 'text', at: [mx - 60, my], text: label, size: 180, anchor: 'middle', vertical: true } // von unten nach oben lesbar
      : { t: 'text', at: [mx, my - 60], text: label, size: 180, anchor: 'middle' });
  }
  return shapes;
}

/** `-W1/3` an einer mit einer Kabelader belegten Verbindung. */
export function coreLabel(coreId: Id | null | undefined, index: { cables: Map<Id, Cable>; cores: Map<Id, Core> } | undefined): string {
  const core = coreId ? index?.cores.get(coreId) : undefined;
  return core && !core.deleted ? `${index!.cables.get(core.cableId)?.tag.value ?? '?'}/${core.name.value}${core.color ? ` ${core.color}` : ''}` : '';
}

/** Kennzeichen an einem Symbol: `-K1`, bei Klemmen `-X1:3`. */
export function placementTag(p: Placement, devices: Map<Id, Device>, terminals?: Map<Id, Terminal>): string {
  if (!p.deviceId) return '';
  const tag = devices.get(p.deviceId)?.tag.value ?? '?';
  if (!p.terminalId) return tag;
  const terminal = terminals?.get(p.terminalId);
  return `${tag}:${terminal && !terminal.deleted ? terminal.number.value : '?'}`;
}

export interface TitleInfo {
  project: string; plant: string; location: string; pageNumber: string; pageName: string;
  /** Projektfelder, Blattfolge, Dokumentart und Vorlage; ohne Angabe gilt die Standardvorlage. */
  fields?: Record<string, string>; sheet?: string; docType?: string; template?: TitleCell[]; logo?: Logo | null;
}

export const titleValues = (t: TitleInfo): Record<string, string> => ({
  ...t.fields, project: t.project, plant: t.plant, location: t.location, page: t.pageNumber, pageName: t.pageName, sheet: t.sheet ?? '', docType: t.docType ?? 'Stromlaufplan',
});

/** Blattrahmen, Pfadraster und Schriftfeld. */
export function sheetShapes(format: PageFormat, paths: number, title: TitleInfo): Shape[] {
  const { width, height } = SHEETS[format];
  const [x1, y1, x2, y2] = [FRAME.left, FRAME.top, width - FRAME.right, height - FRAME.bottom];
  const header = y1 + FRAME.pathHeader, block = y2 - FRAME.titleBlock;
  const shapes: Shape[] = [
    { t: 'line', closed: true, w: 50, pts: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]] },
    { t: 'line', w: 50, pts: [[x1, block], [x2, block]] },
  ];
  if (paths > 0) shapes.push({ t: 'line', w: 25, pts: [[x1, header], [x2, header]] });
  for (let i = 0; i < paths; i++) {
    const left = Math.round(x1 + ((x2 - x1) * i) / paths), right = Math.round(x1 + ((x2 - x1) * (i + 1)) / paths);
    if (i > 0) shapes.push({ t: 'line', w: 25, pts: [[left, y1], [left, header]] });
    shapes.push({ t: 'text', at: [Math.round((left + right) / 2), header - 130], text: String(i + 1), size: 300, anchor: 'middle' });
  }
  shapes.push(...titleBlock(format, title.template ?? DEFAULT_TITLE, titleValues(title), title.logo ?? null).shapes);
  return shapes;
}

/** Bilder eines Blatts (das Logo im Schriftfeld). */
export const sheetImages = (format: PageFormat, title: TitleInfo): Image[] => titleBlock(format, title.template ?? DEFAULT_TITLE, titleValues(title), title.logo ?? null).images;

export interface PageContent {
  model: PageModel; symbols: Map<string, SymbolDef>; devices: Map<Id, Device>; format: PageFormat; paths: number; title: TitleInfo;
  /** Querverweise und Beschriftungen aus der projektweiten Auswertung. */
  annotations?: { get(id: Id): { shape: Shape }[] | undefined };
  potentials?: Map<Id, Potential>;
  terminals?: Map<Id, Terminal>;
  cables?: { cables: Map<Id, Cable>; cores: Map<Id, Core> };
}

/** Alle Formen einer Seite. */
export function pageShapes({ model, symbols, devices, format, paths, title, annotations, potentials, terminals, cables }: PageContent): Shape[] {
  const shapes = sheetShapes(format, paths, title);
  for (const c of model.connections.values()) {
    const path = connectionRoute(model, symbols, c);
    if (path) shapes.push(...connectionShapes(c, path, (c.potentialId && potentials?.get(c.potentialId)?.name.value) || '', coreLabel(c.coreId, cables)));
  }
  for (const c of branchPoints(model, symbols)) shapes.push({ t: 'circle', c, r: 70, fill: true });
  for (const p of model.placements.values()) {
    shapes.push(...placementShapes(p, symbols.get(p.symbol), placementTag(p, devices, terminals)));
    for (const a of annotations?.get(p.id) ?? []) shapes.push(a.shape);
  }
  for (const t of model.texts.values()) shapes.push({ t: 'text', at: t.pos, text: t.text, size: t.size, anchor: 'start' });
  return shapes;
}
