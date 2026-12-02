/** Neunummerieren und Auswahl von Betriebsmitteln aus einer Auswertung (Teil von `refs.ts`). */
import type * as Y from 'yjs';
import { symbolLetter } from '../fragment';
import type { Id } from '../ids';
import { byOrder, type ProjectIndex } from '../index-doc';
import { schemeFor, suggestTag } from '../naming';
import type { SymbolDef } from '../symbols';
import { T } from '../texts';
import type { Project, ProjectDevice } from './types';

export interface Renumbering { deviceId: Id; locationId: Id; from: string; to: string }

/**
 * Vorschau der Neunummerierung: nur automatische Kennzeichen im gewählten Bereich, geordnet nach Seite,
 * dann von oben nach unten und von links nach rechts. Alle übrigen Kennzeichen bleiben belegt.
 */
export function planRenumber(project: Project, indexDoc: Y.Doc, symbols: Map<string, SymbolDef>, scope: { pageId?: Id; locationId?: Id } = {}): Renumbering[] {
  const order = [...project.placements.values()];
  const rank = new Map(order.map((l, i) => [l.placement.id, i]));
  const candidates = [...project.byDevice].flatMap(([deviceId, list]) => {
    const device = project.devices.get(deviceId), main = list[0]!;
    if (!device || device.deleted || device.tag.mode === 'manual' || device.tag.conflict) return [];
    if ((scope.pageId && main.pageId !== scope.pageId) || (scope.locationId && device.locationId !== scope.locationId)) return [];
    return [{ device, main }];
  }).sort((a, b) => rank.get(a.main.placement.id)! - rank.get(b.main.placement.id)!);
  const renumbered = new Set(candidates.map((c) => c.device.id));
  const taken = new Map<Id, Set<string>>();
  const takenIn = (locationId: Id) => {
    let set = taken.get(locationId);
    if (!set) taken.set(locationId, (set = new Set([...project.devices.values()].filter((d) => d.locationId === locationId && !d.deleted && !renumbered.has(d.id) && project.byDevice.has(d.id)).map((d) => d.tag.value))));
    return set;
  };
  return candidates.flatMap(({ device, main }) => {
    const symbol = symbols.get(main.placement.s);
    const letter = symbol ? symbolLetter(indexDoc, symbol) : '';
    if (!letter) return [];
    const set = takenIn(device.locationId);
    const to = suggestTag(schemeFor(indexDoc, device.locationId), { letter, page: project.index.pages.get(main.pageId)!.number.value, path: main.path }, set);
    set.add(to);
    return to === device.tag.value ? [] : [{ deviceId: device.id, locationId: device.locationId, from: device.tag.value, to }];
  });
}

/**
 * Auswahl an Betriebsmitteln für eine Darstellung: alle gezeichneten, die zur Suche passen (Bezeichnung, Verwendungszweck
 * oder der angezeigte Eintrag «Bezeichnung · Zweck»), sortiert und erst dann auf `limit` gekürzt. Das aktuelle bleibt immer
 * dabei. `total`: wie viele ausser dem aktuellen passen.
 */
export function deviceChoices(project: Project, current: Id, query: string, limit: number): { list: ProjectDevice[]; total: number } {
  const needle = query.trim().toLowerCase();
  const option = (id: Id) => T.deviceOption(project.designation(id), project.devices.get(id)?.data?.purpose?.value);
  const label = new Map<Id, string>();
  const name = (id: Id) => { let v = label.get(id); if (v === undefined) label.set(id, (v = project.designation(id))); return v; };
  const sort = (a: ProjectDevice, b: ProjectDevice) => name(a.id).localeCompare(name(b.id), 'de-CH', { numeric: true });
  const matching = [...project.devices.values()].filter((d) => d.id !== current && !d.deleted && project.byDevice.has(d.id)
    && (!needle || [name(d.id), d.data?.purpose?.value, option(d.id)].some((t) => t?.toLowerCase().includes(needle)))).sort(sort);
  const own = project.devices.get(current);
  return { list: [...(own ? [own] : []), ...matching.slice(0, limit)].sort(sort), total: matching.length };
}

export const sortedPotentials = (index: ProjectIndex) => [...index.potentials.values()].filter((p) => !p.deleted).sort(byOrder);
