/** Reine Rechenfunktionen der Front-Seite im Editor, ohne React und DOM. */
import { frontSuggestions, GRID, keyFunction, snapPoint, symbolFunction, type Cutout, type Id, type PageModel, type Panel, type ProjectDevice, type Pt, type SymbolDef } from '@voltaro/shared';
import type { Library } from './palette-state';

/** Bohrung für Befehlsgeräte 22 mm: 22,5 mm, im Raster. */
export const HOLE_22 = 2250;

/**
 * Gehäuse oder Ausschnitt aus einem Aufziehen. Ein Gehäuse spannt sich zwischen den beiden Ecken auf (`pos` = linke obere Ecke),
 * ein Ausschnitt von seiner Mitte aus (`pos` = Mitte, wie beim Zeichnen in `cutoutShapes`), damit die Mitte im Raster bleibt.
 * Ein Klick ohne Ziehen setzt eine runde Bohrung 22,5 mm; ein Gehäuse ohne Fläche gibt es nicht (`null`).
 */
export function drawnArea(tool: 'panel', start: Pt, end: Pt): Omit<Panel, 'id'> | null;
export function drawnArea(tool: 'cutout', start: Pt, end: Pt): Omit<Cutout, 'id'> | null;
export function drawnArea(tool: 'panel' | 'cutout', start: Pt, end: Pt): Omit<Panel, 'id'> | Omit<Cutout, 'id'> | null {
  const [a, b] = [snapPoint(start), snapPoint(end)];
  const [dx, dy] = [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])];
  if (tool === 'panel') return dx > 0 && dy > 0 ? { pos: [Math.min(a[0], b[0]), Math.min(a[1], b[1])], w: dx, h: dy, kind: 'door' } : null;
  if (dx === 0 && dy === 0) return { pos: a, shape: 'round', w: HOLE_22, h: HOLE_22 };
  return dx > 0 && dy > 0 ? { pos: a, shape: 'rect', w: 2 * dx, h: 2 * dy } : null;
}

/** Auf einer Front nur Ansichtssymbole; Bibliotheken ohne solche fallen weg. */
export const isView = (s: SymbolDef) => symbolFunction(s) === 'view';
export const frontLibraries = (libraries: Library[]): Library[] =>
  libraries.map((l) => ({ ...l, symbols: l.symbols.filter(isView) })).filter((l) => l.symbols.length > 0);

export interface CabinetDevice { device: ProjectDevice; suggestions: string[] }

/**
 * Betriebsmittel des Schranks, die noch nicht auf dieser Seite stehen, nach Kennzeichen geordnet, je mit den vorgeschlagenen
 * Ansichten (`frontSuggestions` zum Symbol ihrer Hauptdarstellung). Klemmenleisten und Kabel stehen nicht auf einer Front.
 */
export function cabinetDevices(devices: Iterable<ProjectDevice>, locationId: Id, model: PageModel, mainSymbol: (deviceId: Id) => string | undefined): CabinetDevice[] {
  const placed = new Set([...model.placements.values()].map((p) => p.deviceId));
  return [...devices]
    .filter((d) => d.locationId === locationId && !d.deleted && !placed.has(d.id))
    .flatMap((device) => {
      const key = mainSymbol(device.id) ?? '';
      return key && keyFunction(key) === 'terminal' ? [] : [{ device, suggestions: frontSuggestions(key) }];
    })
    .sort((a, b) => a.device.tag.value.localeCompare(b.device.tag.value, 'de-CH', { numeric: true }));
}

/** Mass in Millimetern aus einer Eingabe («22,5» oder «22.5») in 1/100 mm; `null`, wenn es nicht im Raster liegt oder nicht positiv ist. */
export function mmValue(text: string): number | null {
  const value = Math.round(Number(text.trim().replace(',', '.')) * 100);
  return text.trim() !== '' && Number.isFinite(value) && value >= GRID && value <= 1_000_000 && value % GRID === 0 ? value : null;
}
/** 1/100 mm als Millimeter zum Anzeigen, mit Dezimalkomma. */
export const mmText = (v: number) => String(v / 100).replace('.', ',');

/** Wählbare Rasterweiten einer Front in 1/100 mm, je Browser gemerkt. */
export const FRONT_GRIDS = [250, 500, 1000, 2500, 5000] as const;
export const DEFAULT_FRONT_GRID = 1000;
export const readFrontGrid = (stored: string | null): number => FRONT_GRIDS.find((g) => String(g) === stored) ?? DEFAULT_FRONT_GRID;

export const panelCentre = (p: Panel): Pt => [p.pos[0] + p.w / 2, p.pos[1] + p.h / 2];

/** Bezugspunkte zum Fluchten: Geräte, Ausschnitte und Gehäusemitten, ohne die bewegten. */
export function alignPoints(model: PageModel, moving: ReadonlySet<Id>): Pt[] {
  const still = <E extends { id: Id }>(map: Map<Id, E>) => [...map.values()].filter((e) => !moving.has(e.id));
  return [...still(model.placements).map((p) => p.pos), ...still(model.cutouts).map((c) => c.pos), ...still(model.panels).map(panelCentre)];
}

const onGrid = (v: number) => Math.round(v / GRID) * GRID + 0;

/**
 * Lage von `point`, je Achse: Liegt ein Bezug in `tolerance`, fluchtet der Punkt mit dem nächsten. Sonst wandert er so,
 * dass `corner` (beim Gehäuse seine Ecke, sonst der Punkt selbst) auf das gewählte Raster `step` fällt.
 */
export function frontSnap(point: Pt, targets: Pt[], tolerance: number, step: number, corner: Pt = point): Pt {
  const axis = (i: 0 | 1) => {
    const near = targets.map((t) => t[i]).filter((v) => Math.abs(v - point[i]) <= tolerance)
      .sort((a, b) => Math.abs(a - point[i]) - Math.abs(b - point[i]))[0];
    return near === undefined ? point[i] + Math.round(corner[i] / step) * step - corner[i] + 0 : onGrid(near);
  };
  return [axis(0), axis(1)];
}

/** Hilfslinien durch `point`: senkrecht (`axis` 0) oder waagrecht (1), wo ein Bezug auf gleicher Höhe liegt. */
export const guideLines = (point: Pt, targets: Pt[]): { axis: 0 | 1; at: number }[] =>
  ([0, 1] as const).filter((i) => targets.some((t) => onGrid(t[i]) === onGrid(point[i]))).map((i) => ({ axis: i, at: point[i] }));
