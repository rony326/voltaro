import { GRID } from './entities';
import { textWidth } from './layout';
import type { Pt } from './geometry';
import type { Pin, SymbolShape as Shape, SymbolDef } from './symbols';

type Side = 'top' | 'bottom' | 'left' | 'right';

/** Zusammengehörige Anschlüsse einer Seite (`from`: Index des ersten, `count`: Anzahl) mit farbigem Balken und Namen. */
export interface BoxGroup { side: Side; from: number; count: number; label: string; color: string }

export interface BoxInput {
  id: string; name: string; category: string; letter: string;
  top?: string[]; bottom?: string[]; left?: string[]; right?: string[];
  source?: string; license?: string; author?: string;
  /**
   * Zeichnung nach dem Loxone-Muster (`docs/superpowers/specs/2026-11-30-loxone-muster.svg`): Klemmen als Kreise,
   * Anschlussnamen waagrecht, je Gruppe ein Balken am Rand. Mit Gruppen (auch einer leeren Liste) steht das Kennzeichen
   * links oben.
   */
  groups?: BoxGroup[];
  /**
   * Einfache Variante (DMX4ALL, ohne Muster): dieselben Balken und Gruppennamen auf der gewöhnlichen Zeichnung.
   * Anschlüsse, Rahmen und Kennzeichen bleiben, wo sie ohne Gruppen lägen; Namen nur oben und unten, wo sie zwischen
   * Anschluss- und Gerätenamen Platz haben, seitliche Gruppen nur als Balken. Nicht zusammen mit `groups`.
   */
  bars?: BoxGroup[];
  /** Funktion im Pfeilschild am rechten Rand (`KNX`, `Relay` …); der Gerätename rückt dann unter das Kennzeichen. */
  arrow?: string;
  /** Gestrichelter Rahmen. */
  dashed?: boolean;
  /** Schliesser-Zeichen zwischen benachbarten Klemmen `….1` und `….2` oben und unten (Relaisausgänge). */
  contactsBetween?: boolean;
  /**
   * Reihenfolge der Seiten beim Vergeben der Kennungen doppelter Namen (`GND`, `GND~2` …); ohne Angabe oben, unten,
   * links, rechts. Wechseln Anschlüsse die Seite, hält sie jede Kennung beim selben Anschluss wie zuvor.
   */
  idOrder?: Side[];
}

/** Farben der Gruppenbalken, abgelesen aus dem Muster. */
export const BOX_COLORS = { supply: '#92d050', link: '#1414e6', relay: '#f01414', analog: '#9a9a9a', bus: '#111111' } as const;

const PITCH = 2 * GRID, STUB = GRID, SIZE = 180;
const up = (v: number) => Math.ceil(v / GRID) * GRID;

/** Masse des Musters in 1/100 mm, gemessen vom Rand nach innen. */
const PATTERN = {
  /** Anschlusslinie reicht so weit in den Kasten, dahinter die Klemme. */ lead: 110, terminal: 200, radius: 85,
  /** Grundlinie des Anschlussnamens oben bzw. unten. */ nameTop: 490, nameBottom: 350,
  /** Grundlinie des Gruppennamens. */ groupTop: 820, groupBottom: 600, groupSize: 200,
  /** Höhe des Schliesser-Zeichens. */ contactTop: 820, contactBottom: 660,
  /** Halbe Balkendicke und Überstand über die äusseren Anschlüsse. */ bar: 60, barOver: 215,
  /** Platz, den Anschlussnamen und Gruppen oben und unten belegen. */ busyTop: 900, busyBottom: 800,
  arrowSize: 340, arrowHalf: 300, tagSize: 300, nameSize: 170,
};

/** `a` und `b` sind die Klemmen `….1` und `….2` desselben Ausgangs. */
const isPair = (a: string, b: string | undefined) => { const m = /^(.+)\.1$/.exec(a); return !!m && b === `${m[1]}.2`; };

/** Schriftgrösse eines waagrechten Anschlussnamens: wie im Muster 1,4 mm, längere kleiner, damit sie ins Raster passen. */
const pinSize = (name: string) => (name.length <= 4 ? 140 : name.length === 5 ? 120 : Math.max(70, Math.min(98, Math.floor(480 / textWidth(name, 1)))));

/** Rechteck mit frei benannten Anschlüssen; die Namen stehen innen am jeweiligen Rand. */
export function deviceBox(input: BoxInput): SymbolDef {
  if (input.groups !== undefined && input.bars !== undefined) throw new Error(`${input.id}: groups und bars schliessen sich aus`);
  const sides = { top: input.top ?? [], bottom: input.bottom ?? [], left: input.left ?? [], right: input.right ?? [] };
  const pattern = input.groups !== undefined;
  const longest = (names: string[]) => Math.max(0, ...names.map((n) => textWidth(n, SIZE)));
  const inner = { top: up(longest(sides.top) + 200), bottom: up(longest(sides.bottom) + 200), left: up(longest(sides.left) + 200), right: up(longest(sides.right) + 200) };
  /** Breite des Pfeilschilds samt Rand. */
  const arrowWidth = input.arrow === undefined ? 0 : Math.ceil((400 + textWidth(input.arrow.slice(0, 40), PATTERN.arrowSize) + 350) / 50) * 50;
  const slots = Math.max(sides.top.length, sides.bottom.length);
  const contacts = !!input.contactsBetween && [sides.top, sides.bottom].some((names) => names.some((n, i) => isPair(n, names[i + 1])));
  const width = pattern
    // Muster: Anschlüsse ab 5 mm im 5-mm-Raster, mindestens 25 mm, das Pfeilschild passt hinein.
    ? Math.ceil(Math.max(slots * PITCH + PITCH, 2500, arrowWidth + GRID) / PITCH) * PITCH
    : up(Math.max(
      Math.max(sides.top.length, sides.bottom.length) * PITCH + PITCH,
      (sides.left.length ? inner.left : 0) + (sides.right.length ? inner.right : 0) + textWidth(input.name, 250) + 400, 4000,
    ));
  const height = pattern
    // Muster: 32,5 mm, mit Schliesser-Zeichen 40 mm.
    ? Math.max(contacts ? 4000 : 3250, Math.max(sides.left.length, sides.right.length) * PITCH + 2 * PATTERN.busyTop)
    : up(Math.max(inner.top + inner.bottom + 1000, Math.max(sides.left.length, sides.right.length) * PITCH + (sides.top.length ? inner.top : 0) + (sides.bottom.length ? inner.bottom : 0) + PITCH));
  const [x, y] = [-up(width / 2), -up(height / 2)];
  const name = input.name.slice(0, 100);
  const geometry: Shape[] = [
    { t: 'line', closed: true, pts: [[x, y], [x + width, y], [x + width, y + height], [x, y + height]], ...(input.dashed ? { dash: true } : {}) },
    input.arrow !== undefined
      ? { t: 'text', at: [x - 150, y + 240 + PATTERN.nameSize + 130], text: name, size: PATTERN.nameSize, anchor: 'end' }
      : { t: 'text', at: [x + width / 2, y + (sides.top.length ? inner.top : 0) + 400].map(Math.round) as Pt, text: name, size: 250, anchor: 'middle' },
  ];
  const first = (count: number, length: number) => Math.round((length - (count - 1) * PITCH) / 2 / GRID) * GRID;
  /**
   * Muster: Eine Reihe aus genau einer Gruppe (etwa ein Bus) steht mittig, alle übrigen beginnen 5 mm vom linken Rand.
   * Ohne Muster stehen alle Reihen mittig.
   */
  const start = (side: 'top' | 'bottom') => {
    const count = sides[side].length;
    if (!pattern) return first(count, width);
    const own = input.groups!.filter((g) => g.side === side);
    return own.length === 1 && own[0]!.from === 0 && own[0]!.count >= count && count < slots ? first(count, width) : PITCH;
  };
  const sideStart = pattern ? y + PATTERN.busyTop + PITCH : y + (sides.top.length ? inner.top : 0) + PITCH;
  /** Lage des `i`-ten Anschlusses einer Seite, auf dem Rand. */
  const edgeAt = (side: Side, i: number): Pt => {
    if (side === 'top') return [x + start('top') + i * PITCH, y];
    if (side === 'bottom') return [x + start('bottom') + i * PITCH, y + height];
    return [side === 'left' ? x : x + width, sideStart + i * PITCH];
  };
  /** Einheitsvektor vom Rand nach innen. */
  const inward = { top: [0, 1], bottom: [0, -1], left: [1, 0], right: [-1, 0] } as const;

  const grouped = input.groups ?? input.bars ?? [];
  for (const g of grouped) {
    const names = sides[g.side];
    const from = Math.max(0, g.from), to = Math.min(names.length, g.from + g.count) - 1;
    if (to < from) continue;
    const [a, b] = [edgeAt(g.side, from), edgeAt(g.side, to)];
    const vertical = g.side === 'left' || g.side === 'right';
    const [x0, x1, y0, y1] = vertical
      ? [a[0] - PATTERN.bar, a[0] + PATTERN.bar, a[1] - PATTERN.barOver, b[1] + PATTERN.barOver]
      : [a[0] - PATTERN.barOver, b[0] + PATTERN.barOver, a[1] - PATTERN.bar, a[1] + PATTERN.bar];
    const pts: Pt[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    geometry.push({ t: 'line', closed: true, fill: true, pts, w: 18, color: g.color }, { t: 'line', closed: true, pts, w: 18 });
  }

  const pins: Pin[] = [];
  const ids: Record<Side, string[]> = { top: [], bottom: [], left: [], right: [] };
  const used = new Set<string>();
  const order = [...new Set<Side>([...(input.idOrder ?? []), 'top', 'bottom', 'left', 'right'])];
  for (const side of order) {
    for (const n of sides[side]) {
      let id = n.slice(0, 36) || String(used.size + 1);
      for (let k = 2; used.has(id); k++) id = `${n.slice(0, 32)}#${k}`.replace('#', '~');
      used.add(id);
      ids[side].push(id);
    }
  }
  const add = (side: Side, i: number) => {
    const n = sides[side][i]!;
    const edge = edgeAt(side, i);
    const [dx, dy] = inward[side];
    const at: Pt = [edge[0] - dx * STUB, edge[1] - dy * STUB];
    const dir = ({ top: 'up', bottom: 'down', left: 'left', right: 'right' } as const)[side];
    const id = ids[side][i]!;
    pins.push({ id, name: n.slice(0, 40), x: at[0], y: at[1], dir, required: false });
    const text = n.slice(0, 40);
    if (!pattern) {
      const label: Shape = side === 'top' ? { t: 'text', at: [edge[0] + 60, y + 100], text, size: SIZE, anchor: 'end', vertical: true }
        : side === 'bottom' ? { t: 'text', at: [edge[0] + 60, y + height - 100], text, size: SIZE, anchor: 'start', vertical: true }
          : side === 'left' ? { t: 'text', at: [x + 100, edge[1] + 60], text, size: SIZE, anchor: 'start' }
            : { t: 'text', at: [x + width - 100, edge[1] + 60], text, size: SIZE, anchor: 'end' };
      geometry.push({ t: 'line', pts: [at, edge] }, label);
      return;
    }
    const inside = (d: number): Pt => [edge[0] + dx * d, edge[1] + dy * d];
    const label: Shape = side === 'top' || side === 'bottom'
      ? { t: 'text', at: [edge[0], side === 'top' ? y + PATTERN.nameTop : y + height - PATTERN.nameBottom], text, size: pinSize(n), anchor: 'middle' }
      : { t: 'text', at: [edge[0] + dx * 350, edge[1] + 60], text, size: SIZE, anchor: side === 'left' ? 'start' : 'end' };
    geometry.push({ t: 'line', pts: [at, inside(PATTERN.lead)] }, { t: 'circle', c: inside(PATTERN.terminal), r: PATTERN.radius }, label);
  };
  (['top', 'bottom', 'left', 'right'] as const).forEach((side) => sides[side].forEach((_, i) => add(side, i)));

  for (const g of grouped) {
    const names = sides[g.side];
    const from = Math.max(0, g.from), to = Math.min(names.length, g.from + g.count) - 1;
    if (to < from || !g.label) continue;
    const [a, b] = [edgeAt(g.side, from), edgeAt(g.side, to)];
    const text = g.label.slice(0, 40);
    if (!pattern) {
      if (g.side === 'left' || g.side === 'right') continue;
      // Nicht breiter als der eigene Balken, damit benachbarte Namen frei bleiben; zu kleine entfallen.
      const room = b[0] - a[0] + 2 * PATTERN.barOver;
      const size = Math.min(PATTERN.groupSize, Math.floor((PATTERN.groupSize * room) / textWidth(text, PATTERN.groupSize) / 10) * 10);
      if (size < 100) continue;
      const at: Pt = [Math.round((a[0] + b[0]) / 2), g.side === 'top' ? y + inner.top + 150 : y + height - inner.bottom - 50];
      geometry.push({ t: 'text', at, text, size, anchor: 'middle' });
      continue;
    }
    if (g.side === 'top' || g.side === 'bottom') {
      geometry.push({ t: 'text', at: [Math.round((a[0] + b[0]) / 2), g.side === 'top' ? y + PATTERN.groupTop : y + height - PATTERN.groupBottom], text, size: PATTERN.groupSize, anchor: 'middle' });
    } else {
      const along = a[0] + inward[g.side][0] * PATTERN.groupTop;
      geometry.push({ t: 'text', at: [along, Math.round((a[1] + b[1]) / 2)], text, size: PATTERN.groupSize, anchor: 'middle', vertical: true });
    }
  }

  if (input.contactsBetween) {
    for (const side of ['top', 'bottom'] as const) {
      const names = sides[side];
      const base = side === 'top' ? y + PATTERN.contactTop : y + height - PATTERN.contactBottom;
      names.forEach((n, i) => {
        if (!isPair(n, names[i + 1])) return;
        const [p1, p2] = [edgeAt(side, i)[0], edgeAt(side, i + 1)[0]];
        geometry.push({ t: 'line', pts: [[p1 - 20, base], [p1 + 130, base], [p1 + 350, base - 140]] }, { t: 'line', pts: [[p2 - 140, base], [p2 + 20, base]] });
      });
    }
  }

  if (input.arrow !== undefined) {
    const text = input.arrow.slice(0, 40);
    const right = x + width;
    const from = Math.max(x + 200, right - arrowWidth);
    const band = [y + (sides.top.length ? PATTERN.busyTop : 0), y + height - (sides.bottom.length ? PATTERN.busyBottom : 0)];
    // Mittig wie im Muster, aber nie über Anschlussnamen und Gruppen.
    const middle = Math.min(Math.max(Math.round((y + height / 2) / 10) * 10, band[0]! + PATTERN.arrowHalf), band[1]! - PATTERN.arrowHalf);
    // In niedrigen Kästen wird das Schild kleiner, damit es keine Gruppennamen überdeckt.
    const h = Math.max(150, Math.min(PATTERN.arrowHalf, Math.floor((band[1]! - band[0]!) / 2 / 10) * 10));
    const size = Math.round((PATTERN.arrowSize * h) / PATTERN.arrowHalf);
    geometry.push(
      { t: 'line', pts: [[right, middle - h], [from + 250, middle - h], [from, middle], [from + 250, middle + h], [right, middle + h]], w: 40 },
      { t: 'text', at: [from + 400, middle + Math.round(size * 0.35)], text, size, anchor: 'start' },
    );
  }

  return {
    format: 1, id: input.id, version: 1, name: input.name, category: input.category, letter: input.letter, geometry, pins, pinLabels: 'none',
    tagAt: pattern || input.arrow !== undefined ? { at: [x - 150, y + 240], anchor: 'end' } : { at: [x - 100, y + 300], anchor: 'end' },
    source: input.source ?? 'Voltaro, Gerätekasten', license: input.license ?? 'proprietär', author: input.author ?? 'Voltaro', review: 'unverified',
  };
}
