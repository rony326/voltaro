/** Vergleich zweier Projektstände: strukturell je Objekt und grafisch je Seite. */
import * as Y from 'yjs';
import { CUTOUT_SHAPES, isMvField, kindsOf, PANEL_KINDS, TAP_STYLES, type CutoutShape, type EntityKind, type PageFormat, type PanelKind, type TapStyle } from './entities';
import type { Id } from './ids';
import { entityMap, mvSource, readIndex, type ProjectIndex } from './index-doc';
import { resolveMv } from './mv';
import { emptyPage, LABEL_FIELD, pathCount, readDevices, readLabels, rowCount, readPage, type PageModel } from './page';
import type { ProjectDocs } from './project-file';
import { KIND_NAMES, labelOffset, T } from './texts';
import { extractPage, resolveProject, type Project, type ProjectDevice, type ProjectTerminal } from './refs';
import { pageShapes } from './scene';
import { readWireCodes } from './wire-colors';
import { readSymbols, type Shape, type SymbolDef } from './symbols';
import { readTerminals } from './terminals';

export interface ProjectState { indexDoc: Y.Doc; index: ProjectIndex; project: Project; symbols: Map<string, SymbolDef>; pages: Map<Id, PageModel> }

export function loadState(docs: ProjectDocs): ProjectState {
  const devices = new Map<Id, ProjectDevice>();
  const terminals = new Map<Id, ProjectTerminal>();
  for (const [locationId, doc] of docs.locations) {
    for (const [id, d] of readDevices(doc)) devices.set(id, { ...d, locationId });
    for (const [id, t] of readTerminals(doc)) terminals.set(id, { ...t, locationId });
  }
  const pages = new Map([...docs.pages].map(([id, d]) => [id, readPage(d)]));
  const index = readIndex(docs.index);
  const symbols = readSymbols(docs.index);
  const project = resolveProject({ indexDoc: docs.index, index, symbols, devices, terminals, extracts: new Map([...pages].map(([id, m]) => [id, extractPage(m)])) });
  return { indexDoc: docs.index, index, project, symbols, pages };
}

export interface FieldChange { field: string; before: string; after: string }
export interface Difference { kind: EntityKind | 'setting'; id: string; label: string; change: 'added' | 'removed' | 'changed'; fields: FieldChange[] }
export interface PageDiff {
  pageId: Id; number: string; name: string; format: PageFormat; status: 'added' | 'removed' | 'changed';
  same: Shape[]; removed: Shape[]; added: Shape[];
}
export interface Comparison { changes: Difference[]; pages: PageDiff[] }

/** Wo ein Objekt liegt, für Bezeichnung und Werte. */
interface Place { doc: Y.Doc; pageId?: Id }

function places(docs: ProjectDocs, index: [ProjectIndex, ProjectIndex], location: Id | undefined) {
  const pageIds = new Set([...docs.pages.keys()]);
  const wanted = location ? new Set(index.flatMap((i) => [...i.pages.values()].filter((p) => p.locationId === location).map((p) => p.id))) : null;
  return {
    wanted,
    list: (kind: EntityKind): Place[] => {
      if (kindsOf('index').includes(kind)) return [{ doc: docs.index }];
      if (kindsOf('loc').includes(kind)) return [...docs.locations].filter(([id]) => !location || id === location).map(([, doc]) => ({ doc }));
      return [...pageIds].filter((id) => !wanted || wanted.has(id)).map((pageId) => ({ doc: docs.pages.get(pageId)!, pageId }));
    },
  };
}

/** Lebende Objekte einer Art. */
function collect(kind: EntityKind, list: Place[]): Map<Id, { entity: Y.Map<unknown>; pageId?: Id }> {
  const result = new Map<Id, { entity: Y.Map<unknown>; pageId?: Id }>();
  for (const { doc, pageId } of list)
    for (const [id, entity] of entityMap(doc, kind))
      if (entity instanceof Y.Map && entity.get('deletedAt') == null) result.set(id, { entity, ...(pageId ? { pageId } : {}) });
  return result;
}

/** Sichtbare Werte. Wer einen Wert wann gesetzt hat, ist kein Unterschied. */
function values(kind: EntityKind, entity: Y.Map<unknown>): Map<string, string> {
  const result = new Map<string, string>();
  // Verschobene Beschriftungen zusammen als ein Feld.
  const labels = kind === 'placements' ? Object.entries(readLabels(entity) ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)) : [];
  if (labels.length) result.set('labels', labels.map(([key, offset]) => labelOffset(key, offset)).join(', '));
  for (const field of new Set([...entity.keys()].map((k) => k.split('#')[0]!))) {
    if (field === 'deletedAt' || field.startsWith(LABEL_FIELD)) continue;
    let value: string;
    if (isMvField(kind, field)) {
      const mv = resolveMv(mvSource(entity, kind, field));
      value = mv.candidates.map((c) => c.v).join(' / ');
    } else {
      const raw = entity.get(field);
      value = raw == null ? '' : typeof raw === 'string' ? raw : JSON.stringify(raw);
    }
    if (value !== '') result.set(field, value);
  }
  return result;
}

function pageName(state: ProjectState, pageId: Id | undefined): string {
  const page = pageId ? state.index.pages.get(pageId) : undefined;
  return page ? `Seite ${page.number.value} ${state.index.locations.get(page.locationId)?.tag.value ?? ''}`.trim() : '';
}

function describe(state: ProjectState, kind: EntityKind, id: Id, pageId: Id | undefined): string {
  const { index, project } = state;
  if (kind === 'plants' || kind === 'locations') return index[kind].get(id)?.tag.value ?? id;
  if (kind === 'pages') return `Seite ${index.pages.get(id)?.number.value ?? '?'} ${index.pages.get(id)?.name.value ?? ''}`.trim();
  if (kind === 'potentials') return index.potentials.get(id)?.name.value ?? id;
  if (kind === 'cables') return index.cables.get(id)?.tag.value ?? id;
  if (kind === 'railSets') return index.railSets.get(id)?.name.value ?? id;
  if (kind === 'wireColors') return index.wireColors.get(id)?.code.value ?? id;
  if (kind === 'cores') { const c = index.cores.get(id); return c ? `${index.cables.get(c.cableId)?.tag.value ?? '?'}/${c.name.value}` : id; }
  if (kind === 'devices') return project.devices.get(id)?.tag.value ?? id;
  if (kind === 'terminals') { const t = project.terminals.get(id); return t ? `${project.devices.get(t.stripId)?.tag.value ?? '?'}:${t.number.value}` : id; }
  const model = pageId ? state.pages.get(pageId) : undefined;
  const element = (placementId: Id) => {
    const p = model?.placements.get(placementId);
    return p ? (p.deviceId && project.devices.get(p.deviceId)?.tag.value) || state.symbols.get(p.symbol)?.name || 'Symbol' : 'Symbol';
  };
  let text = 'Element';
  if (kind === 'placements') text = element(id);
  if (kind === 'panels') { const kindOf = model?.panels.get(id)?.kind; text = kindOf ? T.panelKindNames[kindOf] : KIND_NAMES.panels; }
  if (kind === 'cutouts') { const shape = model?.cutouts.get(id)?.shape; text = shape ? `${KIND_NAMES.cutouts} ${T.cutoutShapeNames[shape]}` : KIND_NAMES.cutouts; }
  if (kind === 'texts') text = `«${model?.texts.get(id)?.text ?? ''}»`;
  if (kind === 'rails') text = `Schiene ${index.potentials.get(model?.rails.get(id)?.potentialId ?? '')?.name.value ?? ''}`.trim();
  if (kind === 'connections') {
    const c = model?.connections.get(id);
    const end = (e: NonNullable<typeof c>['a']) => {
      if ('junction' in e) return 'Verbindungspunkt';
      const p = model?.placements.get(e.placement);
      const pin = p?.pinNames?.[e.pin]?.value || state.symbols.get(p?.symbol ?? '')?.pins.find((x) => x.id === e.pin)?.name || e.pin;
      return `${element(e.placement)}:${pin}`;
    };
    text = c ? `${end(c.a)} – ${end(c.b)}` : 'Verbindung';
  }
  return `${text} (${pageName(state, pageId)})`;
}

const REFERENCES: Record<string, EntityKind> = { deviceId: 'devices', terminalId: 'terminals', stripId: 'devices', coreId: 'cores', cableId: 'cables', potentialId: 'potentials', locationId: 'locations', plantId: 'plants', colorId: 'wireColors' };

function structure(before: ProjectDocs, after: ProjectDocs, a: ProjectState, b: ProjectState, location: Id | undefined): Difference[] {
  const changes: Difference[] = [];
  const index: [ProjectIndex, ProjectIndex] = [a.index, b.index];
  const left = places(before, index, location), right = places(after, index, location);
  // Verbindungspunkte tragen nur ihre Lage; sie erscheinen im grafischen Vergleich.
  const kinds: EntityKind[] = ['plants', 'locations', 'pages', 'devices', 'terminals', 'placements', 'connections', 'texts', 'rails', 'panels', 'cutouts', 'potentials', 'cables', 'cores', 'railSets', 'wireColors'];
  for (const kind of kinds) {
    if (location && ['plants', 'potentials', 'cables', 'cores', 'railSets', 'wireColors'].includes(kind)) continue;
    const old = collect(kind, left.list(kind)), now = collect(kind, right.list(kind));
    if (location && kind === 'locations') for (const map of [old, now]) for (const id of [...map.keys()]) if (id !== location) map.delete(id);
    if (location && kind === 'pages') for (const map of [old, now]) for (const id of [...map.keys()]) if (!left.wanted!.has(id)) map.delete(id);
    for (const id of new Set([...old.keys(), ...now.keys()])) {
      const x = old.get(id), y = now.get(id);
      if (!x) { changes.push({ kind, id, label: describe(b, kind, id, y!.pageId), change: 'added', fields: [] }); continue; }
      if (!y) { changes.push({ kind, id, label: describe(a, kind, id, x.pageId), change: 'removed', fields: [] }); continue; }
      const from = values(kind, x.entity), to = values(kind, y.entity);
      const fields: FieldChange[] = [];
      for (const field of new Set([...from.keys(), ...to.keys()])) {
        if (from.get(field) === to.get(field)) continue;
        const target = REFERENCES[field];
        const show = (state: ProjectState, value: string | undefined) => {
          if (value && target) return describe(state, target, value, undefined);
          if (kind === 'panels' && field === 'kind' && PANEL_KINDS.find((k) => k === value)) return T.panelKindNames[value as PanelKind];
          if (kind === 'cutouts' && field === 'shape' && CUTOUT_SHAPES.find((k) => k === value)) return T.cutoutShapeNames[value as CutoutShape];
          return (field === 'join' && TAP_STYLES.find((s) => s === value) ? T.tapStyleNames[value as TapStyle] : value) ?? '';
        };
        fields.push({ field, before: show(a, from.get(field)), after: show(b, to.get(field)) });
      }
      if (fields.length) changes.push({ kind, id, label: describe(b, kind, id, y.pageId), change: 'changed', fields });
    }
  }
  if (!location) {
    const old = before.index.getMap('settings'), now = after.index.getMap('settings');
    for (const key of new Set([...old.keys(), ...now.keys()])) {
      if (JSON.stringify(old.get(key)) === JSON.stringify(now.get(key))) continue;
      changes.push({ kind: 'setting', id: key, label: key, change: !old.has(key) ? 'added' : !now.has(key) ? 'removed' : 'changed', fields: [] });
    }
  }
  return changes;
}

const NEUTRAL = { project: '', plant: '', location: '', pageNumber: '', pageName: '' };

function drawing(state: ProjectState, pageId: Id): Shape[] | null {
  const page = state.index.pages.get(pageId);
  if (!page || page.deleted || page.type !== 'schematic') return null;
  const model = state.pages.get(pageId) ?? emptyPage();
  const { project } = state;
  const location = state.index.locations.get(page.locationId);
  return pageShapes({
    model, symbols: state.symbols, devices: project.devices, format: page.format, paths: pathCount(state.indexDoc, location, page.format),
    rows: rowCount(state.indexDoc, location, page.format), continuation: project.continuation, title: NEUTRAL, annotations: project.annotations, potentials: state.index.potentials, wireColors: state.index.wireColors, wireCodes: readWireCodes(state.indexDoc), terminals: project.terminals, cables: state.index,
  });
}

/** Formen als Mehrfachmenge vergleichen. */
function difference(from: Shape[], to: Shape[]): { same: Shape[]; removed: Shape[]; added: Shape[] } {
  const open = new Map<string, Shape[]>();
  for (const s of from) { const key = JSON.stringify(s); const list = open.get(key); if (list) list.push(s); else open.set(key, [s]); }
  const same: Shape[] = [], added: Shape[] = [];
  for (const s of to) (open.get(JSON.stringify(s))?.pop() ? same : added).push(s);
  return { same, added, removed: [...open.values()].flat() };
}

/** Mit `location` nur dieser Schrank. Änderungen anderswo erscheinen, soweit sie seine Seiten anders aussehen lassen. */
export function compareStates(before: ProjectDocs, after: ProjectDocs, options: { location?: Id } = {}): Comparison {
  const a = loadState(before), b = loadState(after);
  const { location } = options;
  const ids = new Set([...a.index.pages.values(), ...b.index.pages.values()].filter((p) => !location || p.locationId === location).map((p) => p.id));
  const pages: PageDiff[] = [];
  for (const pageId of ids) {
    const from = drawing(a, pageId), to = drawing(b, pageId);
    if (!from && !to) continue;
    const diff = difference(from ?? [], to ?? []);
    if (from && to && !diff.added.length && !diff.removed.length) continue;
    const page = (to ? b : a).index.pages.get(pageId)!;
    pages.push({ pageId, number: page.number.value, name: page.name.value, format: page.format, status: !from ? 'added' : !to ? 'removed' : 'changed', ...diff });
  }
  pages.sort((x, y) => x.number.localeCompare(y.number, 'de-CH', { numeric: true }));
  return { changes: structure(before, after, a, b, location), pages };
}
