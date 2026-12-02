import { drawingArea, placementPurpose, placementRating, placementTag, routeField, type Id, type RouteLabels, type Routing, type Terminal } from '@voltaro/shared';
import type { PageState } from './usePage';

/**
 * Wegsuche der Seite für Befehle und Vorschau: Kennzeichen und Kenndaten wie gezeichnet, gesucht wird nur auf der
 * Zeichenfläche.
 */
export function pageRouting(state: Pick<PageState, 'page' | 'symbols' | 'devices'>, terminals: Map<Id, Terminal>): Routing {
  const area = drawingArea(state.page.format);
  const labels: RouteLabels = (p) => ({ tag: placementTag(p, state.devices, terminals), rating: placementRating(p, state.devices), purpose: placementPurpose(p, state.devices) });
  return { symbols: state.symbols, field: (model, skip) => routeField(model, state.symbols, labels, [area.x, area.y, area.right, area.bottom], skip) };
}
