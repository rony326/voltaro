import { transform, type Pt } from './geometry';
import type { LineStyle, PageFormat } from './entities';
import { branchPoints, connectionRoute, FRAME, netPotentials, SHEETS, UNKNOWN_SYMBOL, type Connection, type Device, type Junction, type PageModel, type Placement, type Rail } from './page';
import type { Id } from './ids';
import type { Cable, Core, Potential } from './index-doc';
import { titleBlock, type Image } from './layout';
import { DEFAULT_TITLE, type Logo, type TitleCell } from './project-data';
import type { RailContinuation } from './refs';
import type { Terminal } from './terminals';
import type { Shape, SymbolDef } from './symbols';

/** Gemeinsame Formen für Bildschirm (SVG) und PDF. */
export const LINE_WIDTH = 35;
export const FONT_FAMILY = 'Liberation Sans';
/** Breite des Zeilenbands im Heftrand. */
const ROW_BAND = 500;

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

export function connectionShapes(c: Connection, path: Pt[], potential = '', core = '', style: LineStyle = 'solid', color?: string): Shape[] {
  const dash = lineDash(style);
  const shapes: Shape[] = [{ t: 'line', pts: path, ...(dash ? { dash } : {}), ...(color ? { color } : {}) }];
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

// ---------------------------------------------------------------- Schienen und Abgriffe
type Dash = Extract<Shape, { t: 'line' }>['dash'];
export const lineDash = (style: LineStyle | undefined): Dash => (style === 'dash' ? true : style === 'dashdot' ? 'dashdot' : undefined);
/** Strichmuster in 1/100 mm für Bildschirm und PDF. */
export const dashPattern = (dash: Dash): number[] | null => (dash === 'dashdot' ? [400, 100, 50, 100] : dash ? [150, 100] : null);

/** Länge des schrägen Endes einer durchgeschlauften Leitung. */
const LOOP = 250;

/**
 * Leitung, die am Ende des Wegs auf eine Schiene trifft, durchgeschlauft: Die letzten 2,5 mm laufen schräg nach
 * rechts. Nur bei senkrechtem Einlauf von mindestens dieser Länge; sonst bleibt der Weg.
 */
export function tapPath(path: Pt[]): Pt[] {
  const end = path.at(-1), before = path.at(-2);
  if (!end || !before || before[0] !== end[0] || Math.abs(end[1] - before[1]) < LOOP) return path;
  const start: Pt = [end[0], end[1] - Math.sign(end[1] - before[1]) * LOOP];
  const head = Math.abs(end[1] - before[1]) === LOOP ? path.slice(0, -1) : [...path.slice(0, -1), start];
  return [...head, [end[0] + LOOP, end[1]]];
}

/** Abgriffart einer Schiene, `null` ohne lebende Schiene. */
function tapOf(model: PageModel, potentials: Map<Id, Potential> | undefined, j: Junction | undefined): 'dot' | 'loop' | null {
  const rail = j?.railId ? model.rails.get(j.railId) : undefined;
  return rail ? (potentials?.get(rail.potentialId)?.tap ?? 'dot') : null;
}

/** Punkt am Abgriff in der Farbe der Schiene; ohne Schiene ein offenes Ende (`open`) als Kreis. */
export function junctionShapes(model: PageModel, potentials: Map<Id, Potential> | undefined, j: Junction, open = false): Shape[] {
  const tap = tapOf(model, potentials, j);
  const color = j.railId ? potentials?.get(model.rails.get(j.railId)?.potentialId ?? '')?.color : null;
  if (tap) return tap === 'dot' ? [{ t: 'circle', c: j.pos, r: 70, fill: true, ...(color ? { color } : {}) }] : [];
  return open ? [{ t: 'circle', c: j.pos, r: 70 }] : [];
}

/** Weg einer Leitung wie gezeichnet: an durchgeschlauften Abgriffen mit schrägem Ende. */
export function wirePath(model: PageModel, symbols: Map<string, SymbolDef>, potentials: Map<Id, Potential> | undefined, c: Connection): Pt[] | null {
  let path = connectionRoute(model, symbols, c);
  if (!path) return null;
  const loop = (e: Connection['a']) => 'junction' in e && tapOf(model, potentials, model.junctions.get(e.junction)) === 'loop';
  if (loop(c.b)) path = tapPath(path);
  if (loop(c.a)) path = tapPath([...path].reverse()).reverse();
  return path;
}

/**
 * Linienart je Leitung, nur wo sie nicht durchgezogen ist: Leitungen im Netz einer Schiene bis zum nächsten Gerät,
 * dahinter das von Hand gesetzte Potenzial. Widersprüchliche Netze bleiben durchgezogen.
 */
export function wireStyles(model: PageModel, potentials: Map<Id, Potential> | undefined): Map<Id, LineStyle> {
  const result = new Map<Id, LineStyle>();
  if (!potentials) return result;
  for (const [id, potentialId] of netPotentials(model)) {
    const style = potentials.get(potentialId)?.style;
    if (style && style !== 'solid') result.set(id, style);
  }
  return result;
}

/**
 * Farbe je Leitung, nur wo sie nicht schwarz ist: die eigene Linienfarbe, sonst die Farbe des Potenzials ihres Netzes.
 * Widersprüchliche Netze bleiben schwarz. Die Aderfarbe färbt nichts.
 */
export function wireColors(model: PageModel, potentials: Map<Id, Potential> | undefined): Map<Id, string> {
  const result = new Map<Id, string>();
  const nets = netPotentials(model);
  for (const c of model.connections.values()) {
    const potential = nets.get(c.id);
    const color = c.lineColor ?? (potential ? potentials?.get(potential)?.color : null);
    if (color) result.set(c.id, color);
  }
  return result;
}

/** Verzweigungspunkte; ein Punkt auf einer farbigen Leitung erhält deren Farbe. */
export function branchShapes(model: PageModel, symbols: Map<string, SymbolDef>, colors: Map<Id, string>): Shape[] {
  const at = new Map<string, string>();
  for (const [id, color] of colors) {
    const c = model.connections.get(id);
    const path = c && connectionRoute(model, symbols, c);
    for (const p of path ?? []) if (!at.has(p.join())) at.set(p.join(), color);
  }
  return branchPoints(model, symbols).map((c): Shape => { const color = at.get(c.join()); return { t: 'circle', c, r: 70, fill: true, ...(color ? { color } : {}) }; });
}

const ARROW = 300, REF_GAP = 100, REF_SIZE = 220;

/**
 * Schiene in ihrer Linienart mit dem Potenzialnamen am linken Ende. Hat sie eine Fortsetzung, steht dort ein Pfeil
 * in Flussrichtung und der Verweis; dessen Text trägt die Nachbarseite als Sprungziel.
 */
export function railShapes(rail: Rail, potential: Potential | undefined, c: RailContinuation): Shape[] {
  const { y } = rail;
  const x1 = Math.min(rail.x1, rail.x2), x2 = Math.max(rail.x1, rail.x2);
  const dash = lineDash(potential?.style);
  const color = potential?.color ? { color: potential.color } : {};
  const shapes: Shape[] = [
    { t: 'line', pts: [[x1, y], [x2, y]], ...(dash ? { dash } : {}), ...color },
    { t: 'text', at: [x1 + 100, y - 80], text: potential?.name.value || '?', size: REF_SIZE, anchor: 'start', ...color },
  ];
  const arrow = (tip: number): Shape => ({ t: 'line', closed: true, fill: true, pts: [[tip, y], [tip - ARROW, y - 120], [tip - ARROW, y + 120]], ...color });
  const baseline = y + Math.round(REF_SIZE * 0.35);
  if (c.left) shapes.push(arrow(x1), { t: 'text', at: [x1 - ARROW - REF_GAP, baseline], text: c.left.text, size: REF_SIZE, anchor: 'end', to: c.left.pageId });
  if (c.right) shapes.push(arrow(x2 + ARROW), { t: 'text', at: [x2 + ARROW + REF_GAP, baseline], text: c.right.text, size: REF_SIZE, anchor: 'start', to: c.right.pageId });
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

/** Blattrahmen, Pfadraster, Zeilen im Heftrand (nur mit `rows`) und Schriftfeld. */
export function sheetShapes(format: PageFormat, paths: number, title: TitleInfo, rows = 0): Shape[] {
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
  // Zeilen links vom Rahmen, damit keine Zeichnung verschoben wird.
  if (rows > 0) {
    const band = x1 - ROW_BAND, mid = Math.round((band + x1) / 2);
    shapes.push({ t: 'line', w: 25, pts: [[band, header], [band, block]] });
    for (let i = 0; i <= rows; i++) {
      const y = Math.round(header + ((block - header) * i) / rows);
      shapes.push({ t: 'line', w: 25, pts: [[band, y], [x1, y]] });
      if (i < rows) {
        const next = Math.round(header + ((block - header) * (i + 1)) / rows);
        shapes.push({ t: 'text', at: [mid, Math.round((y + next) / 2) + 105], text: String.fromCharCode(65 + i), size: 300, anchor: 'middle' });
      }
    }
  }
  shapes.push(...titleBlock(format, title.template ?? DEFAULT_TITLE, titleValues(title), title.logo ?? null).shapes);
  return shapes;
}

/** Bilder eines Blatts (das Logo im Schriftfeld). */
export const sheetImages = (format: PageFormat, title: TitleInfo): Image[] => titleBlock(format, title.template ?? DEFAULT_TITLE, titleValues(title), title.logo ?? null).images;

export interface PageContent {
  model: PageModel; symbols: Map<string, SymbolDef>; devices: Map<Id, Device>; format: PageFormat; paths: number; title: TitleInfo;
  /** Zeilen im Heftrand, 0 = keine. */
  rows?: number;
  /** Fortsetzungen der Schienen aus der projektweiten Auswertung. */
  continuation?: (railId: Id) => RailContinuation;
  /** Querverweise und Beschriftungen aus der projektweiten Auswertung. */
  annotations?: { get(id: Id): { shape: Shape }[] | undefined };
  potentials?: Map<Id, Potential>;
  terminals?: Map<Id, Terminal>;
  cables?: { cables: Map<Id, Cable>; cores: Map<Id, Core> };
}

/** Alle Formen einer Seite. */
export function pageShapes({ model, symbols, devices, format, paths, title, rows = 0, continuation, annotations, potentials, terminals, cables }: PageContent): Shape[] {
  const shapes = sheetShapes(format, paths, title, rows);
  for (const r of model.rails.values()) shapes.push(...railShapes(r, potentials?.get(r.potentialId), continuation?.(r.id) ?? {}));
  const styles = wireStyles(model, potentials), colors = wireColors(model, potentials);
  for (const c of model.connections.values()) {
    const path = wirePath(model, symbols, potentials, c);
    if (path) shapes.push(...connectionShapes(c, path, (c.potentialId && potentials?.get(c.potentialId)?.name.value) || '', coreLabel(c.coreId, cables), styles.get(c.id), colors.get(c.id)));
  }
  const branches = branchShapes(model, symbols, colors);
  const taken = new Set(branches.map((p) => (p.t === 'circle' ? p.c.join() : '')));
  shapes.push(...branches);
  for (const j of model.junctions.values()) if (!taken.has(j.pos.join())) shapes.push(...junctionShapes(model, potentials, j));
  for (const p of model.placements.values()) {
    shapes.push(...placementShapes(p, symbols.get(p.symbol), placementTag(p, devices, terminals)));
    for (const a of annotations?.get(p.id) ?? []) shapes.push(a.shape);
  }
  for (const t of model.texts.values()) shapes.push({ t: 'text', at: t.pos, text: t.text, size: t.size, anchor: 'start' });
  return shapes;
}
