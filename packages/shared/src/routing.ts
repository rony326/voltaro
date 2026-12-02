/**
 * Wegsuche für Leitungen (Entwurf `docs/superpowers/specs/2026-12-02-leitungsfuehrung-design.md`): rechtwinklig im
 * 2,5-mm-Raster, zuerst in Anschlussrichtung, nicht durch Symbole und Beschriftungen, nicht auf Leitungen, Schienen
 * und Rahmen entlang, mit wenigen Knicken. Gleiche Eingaben geben immer denselben Weg.
 */
import { GRID } from './entities';
import { eq, route, simplify, type Dir, type Pt } from './geometry';
import type { Id } from './ids';
import { textWidth } from './layout';
import { connectionRoute, resolveEndpoint, type PageModel, type Placement } from './page';
import { placementShapes } from './scene';
import type { Shape, SymbolDef } from './symbols';

/** Rechteck `[x1, y1, x2, y2]`, Rand eingeschlossen. */
export type Box = [number, number, number, number];
type Segment = readonly [Pt, Pt];

/** Hindernisse einer Seite, in Blattkoordinaten. */
export interface RouteField {
  /** Gesperrte Flächen: Symbole samt Rand, Beschriftungen, freie Texte. */
  boxes: Box[];
  /** Leitungen und Schienen: kreuzen erlaubt, entlanglaufen und abbiegen nicht. */
  segments: Segment[];
  /** Gesperrte Punkte: Anschlüsse, Verbindungspunkte, Ecken und Enden von Leitungen. */
  points: Pt[];
  /** Zeichenfläche, ausserhalb wird nicht gesucht. */
  area: Box;
}

export interface RouteEnd { at: Pt; dir: Dir | null }
/**
 * Was Befehle zur Wegsuche brauchen: die Symbole und das Feld einer Seite ohne die Leitungen in `skip`. Der Editor
 * liefert es mit Kennzeichen, Kenndaten und Zeichenfläche; ohne `Routing` bleiben Befehle bei der einfachen Führung.
 */
export interface Routing { symbols: Map<string, SymbolDef>; field: (model: PageModel, skip: ReadonlySet<Id>) => RouteField }
/**
 * Kennzeichen und Kenndaten einer Darstellung, wie gezeichnet, dazu Hinweise aus der Auswertung (etwa der Zweck einer
 * Klemme) als fertig gesetzte Texte.
 */
export type RouteLabels = (p: Placement) => { tag: string; rating: string; purpose?: string; notes?: Extract<Shape, { t: 'text' }>[] };

/** Zuschlag je Knick und je Kreuzung, in Rasterschritten. */
const BEND = 4, CROSS = 3;
/** Abstand, den Leitungen zu Texten halten. */
const TEXT_MARGIN = 50;
/** Rand um beide Enden, in dem zuerst gesucht wird. */
const NEAR = 5000;

type Text = Extract<Shape, { t: 'text' }>;

function textBox(s: Text): Box {
  const w = textWidth(s.text, s.size), [x, y] = s.at;
  if (s.vertical) {
    // Von unten nach oben gelesen: «end» liegt oben.
    const [y1, y2] = s.anchor === 'start' ? [y - w, y] : s.anchor === 'end' ? [y, y + w] : [y - w / 2, y + w / 2];
    return [x - s.size, y1 - TEXT_MARGIN, x + TEXT_MARGIN, y2 + TEXT_MARGIN];
  }
  const left = s.anchor === 'start' ? x : s.anchor === 'end' ? x - w : x - w / 2;
  return [left - TEXT_MARGIN, y - s.size * 0.8 - TEXT_MARGIN, left + w + TEXT_MARGIN, y + s.size * 0.2 + TEXT_MARGIN];
}

function shapesBox(shapes: Shape[]): Box | null {
  const pts = shapes.flatMap((s): Pt[] => {
    if (s.t === 'line') return s.pts;
    if (s.t === 'text') { const b = textBox(s); return [[b[0], b[1]], [b[2], b[3]]]; }
    return [[s.c[0] - s.r, s.c[1] - s.r], [s.c[0] + s.r, s.c[1] + s.r]];
  });
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/**
 * Hindernisse einer Seite. Leitungen in `skip` zählen nicht (die eben neu geführten). Ohne `area` gilt die
 * Umgebung aller Elemente mit 50 mm Rand.
 */
export function routeField(model: PageModel, symbols: Map<string, SymbolDef>, labels?: RouteLabels, area?: Box, skip: ReadonlySet<Id> = new Set()): RouteField {
  const boxes: Box[] = [], segments: Segment[] = [], points: Pt[] = [];
  for (const p of model.placements.values()) {
    const symbol = symbols.get(p.symbol);
    const { tag, rating, purpose, notes } = labels?.(p) ?? { tag: '', rating: '', purpose: '' };
    const shapes = placementShapes(p, symbol, tag, rating, undefined, purpose ?? '');
    // Beschriftungen (mit Schlüssel) je für sich, damit zwischen Kennzeichen und Symbol Platz bleibt.
    const body = shapesBox(shapes.filter((s) => s.t !== 'text' || !s.label));
    if (body) boxes.push(body);
    for (const s of shapes) if (s.t === 'text' && s.label && s.text) boxes.push(textBox(s));
    for (const s of notes ?? []) if (s.text) boxes.push(textBox(s));
    for (const pin of symbol?.pins ?? []) {
      const at = resolveEndpoint(model, symbols, { placement: p.id, pin: pin.id });
      if (at) points.push(at.pos);
    }
  }
  for (const t of model.texts.values()) boxes.push(textBox({ t: 'text', at: t.pos, text: t.text, size: t.size, anchor: 'start' }));
  for (const j of model.junctions.values()) points.push(j.pos);
  for (const r of model.rails.values()) segments.push([[r.x1, r.y], [r.x2, r.y]]);
  for (const c of model.connections.values()) {
    if (skip.has(c.id)) continue;
    const path = connectionRoute(model, symbols, c);
    if (!path) continue;
    points.push(...path);
    for (let i = 1; i < path.length; i++) segments.push([path[i - 1]!, path[i]!]);
  }
  const all = [...boxes, ...segments.map(([a, b]): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])])];
  const around: Box = all.length
    ? [Math.min(...all.map((b) => b[0])) - 5000, Math.min(...all.map((b) => b[1])) - 5000, Math.max(...all.map((b) => b[2])) + 5000, Math.max(...all.map((b) => b[3])) + 5000]
    : [-5000, -5000, 5000, 5000];
  return { boxes, segments, points, area: area ?? around };
}

/** Das Feld samt weiteren Wegen als Hindernis (etwa die eben geplanten Pole). */
export function withPaths(field: RouteField, paths: Pt[][]): RouteField {
  return {
    ...field,
    points: [...field.points, ...paths.flat()],
    segments: [...field.segments, ...paths.flatMap((p) => p.slice(1).map((b, i): Segment => [p[i]!, b]))],
  };
}

const STEP: Pt[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const DIRS: Dir[] = ['up', 'right', 'down', 'left'];
const dirIndex = (d: Dir | null) => (d === null ? 4 : DIRS.indexOf(d));

/** Raster eines Ausschnitts mit Sperren und Leitungsmarken. */
class Grid {
  readonly w: number; readonly h: number;
  readonly box: Uint8Array; readonly point: Uint8Array; readonly hMark: Uint8Array; readonly vMark: Uint8Array;
  constructor(readonly field: RouteField, readonly x0: number, readonly y0: number, x1: number, y1: number, ends: RouteEnd[]) {
    this.w = (x1 - x0) / GRID + 1; this.h = (y1 - y0) / GRID + 1;
    const n = this.w * this.h;
    [this.box, this.point, this.hMark, this.vMark] = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
    const lo = (v: number, o: number) => Math.max(0, Math.ceil((v - o) / GRID));
    const hi = (v: number, o: number, size: number) => Math.min(size - 1, Math.floor((v - o) / GRID));
    for (const [bx1, by1, bx2, by2] of field.boxes) {
      const [cx1, cx2, cy1, cy2] = [lo(bx1, x0), hi(bx2, x0, this.w), lo(by1, y0), hi(by2, y0, this.h)];
      for (let y = cy1; y <= cy2; y++) this.box.fill(1, y * this.w + cx1, cx2 >= cx1 ? y * this.w + cx2 + 1 : y * this.w + cx1);
    }
    const own = (p: Pt) => ends.some((e) => eq(e.at, p));
    // Am anderen Ende eines Stücks, das an einem eigenen Ende beginnt, darf abgebogen werden: Zwei Leitungen am selben
    // Anschluss teilen ihr erstes Stück, die Szene schlauft die zweite durch.
    const shared: Pt[] = field.segments.flatMap(([a, b]) => (own(a) ? [b] : own(b) ? [a] : []));
    for (const p of field.points) { const i = this.index(p); if (i >= 0 && !own(p) && !shared.some((q) => eq(q, p))) this.point[i] = 1; }
    for (const [a, b] of field.segments) {
      // Die Leitungen an den eigenen Enden: Ihr erstes Stück darf mitlaufen (Durchschlaufen zeichnet die Szene).
      if (own(a) || own(b)) continue;
      if (a[1] === b[1]) {
        const y = (a[1] - y0) / GRID;
        if (!Number.isInteger(y) || y < 0 || y >= this.h) continue;
        for (let x = lo(Math.min(a[0], b[0]), x0); x <= hi(Math.max(a[0], b[0]), x0, this.w); x++) this.hMark[y * this.w + x] = 1;
      } else if (a[0] === b[0]) {
        const x = (a[0] - x0) / GRID;
        if (!Number.isInteger(x) || x < 0 || x >= this.w) continue;
        for (let y = lo(Math.min(a[1], b[1]), y0); y <= hi(Math.max(a[1], b[1]), y0, this.h); y++) this.vMark[y * this.w + x] = 1;
      }
    }
    // Am geteilten Eckpunkt darf abgebogen werden; die Marken der Nachbarzellen verhindern das Mitlaufen.
    for (const p of shared) { const i = this.index(p); if (i >= 0) { this.hMark[i] = 0; this.vMark[i] = 0; } }
    // Eigene Enden und der Weg aus dem eigenen Symbol hinaus in Anschlussrichtung sind frei.
    for (const e of ends) {
      let i = this.index(e.at);
      if (i < 0) continue;
      this.box[i] = 0;
      if (e.dir === null) continue;
      const [dx, dy] = STEP[dirIndex(e.dir)]!;
      // Höchstens 10 mm: genug, um aus dem eigenen Symbol zu kommen, ohne fremde Sperren zu durchbrechen.
      for (let k = 1, p: Pt = e.at; k <= 4; k++) {
        p = [p[0] + dx * GRID, p[1] + dy * GRID];
        i = this.index(p);
        if (i < 0 || !this.box[i]) break;
        this.box[i] = 0;
      }
    }
  }
  index([x, y]: Pt): number {
    const [gx, gy] = [(x - this.x0) / GRID, (y - this.y0) / GRID];
    return Number.isInteger(gx) && Number.isInteger(gy) && gx >= 0 && gy >= 0 && gx < this.w && gy < this.h ? gy * this.w + gx : -1;
  }
  at(i: number): Pt { return [this.x0 + (i % this.w) * GRID, this.y0 + Math.floor(i / this.w) * GRID]; }
  /** Schritt von `c` nach `n` in Richtung `e`, gekommen aus `d` (4 = Anfang ohne Richtung); `null` = verboten, sonst Kosten. */
  step(c: number, n: number, d: number, e: number, target: number): number | null {
    if ((this.box[n] || this.point[n]) && n !== target) return null;
    const horizontal = e % 2 === 1;
    const along = horizontal ? this.hMark : this.vMark, across = horizontal ? this.vMark : this.hMark;
    if (along[c] || along[n]) return null;
    const turn = d !== 4 && d !== e;
    if (turn && (this.hMark[c] || this.vMark[c])) return null;
    return 1 + (turn ? BEND : 0) + (across[n] ? CROSS : 0);
  }
}

/**
 * Kleinster Haufen über (Kosten, Schätzung, Reihenfolge), damit Gleichstände immer gleich ausgehen. Kosten und
 * Schätzung sind ganze Zahlen unter 2^20 und bilden zusammen einen Schlüssel; die Reihenfolge entscheidet den Rest.
 */
class Heap {
  private key = new Float64Array(1024);
  private seq = new Float64Array(1024);
  private state = new Int32Array(1024);
  private n = 0;
  private counter = 0;
  get size() { return this.n; }
  private less(i: number, j: number) { return this.key[i]! < this.key[j]! || (this.key[i] === this.key[j] && this.seq[i]! < this.seq[j]!); }
  private swap(i: number, j: number) {
    const k = this.key[i]!, q = this.seq[i]!, t = this.state[i]!;
    this.key[i] = this.key[j]!; this.seq[i] = this.seq[j]!; this.state[i] = this.state[j]!;
    this.key[j] = k; this.seq[j] = q; this.state[j] = t;
  }
  push(f: number, h: number, state: number) {
    if (this.n === this.key.length) {
      const grow = <T extends Float64Array | Int32Array>(a: T): T => { const b = new (a.constructor as new (n: number) => T)(a.length * 2); b.set(a); return b; };
      [this.key, this.seq, this.state] = [grow(this.key), grow(this.seq), grow(this.state)];
    }
    let i = this.n++;
    this.key[i] = f * 1048576 + h; this.seq[i] = this.counter++; this.state[i] = state;
    while (i > 0) { const p = (i - 1) >> 1; if (!this.less(i, p)) break; this.swap(i, p); i = p; }
  }
  pop(): number {
    const top = this.state[0]!;
    const last = --this.n;
    if (last > 0) {
      this.key[0] = this.key[last]!; this.seq[0] = this.seq[last]!; this.state[0] = this.state[last]!;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < this.n && this.less(l, m)) m = l;
        if (r < this.n && this.less(r, m)) m = r;
        if (m === i) break;
        this.swap(i, m); i = m;
      }
    }
    return top;
  }
}

function search(grid: Grid, s: RouteEnd, t: RouteEnd): Pt[] | null {
  const [start, target] = [grid.index(s.at), grid.index(t.at)];
  if (start < 0 || target < 0) return null;
  if (start === target) return [s.at, t.at];
  const sd = dirIndex(s.dir), arrive = t.dir === null ? 4 : (dirIndex(t.dir) + 2) % 4;
  const cells = grid.w * grid.h;
  const cost = new Float64Array(cells * 5).fill(Infinity);
  const from = new Int32Array(cells * 5).fill(-1);
  const [tx, ty] = [target % grid.w, Math.floor(target / grid.w)];
  const guess = (i: number) => Math.abs((i % grid.w) - tx) + Math.abs(((i / grid.w) | 0) - ty);
  const heap = new Heap();
  const first = start * 5 + sd;
  cost[first] = 0;
  heap.push(guess(start), guess(start), first);
  while (heap.size) {
    const state = heap.pop();
    const c = (state / 5) | 0, d = state % 5;
    if (c === target) {
      const out: Pt[] = [];
      for (let k = state; k >= 0; k = from[k]!) out.push(grid.at(Math.floor(k / 5)));
      return simplify(out.reverse());
    }
    const g = cost[state]!;
    const cx = c % grid.w, cy = (c / grid.w) | 0;
    for (let e = 0; e < 4; e++) {
      if (d !== 4 && e === (d + 2) % 4) continue;
      // Zuerst in Anschlussrichtung.
      if (c === start && sd !== 4 && e !== sd) continue;
      const nx = cx + STEP[e]![0], ny = cy + STEP[e]![1];
      if (nx < 0 || ny < 0 || nx >= grid.w || ny >= grid.h) continue;
      const n = ny * grid.w + nx;
      if (n === target && arrive !== 4 && e !== arrive) continue;
      if (n === start) continue;
      const step = grid.step(c, n, c === start && sd === 4 ? 4 : d, e, target);
      if (step === null) continue;
      const next = n * 5 + e;
      if (g + step >= cost[next]!) continue;
      cost[next] = g + step;
      from[next] = state;
      heap.push(g + step + guess(n), guess(n), next);
    }
  }
  return null;
}

const onGrid = (p: Pt) => p[0] % GRID === 0 && p[1] % GRID === 0;

/** Sucht einen Abschnitt zuerst nahe den Enden, dann auf der ganzen Zeichenfläche. */
function leg(field: RouteField, s: RouteEnd, t: RouteEnd): Pt[] | null {
  const area = field.area.map((v, i) => (i < 2 ? Math.floor(v / GRID) * GRID : Math.ceil(v / GRID) * GRID)) as Box;
  const span: Box = [Math.min(s.at[0], t.at[0]), Math.min(s.at[1], t.at[1]), Math.max(s.at[0], t.at[0]), Math.max(s.at[1], t.at[1])];
  const windows: Box[] = [
    [Math.max(area[0], span[0] - NEAR), Math.max(area[1], span[1] - NEAR), Math.min(area[2], span[2] + NEAR), Math.min(area[3], span[3] + NEAR)],
    area,
  ];
  for (const [x1, y1, x2, y2] of windows) {
    // Beide Enden liegen immer im Ausschnitt, auch ausserhalb der Zeichenfläche.
    const w: Box = [Math.min(x1, span[0]), Math.min(y1, span[1]), Math.max(x2, span[2]), Math.max(y2, span[3])];
    const path = search(new Grid(field, w[0], w[1], w[2], w[3], [s, t]), s, t);
    if (path) return path;
  }
  return null;
}

/**
 * Weg von `a` nach `b` über die Zwischenpunkte `via`, mit Ecken als Punkten (erster und letzter sind die Enden). Genügt
 * die einfache Führung (`route`) den Regeln, ist sie der Weg; sonst wird gesucht.
 * `null`, wenn kein Weg besteht oder ein Ende nicht im Raster liegt; dann gilt die einfache Führung (`route`).
 */
export function findRoute(field: RouteField, a: RouteEnd, b: RouteEnd, via: Pt[] = []): Pt[] | null {
  const stops: RouteEnd[] = [a, ...via.map((at) => ({ at, dir: null })), b];
  if (!stops.every((s) => onGrid(s.at))) return null;
  // Genügt die einfache Führung den Regeln, bleibt sie: gewohntes Bild, gesucht wird nur, wo sie stört.
  const simple = route(a.at, a.dir, b.at, b.dir, via);
  if (routeAllowed(field, simple, a, b)) return simple;
  const out: Pt[] = [];
  for (let i = 1; i < stops.length; i++) {
    const part = leg(field, stops[i - 1]!, stops[i]!);
    if (!part) return null;
    out.push(...(out.length ? part.slice(1) : part));
  }
  return simplify(out);
}

/** Ob ein fertiger Weg den Regeln der Suche genügt (etwa ein parallel geführter Pol). */
export function routeAllowed(field: RouteField, path: Pt[], a: RouteEnd, b: RouteEnd): boolean {
  if (path.length < 2 || !path.every(onGrid)) return false;
  const xs = path.map((p) => p[0]), ys = path.map((p) => p[1]);
  const grid = new Grid(field, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), [a, b]);
  const target = grid.index(b.at);
  let d = dirIndex(a.dir);
  for (let i = 1; i < path.length; i++) {
    const [p, q] = [path[i - 1]!, path[i]!];
    const e = q[0] > p[0] ? 1 : q[0] < p[0] ? 3 : q[1] > p[1] ? 2 : 0;
    if (i === 1 && a.dir !== null && e !== d) return false;
    for (let c: Pt = p; !eq(c, q);) {
      const n: Pt = [c[0] + STEP[e]![0] * GRID, c[1] + STEP[e]![1] * GRID];
      if (grid.step(grid.index(c), grid.index(n), d, e, target) === null) return false;
      [c, d] = [n, e];
    }
  }
  return b.dir === null || d === (dirIndex(b.dir) + 2) % 4;
}

/**
 * Zwischenpunkte, die eine Leitung für den Weg `path` speichert: die gesetzten (`via`), wenn die einfache Führung über
 * sie schon genau diesen Weg ergibt, sonst die Ecken des Wegs. So bleiben gewohnt geführte Leitungen ohne Punkte.
 */
export function routedVia(a: RouteEnd, b: RouteEnd, via: Pt[], path: Pt[]): Pt[] {
  const simple = route(a.at, a.dir, b.at, b.dir, via);
  return simple.length === path.length && simple.every((p, i) => eq(p, path[i]!)) ? via : path.slice(1, -1);
}
