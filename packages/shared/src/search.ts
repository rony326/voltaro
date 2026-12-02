/**
 * Schnellsuche (Entwurf `docs/superpowers/specs/2026-12-02-schnellsuche-design.md`): findet Betriebsmittel, Klemmen,
 * Seiten, Schränke, Potenziale und Kabel in der Auswertung und sagt, wohin ein Treffer springt.
 */
import type { Id } from './ids';
import { buildTree } from './index-doc';
import type { Project } from './refs';
import { T } from './texts';

export type SearchKind = 'device' | 'terminal' | 'page' | 'location' | 'potential' | 'cable';
/** Wohin ein Treffer führt: ein Element auf einer Seite, eine Seite, oder die Kabelliste. */
export type SearchTarget = { type: 'element'; pageId: Id; elementId: Id } | { type: 'page'; pageId: Id } | { type: 'cables'; cableId: Id };
export interface SearchHit { kind: SearchKind; text: string; detail: string; where: string; target: SearchTarget }

/** So viele Treffer zeigt die Suche höchstens. */
export const SEARCH_LIMIT = 50;
const KIND_ORDER: SearchKind[] = ['device', 'terminal', 'page', 'location', 'potential', 'cable'];

const norm = (s: string) => s.toLowerCase().trim().replace(/\s+/g, ' ');
/** Ohne führendes Zeichen der Kennzeichnung: `-Q1` und `Q1` sind dasselbe. */
const bare = (s: string) => s.replace(/^[-+=]+/, '');

/** 0 genau, 1 beginnt damit, 2 enthält es; `null` ohne Treffer. */
function score(query: string, keys: (string | undefined)[]): number | null {
  const [q, qb] = [query, bare(query)];
  let best: number | null = null;
  for (const raw of keys) {
    if (!raw) continue;
    const k = norm(raw), kb = bare(k);
    const s = k === q || (qb && kb === qb) ? 0 : k.startsWith(q) || (qb && kb.startsWith(qb)) ? 1 : k.includes(q) || (qb && kb.includes(qb)) ? 2 : null;
    if (s !== null && (best === null || s < best)) best = s;
  }
  return best;
}

/**
 * Treffer zu `query`, genau vor Beginn vor enthalten; bei Gleichstand nach Art, dann der Schrank `locationId` zuerst,
 * dann in Blattreihenfolge. Gross- und Kleinschreibung zählt nicht.
 */
export function searchProject(project: Project, query: string, options: { locationId?: Id } = {}): SearchHit[] {
  const q = norm(query);
  if (!q) return [];
  const { index } = project;
  const pageOrder = buildTree(index).plants.flatMap((p) => p.locations.flatMap((l) => l.pages.map((page) => page.id)));
  const rank = new Map(pageOrder.map((id, i) => [id, i]));
  const locationTag = (locationId: Id) => index.locations.get(locationId)?.tag.value ?? '';
  const pageNumber = (pageId: Id) => index.pages.get(pageId)?.number.value ?? '?';
  const found: { hit: SearchHit; score: number; locationId: Id; pageId: Id | null }[] = [];
  const add = (s: number | null, hit: SearchHit, locationId: Id, pageId: Id | null) => { if (s !== null) found.push({ hit, score: s, locationId, pageId }); };
  const element = (pageId: Id, elementId: Id): SearchTarget => ({ type: 'element', pageId, elementId });

  for (const [deviceId, list] of project.byDevice) {
    const device = project.devices.get(deviceId), main = list[0];
    if (!device || device.deleted || !main) continue;
    const rating = device.data?.rating?.value, purpose = device.data?.purpose?.value;
    const symbol = main.symbol?.name;
    add(score(q, [device.tag.value, project.designation(deviceId), rating, purpose, symbol]), {
      kind: 'device', text: device.tag.value || '?', detail: [symbol, rating, purpose].filter(Boolean).join(' · '),
      where: `${locationTag(main.locationId)} / ${project.pageRef(main.pageId, main.path)}`, target: element(main.pageId, main.placement.id),
    }, main.locationId, main.pageId);
  }
  for (const t of project.terminals.values()) {
    if (t.deleted) continue;
    const drawn = project.byDevice.get(t.stripId)?.find((l) => l.placement.t === t.id);
    const strip = project.devices.get(t.stripId)?.tag.value ?? '?';
    if (!drawn) continue;
    const purpose = project.terminalPurpose(t.id).text;
    add(score(q, [`${strip}:${t.number.value}`, `${strip} ${t.number.value}`, purpose]), {
      kind: 'terminal', text: `${strip}:${t.number.value}`, detail: purpose, where: `${locationTag(drawn.locationId)} / ${project.pageRef(drawn.pageId, drawn.path)}`,
      target: element(drawn.pageId, drawn.placement.id),
    }, drawn.locationId, drawn.pageId);
  }
  for (const page of index.pages.values()) {
    if (page.deleted || !rank.has(page.id)) continue;
    add(score(q, [page.number.value, page.name.value]), { kind: 'page', text: page.number.value, detail: page.name.value, where: locationTag(page.locationId), target: { type: 'page', pageId: page.id } }, page.locationId, page.id);
  }
  for (const location of index.locations.values()) {
    const first = pageOrder.find((id) => index.pages.get(id)?.locationId === location.id);
    if (location.deleted || !first) continue;
    add(score(q, [location.tag.value, location.name.value]), { kind: 'location', text: location.tag.value, detail: location.name.value, where: '', target: { type: 'page', pageId: first } }, location.id, first);
  }
  for (const potential of index.potentials.values()) {
    const uses = project.potentialUses(potential.id).filter((u) => rank.has(u.pageId));
    const first = uses[0];
    if (potential.deleted || !first) continue;
    const locationId = index.pages.get(first.pageId)!.locationId;
    add(score(q, [potential.name.value]), {
      kind: 'potential', text: potential.name.value, detail: T.searchPages(new Set(uses.map((u) => u.pageId)).size),
      where: `${locationTag(locationId)} / ${pageNumber(first.pageId)}`, target: element(first.pageId, first.id),
    }, locationId, first.pageId);
  }
  for (const cable of index.cables.values()) {
    if (cable.deleted) continue;
    add(score(q, [cable.tag.value]), { kind: 'cable', text: cable.tag.value, detail: cable.type, where: '', target: { type: 'cables', cableId: cable.id } }, '', null);
  }

  const here = (locationId: Id) => (options.locationId !== undefined && locationId === options.locationId ? 0 : 1);
  return found
    .sort((a, b) => a.score - b.score || KIND_ORDER.indexOf(a.hit.kind) - KIND_ORDER.indexOf(b.hit.kind) || here(a.locationId) - here(b.locationId)
      || (a.pageId === null ? Infinity : rank.get(a.pageId)!) - (b.pageId === null ? Infinity : rank.get(b.pageId)!) || a.hit.text.localeCompare(b.hit.text, 'de-CH', { numeric: true }))
    .slice(0, SEARCH_LIMIT).map((f) => f.hit);
}
