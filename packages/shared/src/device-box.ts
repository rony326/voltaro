import { GRID } from './entities';
import { textWidth } from './layout';
import { BOX_HEIGHT, DEVICE_PIN_Y, NAME_MIN, NAME_SIZE, POLE, slotRow } from './symbol-style';
import type { Pt } from './geometry';
import type { Pin, SymbolShape as Shape, SymbolDef } from './symbols';

type Side = 'top' | 'bottom' | 'left' | 'right';

/** Zusammengehörige Anschlüsse einer Seite (`from`: Index des ersten, `count`: Anzahl) mit farbigem Balken und Namen. */
export interface BoxGroup { side: Side; from: number; count: number; label: string; color: string }

export interface BoxInput {
  id: string; name: string; category: string; letter: string;
  top?: string[]; bottom?: string[]; left?: string[]; right?: string[];
  source?: string; license?: string; author?: string;
  /** Symbolversion, ohne Angabe 1. */
  version?: number;
  /**
   * Zeichnung nach dem Loxone-Muster (`docs/superpowers/specs/2026-11-30-loxone-muster.svg`): Klemmen als Kreise,
   * Anschlussnamen waagrecht, je Gruppe ein Balken am Rand. Mit Gruppen (auch einer leeren Liste) steht das Kennzeichen
   * links oben. Die Pfadmitte ist die waagrechte Mitte des Kastens.
   */
  groups?: BoxGroup[];
  /**
   * Einfache Variante (DMX4ALL, ohne Muster): dieselben Balken und Gruppennamen auf der gewöhnlichen Zeichnung.
   * Anschlüsse, Rahmen und Kennzeichen bleiben, wo sie ohne Gruppen lägen; Namen nur oben und unten, zwischen
   * Anschluss- und Gerätenamen, seitliche Gruppen nur als Balken. Nicht zusammen mit `groups`.
   */
  bars?: BoxGroup[];
  /** Nur mit `groups`: Funktion im Pfeilschild am rechten Rand (`KNX`, `Relay` …); der Gerätename rückt dann unter das Kennzeichen. */
  arrow?: string;
  /**
   * Nur im einfachen Kasten: Beschriftung je Anschluss oben bzw. unten in Zeilen, vom Rand nach innen (WAGO: Klemmennummer,
   * dahinter die Bezeichnung). Jede Zeile wird für sich eingepasst (bis 1,75 mm, höchstens 4,6 mm breit); die Zeile
   * `EARTH_SIGN` zeichnet das Schutzleiterzeichen. Ohne Angabe für einen Anschluss steht sein Name in einer Zeile. Der
   * Anschlussname selbst (für Listen) bleibt, wie er ist. Der Gerätename steht mittig im freien Band; reicht es nicht, wächst
   * der Kasten in Schritten von 2,5 mm.
   */
  lines?: { top?: string[][]; bottom?: string[][] };
  /** Gestrichelter Rahmen. */
  dashed?: boolean;
  /** Nur mit `groups`: Schliesser-Zeichen zwischen benachbarten Klemmen `….1` und `….2` oben und unten (Relaisausgänge). */
  contactsBetween?: boolean;
  /**
   * Reihenfolge der Seiten beim Vergeben der Kennungen doppelter Namen (`GND`, `GND~2` …); ohne Angabe oben, unten,
   * links, rechts. Wechseln Anschlüsse die Seite, hält sie jede Kennung beim selben Anschluss wie zuvor.
   */
  idOrder?: Side[];
}

/** Farben der Gruppenbalken, abgelesen aus dem Muster. */
export const BOX_COLORS = { supply: '#92d050', link: '#1414e6', relay: '#f01414', analog: '#9a9a9a', bus: '#111111' } as const;

/** `SIZE`: Schrift seitlicher Anschlussnamen im Kasten nach Muster (seit dem 08.12.2026 2,25 statt 1,8 mm). */
const PITCH = 2 * GRID, STUB = GRID, SIZE = 225;
const up = (v: number) => Math.ceil(v / GRID) * GRID;

/** Masse des Musters in 1/100 mm, gemessen vom Rand nach innen. */
const PATTERN = {
  /** Anschlusslinie reicht so weit in den Kasten, dahinter die Klemme. */ lead: 110, terminal: 200, radius: 85,
  /** Grundlinie des Anschlussnamens oben bzw. unten. */ nameTop: 490, nameBottom: 350,
  /** Grundlinie des Gruppennamens. */ groupTop: 820, groupBottom: 600, groupSize: 250, groupMin: 200,
  /** Höhe des Schliesser-Zeichens. */ contactTop: 820, contactBottom: 660,
  /** Halbe Balkendicke und Überstand über die äusseren Anschlüsse. */ bar: 60, barOver: 215,
  /** Platz, den Anschlussnamen und Gruppen oben und unten belegen. */ busyTop: 900, busyBottom: 800,
  arrowSize: 340, arrowHalf: 300, tagSize: 300, nameSize: 210,
  /** Grundlinie des Gerätenamens unter dem Kennzeichen; darunter beginnt der Kontaktspiegel. */ nameBase: 540,
  /** Höhe jedes Kastens, auch ohne Schliesser-Zeichen. */ height: 4000,
};

/** Masse der einfachen Variante (kompakter Look) in 1/100 mm, gemessen vom Rand nach innen. */
const SIMPLE = {
  /** Grundlinie des Anschlussnamens oben bzw. unten. */ nameTop: 220, nameBottom: 100,
  /** Grundlinie und Grösse des Gruppennamens oben bzw. unten: bleibt 2 mm, weil er zwischen Anschluss- und Gerätenamen steht. */ groupTop: 450, groupBottom: 300, groupSize: 200,
  /** Schriftgrösse seitlicher Anschlussnamen, Abstand vom Rand. */ sideSize: 175, sideMin: 140, sideInset: 100,
  /**
   * Erster seitlicher Anschluss unter der Oberkante, unter Anschluss- und Gruppennamen; der letzte liegt mindestens 5 mm
   * über der Unterkante. So bleibt der Kasten mit einem Anschluss je Seite 12,5 mm hoch und wächst je weiteren um 5 mm.
   */
  sideFirst: 750, sideLast: 500,
};

/** Zeile, die im Kasten mit Zeilen (`lines`) als Schutzleiterzeichen gezeichnet wird. */
export const EARTH_SIGN = '⏚';

/** Masse der Beschriftung in Zeilen (einfacher Kasten mit `lines`) in 1/100 mm. */
const LINES = {
  /** Grundlinie der ersten Zeile unter der Ober- bzw. über der Unterkante, Zeilenabstand, grösste Schrift. */ top: 220, bottom: 100, pitch: 210, size: 175,
  /** Platz unter der Grundlinie und über ihr (Unterlänge, Versalhöhe). */ below: 40, above: 135,
  /** Rand des Gerätenamens zu den Zeilen. */ gap: 150,
  /** Schutzleiterzeichen: Halbmesser, Mitte über der Grundlinie, Strichstärke. */ sign: 100, signUp: 70, signW: 18,
};
/** Schriftgrösse einer Zeile: so gross wie möglich bis 1,75 mm, höchstens 4,6 mm breit, nie unter 0,7 mm. */
export const lineSize = (text: string) => Math.max(70, Math.min(LINES.size, Math.floor(460 / textWidth(text, 1))));
/**
 * Schutzleiterzeichen um `c`: Kreis (als dünner Linienzug, ein Kreis hätte die volle Strichstärke) mit Stiel und drei
 * kürzer werdenden Strichen, wie das Symbol «Schutzleiter PE» der Grundbibliothek im Kleinen. Eigene Zeichnung.
 */
function earthSign([x, y]: Pt): Shape[] {
  const r = LINES.sign, w = LINES.signW;
  const ring: Pt[] = Array.from({ length: 24 }, (_, i) => [Math.round(x + r * Math.cos((i * Math.PI) / 12)), Math.round(y + r * Math.sin((i * Math.PI) / 12))]);
  return [
    { t: 'line', closed: true, pts: ring, w },
    { t: 'line', pts: [[x, y - r], [x, y - 45]], w }, { t: 'line', pts: [[x - 62, y - 45], [x + 62, y - 45]], w },
    { t: 'line', pts: [[x - 40, y], [x + 40, y]], w }, { t: 'line', pts: [[x - 18, y + 45], [x + 18, y + 45]], w },
  ];
}

/** Unterhalb dieser Grösse entfällt ein Gruppenname. */
const MIN_GROUP_SIZE = 100;

/** `a` und `b` sind die Klemmen `….1` und `….2` desselben Ausgangs. */
const isPair = (a: string, b: string | undefined) => { const m = /^(.+)\.1$/.exec(a); return !!m && b === `${m[1]}.2`; };

/**
 * Schriftgrösse eines waagrechten Anschlussnamens (seit dem 08.12.2026 rund 25 % grösser als im Muster): bis vier Zeichen
 * 1,75 mm, fünf 1,5 mm, längere höchstens 1,2 mm; immer so, dass der Name im 5-mm-Raster bleibt (höchstens 4,6 mm breit,
 * damit er auch neben einem überlangen Nachbarn frei steht), aber nie unter 0,7 mm.
 */
const pinSize = (name: string) => Math.max(70, Math.min(name.length <= 4 ? 175 : name.length === 5 ? 150 : 120, Math.floor(460 / textWidth(name, 1))));

type Sides = Record<Side, string[]>;

/** Kennungen je Seite; doppelte Namen erhalten `~2`, `~3` … in der Reihenfolge `idOrder`. */
function pinIds(sides: Sides, idOrder: Side[] | undefined): Record<Side, string[]> {
  const ids: Record<Side, string[]> = { top: [], bottom: [], left: [], right: [] };
  const used = new Set<string>();
  const order = [...new Set<Side>([...(idOrder ?? []), 'top', 'bottom', 'left', 'right'])];
  for (const side of order) {
    for (const n of sides[side]) {
      let id = n.slice(0, 36) || String(used.size + 1);
      for (let k = 2; used.has(id); k++) id = `${n.slice(0, 32)}#${k}`.replace('#', '~');
      used.add(id);
      ids[side].push(id);
    }
  }
  return ids;
}

/** Rechteck mit frei benannten Anschlüssen; die Namen stehen innen am jeweiligen Rand. */
export function deviceBox(input: BoxInput): SymbolDef {
  if (input.groups !== undefined && input.bars !== undefined) throw new Error(`${input.id}: groups und bars schliessen sich aus`);
  if (input.groups === undefined && (input.arrow !== undefined || input.contactsBetween)) throw new Error(`${input.id}: arrow und contactsBetween nur mit groups`);
  if (input.groups !== undefined && input.lines !== undefined) throw new Error(`${input.id}: lines nur im einfachen Kasten`);
  const sides: Sides = { top: input.top ?? [], bottom: input.bottom ?? [], left: input.left ?? [], right: input.right ?? [] };
  const ids = pinIds(sides, input.idOrder);
  const drawn = input.groups !== undefined ? patternBox(input, input.groups, sides, ids) : simpleBox(input, sides, ids);
  return {
    format: 1, id: input.id, version: input.version ?? 1, name: input.name, category: input.category, letter: input.letter, ...drawn, pinLabels: 'none',
    source: input.source ?? 'Voltaro, Gerätekasten', license: input.license ?? 'proprietär', author: input.author ?? 'Voltaro', review: 'unverified',
  };
}

type Drawn = Pick<SymbolDef, 'geometry' | 'pins' | 'tagAt' | 'pathX'>;

/** Balken je Gruppe; `edgeAt` liefert die Lage eines Anschlusses auf dem Rand. */
function groupBars(groups: BoxGroup[], sides: Sides, edgeAt: (side: Side, i: number) => Pt): Shape[] {
  const out: Shape[] = [];
  for (const g of groups) {
    const names = sides[g.side];
    const from = Math.max(0, g.from), to = Math.min(names.length, g.from + g.count) - 1;
    if (to < from) continue;
    const [a, b] = [edgeAt(g.side, from), edgeAt(g.side, to)];
    const vertical = g.side === 'left' || g.side === 'right';
    const [x0, x1, y0, y1] = vertical
      ? [a[0] - PATTERN.bar, a[0] + PATTERN.bar, a[1] - PATTERN.barOver, b[1] + PATTERN.barOver]
      : [a[0] - PATTERN.barOver, b[0] + PATTERN.barOver, a[1] - PATTERN.bar, a[1] + PATTERN.bar];
    const pts: Pt[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    out.push({ t: 'line', closed: true, fill: true, pts, w: 18, color: g.color }, { t: 'line', closed: true, pts, w: 18 });
  }
  return out;
}

/** Waagrechte Lagen einer mittig stehenden Reihe im Polabstand, um 0. */
const centred = (count: number) => Array.from({ length: count }, (_, i) => Math.round(((i - (count - 1) / 2) * POLE) / GRID) * GRID);

/**
 * Lagen der oberen Reihe: Besteht sie nur aus verschiedenen Netzleiternamen mit mindestens einem Aussenleiter, liegen
 * die Anschlüsse auf den festen Plätzen (`slotRow`). Eine Reihe nur aus `N` und `PE` hat keinen Leiter auf der
 * Pfadmitte und steht deshalb mittig wie jede andere.
 */
function topRow(names: string[]): number[] {
  const slots = new Set(names).size === names.length && names.some((n) => /^L[123]?$/.test(n)) ? slotRow(names) : null;
  return slots ?? centred(names.length);
}

/**
 * Kompakter Gerätekasten (Entwurf «Symbol-Look kompakt und mittig im Pfad»): Einfügepunkt auf der Pfadmitte, Kasten
 * 12,5 mm hoch (Oberkante −7,5 mm), Anschlüsse oben und unten mit 2,5 mm Anschlusslinie (−10 bzw. +7,5 mm), Namen
 * waagrecht innen am Rand, Gerätename mittig. Seitliche Anschlüsse liegen 2,5 mm vor dem Rand im 5-mm-Raster; der
 * Kasten wächst dafür in Schritten von 5 mm.
 */
function simpleBox(input: BoxInput, sides: Sides, ids: Record<Side, string[]>): Drawn {
  const bars = input.bars ?? [];
  const xs = { top: topRow(sides.top), bottom: centred(sides.bottom.length) };
  const name = input.name.slice(0, 100);
  // Die Breite rechnet mit der kleinen Schrift (Gerätename 1,8 mm, seitliche Namen 1,4 mm), wie vor dem 08.12.2026.
  const nameWidth = textWidth(name, NAME_MIN);
  const longest = (names: string[], size: number) => Math.max(0, ...names.map((n) => textWidth(n.slice(0, 40), size)));
  const inner = Math.max(...(['left', 'right'] as const).map((s) => (sides[s].length ? up(longest(sides[s], SIMPLE.sideMin) + 2 * SIMPLE.sideInset) : 0)));

  // Waagrecht: beide Reihen mit 2,5 mm Rand, breiter, wenn der Gerätename (und seitliche Namen) es verlangen.
  const row = [...xs.top, ...xs.bottom];
  let [x0, x1] = row.length ? [Math.min(...row) - GRID, Math.max(...row) + GRID] : [-GRID, GRID];
  const need = 2 * inner + nameWidth + 400;
  if (x1 - x0 < need) { const grow = up((need - (x1 - x0)) / 2); x0 -= grow; x1 += grow; }

  // Schrift so gross, wie der Kasten zulässt: seitliche Namen 1,75 mm, wenn der Gerätename daneben Platz behält, der
  // Gerätename bis 2,25 mm mit 1 mm Rand.
  const room = (size: number) => x1 - x0 - 200 - 2 * Math.max(...(['left', 'right'] as const).map((s) => (sides[s].length ? longest(sides[s], size) + 2 * SIMPLE.sideInset : 0)));
  const sideSize = room(SIMPLE.sideSize) >= nameWidth ? SIMPLE.sideSize : SIMPLE.sideMin;
  const nameSize = nameWidth ? Math.max(NAME_MIN, Math.min(NAME_SIZE, Math.floor((NAME_MIN * room(sideSize)) / nameWidth / 5) * 5)) : NAME_SIZE;

  // Beschriftung in Zeilen: Platz, den die Zeilen oben und unten belegen, gemessen vom Rand.
  const stacked = input.lines;
  const linesOf = (side: 'top' | 'bottom', i: number): string[] => stacked?.[side]?.[i]?.map((l) => l.slice(0, 40)) ?? [sides[side][i]!.slice(0, 40)];
  const rows = (side: 'top' | 'bottom') => Math.max(0, ...sides[side].map((_, i) => linesOf(side, i).length));
  const busyTop = rows('top') ? LINES.top + (rows('top') - 1) * LINES.pitch + LINES.below : 0;
  const busyBottom = rows('bottom') ? LINES.bottom + (rows('bottom') - 1) * LINES.pitch + LINES.above : 0;

  // Senkrecht: Oberkante auf der oberen Anschlusshöhe.
  const y0 = -DEVICE_PIN_Y;
  const sideCount = Math.max(sides.left.length, sides.right.length);
  const sideNeed = sideCount ? SIMPLE.sideFirst + (sideCount - 1) * POLE + SIMPLE.sideLast : 0;
  const lineNeed = stacked ? up(busyTop + busyBottom + (nameWidth ? Math.round(nameSize * 0.95) + 2 * LINES.gap : 0)) : 0;
  const height = Math.max(BOX_HEIGHT + Math.ceil(Math.max(0, sideNeed - BOX_HEIGHT) / POLE) * POLE, lineNeed);
  const y1 = y0 + height;
  // Gerätename: mittig im Kasten, mit Zeilen mittig im freien Band dazwischen.
  const nameY = stacked ? Math.round((y0 + (busyTop || 100) + y1 - (busyBottom || 100)) / 2 + nameSize * 0.28) : Math.round(y0 + height / 2 + nameSize * 0.35);

  const edgeAt = (side: Side, i: number): Pt => {
    if (side === 'top') return [xs.top[i]!, y0];
    if (side === 'bottom') return [xs.bottom[i]!, y1];
    return [side === 'left' ? x0 : x1, y0 + SIMPLE.sideFirst + i * POLE];
  };
  const geometry: Shape[] = [
    { t: 'line', closed: true, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], ...(input.dashed ? { dash: true } : {}) },
    { t: 'text', at: [Math.round((x0 + x1) / 2), nameY], text: name, size: nameSize, anchor: 'middle' },
    ...groupBars(bars, sides, edgeAt),
  ];

  const pins: Pin[] = [];
  const outward = { top: [0, -STUB], bottom: [0, STUB], left: [-STUB, 0], right: [STUB, 0] } as const;
  for (const side of ['top', 'bottom', 'left', 'right'] as const) {
    sides[side].forEach((n, i) => {
      const edge = edgeAt(side, i);
      const at: Pt = [edge[0] + outward[side][0], edge[1] + outward[side][1]];
      const text = n.slice(0, 40);
      pins.push({ id: ids[side][i]!, name: text, x: at[0], y: at[1], dir: ({ top: 'up', bottom: 'down', left: 'left', right: 'right' } as const)[side], required: false });
      geometry.push({ t: 'line', pts: [at, edge] });
      if (stacked && (side === 'top' || side === 'bottom')) {
        linesOf(side, i).forEach((line, row) => {
          const base = side === 'top' ? y0 + LINES.top + row * LINES.pitch : y1 - LINES.bottom - row * LINES.pitch;
          if (line === EARTH_SIGN) geometry.push(...earthSign([edge[0], base - LINES.signUp]));
          else geometry.push({ t: 'text', at: [edge[0], base], text: line, size: lineSize(line), anchor: 'middle' });
        });
        return;
      }
      geometry.push(side === 'top' || side === 'bottom'
        ? { t: 'text', at: [edge[0], side === 'top' ? y0 + SIMPLE.nameTop : y1 - SIMPLE.nameBottom], text, size: pinSize(n), anchor: 'middle' }
        : { t: 'text', at: [side === 'left' ? x0 + SIMPLE.sideInset : x1 - SIMPLE.sideInset, edge[1] + 50], text, size: sideSize, anchor: side === 'left' ? 'start' : 'end' });
    });
  }

  // Gruppennamen oben und unten zwischen Anschluss- und Gerätenamen, nicht breiter als der eigene Balken; zu kleine entfallen.
  for (const g of bars) {
    if (g.side === 'left' || g.side === 'right' || !g.label) continue;
    const from = Math.max(0, g.from), to = Math.min(sides[g.side].length, g.from + g.count) - 1;
    if (to < from) continue;
    const [a, b] = [edgeAt(g.side, from), edgeAt(g.side, to)];
    const text = g.label.slice(0, 40);
    const room = b[0] - a[0] + 2 * PATTERN.barOver;
    const size = Math.min(SIMPLE.groupSize, Math.floor((SIMPLE.groupSize * room) / textWidth(text, SIMPLE.groupSize) / 10) * 10);
    if (size < MIN_GROUP_SIZE) continue;
    geometry.push({ t: 'text', at: [Math.round((a[0] + b[0]) / 2), g.side === 'top' ? y0 + SIMPLE.groupTop : y1 - SIMPLE.groupBottom], text, size, anchor: 'middle' });
  }

  return { geometry, pins, tagAt: { at: [x0 - 100, y0 + 300], anchor: 'end' }, pathX: 0 };
}

/** Zeichnung nach dem Loxone-Muster (seit Version 3 der Loxone-Symbole), seit Version 5 alle Kästen 40 mm hoch. */
function patternBox(input: BoxInput, groups: BoxGroup[], sides: Sides, ids: Record<Side, string[]>): Drawn {
  /** Breite des Pfeilschilds samt Rand. */
  const arrowWidth = input.arrow === undefined ? 0 : Math.ceil((400 + textWidth(input.arrow.slice(0, 40), PATTERN.arrowSize) + 350) / 50) * 50;
  const slots = Math.max(sides.top.length, sides.bottom.length);
  // Anschlüsse ab 5 mm im 5-mm-Raster, mindestens 25 mm, das Pfeilschild passt hinein.
  const width = Math.ceil(Math.max(slots * PITCH + PITCH, 2500, arrowWidth + GRID) / PITCH) * PITCH;
  // Einheitlich 40 mm (Platz für Schliesser-Zeichen), damit Kästen nebeneinander bündig stehen (Auftraggeber, 02.12.2026).
  const height = Math.max(PATTERN.height, Math.max(sides.left.length, sides.right.length) * PITCH + 2 * PATTERN.busyTop);
  const [x, y] = [-up(width / 2), -up(height / 2)];
  const name = input.name.slice(0, 100);
  const geometry: Shape[] = [
    { t: 'line', closed: true, pts: [[x, y], [x + width, y], [x + width, y + height], [x, y + height]], ...(input.dashed ? { dash: true } : {}) },
    input.arrow !== undefined
      ? { t: 'text', at: [x - 150, y + PATTERN.nameBase], text: name, size: PATTERN.nameSize, anchor: 'end' }
      : { t: 'text', at: [x + width / 2, y + (sides.top.length ? up(Math.max(0, ...sides.top.map((n) => textWidth(n, SIZE))) + 200) : 0) + 400].map(Math.round) as Pt, text: name, size: 250, anchor: 'middle' },
  ];
  const first = (count: number, length: number) => Math.round((length - (count - 1) * PITCH) / 2 / GRID) * GRID;
  /** Eine Reihe aus genau einer Gruppe (etwa ein Bus) steht mittig, alle übrigen beginnen 5 mm vom linken Rand. */
  const start = (side: 'top' | 'bottom') => {
    const count = sides[side].length;
    const own = groups.filter((g) => g.side === side);
    return own.length === 1 && own[0]!.from === 0 && own[0]!.count >= count && count < slots ? first(count, width) : PITCH;
  };
  const sideStart = y + PATTERN.busyTop + PITCH;
  /** Lage des `i`-ten Anschlusses einer Seite, auf dem Rand. */
  const edgeAt = (side: Side, i: number): Pt => {
    if (side === 'top') return [x + start('top') + i * PITCH, y];
    if (side === 'bottom') return [x + start('bottom') + i * PITCH, y + height];
    return [side === 'left' ? x : x + width, sideStart + i * PITCH];
  };
  /** Einheitsvektor vom Rand nach innen. */
  const inward = { top: [0, 1], bottom: [0, -1], left: [1, 0], right: [-1, 0] } as const;

  geometry.push(...groupBars(groups, sides, edgeAt));

  const pins: Pin[] = [];
  const add = (side: Side, i: number) => {
    const n = sides[side][i]!;
    const edge = edgeAt(side, i);
    const [dx, dy] = inward[side];
    const at: Pt = [edge[0] - dx * STUB, edge[1] - dy * STUB];
    const dir = ({ top: 'up', bottom: 'down', left: 'left', right: 'right' } as const)[side];
    pins.push({ id: ids[side][i]!, name: n.slice(0, 40), x: at[0], y: at[1], dir, required: false });
    const text = n.slice(0, 40);
    const inside = (d: number): Pt => [edge[0] + dx * d, edge[1] + dy * d];
    const label: Shape = side === 'top' || side === 'bottom'
      ? { t: 'text', at: [edge[0], side === 'top' ? y + PATTERN.nameTop : y + height - PATTERN.nameBottom], text, size: pinSize(n), anchor: 'middle' }
      : { t: 'text', at: [edge[0] + dx * 350, edge[1] + 60], text, size: SIZE, anchor: side === 'left' ? 'start' : 'end' };
    geometry.push({ t: 'line', pts: [at, inside(PATTERN.lead)] }, { t: 'circle', c: inside(PATTERN.terminal), r: PATTERN.radius }, label);
  };
  (['top', 'bottom', 'left', 'right'] as const).forEach((side) => sides[side].forEach((_, i) => add(side, i)));

  for (const g of groups) {
    const names = sides[g.side];
    const from = Math.max(0, g.from), to = Math.min(names.length, g.from + g.count) - 1;
    if (to < from || !g.label) continue;
    const [a, b] = [edgeAt(g.side, from), edgeAt(g.side, to)];
    const text = g.label.slice(0, 40);
    if (g.side === 'top' || g.side === 'bottom') {
      // 2,5 mm, wenn der Name über seinem Balken Platz hat, sonst bis hinunter zu den 2 mm des Musters.
      const room = b[0] - a[0] + 2 * PATTERN.barOver;
      const size = Math.max(PATTERN.groupMin, Math.min(PATTERN.groupSize, Math.floor((PATTERN.groupSize * room) / textWidth(text, PATTERN.groupSize) / 10) * 10));
      geometry.push({ t: 'text', at: [Math.round((a[0] + b[0]) / 2), g.side === 'top' ? y + PATTERN.groupTop : y + height - PATTERN.groupBottom], text, size, anchor: 'middle' });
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

  return { geometry, pins, tagAt: { at: [x - 150, y + 240], anchor: 'end' }, pathX: patternPathX(pins, x + width / 2) };
}

/**
 * Pfadmitte eines Kastens nach Muster: die Stelle im 5-mm-Raster der Anschlüsse oben und unten, die der Kastenmitte am
 * nächsten liegt (bei Gleichstand die linke). Liegen obere und untere Reihe in verschiedenem Raster, gilt die Reihe mit
 * mehr Anschlüssen, bei Gleichstand die obere. Ohne solche Anschlüsse die Kastenmitte auf 2,5 mm gerundet.
 */
function patternPathX(pins: Pin[], centre: number): number {
  const [top, bottom] = (['up', 'down'] as const).map((d) => pins.filter((p) => p.dir === d).map((p) => p.x)) as [number[], number[]];
  const grid = (v: number) => ((v % PITCH) + PITCH) % PITCH;
  const row = new Set([...top, ...bottom].map(grid)).size <= 1 ? [...top, ...bottom] : bottom.length > top.length ? bottom : top;
  if (!row.length) return Math.round(centre / GRID) * GRID;
  const left = centre - grid(centre - row[0]!);
  return (centre - left <= left + PITCH - centre ? left : left + PITCH) + 0;
}
