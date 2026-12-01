import { GRID } from './entities';

export type Pt = [number, number];
export type Dir = 'up' | 'right' | 'down' | 'left';
export type Rot = 0 | 90 | 180 | 270;

export const snap = (v: number, grid = GRID) => Math.round(v / grid) * grid + 0;
export const snapPoint = ([x, y]: Pt): Pt => [snap(x), snap(y)];
export const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
export const eq = (a: Pt, b: Pt) => a[0] === b[0] && a[1] === b[1];

/** Zuerst an der senkrechten Achse spiegeln, dann im Uhrzeigersinn drehen. */
export function transform([x, y]: Pt, rot: Rot, mirror: boolean): Pt {
  const mx = mirror ? -x : x;
  const [rx, ry] = rot === 0 ? [mx, y] : rot === 90 ? [-y, mx] : rot === 180 ? [-mx, -y] : [y, -mx];
  return [rx + 0, ry + 0];
}
const DIRS: Dir[] = ['up', 'right', 'down', 'left'];
export function transformDir(dir: Dir, rot: Rot, mirror: boolean): Dir {
  const m = mirror && (dir === 'left' || dir === 'right') ? (dir === 'left' ? 'right' : 'left') : dir;
  return DIRS[(DIRS.indexOf(m) + rot / 90) % 4]!;
}
const vertical = (d: Dir | null) => d === 'up' || d === 'down';

/** Entfernt doppelte und auf einer Geraden liegende Zwischenpunkte. */
export function simplify(points: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    if (out.length && eq(out.at(-1)!, p)) continue;
    const [a, b] = [out.at(-2), out.at(-1)];
    if (a && b && ((a[0] === b[0] && b[0] === p[0] && (b[1] - a[1]) * (p[1] - b[1]) > 0) || (a[1] === b[1] && b[1] === p[1] && (b[0] - a[0]) * (p[0] - b[0]) > 0))) out.pop();
    out.push(p);
  }
  return out;
}

/** Wie `simplify`, entfernt aber auch Stellen, an denen der Linienzug auf derselben Geraden zurückläuft. */
export function straighten(points: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    while (out.length > 1 && [0, 1].some((axis) => out.at(-2)![axis] === p[axis] && out.at(-1)![axis] === p[axis])) out.pop();
    if (!out.length || !eq(out.at(-1)!, p)) out.push(p);
  }
  return out;
}

/**
 * Verschiebt das Teilstück `segment` eines rechtwinkligen Linienzugs quer zu seiner Richtung um `offset`. Die Enden
 * bleiben: Dort, und wo der Nachbar auf derselben Geraden liegt, entsteht eine neue Ecke. `carried` nennt je Ende des
 * Teilstücks, ob ein Ende des Linienzugs dort mitwandert (Schienenabgriff); dann entsteht dort keine Ecke.
 */
export function shiftSegment(points: Pt[], segment: number, offset: number, carried: [boolean, boolean] = [false, false]): Pt[] {
  const a = points[segment]!, b = points[segment + 1]!;
  const axis = a[1] === b[1] ? 1 : 0;
  const moved = (p: Pt): Pt => (axis === 1 ? [p[0], p[1] + offset] : [p[0] + offset, p[1]]);
  const stays = (neighbour: Pt | undefined, end: Pt, moves: boolean) => (neighbour ? neighbour[axis] === end[axis] : !moves);
  return straighten([
    ...points.slice(0, segment),
    ...(stays(points[segment - 1], a, carried[0]) ? [a] : []), moved(a),
    moved(b), ...(stays(points[segment + 2], b, carried[1]) ? [b] : []),
    ...points.slice(segment + 2),
  ]);
}

/**
 * Rechtwinklige Führung ohne Hindernisvermeidung. Zwei gleich gerichtete Anschlüsse erhalten einen
 * Versatz in der Mitte, sonst genügt eine Ecke.
 */
export function route(a: Pt, aDir: Dir | null, b: Pt, bDir: Dir | null, via: Pt[] = []): Pt[] {
  const stops: { p: Pt; dir: Dir | null }[] = [{ p: a, dir: aDir }, ...via.map((p) => ({ p, dir: null })), { p: b, dir: bDir }];
  const out: Pt[] = [a];
  for (let i = 1; i < stops.length; i++) {
    const from = stops[i - 1]!, to = stops[i]!;
    const [x1, y1] = from.p, [x2, y2] = to.p;
    const same = from.dir !== null && from.dir === to.dir && (vertical(from.dir) ? x1 !== x2 : y1 !== y2);
    if (same) {
      // Beide Anschlüsse zeigen gleich: aussen herum, mit zwei Rasterschritten Abstand.
      const sign = from.dir === 'up' || from.dir === 'left' ? -1 : 1;
      const beyond = (a: number, b: number) => (sign < 0 ? Math.min(a, b) : Math.max(a, b)) + sign * 2 * GRID;
      if (vertical(from.dir)) { const y = beyond(y1, y2); out.push([x1, y], [x2, y]); }
      else { const x = beyond(x1, x2); out.push([x, y1], [x, y2]); }
    } else if (x1 !== x2 && y1 !== y2) {
      if (from.dir && to.dir && vertical(from.dir) === vertical(to.dir)) {
        if (vertical(from.dir)) { const my = snap((y1 + y2) / 2); out.push([x1, my], [x2, my]); }
        else { const mx = snap((x1 + x2) / 2); out.push([mx, y1], [mx, y2]); }
      } else {
        const firstVertical = from.dir ? vertical(from.dir) : to.dir ? !vertical(to.dir) : false;
        out.push(firstVertical ? [x1, y2] : [x2, y1]);
      }
    }
    out.push(to.p);
  }
  return simplify(out);
}

/** Nächster Punkt auf einem rechtwinkligen Linienzug, aufs Raster gelegt und auf das Segment begrenzt. */
export function nearestOnPolyline(points: Pt[], [x, y]: Pt): { point: Pt; segment: number; distance: number } | null {
  let best: { point: Pt; segment: number; distance: number } | null = null;
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, ay] = points[i]!, [bx, by] = points[i + 1]!;
    const clamp = (v: number, p: number, q: number) => Math.min(Math.max(v, Math.min(p, q)), Math.max(p, q));
    const point: Pt = ax === bx ? [ax, clamp(snap(y), ay, by)] : [clamp(snap(x), ax, bx), ay];
    const distance = Math.hypot(x - point[0], y - point[1]);
    if (!best || distance < best.distance) best = { point, segment: i, distance };
  }
  return best;
}

/** Teilstück, das einem Punkt am nächsten liegt, ohne Raster: zum Anfassen. */
export function segmentAt(points: Pt[], [x, y]: Pt): number | null {
  let best: number | null = null, shortest = Infinity;
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, ay] = points[i]!, [bx, by] = points[i + 1]!;
    const outside = (v: number, p: number, q: number) => Math.max(Math.min(p, q) - v, 0, v - Math.max(p, q));
    const distance = Math.hypot(outside(x, ax, bx), outside(y, ay, by));
    if (distance < shortest) [best, shortest] = [i, distance];
  }
  return best;
}
