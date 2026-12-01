import { simplify, transform, type Dir, type Pt } from './geometry';
import type { LineStyle, PageFormat } from './entities';
import { branchPoints, byAge, connectionRoute, endpointKey, FRAME, netPotentials, pathEdges, pinLoops, resolveEndpoint, rowEdges, SHEETS, UNKNOWN_SYMBOL, type Connection, type Device, type Endpoint, type Junction, type PageModel, type Placement, type Rail } from './page';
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
      // Schräge Enden tragen keine Beschriftung, solange es ein gerades Stück gibt.
      const l = axisOf(path[i]!, path[i + 1]!) === null ? 0 : Math.abs(path[i + 1]![0] - path[i]![0]) + Math.abs(path[i + 1]![1] - path[i]![1]);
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

// ---------------------------------------------------------------- Durchschlaufen an Anschlüssen
const axisOf = (a: Pt, b: Pt): 0 | 1 | null => (a[1] === b[1] && a[0] !== b[0] ? 0 : a[0] === b[0] && a[1] !== b[1] ? 1 : null);
/** Einheitsrichtung eines rechtwinkligen Teilstücks. */
const heading = (a: Pt, b: Pt): Pt => [Math.sign(b[0] - a[0]) + 0, Math.sign(b[1] - a[1]) + 0];
const move = (p: Pt, ...steps: [Pt, number][]): Pt => steps.reduce<Pt>(([x, y], [d, n]) => [x + d[0] * n, y + d[1] * n], p);
const DIRECTION: Record<Dir, Pt> = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };

/** Erstes Teilstück eines Wegs ab einem Anschluss: Richtung, Länge und Abbiegerichtung danach (`null` = gerade). */
function departure(path: Pt[]): { d: Pt; length: number; turn: Pt | null } | null {
  const [p, c, q] = path;
  if (!p || !c || axisOf(p, c) === null) return null;
  const axis = axisOf(p, c)!;
  if (q && axisOf(c, q) !== 1 - axis) return null;
  return { d: heading(p, c), length: Math.abs(c[axis] - p[axis]), turn: q ? heading(c, q) : null };
}

/**
 * Weg ab einem durchgeschlauften Anschluss (erster Punkt): Das erste Teilstück rückt zur Seite und läuft auf den
 * letzten 2,5 mm schräg ein. Mit Abbiegung rückt es dorthin, wohin die Leitung abbiegt, und der Rest bleibt. Eine
 * gerade Leitung läuft daneben und springt 2,5 mm vor dem anderen Ende rechtwinklig zurück; führt sie an einen
 * durchgeschlauften Abgriff (`toRail`), läuft sie links daneben und dort wie jeder Abgriff schräg nach rechts ein.
 * `taken` merkt sich je Anschluss, was belegt ist: Weitere Leitungen rücken um je 2,5 mm weiter.
 */
function loopStart(path: Pt[], pinDir: Dir, taken: Taken, toRail: boolean): Pt[] {
  const leave = departure(path);
  if (!leave) return path;
  const { d, length, turn } = leave;
  const p = path[0]!, end = path[1]!;
  const rail = !turn && toRail && d[0] === 0;
  // Gerade: seitlich zum Anschluss nach aussen, an der Schiene nach links, sonst auf die weniger belegte Seite.
  const outward = DIRECTION[pinDir];
  const first: Pt = d[0] === 0 ? [1, 0] : [0, 1];
  const second: Pt = [-first[0] + 0, -first[1] + 0];
  const sides = rail ? [second] : outward[0] * d[0] + outward[1] * d[1] === 0 ? [outward] : [first, second];
  const looped = (s: Pt) => taken.looped.get(`${d.join()}|${s.join()}`) ?? 0;
  const load = (s: Pt) => looped(s) + Number(taken.turning.has(`${d.join()}|${s.join()}`));
  const side = turn ?? sides.reduce((best, s) => (load(s) < load(best) ? s : best));
  const nth = looped(side) + 1;
  taken.looped.set(`${d.join()}|${side.join()}`, nth);
  if (!turn) {
    const depth = Math.min(LOOP, Math.floor(length / 2));
    const offset = nth * LOOP;
    const back = Math.min(LOOP, length - depth);
    const into = rail ? [move(end, [d, -depth], [side, offset])] : [move(end, [d, -back], [side, offset]), move(end, [d, -back])];
    return simplify([p, move(p, [d, depth], [side, offset]), ...into, end]);
  }
  const next = path[2]!;
  const room = Math.abs(next[0] - end[0]) + Math.abs(next[1] - end[1]);
  const offset = Math.min(nth * LOOP, room);
  // Verliefe das Querstück auf dem einer anderen Leitung dieses Anschlusses, rückt es näher zum Anschluss.
  const corner = `${d.join()}|${side.join()}|${length}`;
  const after = path[3];
  const overlaps = taken.corners.has(corner) && after !== undefined && axisOf(next, after) === axisOf(p, end) && length - offset >= LOOP
    && (heading(next, after).join() === d.join() || Math.abs(after[0] - next[0]) + Math.abs(after[1] - next[1]) > offset);
  const back = overlaps ? offset : 0;
  const depth = Math.min(LOOP, length - back);
  const rest = back ? [move(next, [d, -back]), ...path.slice(3)] : path.slice(2);
  return simplify([p, move(p, [d, depth], [side, offset]), move(end, [side, offset], [d, -back]), ...rest]);
}

/** Was an einem Anschluss belegt ist, je Richtung: durchgeschlaufte je Seite, Abbiegungen und Querstücke. */
interface Taken { looped: Map<string, number>; turning: Set<string>; corners: Set<string> }

/** Wege aller Leitungen mit den schrägen Enden an Anschlüssen; senkrechte Abgriffe biegt erst `wirePaths` ab. */
function loopedRoutes(model: PageModel, symbols: Map<string, SymbolDef>, potentials: Map<Id, Potential> | undefined) {
  const loops = pinLoops(model, symbols);
  const paths = new Map<Id, Pt[]>();
  const connections = [...model.connections.values()].sort(byAge);
  const pins = new Map<string, Taken>();
  const takenAt = (e: Endpoint) => {
    let entry = pins.get(endpointKey(e));
    if (!entry) pins.set(endpointKey(e), (entry = { looped: new Map(), turning: new Set(), corners: new Set() }));
    return entry;
  };
  const railLoop = (e: Endpoint) => 'junction' in e && tapOf(model, potentials, model.junctions.get(e.junction)) === 'loop';
  const cornerOf = (leave: NonNullable<ReturnType<typeof departure>>, turn: Pt) => `${leave.d.join()}|${turn.join()}|${leave.length}`;
  // Erst die normal geführten Enden: Sie belegen Seiten und Querstücke.
  for (const c of connections) {
    const path = connectionRoute(model, symbols, c);
    if (!path) continue;
    paths.set(c.id, path);
    for (const end of ['a', 'b'] as const) {
      if (!('placement' in c[end]) || loops.get(c.id)?.includes(end)) continue;
      const leave = departure(end === 'a' ? path : [...path].reverse());
      if (!leave?.turn) continue;
      const taken = takenAt(c[end]);
      taken.corners.add(cornerOf(leave, leave.turn));
      taken.turning.add(`${leave.d.join()}|${leave.turn.join()}`);
    }
  }
  for (const c of connections) {
    for (const end of loops.get(c.id) ?? []) {
      const forward = end === 'a';
      const path = paths.get(c.id)!;
      const oriented = forward ? path : [...path].reverse();
      const taken = takenAt(c[end]);
      const leave = departure(oriented);
      const made = loopStart(oriented, resolveEndpoint(model, symbols, c[end])!.dir!, taken, railLoop(c[forward ? 'b' : 'a']));
      if (leave?.turn) taken.corners.add(cornerOf(leave, leave.turn));
      paths.set(c.id, forward ? made : made.reverse());
    }
  }
  return { paths, railLoop, loops };
}

/**
 * Wege aller Leitungen wie gezeichnet: schräg an Anschlüssen, an denen sie durchgeschlauft sind, und an
 * durchgeschlauften Abgriffen. Leitungen ohne Ende fehlen.
 */
export function wirePaths(model: PageModel, symbols: Map<string, SymbolDef>, potentials: Map<Id, Potential> | undefined): Map<Id, Pt[]> {
  const { paths, railLoop } = loopedRoutes(model, symbols, potentials);
  for (const [id, route] of paths) {
    const c = model.connections.get(id)!;
    let path = route;
    if (railLoop(c.b)) path = tapPath(path);
    if (railLoop(c.a)) path = tapPath([...path].reverse()).reverse();
    paths.set(id, path);
  }
  return paths;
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
export function branchShapes(model: PageModel, symbols: Map<string, SymbolDef>, colors: Map<Id, string>, potentials?: Map<Id, Potential>): Shape[] {
  const { paths, loops } = loopedRoutes(model, symbols, potentials);
  const at = new Map<string, string>();
  for (const [id, color] of colors) {
    const c = model.connections.get(id);
    const path = c && connectionRoute(model, symbols, c);
    for (const p of [...(path ?? []), ...(paths.get(id) ?? [])]) if (!at.has(p.join())) at.set(p.join(), color);
  }
  let points = branchPoints(model, symbols);
  if (loops.size) {
    // Gezählt wird, wie gezeichnet ist. Ein Abzweig an einem Verbindungspunkt behält seinen Punkt in jedem Fall.
    const junctions = new Set([...model.junctions.values()].map((j) => j.pos.join()));
    const all = new Map([...points.filter((p) => junctions.has(p.join())), ...branchPoints(model, symbols, paths)].map((p) => [p.join(), p]));
    points = [...all.values()];
  }
  return points.map((c): Shape => { const color = at.get(c.join()); return { t: 'circle', c, r: 70, fill: true, ...(color ? { color } : {}) }; });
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
  const columns = pathEdges(format, paths);
  for (let i = 0; i < paths; i++) {
    const left = columns[i]!, right = columns[i + 1]!;
    if (i > 0) shapes.push({ t: 'line', w: 25, pts: [[left, y1], [left, header]] });
    shapes.push({ t: 'text', at: [Math.round((left + right) / 2), header - 130], text: String(i + 1), size: 300, anchor: 'middle' });
  }
  // Zeilen links vom Rahmen, damit keine Zeichnung verschoben wird.
  if (rows > 0) {
    const band = x1 - ROW_BAND, mid = Math.round((band + x1) / 2);
    shapes.push({ t: 'line', w: 25, pts: [[band, header], [band, block]] });
    const edges = rowEdges(format, rows);
    for (const [i, y] of edges.entries()) {
      shapes.push({ t: 'line', w: 25, pts: [[band, y], [x1, y]] });
      if (i < rows) {
        const next = edges[i + 1]!;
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
  const routes = wirePaths(model, symbols, potentials);
  for (const c of model.connections.values()) {
    const path = routes.get(c.id);
    if (path) shapes.push(...connectionShapes(c, path, (c.potentialId && potentials?.get(c.potentialId)?.name.value) || '', coreLabel(c.coreId, cables), styles.get(c.id), colors.get(c.id)));
  }
  const branches = branchShapes(model, symbols, colors, potentials);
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
