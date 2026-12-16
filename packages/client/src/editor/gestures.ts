/** Gesten der Zeichenfläche und ihre reinen Rechenfunktionen, ohne React und DOM. */
import { add, LABEL_STEP, type Id, type PageModel, type Pt, type Shape } from '@voltaro/shared';
import type { View } from './pinch';

export type Gesture =
  | { type: 'pan'; screen: Pt; view: View }
  | { type: 'move'; screen: Pt; start: Pt; delta: Pt; ids: Id[]; anchor: Anchor | null; moved?: boolean }
  /** Ein Teilstück quer ziehen. `path`: der Weg beim Anfassen, in dem `segment` zählt; `axis`: die Richtung des Ziehens. */
  | { type: 'segment'; id: Id; segment: number; path: string; axis: 0 | 1; screen: Pt; start: Pt; offset: number; moved?: boolean }
  | { type: 'box'; start: Pt; end: Pt; add: boolean }
  /** Eine Beschriftung ziehen: `base` ist ihre Verschiebung beim Anfassen, `offset` die neue. Ein Klick springt bei Verweisen (`jump`). */
  | { type: 'label'; id: Id; key: string; screen: Pt; start: Pt; base: Pt; offset: Pt; moved?: boolean; jump?: { pageId: Id; placementId: Id } }
  | { type: 'resize'; id: Id; end: 'x1' | 'x2'; x: number }
  /** Gehäuse oder Ausschnitt aufziehen, Punkte im Raster. */
  | { type: 'draw'; start: Pt; end: Pt };

/** Welche Richtungen beim Platzieren und Verschieben auf die Feldmitte rasten. */
export interface FieldSnap { row: boolean; column: boolean }
/**
 * Lage des gegriffenen Elements; ein Abgriff einer Schiene behält deren Höhe (`row: false`). `offset`: Abstand des
 * Anschlusses, den «Spalte mittig» einrastet, rechts vom Einfügepunkt.
 */
export interface Anchor { pos: Pt; row: boolean; offset: number; /** Gehäuse einer Front: Ins Raster fällt die Ecke, `pos` ist die Mitte. */ corner?: Pt }

/** Bis zu so vielen Bildpunkten Bewegung bleibt ein Druck ein Klick (Leitungsteilstück, Einrasten auf Felder). */
export const CLICK = 4;
/** Eine Beschriftung wird erst ab so vielen Bildpunkten gezogen; davor ist es ein Klick. */
export const LABEL_DRAG = 3;
export const toStep = (n: number) => Math.round(n / LABEL_STEP) * LABEL_STEP + 0;

/**
 * Verschiebt eine Vorschau lokal; ins Dokument geschrieben wird erst beim Loslassen. Wie `moveElements`: Schienen nur
 * senkrecht, Abgriffe in der Höhe ihrer Schiene, waagrecht nur, wenn sie selbst ausgewählt sind.
 */
export function shifted(model: PageModel, ids: Set<Id>, delta: Pt): PageModel {
  const move = <E extends { id: Id; pos: Pt }>(map: Map<Id, E>) => new Map([...map].map(([id, e]) => [id, ids.has(id) ? { ...e, pos: add(e.pos, delta) } : e]));
  const rails = new Map([...model.rails].map(([id, r]) => [id, ids.has(id) ? { ...r, y: r.y + delta[1] } : r]));
  const junctions = new Map([...model.junctions].map(([id, j]) => {
    const rail = j.railId ? rails.get(j.railId) : undefined;
    if (!rail) return [id, ids.has(id) ? { ...j, pos: add(j.pos, delta) } : j];
    return [id, { ...j, pos: [j.pos[0] + (ids.has(id) ? delta[0] : 0), rail.y] as Pt }];
  }));
  const connections = new Map([...model.connections].map(([id, c]) => {
    const moving = [c.a, c.b].filter((e) => ids.has('junction' in e ? e.junction : e.placement)).length;
    // Selbsttätig geführte Leitungen werden beim Loslassen neu gesucht; bis dahin die einfache Führung ohne Knicke.
    if (moving === 1 && c.routed === 'auto') return [id, { ...c, via: [] }];
    return [id, moving === 2 ? { ...c, via: c.via.map((p) => add(p, delta)) } : c];
  }));
  return { ...model, placements: move(model.placements), junctions, texts: move(model.texts), connections, rails, panels: move(model.panels), cutouts: move(model.cutouts) };
}

/** Anfassfläche einer Darstellung `[x, y, Breite, Höhe]`: die Linien und Kreise mit 1 mm Rand, Texte zählen nicht. */
export function bounds(shapes: Shape[]): [number, number, number, number] {
  const pts = shapes.flatMap((s): Pt[] => (s.t === 'line' ? s.pts : s.t === 'text' ? [] : [[s.c[0] - s.r, s.c[1] - s.r], [s.c[0] + s.r, s.c[1] + s.r]]));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x = Math.min(...xs) - 100, y = Math.min(...ys) - 100;
  return [x, y, Math.max(...xs) - x + 100, Math.max(...ys) - y + 100];
}

/** Teilstücke eines Linienzugs. */
export const segments = (path: Pt[]) => path.slice(1).map((b, i) => [path[i]!, b] as const);
