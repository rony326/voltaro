import { GRID } from './entities';
import { textWidth } from './layout';
import type { Pt } from './geometry';
import type { Pin, SymbolShape as Shape, SymbolDef } from './symbols';

export interface BoxInput {
  id: string; name: string; category: string; letter: string;
  top?: string[]; bottom?: string[]; left?: string[]; right?: string[];
  source?: string; license?: string; author?: string;
}

const PITCH = 2 * GRID, STUB = GRID, SIZE = 180;
const up = (v: number) => Math.ceil(v / GRID) * GRID;

/** Rechteck mit frei benannten Anschlüssen; die Namen stehen innen am jeweiligen Rand. */
export function deviceBox(input: BoxInput): SymbolDef {
  const sides = { top: input.top ?? [], bottom: input.bottom ?? [], left: input.left ?? [], right: input.right ?? [] };
  const longest = (names: string[]) => Math.max(0, ...names.map((n) => textWidth(n, SIZE)));
  const inner = { top: up(longest(sides.top) + 200), bottom: up(longest(sides.bottom) + 200), left: up(longest(sides.left) + 200), right: up(longest(sides.right) + 200) };
  const width = up(Math.max(
    Math.max(sides.top.length, sides.bottom.length) * PITCH + PITCH,
    (sides.left.length ? inner.left : 0) + (sides.right.length ? inner.right : 0) + textWidth(input.name, 250) + 400, 4000,
  ));
  const height = up(Math.max(inner.top + inner.bottom + 1000, Math.max(sides.left.length, sides.right.length) * PITCH + (sides.top.length ? inner.top : 0) + (sides.bottom.length ? inner.bottom : 0) + PITCH));
  const [x, y] = [-up(width / 2), -up(height / 2)];
  const geometry: Shape[] = [
    { t: 'line', closed: true, pts: [[x, y], [x + width, y], [x + width, y + height], [x, y + height]] },
    { t: 'text', at: [x + width / 2, y + (sides.top.length ? inner.top : 0) + 400].map(Math.round) as Pt, text: input.name.slice(0, 100), size: 250, anchor: 'middle' },
  ];
  const pins: Pin[] = [];
  const used = new Set<string>();
  const add = (name: string, at: Pt, dir: Pin['dir'], label: Shape) => {
    let id = name.slice(0, 36) || String(pins.length + 1);
    for (let n = 2; used.has(id); n++) id = `${name.slice(0, 32)}#${n}`.replace('#', '~');
    used.add(id);
    pins.push({ id, name: name.slice(0, 40), x: at[0], y: at[1], dir, required: false });
    const end: Pt = dir === 'up' ? [at[0], at[1] + STUB] : dir === 'down' ? [at[0], at[1] - STUB] : dir === 'left' ? [at[0] + STUB, at[1]] : [at[0] - STUB, at[1]];
    geometry.push({ t: 'line', pts: [at, end] }, label);
  };
  const first = (count: number, length: number) => Math.round((length - (count - 1) * PITCH) / 2 / GRID) * GRID;
  const text = (t: string, at: Pt, anchor: 'start' | 'end', vertical?: boolean): Shape => ({ t: 'text', at, text: t.slice(0, 40), size: SIZE, anchor, ...(vertical ? { vertical } : {}) });
  sides.top.forEach((n, i) => { const px = x + first(sides.top.length, width) + i * PITCH; add(n, [px, y - STUB], 'up', text(n, [px + 60, y + 100], 'end', true)); });
  sides.bottom.forEach((n, i) => { const px = x + first(sides.bottom.length, width) + i * PITCH; add(n, [px, y + height + STUB], 'down', text(n, [px + 60, y + height - 100], 'start', true)); });
  const sideStart = y + (sides.top.length ? inner.top : 0) + PITCH;
  sides.left.forEach((n, i) => { const py = sideStart + i * PITCH; add(n, [x - STUB, py], 'left', text(n, [x + 100, py + 60], 'start')); });
  sides.right.forEach((n, i) => { const py = sideStart + i * PITCH; add(n, [x + width + STUB, py], 'right', text(n, [x + width - 100, py + 60], 'end')); });
  return {
    format: 1, id: input.id, version: 1, name: input.name, category: input.category, letter: input.letter, geometry, pins, pinLabels: 'none',
    tagAt: { at: [x - 100, y + 300], anchor: 'end' }, source: input.source ?? 'Voltaro, Gerätekasten', license: input.license ?? 'proprietär', author: input.author ?? 'Voltaro', review: 'unverified',
  };
}
