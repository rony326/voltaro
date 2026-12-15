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
