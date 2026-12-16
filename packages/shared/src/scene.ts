import { simplify, transform, type Dir, type Pt } from './geometry';
import type { LineStyle, PageFormat, PageScale } from './entities';
import { branchPoints, byAge, computeNets, connectionRoute, drawingArea, endpointKey, FRAME, pathEdges, pinLoops, resolveEndpoint, rowEdges, scaleText, SHEETS, UNKNOWN_SYMBOL, type Connection, type Cutout, type Device, type Endpoint, type Junction, type PageModel, type Panel, type Placement, type Rail } from './page';
import { PAGE_TYPE_NAMES, T } from './texts';
import type { Id } from './ids';
import type { Cable, Core, Potential, WireColor } from './index-doc';
import { displayPotentials } from './pass-through';
import { dotColor, potentialLook, wireLooks, type WireLook } from './wire-colors';
import { textWidth, titleBlock, type Image } from './layout';
import { DEFAULT_TITLE, type Logo, type TitleCell } from './project-data';
import type { RailContinuation } from './refs';
import type { Terminal } from './terminals';
import { isBlockBox, isJack, keyFunction, type Shape, type SymbolDef } from './symbols';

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
  // Text bleibt aufrecht. Das Spiegeln an der senkrechten Achse kehrt nur bei waagrechtem Text die Leserichtung um.
  if (!along) return { ...s, at: at(s.at), anchor: p.mirror && !s.vertical && s.anchor !== 'middle' ? swap : s.anchor };
  // Beschriftungen eines Gerätekastens drehen mit, bleiben aber von links oder unten lesbar.
  const { vertical, ...rest } = s;
  const [dx, dy] = transform(vertical ? [0, -1] : [1, 0], p.rot, p.mirror);
  const turned = dx === 0;
  const reversed = turned ? dy > 0 : dx < 0;
  return { ...rest, ...(turned ? { vertical: true } : {}), at: at(s.at), anchor: reversed && s.anchor !== 'middle' ? swap : s.anchor };
}

type Text = Extract<Shape, { t: 'text' }>;

/**
 * Beschriftung mit ihrem Schlüssel, um die gespeicherte Verschiebung der Darstellung versetzt. Die Verschiebung gilt in
 * Blattrichtung und wird nach dem Drehen addiert.
 */
export function placeLabel(shape: Text, key: string, p: Pick<Placement, 'labels'>): Text {
  const d = p.labels?.[key];
  return { ...shape, at: d ? [shape.at[0] + d[0], shape.at[1] + d[1]] : shape.at, label: key };
}

/** Abstand der Kenndaten unter dem Kennzeichen in 1/100 mm. */
export const RATING_GAP = 350;

/** Platz für den Namen im Kästchen eines Klemmenblocks in 1/100 mm. */
const BLOCK_INNER = 450;
/** Name mittig im Kästchen, immer waagrecht; lange Namen werden kleiner (bis 1,5 mm) und zuletzt mit «…» gekürzt. */
function blockName(p: Pick<Placement, 'pos'>, name: string): Text {
  let size = 250;
  while (size > 150 && textWidth(name, size) > BLOCK_INNER) size -= 25;
  let text = name;
  if (textWidth(text, size) > BLOCK_INNER) {
    const cut = [...name];
    while (cut.length > 1 && textWidth(`${cut.join('')}…`, size) > BLOCK_INNER) cut.pop();
    text = `${cut.join('')}…`;
  }
  return { t: 'text', at: [p.pos[0], p.pos[1] + Math.round(size * 0.35)], text, size, anchor: 'middle' };
}

/** Längste Zeile der Kenndaten beim Umbruch nach Wörtern. */
export const RATING_LINE = 12;

/** Umbruch nach Wörtern auf höchstens `max` Zeichen je Zeile (zu lange Wörter bleiben ganz). */
export function wrapWords(text: string, max = RATING_LINE): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines.length - 1;
    if (last >= 0 && lines[last]!.length + 1 + word.length <= max) lines[last] += ` ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** Kenndaten in Zeilen: bei « / » je Teil eine Zeile, sonst Umbruch nach Wörtern (zu lange Wörter bleiben ganz). */
export function ratingLines(rating: string): string[] {
  const parts = rating.split(/\s+\/\s+/).map((x) => x.trim()).filter(Boolean);
  return parts.length > 1 ? parts : wrapWords(rating);
}

/** Höchste Zeilenzahl der Funktion am Blatt. */
export const PURPOSE_LINES = 3;

/** Funktion in Zeilen wie die Kenndaten; mehr als `PURPOSE_LINES` Zeilen werden gekürzt, die letzte endet mit «…». */
export function purposeLines(purpose: string): string[] {
  const lines = wrapWords(purpose);
  if (lines.length <= PURPOSE_LINES) return lines;
  return [...lines.slice(0, PURPOSE_LINES - 1), `${lines[PURPOSE_LINES - 1]}…`];
}

/** Symbol samt Anschlussbezeichnungen und Kennzeichen; diese tragen ihren Schlüssel und folgen ihrer Verschiebung. */
export function placementShapes(p: Placement, symbol: SymbolDef | undefined, tag: string, rating = '', clear?: Pt, purpose = ''): Shape[] {
  const s = symbol ?? UNKNOWN_SYMBOL;
  // Texte der Symbolzeichnung (etwa im Gerätekasten) sind keine Beschriftungen und bleiben fest.
  const shapes = s.geometry.map((g) => transformShape(g, p, s.pinLabels === 'none'));
  // Im Kästchen eines Klemmenblocks steht die Klemmennummer (`tag`); Kennzeichen und Zweck gehören dem Block (`refs.ts`).
  if (isBlockBox(p.symbol)) { if (tag) shapes.push(blockName(p, tag)); return shapes; }
  for (const pin of s.pins) {
    const name = p.pinNames?.[pin.id]?.value ?? pin.name;
    // Klemmen zeigen ihre Nummer im Kennzeichen; die Anschlüsse 1 und 2 nur, wenn sie benannt sind.
    if (!name || ((!s.letter || p.terminalId || s.pinLabels === 'none') && !p.pinNames?.[pin.id])) continue;
    const inward = { up: [0, 180], down: [0, -40], left: [100, -40], right: [-100, -40] }[pin.dir];
    shapes.push(placeLabel(transformShape({ t: 'text', at: [pin.x + 50 + inward[0]!, pin.y + inward[1]!], text: name, size: 180, anchor: 'start' }, p) as Text, `pin:${pin.id}`, p));
  }
  if (tag && s.tagAt) {
    const shape = transformShape({ t: 'text', at: s.tagAt.at, text: tag, size: 300, anchor: s.tagAt.anchor }, p) as Text;
    shapes.push(placeLabel(shape, 'tag', p));
    // Kenndaten stehen in Blattrichtung unter dem unverschobenen Kennzeichen, gleiche Schrift, eigene Verschiebung.
    // `clear`: unverschobene Lage des Rückverweises am Kontakt; die Kenndaten rücken darunter.
    // Jede Zeile trägt den Schlüssel `rating`, die Verschiebung gilt für alle gemeinsam.
    const base = Math.max(shape.at[1], clear?.[1] ?? shape.at[1]);
    const lines = rating && !p.terminalId ? ratingLines(rating) : [];
    lines.forEach((text, i) => shapes.push(placeLabel({ ...shape, at: [shape.at[0], base + (i + 1) * RATING_GAP], text }, 'rating', p)));
    // Die Funktion (Verwendungszweck) steht darunter, umgebrochen wie die Kenndaten (höchstens drei Zeilen); alle Zeilen tragen `purpose`.
    const why = purpose && !p.terminalId ? purposeLines(purpose) : [];
    why.forEach((text, i) => shapes.push(placeLabel({ ...shape, at: [shape.at[0], base + (lines.length + i + 1) * RATING_GAP], text }, 'purpose', p)));
  }
  return shapes;
}

/** Längstes gerades Teilstück eines Wegs: Index und Länge. Schräge Stücke zählen 0. */
function longestStraight(path: Pt[]): { index: number; length: number } {
  let index = 0, length = -1;
  for (let i = 0; i + 1 < path.length; i++) {
    // Schräge Enden tragen keine Beschriftung, solange es ein gerades Stück gibt.
    const l = axisOf(path[i]!, path[i + 1]!) === null ? 0 : Math.abs(path[i + 1]![0] - path[i]![0]) + Math.abs(path[i + 1]![1] - path[i]![1]);
    if (l > length) [index, length] = [i, l];
  }
  return { index, length };
}

/**
 * Leitung mit ihrer Beschriftung am längsten geraden Stück. `code`: Farbkürzel, das hier steht (siehe `wireCodes`);
 * ein ausgefülltes Textfeld Aderfarbe steht an seiner Stelle.
 */
export function connectionShapes(c: Connection, path: Pt[], potential = '', core = '', style: LineStyle = 'solid', look: Omit<WireLook, 'code'> = {}, code = ''): Shape[] {
  const dash = lineDash(style);
  const colors = look.color ? { color: look.color, ...(look.color2 ? { color2: look.color2 } : {}) } : {};
  const shapes: Shape[] = [{ t: 'line', pts: path, ...(dash ? { dash } : {}), ...colors }];
  const label = [potential, core, c.number.value, c.color || code, c.crossSection && `${c.crossSection} mm²`].filter(Boolean).join(' ');
  if (label) {
    const best = longestStraight(path).index;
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

/** Länge der Abschnitte einer zweifarbigen durchgezogenen Linie: 3 mm. */
export const COLOR_STEP = 300;
/** Ein Strich einer Linie: Farbe (ohne = schwarz), Strichmuster (`null` = durchgezogen) und dessen Versatz. */
export interface Stroke { color?: string; dash: number[] | null; offset: number }

/**
 * Wie Bildschirm und PDF eine Linie zeichnen. Zweifarbig durchgezogen: die erste Farbe ganz, darüber die zweite in
 * Abschnitten von 3 mm. Zweifarbig gestrichelt: die Striche wechseln die Farbe, die Lücken bleiben. `mono`: alles
 * schwarz im ursprünglichen Muster (Schwarzweiss-PDF).
 */
export function lineStrokes(s: Extract<Shape, { t: 'line' }>, mono = false): Stroke[] {
  const f = s.dashScale ?? 1;
  const pattern = dashPattern(s.dash);
  const dash = pattern && f !== 1 ? pattern.map((v) => v * f) : pattern;
  const base: Stroke = { ...(!mono && s.color ? { color: s.color } : {}), dash, offset: 0 };
  if (mono || !s.color || !s.color2) return [base];
  if (!dash) return [base, { color: s.color2, dash: [COLOR_STEP * f, COLOR_STEP * f], offset: COLOR_STEP * f }];
  // Mit ungerader Zahl von Strichen das Muster verdoppeln, damit jeder Strich abwechselnd gefärbt wird.
  const cycle = (dash.length / 2) % 2 ? [...dash, ...dash] : dash;
  const total = cycle.reduce((a, b) => a + b, 0);
  /** Jeder zweite Strich ab dem Strich `from`; die übrigen werden Lücke. */
  const every = (from: number): number[] => {
    const rotated = [...cycle.slice(2 * from), ...cycle.slice(0, 2 * from)];
    const out: number[] = [];
    for (let i = 0; i < rotated.length; i += 2) {
      if ((i / 2) % 2 === 0) out.push(rotated[i]!, rotated[i + 1]!);
      else out[out.length - 1]! += rotated[i]! + rotated[i + 1]!;
    }
    return out;
  };
  return [{ ...base, dash: every(0) }, { color: s.color2, dash: every(1), offset: total - cycle[0]! - cycle[1]! }];
}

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
export function junctionShapes(model: PageModel, potentials: Map<Id, Potential> | undefined, j: Junction, open = false, wireColors?: Map<Id, WireColor>): Shape[] {
  const tap = tapOf(model, potentials, j);
  const color = j.railId ? dotColor(potentialLook(potentials?.get(model.rails.get(j.railId)?.potentialId ?? ''), wireColors && { wireColors })) : null;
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

/** Mögliche Abstände der verschobenen Spalte: je 2,5 mm weiter, als letzter Ausweg halb so weit. */
const OFFSETS = [1, 2, 3, 4].map((n) => n * LOOP);
const NARROW = LOOP / 2;

/**
 * Mögliche Wege ab einem durchgeschlauften Anschluss (erster Punkt), der beste zuerst: Das erste Teilstück rückt zur
 * Seite und läuft auf den letzten 2,5 mm schräg ein. Mit Abbiegung rückt es zuerst dorthin, wohin die Leitung abbiegt,
 * sonst auf die Gegenseite; der Rest bleibt. Eine gerade Leitung läuft daneben und springt 2,5 mm vor dem anderen Ende
 * rechtwinklig zurück; führt sie an einen durchgeschlauften Abgriff (`toRail`), läuft sie links daneben und dort wie
 * jeder Abgriff schräg nach rechts ein. Belegte Spalten dieses Anschlusses (`taken`) fallen weg.
 */
function* loopStarts(path: Pt[], pinDir: Dir, taken: Taken, toRail: boolean): Generator<{ path: Pt[]; side: string; offset: number }> {
  const leave = departure(path);
  if (!leave) return;
  const { d, length, turn } = leave;
  const p = path[0]!, end = path[1]!;
  const rail = !turn && toRail && d[0] === 0;
  // Gerade: seitlich zum Anschluss nur nach aussen, an der Schiene nur nach links, sonst zuerst die weniger belegte Seite.
  const outward = DIRECTION[pinDir];
  const first: Pt = d[0] === 0 ? [1, 0] : [0, 1];
  const opposite = ([x, y]: Pt): Pt => [-x + 0, -y + 0];
  const key = (s: Pt) => `${d.join()}|${s.join()}`;
  const load = (s: Pt) => (taken.columns.get(key(s))?.size ?? 0) + Number(taken.turning.has(key(s)));
  const sides = turn ? [turn, opposite(turn)] : rail ? [opposite(first)] : outward[0] * d[0] + outward[1] * d[1] === 0 ? [outward]
    : [first, opposite(first)].sort((a, b) => load(a) - load(b));
  const tries = [...sides.flatMap((side) => OFFSETS.map((offset) => ({ side, offset }))), ...sides.map((side) => ({ side, offset: NARROW }))];
  for (const { side, offset } of tries) {
    if (taken.columns.get(key(side))?.has(offset)) continue;
    const column = { side: key(side), offset };
    if (!turn) {
      const depth = Math.min(LOOP, Math.floor(length / 2));
      const back = Math.min(LOOP, length - depth);
      const into = rail ? [move(end, [d, -depth], [side, offset])] : [move(end, [d, -back], [side, offset]), move(end, [d, -back])];
      yield { path: simplify([p, move(p, [d, depth], [side, offset]), ...into, end]), ...column };
      continue;
    }
    const next = path[2]!;
    // Zur Abbiegeseite höchstens so weit, wie das Querstück reicht.
    if (side === turn && offset > Math.abs(next[0] - end[0]) + Math.abs(next[1] - end[1])) continue;
    // Das Querstück kann näher zum Anschluss rücken; zuerst dann, wenn es sonst auf dem einer anderen Leitung läge.
    const after = path[3];
    const movable = (back: number) => after !== undefined && axisOf(next, after) === axisOf(p, end) && length - back >= LOOP
      && (heading(next, after).join() === d.join() || Math.abs(after[0] - next[0]) + Math.abs(after[1] - next[1]) > back);
    const near = movable(offset) ? [offset] : [];
    const backs = taken.corners.has(`${d.join()}|${turn.join()}|${length}`) ? [...near, 0] : [0, ...near];
    for (const back of backs) {
      const depth = Math.min(LOOP, length - back);
      const rest = back ? [move(next, [d, -back]), ...path.slice(3)] : path.slice(2);
      yield { path: simplify([p, move(p, [d, depth], [side, offset]), move(end, [side, offset], [d, -back]), ...rest]), ...column };
    }
  }
}

/** Was an einem Anschluss belegt ist, je Richtung: Spalten je Seite, Abbiegungen und Querstücke. */
interface Taken { columns: Map<string, Set<number>>; turning: Set<string>; corners: Set<string> }

// ---------------------------------------------------------------- Berührungen fremder Wege
type Segment = readonly [Pt, Pt];
const segmentsOf = (path: Pt[]): Segment[] => path.slice(1).map((b, i) => [path[i]!, b] as const);
const area = ([o, a]: Segment, b: Pt) => Math.sign((a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]));
const lies = (p: Pt, s: Segment) => area(s, p) === 0 && [0, 1].every((i) => Math.min(s[0][i]!, s[1][i]!) <= p[i]! && p[i]! <= Math.max(s[0][i]!, s[1][i]!));

/**
 * Wo zwei Teilstücke wie verbunden aussehen: Ein Ende liegt auf dem anderen, oder sie decken sich. Eine reine
 * Kreuzung zählt nicht. Die zurückgegebenen Punkte spannen die Berührung auf.
 */
function contact(x: Segment, y: Segment): Pt[] {
  return apart(boxOf(x), boxOf(y)) ? [] : [...x.filter((p) => lies(p, y)), ...y.filter((p) => lies(p, x))];
}
/** Umschliessendes Rechteck: links, oben, rechts, unten. */
type Box = [number, number, number, number];
const boxOf = (points: readonly Pt[]): Box => points.reduce<Box>(([l, t, r, b], [x, y]) => [Math.min(l, x), Math.min(t, y), Math.max(r, x), Math.max(b, y)], [Infinity, Infinity, -Infinity, -Infinity]);
const apart = (a: Box, b: Box) => a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1];

/** Weg eines Hindernisses: wie gezeichnet und wie er ohne Abschlaufen läge. Anschlüsse sind Teilstücke ohne Länge. */
interface Obstacle { net: number | null; drawn: Segment[]; box: Box; before: Segment[] }
const obstacle = (net: number | null, path: Pt[], logical: Segment[] = []): Obstacle => ({ net, drawn: segmentsOf(path), box: boxOf(path), before: [...logical, ...segmentsOf(path)] });

/**
 * Ob der Weg keinem fremden Netz, keiner Schiene und keinem fremden Anschluss näher kommt als ohne Abschlaufen:
 * Jede Berührung muss es dort schon geben.
 */
function clear(path: Pt[], before: Segment[], net: number, obstacles: Iterable<Obstacle>): boolean {
  const drawn = segmentsOf(path);
  const box = boxOf(path);
  for (const other of obstacles) {
    if (other.net === net || apart(box, other.box)) continue;
    for (const x of drawn) for (const y of other.drawn) {
      const points = contact(x, y);
      if (points.length && !before.some((a) => points.every((p) => lies(p, a))
        && other.before.some((b) => contact(a, b).length > 0 && points.every((p) => lies(p, b))))) return false;
    }
  }
  return true;
}

/**
 * Wege aller Leitungen, wie sie gezeichnet werden: schräg an Anschlüssen, an denen sie durchgeschlauft sind, und an
 * durchgeschlauften Abgriffen. Leitungen ohne Ende fehlen. `looped`: Mindestens eine läuft an einem Anschluss schräg.
 * Eine Leitung, für die neben fremden Netzen kein Platz ist, bleibt auf ihrem Weg und erhält an der Trennstelle den Punkt.
 */
export function wireRoutes(model: PageModel, symbols: Map<string, SymbolDef>, potentials: Map<Id, Potential> | undefined): { paths: Map<Id, Pt[]>; looped: boolean } {
  const loops = pinLoops(model, symbols);
  const connections = [...model.connections.values()].sort(byAge);
  const railLoop = (e: Endpoint) => 'junction' in e && tapOf(model, potentials, model.junctions.get(e.junction)) === 'loop';
  /** Schräge Enden an durchgeschlauften Abgriffen. */
  const tapped = (c: Connection, route: Pt[]) => {
    let path = route;
    if (railLoop(c.b)) path = tapPath(path);
    if (railLoop(c.a)) path = tapPath([...path].reverse()).reverse();
    return path;
  };
  /** Weg je Leitung ohne die schrägen Enden an Abgriffen. */
  const routes = new Map<Id, Pt[]>();
  const paths = new Map<Id, Pt[]>();
  for (const c of connections) {
    const route = connectionRoute(model, symbols, c);
    if (!route) continue;
    routes.set(c.id, route);
    paths.set(c.id, tapped(c, route));
  }
  if (!loops.size) return { paths, looped: false };

  const netOf = new Map<Id, number>();
  const pinNet = new Map<string, number>();
  for (const [i, net] of computeNets(model, symbols).entries()) {
    for (const id of net.connections) netOf.set(id, i);
    for (const p of net.pins) pinNet.set(endpointKey(p), i);
  }
  const wires = new Map<Id, Obstacle>();
  for (const [id, route] of routes) wires.set(id, obstacle(netOf.get(id)!, paths.get(id)!, segmentsOf(route)));
  const fixed: Obstacle[] = [];
  for (const r of model.rails.values()) {
    fixed.push(obstacle(null, [[r.x1, r.y], [r.x2, r.y]]));
  }
  for (const p of model.placements.values()) for (const pin of symbols.get(p.symbol)?.pins ?? []) {
    const key = { placement: p.id, pin: pin.id };
    const at = resolveEndpoint(model, symbols, key)!.pos;
    fixed.push(obstacle(pinNet.get(endpointKey(key)) ?? null, [at, at]));
  }
  const obstacles = [...fixed, ...wires.values()];

  const pins = new Map<string, Taken>();
  const takenAt = (e: Endpoint) => {
    let entry = pins.get(endpointKey(e));
    if (!entry) pins.set(endpointKey(e), (entry = { columns: new Map(), turning: new Set(), corners: new Set() }));
    return entry;
  };
  const cornerOf = (leave: NonNullable<ReturnType<typeof departure>>, turn: Pt) => `${leave.d.join()}|${turn.join()}|${leave.length}`;
  // Erst die normal geführten Enden: Sie belegen Seiten und Querstücke.
  for (const c of connections) {
    const path = routes.get(c.id);
    if (!path) continue;
    for (const end of ['a', 'b'] as const) {
      if (!('placement' in c[end]) || loops.get(c.id)?.includes(end)) continue;
      const leave = departure(end === 'a' ? path : [...path].reverse());
      if (!leave?.turn) continue;
      const taken = takenAt(c[end]);
      taken.corners.add(cornerOf(leave, leave.turn));
      taken.turning.add(`${leave.d.join()}|${leave.turn.join()}`);
    }
  }
  let looped = false;
  // Nach Alter: Wer früher kommt, wählt zuerst; jede weitere Leitung prüft gegen alle Wege, wie sie dann liegen.
  for (const c of connections) {
    for (const end of loops.get(c.id) ?? []) {
      const forward = end === 'a';
      const route = routes.get(c.id)!;
      const oriented = forward ? route : [...route].reverse();
      const taken = takenAt(c[end]);
      const own = wires.get(c.id)!;
      const pinDir = resolveEndpoint(model, symbols, c[end])!.dir!;
      for (const candidate of loopStarts(oriented, pinDir, taken, railLoop(c[forward ? 'b' : 'a']))) {
        const made = forward ? candidate.path : candidate.path.reverse();
        const path = tapped(c, made);
        if (!clear(path, own.before, own.net!, obstacles)) continue;
        taken.columns.set(candidate.side, (taken.columns.get(candidate.side) ?? new Set()).add(candidate.offset));
        const leave = departure(oriented);
        if (leave?.turn) taken.corners.add(cornerOf(leave, leave.turn));
        routes.set(c.id, made);
        paths.set(c.id, path);
        own.drawn = segmentsOf(path);
        own.box = boxOf(path);
        looped = true;
        break;
      }
    }
  }
  return { paths, looped };
}

export const wirePaths = (model: PageModel, symbols: Map<string, SymbolDef>, potentials: Map<Id, Potential> | undefined): Map<Id, Pt[]> =>
  wireRoutes(model, symbols, potentials).paths;

/**
 * Linienart je Leitung, nur wo sie nicht durchgezogen ist: Leitungen im Netz einer Schiene bis zum nächsten Gerät
 * und durch durchgehende Pole weiter (`displayPotentials`), dahinter das von Hand gesetzte Potenzial. Widersprüchliche
 * Netze bleiben durchgezogen.
 */
export function wireStyles(model: PageModel, potentials: Map<Id, Potential> | undefined): Map<Id, LineStyle> {
  const result = new Map<Id, LineStyle>();
  if (!potentials) return result;
  for (const [id, potentialId] of displayPotentials(model)) {
    const style = potentials.get(potentialId)?.style;
    if (style && style !== 'solid') result.set(id, style);
  }
  return result;
}

/**
 * Farbkürzel je Leitung, die es trägt: einmal je zusammenhängender Leitung (über Verbindungspunkte, nicht über Geräte)
 * und Kürzel, an der Leitung mit dem längsten geraden Stück. `on`: Projekteinstellung `wireCodes`.
 */
export function wireCodes(model: PageModel, looks: Map<Id, WireLook>, paths: Map<Id, Pt[]>, on = true): Map<Id, string> {
  const result = new Map<Id, string>();
  if (!on) return result;
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let root = k;
    while (parent.has(root)) root = parent.get(root)!;
    for (let x = k; x !== root;) { const next = parent.get(x)!; parent.set(x, root); x = next; }
    return root;
  };
  for (const c of model.connections.values()) for (const e of [c.a, c.b]) if ('junction' in e) {
    const [x, y] = [find(`c:${c.id}`), find(`j:${e.junction}`)];
    if (x !== y) parent.set(x, y);
  }
  const best = new Map<string, { id: Id; length: number; free: boolean }>();
  for (const c of [...model.connections.values()].sort(byAge)) {
    const code = looks.get(c.id)?.code, path = paths.get(c.id);
    if (!code || !path) continue;
    const key = `${find(`c:${c.id}`)}|${code}`, length = longestStraight(path).length;
    // Ein Text Aderfarbe steht an der Stelle des Kürzels; ein Träger ohne Text geht vor, damit es nicht ganz verschwindet.
    const free = !c.color;
    const found = best.get(key);
    if (!found || (free && !found.free) || (free === found.free && length > found.length)) best.set(key, { id: c.id, length, free });
  }
  for (const [key, { id, free }] of best) if (free || !result.has(id)) result.set(id, key.slice(key.indexOf('|') + 1));
  return result;
}

/** Verzweigungspunkte nach den Wegen aus `wireRoutes`; ein Punkt auf einer farbigen Leitung erhält deren Farbe (`dotColor`). */
export function branchShapes(model: PageModel, symbols: Map<string, SymbolDef>, looks: Map<Id, WireLook>, { paths, looped }: ReturnType<typeof wireRoutes>): Shape[] {
  const at = new Map<string, string>();
  for (const [id, look] of looks) {
    const color = dotColor(look);
    if (!color) continue;
    const c = model.connections.get(id);
    const path = c && connectionRoute(model, symbols, c);
    for (const p of [...(path ?? []), ...(paths.get(id) ?? [])]) if (!at.has(p.join())) at.set(p.join(), color);
  }
  let points = branchPoints(model, symbols);
  if (looped) {
    // Gezählt wird, wie gezeichnet ist. Ein Abzweig an einem Verbindungspunkt behält seinen Punkt in jedem Fall.
    const junctions = new Set([...model.junctions.values()].map((j) => j.pos.join()));
    const all = new Map([...points.filter((p) => junctions.has(p.join())), ...branchPoints(model, symbols, paths)].map((p) => [p.join(), p]));
    points = [...all.values()];
  }
  return points.map((c): Shape => { const color = at.get(c.join()); return { t: 'circle', c, r: 70, fill: true, ...(color ? { color } : {}) }; });
}

const ARROW = 300, REF_GAP = 100, REF_SIZE = 220;

/**
 * Schiene in ihrer Linienart und im Aussehen ihres Potenzials (`potentialLook`, auch zweifarbig) mit dem
 * Potenzialnamen am linken Ende. Hat sie eine Fortsetzung, steht dort ein Pfeil in Flussrichtung und der Verweis;
 * dessen Text trägt die Nachbarseite als Sprungziel.
 */
export function railShapes(rail: Rail, potential: Potential | undefined, c: RailContinuation, wireColors?: Map<Id, WireColor>): Shape[] {
  const { y } = rail;
  const x1 = Math.min(rail.x1, rail.x2), x2 = Math.max(rail.x1, rail.x2);
  const dash = lineDash(potential?.style);
  const look = potentialLook(potential, wireColors && { wireColors });
  const dot = dotColor(look);
  const color = dot ? { color: dot } : {};
  const line = look.color ? { color: look.color, ...(look.color2 ? { color2: look.color2 } : {}) } : {};
  const shapes: Shape[] = [
    { t: 'line', pts: [[x1, y], [x2, y]], ...(dash ? { dash } : {}), ...line },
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

/** Lage des Rückverweises auf die Spule (`coil`) in den Beschriftungen einer Darstellung, falls sie einen zeigt. */
export const coilRefAt = (notes: { shape: { at: Pt }; key: string }[] | undefined): Pt | undefined => notes?.find((n) => n.key === 'coil')?.shape.at;

/** Kenndaten des Betriebsmittels einer Darstellung; leer ohne Betriebsmittel, Wert oder bei Klemmen. */
export function placementRating(p: Placement, devices: Map<Id, Device>): string {
  return p.deviceId && !p.terminalId ? devices.get(p.deviceId)?.data?.rating?.value?.trim() ?? '' : '';
}

/** Verwendungszweck («Funktion») des Betriebsmittels einer Darstellung; leer ohne Betriebsmittel, Wert oder bei Klemmen. */
export function placementPurpose(p: Placement, devices: Map<Id, Device>): string {
  return p.deviceId && !p.terminalId ? devices.get(p.deviceId)?.data?.purpose?.value?.trim() ?? '' : '';
}

/** Kennzeichen an einem Symbol: `-K1`, bei Klemmen `-X1:3`, im Klemmenblock nur die Nummer, an einer Buchse nur das Kennzeichen. */
export function placementTag(p: Placement, devices: Map<Id, Device>, terminals?: Map<Id, Terminal>): string {
  if (!p.deviceId) return '';
  const tag = devices.get(p.deviceId)?.tag.value ?? '?';
  if (!p.terminalId || isJack(p.symbol)) return tag;
  const terminal = terminals?.get(p.terminalId);
  const number = terminal && !terminal.deleted ? terminal.number.value : '?';
  return isBlockBox(p.symbol) ? number : `${tag}:${number}`;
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

/** Bilder eines Blatts (das Logo im Schriftfeld); `scale`: Massstabsnenner der Seite, vergrössert wie `scaleShapes(sheetShapes(…), scale)`. */
export function sheetImages(format: PageFormat, title: TitleInfo, scale: PageScale = 1): Image[] {
  const images = titleBlock(format, title.template ?? DEFAULT_TITLE, titleValues(title), title.logo ?? null).images;
  return scale === 1 ? images : images.map((i) => ({ ...i, x: i.x * scale, y: i.y * scale, w: i.w * scale, h: i.h * scale }));
}

// ---------------------------------------------------------------- Seiten mit Massstab (Front)
/**
 * Zeichenfläche einer Seite in 1/100 mm. Auf Seiten mit Massstab (Front) zeichnet man in echten Massen; Rahmen und Schriftfeld
 * sind dafür `scale`-mal grösser und das Ganze wird beim Ausgeben um denselben Faktor verkleinert (`printScale`).
 */
export const sheetSize = (format: PageFormat, scale: PageScale): { width: number; height: number } =>
  ({ width: SHEETS[format].width * scale, height: SHEETS[format].height * scale });

/**
 * Formen um `k` vergrössert: Punkte, Radien, Schriftgrössen und Linienbreiten (ohne Angabe `LINE_WIDTH`), auf ganze Zahlen gerundet.
 * Strichmuster vergrössern sich über `dashScale` mit. Winkel bleiben. Mit `k = 1` unverändert.
 */
export function scaleShapes(shapes: Shape[], k: number): Shape[] {
  if (k === 1) return shapes;
  const n = (v: number) => Math.round(v * k);
  const pt = ([x, y]: Pt): Pt => [n(x), n(y)];
  return shapes.map((s): Shape => {
    if (s.t === 'text') return { ...s, at: pt(s.at), size: n(s.size) };
    if (s.t === 'line') return { ...s, pts: s.pts.map(pt), w: n(s.w ?? LINE_WIDTH), ...(s.dash ? { dashScale: (s.dashScale ?? 1) * k } : {}) };
    return { ...s, c: pt(s.c), r: n(s.r), w: n(s.w ?? LINE_WIDTH) };
  });
}

/** Nur die Linienbreiten (und Strichmuster) um `k` vergrössert, für Zeichnungen in echten Massen auf Seiten mit Massstab. */
export function widen(shapes: Shape[], k: number): Shape[] {
  if (k === 1) return shapes;
  return shapes.map((s): Shape => {
    if (s.t === 'text') return s;
    if (s.t === 'line') return { ...s, w: Math.round((s.w ?? LINE_WIDTH) * k), ...(s.dash ? { dashScale: (s.dashScale ?? 1) * k } : {}) };
    return { ...s, w: Math.round((s.w ?? LINE_WIDTH) * k) };
  });
}

/** Abstand der Innenlinie einer Türe vom Rand: 10 mm. */
const DOOR_INSET = 1000;
const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

/** Gehäuse, Türe oder Montageplatte: Rechteck ab der linken oberen Ecke `pos`; eine Türe zusätzlich gestrichelt 10 mm innen. */
export function panelShapes(panel: Panel): Shape[] {
  const [x, y] = panel.pos;
  const shapes: Shape[] = [{ t: 'line', closed: true, w: 50, pts: rect(x, y, panel.w, panel.h) }];
  if (panel.kind === 'door' && panel.w > 2 * DOOR_INSET && panel.h > 2 * DOOR_INSET) {
    shapes.push({ t: 'line', closed: true, dash: true, pts: rect(x + DOOR_INSET, y + DOOR_INSET, panel.w - 2 * DOOR_INSET, panel.h - 2 * DOOR_INSET) });
  }
  return shapes;
}

/** Ausschnitt um seine Mitte `pos` (wie die Bohrung eines Frontgeräts um dessen Einfügepunkt): rund als Kreis mit Radius `w / 2`, eckig als Rechteck. */
export function cutoutShapes(cutout: Cutout): Shape[] {
  const [x, y] = cutout.pos;
  if (cutout.shape === 'round') return [{ t: 'circle', c: [x, y], r: Math.round(cutout.w / 2) }];
  const [hw, hh] = [Math.round(cutout.w / 2), Math.round(cutout.h / 2)];
  return [{ t: 'line', closed: true, pts: rect(x - hw, y - hh, cutout.w, cutout.h) }];
}

/** Ansichtssymbole der Bibliothek «Front 22 mm» tragen statt Kennzeichen und Kenndaten die Beschriftung der Front (`frontLabelShapes`). */
export const isFrontView = (symbolKey: string): boolean => symbolKey.startsWith('front22-view:');

/**
 * Trägt eine Darstellung die Beschriftung der Front (`frontLabelShapes`) statt Kennzeichen und Kenndaten? Auf einer Front jede
 * Ansicht (Funktion `view`: «Front 22 mm», WAGO-Fronten, eigene Ansichten), auf anderen Seiten nur die Ansichten «Front 22 mm».
 */
export const hasFrontLabel = (symbolKey: string, front: boolean): boolean => isFrontView(symbolKey) || (front && keyFunction(symbolKey) === 'view');

/** Zahl der Ausschnitte einer Front, berechnet: Ansichten «Front 22 mm» (je eine Bohrung 22,5 mm) und freie Ausschnitte. */
export const openingCount = (model: PageModel): number =>
  [...model.placements.values()].filter((p) => isFrontView(p.symbol)).length + model.cutouts.size;

/**
 * Zeile mit der Zahl der Ausschnitte unten links im Zeichenfeld, über dem Schriftfeld, 2,5 mm hoch auf dem Papier
 * (`scale`: Massstabsnenner der Seite). Ohne Ausschnitt keine Zeile.
 */
export function openingCountShapes(model: PageModel, format: PageFormat, scale: PageScale = 1): Shape[] {
  const n = openingCount(model);
  if (!n) return [];
  const area = drawingArea(format);
  return [{ t: 'text', at: [(area.x + FRONT_LABEL_GAP) * scale, (area.bottom - FRONT_LABEL_GAP) * scale], text: T.openingCount(n), size: FRONT_LABEL_SIZE * scale, anchor: 'start' }];
}

/** Schriftgrösse und Abstand der Beschriftung eines Frontgeräts auf dem Papier: 2,5 mm und 1 mm. */
const FRONT_LABEL_SIZE = 250, FRONT_LABEL_GAP = 100;

/** Senkrechte Grenzen einer Darstellung (gedreht und gespiegelt), aus ihrer Zeichnung; Texte zählen mit ihrer Grösse über der Grundlinie. */
function verticalBounds(p: Placement, symbol: SymbolDef): [number, number] {
  let top = Infinity, bottom = -Infinity;
  const take = (y1: number, y2: number) => { top = Math.min(top, y1); bottom = Math.max(bottom, y2); };
  for (const g of symbol.geometry) {
    const s = transformShape(g, p);
    if (s.t === 'line') for (const [, y] of s.pts) take(y, y);
    else if (s.t === 'text') take(s.vertical ? s.at[1] - textWidth(s.text, s.size) : s.at[1] - s.size, s.at[1]);
    else take(s.c[1] - s.r, s.c[1] + s.r);
  }
  return top <= bottom ? [top, bottom] : [p.pos[1], p.pos[1]];
}

/**
 * Beschriftung eines Frontgeräts: Kennzeichen mittig über, Bezeichnung (`label` des Betriebsmittels) mittig unter der Darstellung,
 * je 1 mm Abstand von der Zeichnung des Symbols und 2,5 mm hoch, beides auf dem Papier (`scale`: Massstabsnenner der Seite).
 * Ohne oder mit gelöschtem Betriebsmittel keine Beschriftung; das Symbol selbst bleibt stehen. Das Kennzeichen ist mit `tag` verschiebbar.
 */
export function frontLabelShapes(p: Placement, device: Device | undefined, symbol?: SymbolDef, scale = 1): Shape[] {
  if (!device || device.deleted) return [];
  const [top, bottom] = verticalBounds(p, symbol ?? UNKNOWN_SYMBOL);
  const size = FRONT_LABEL_SIZE * scale, gap = FRONT_LABEL_GAP * scale, x = p.pos[0];
  const shapes: Shape[] = [];
  const tag = device.tag.value;
  if (tag) shapes.push(placeLabel({ t: 'text', at: [x, top - gap], text: tag, size, anchor: 'middle' }, 'tag', p));
  const label = device.data?.label?.value?.trim() ?? '';
  if (label) shapes.push({ t: 'text', at: [x, bottom + gap + size], text: label, size, anchor: 'middle' });
  return shapes;
}

/** Dokumentart im Schriftfeld einer Frontseite mit dem Gesamtmassstab auf dem Papier (`scaleText`), etwa «Front (1:7,1)». */
export const frontDocType = (format: PageFormat, scale: PageScale): string => `${PAGE_TYPE_NAMES.front} (${scaleText(format, scale)})`;

export interface PageContent {
  model: PageModel; symbols: Map<string, SymbolDef>; devices: Map<Id, Device>; format: PageFormat; paths: number; title: TitleInfo;
  /** Zeilen im Heftrand, 0 = keine. */
  rows?: number;
  /** Fortsetzungen der Schienen aus der projektweiten Auswertung. */
  continuation?: (railId: Id) => RailContinuation;
  /** Querverweise und Beschriftungen aus der projektweiten Auswertung, je mit dem Schlüssel ihrer Verschiebung. */
  annotations?: { get(id: Id): { shape: Text; key: string }[] | undefined };
  potentials?: Map<Id, Potential>;
  /** Farbtabelle; ohne Angabe zeigen Verweise darauf weder Farbe noch Kürzel. */
  wireColors?: Map<Id, WireColor>;
  /** Projekteinstellung `wireCodes` (`readWireCodes`), Vorgabe ein. */
  wireCodes?: boolean;
  terminals?: Map<Id, Terminal>;
  cables?: { cables: Map<Id, Cable>; cores: Map<Id, Core> };
  /**
   * Massstabsnenner der Seite (`readPageScale(page.scale)`), ohne Angabe 1. Grösser 1: Rahmen und Schriftfeld vergrössert (`sheetSize`),
   * Gehäuse, Ausschnitte und Symbole in echten Massen; Linienbreiten, Beschriftungen der Frontgeräte und freie Texte behalten ihre Grösse auf dem Papier.
   */
  scale?: PageScale;
  /** Front-Seite: jede Ansicht mit der Beschriftung der Front (`hasFrontLabel`) und die Zahl der Ausschnitte (`openingCountShapes`). */
  front?: boolean;
}

/** Alle Formen einer Seite. */
export function pageShapes({ model, symbols, devices, format, paths, title, rows = 0, continuation, annotations, potentials, wireColors, wireCodes: codesOn = true, terminals, cables, scale = 1, front = false }: PageContent): Shape[] {
  const shapes = scaleShapes(sheetShapes(format, paths, title, rows), scale);
  if (front) shapes.push(...openingCountShapes(model, format, scale));
  for (const panel of model.panels.values()) shapes.push(...widen(panelShapes(panel), scale));
  for (const cutout of model.cutouts.values()) shapes.push(...widen(cutoutShapes(cutout), scale));
  for (const r of model.rails.values()) shapes.push(...railShapes(r, potentials?.get(r.potentialId), continuation?.(r.id) ?? {}, wireColors));
  const styles = wireStyles(model, potentials), looks = wireLooks(model, { potentials: potentials ?? new Map<Id, Potential>(), wireColors: wireColors ?? new Map<Id, WireColor>() });
  const routes = wireRoutes(model, symbols, potentials);
  const codes = wireCodes(model, looks, routes.paths, codesOn);
  for (const c of model.connections.values()) {
    const path = routes.paths.get(c.id);
    if (path) shapes.push(...connectionShapes(c, path, (c.potentialId && potentials?.get(c.potentialId)?.name.value) || '', coreLabel(c.coreId, cables), styles.get(c.id), looks.get(c.id), codes.get(c.id)));
  }
  const branches = branchShapes(model, symbols, looks, routes);
  const taken = new Set(branches.map((p) => (p.t === 'circle' ? p.c.join() : '')));
  shapes.push(...branches);
  for (const j of model.junctions.values()) if (!taken.has(j.pos.join())) shapes.push(...junctionShapes(model, potentials, j, false, wireColors));
  for (const p of model.placements.values()) {
    const symbol = symbols.get(p.symbol);
    if (hasFrontLabel(p.symbol, front)) {
      shapes.push(...widen(placementShapes(p, symbol, ''), scale), ...frontLabelShapes(p, p.deviceId ? devices.get(p.deviceId) : undefined, symbol, scale));
    } else {
      shapes.push(...widen(placementShapes(p, symbol, placementTag(p, devices, terminals), placementRating(p, devices), coilRefAt(annotations?.get(p.id)), placementPurpose(p, devices)), scale));
    }
    for (const a of annotations?.get(p.id) ?? []) shapes.push(placeLabel(a.shape, a.key, p));
  }
  for (const t of model.texts.values()) shapes.push({ t: 'text', at: t.pos, text: t.text, size: t.size * scale, anchor: 'start' });
  return shapes;
}
