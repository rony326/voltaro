import { drawingArea, placeLabel, placementPurpose, placementRating, placementTag, routeField, type Annotation, type Id, type RouteLabels, type Routing, type Terminal } from '@voltaro/shared';
import type { PageState } from './usePage';

/** Hinweise der Auswertung, die als Hindernis gelten: der Zweck einer Klemme bzw. einer Klemmenleiste. */
const OBSTACLE_NOTES = new Set(['purpose', 'boxPurpose']);

/**
 * Wegsuche der Seite für Befehle und Vorschau: Kennzeichen, Kenndaten und Zweck wie gezeichnet, gesucht wird nur auf
 * der Zeichenfläche. Hinweise stehen dort, wo die Auswertung die Darstellung sah (`state.model`); wurde sie seither
 * verschoben (etwa beim Ziehen), wandern sie mit.
 */
export function pageRouting(
  state: Pick<PageState, 'page' | 'model' | 'symbols' | 'devices'>, terminals: Map<Id, Terminal>,
  annotations?: { get(id: Id): Annotation[] | undefined },
): Routing {
  const area = drawingArea(state.page.format);
  const seen = state.model;
  const labels: RouteLabels = (p) => {
    const base = seen.placements.get(p.id)?.pos ?? p.pos;
    const [dx, dy] = [p.pos[0] - base[0], p.pos[1] - base[1]];
    const notes = (annotations?.get(p.id) ?? []).filter((a) => OBSTACLE_NOTES.has(a.key))
      .map((a) => placeLabel({ ...a.shape, at: [a.shape.at[0] + dx, a.shape.at[1] + dy] }, a.key, p));
    return { tag: placementTag(p, state.devices, terminals), rating: placementRating(p, state.devices), purpose: placementPurpose(p, state.devices), notes };
  };
  return { symbols: state.symbols, field: (model, skip) => routeField(model, state.symbols, labels, [area.x, area.y, area.right, area.bottom], skip) };
}
