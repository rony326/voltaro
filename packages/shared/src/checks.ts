import { SITE_FIELDS, type EntityKind } from './entities';
import { byOrder, buildTree, type ProjectIndex, type WireColor } from './index-doc';
import type { Id } from './ids';
import type { MvValue } from './mv';
import { junctionDegrees, resolveEndpoint, type Device, type PageModel, type Rail } from './page';
import type { SymbolDef } from './symbols';

export type CheckCode =
  | 'conflict' | 'duplicate' | 'orphan' | 'invalid' | 'empty' | 'dangling' | 'open-end' | 'split' | 'no-device' | 'no-symbol'
  | 'ref-open' | 'ref-broken' | 'ref-unchecked' | 'pin-open' | 'pin-full' | 'terminal-busy' | 'terminal-missing' | 'core-busy' | 'core-missing' | 'potentials'
  | 'rail-tap' | 'rail-missing' | 'rail-potential' | 'rail-overlap' | 'rail-length' | 'contact-duplicate' | 'color-missing';
export interface CheckIssue {
  code: CheckCode;
  kind: EntityKind;
  id: string;
  field?: string;
  /** Beteiligte Werte, z. B. die widersprüchlichen Kennzeichen. */
  values: string[];
  /** Duplikat mit Begründung bewusst übersteuert. */
  overridden?: boolean;
  /** Seite, auf der das Element liegt; für den Sprung dorthin. */
  pageId?: Id;
}

/** Verweis auf einen gelöschten oder unbekannten Eintrag der Farbtabelle. */
const colorMissing = (colors: Map<Id, WireColor>, id: Id | null | undefined) => Boolean(id) && (colors.get(id!)?.deleted ?? true);

export function checkIndex(index: ProjectIndex): CheckIssue[] {
  const issues: CheckIssue[] = index.invalid.map((e) => ({ code: 'invalid', kind: e.kind, id: e.id, values: [] }));
  const tree = buildTree(index);
  for (const o of tree.orphans) issues.push({ code: 'orphan', kind: o.kind, id: o.id, values: [] });

  const field = (kind: EntityKind, id: string, name: string, value: MvValue, required: boolean) => {
    if (value.conflict) issues.push({ code: 'conflict', kind, id, field: name, values: value.candidates.map((c) => c.v) });
    if (required && value.value.trim() === '') issues.push({ code: 'empty', kind, id, field: name, values: [] });
  };
  const duplicates = (kind: EntityKind, name: string, items: { id: string; value: MvValue }[]) => {
    const groups = new Map<string, { id: string; value: MvValue }[]>();
    for (const item of items) {
      const key = item.value.value.trim();
      if (key) groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    for (const [key, group] of groups) {
      if (group.length < 2) continue;
      for (const { id, value } of group)
        issues.push({ code: 'duplicate', kind, id, field: name, values: [key], overridden: Boolean(value.candidates[0]?.reason) });
    }
  };

  duplicates('plants', 'tag', tree.plants.map((p) => ({ id: p.id, value: p.tag })));
  for (const plant of tree.plants) {
    field('plants', plant.id, 'tag', plant.tag, true);
    field('plants', plant.id, 'name', plant.name, false);
    duplicates('locations', 'tag', plant.locations.map((l) => ({ id: l.id, value: l.tag })));
    for (const loc of plant.locations) {
      field('locations', loc.id, 'tag', loc.tag, true);
      field('locations', loc.id, 'name', loc.name, false);
      for (const site of SITE_FIELDS) field('locations', loc.id, site, loc[site], false);
      duplicates('pages', 'number', loc.pages.map((p) => ({ id: p.id, value: p.number })));
      for (const page of loc.pages) {
        field('pages', page.id, 'number', page.number, true);
        field('pages', page.id, 'name', page.name, false);
      }
    }
  }
  // Gleichzeitiges Platzieren desselben Schienensatzes legt Potenziale doppelt an; Fortsetzungen hängen an der ID und
  // bleiben dann aus. Gemeldet, nie zusammengeführt.
  const potentials = [...index.potentials.values()].filter((p) => !p.deleted).sort(byOrder);
  duplicates('potentials', 'name', potentials.map((p) => ({ id: p.id, value: p.name })));
  for (const p of potentials) {
    field('potentials', p.id, 'name', p.name, false);
    if (colorMissing(index.wireColors, p.colorId)) issues.push({ code: 'color-missing', kind: 'potentials', id: p.id, field: 'colorId', values: [] });
  }
  // Gleichzeitiges Übernehmen der Vorlage legt Kürzel doppelt an.
  const colors = [...index.wireColors.values()].filter((c) => !c.deleted).sort(byOrder);
  duplicates('wireColors', 'code', colors.map((c) => ({ id: c.id, value: c.code })));
  for (const c of colors) field('wireColors', c.id, 'code', c.code, false);
  for (const s of [...index.railSets.values()].filter((s) => !s.deleted).sort(byOrder)) field('railSets', s.id, 'name', s.name, false);
  return issues;
}

/**
 * Prüfungen der Zeichnung einer Seite. Betriebsmittel und Verweise prüft `resolveProject` projektweit. Verweise der
 * Leitungen auf die Farbtabelle werden nur mit `wireColors` geprüft.
 */
export function checkPage(model: PageModel, symbols: Map<string, SymbolDef>, devices: Map<Id, Device>, wireColors?: Map<Id, WireColor>): CheckIssue[] {
  const issues: CheckIssue[] = model.invalid.map((e) => ({ code: 'invalid', kind: e.kind, id: e.id, values: [] }));
  const issue = (code: CheckCode, kind: EntityKind, id: string, values: string[] = [], field?: string) => issues.push({ code, kind, id, values, ...(field ? { field } : {}) });
  const splits = new Map<Id, Map<Id, Id>>();
  for (const c of model.connections.values()) {
    if (!resolveEndpoint(model, symbols, c.a) || !resolveEndpoint(model, symbols, c.b)) issue('dangling', 'connections', c.id);
    if (c.number.conflict) issue('conflict', 'connections', c.id, c.number.candidates.map((v) => v.v), 'number');
    if (wireColors && colorMissing(wireColors, c.colorId)) issue('color-missing', 'connections', c.id, [], 'colorId');
    // Die beiden Hälften einer Teilung teilen sich den neuen Verbindungspunkt. Zwei Punkte zum selben Ursprung = zweimal geteilt.
    if (c.splitFrom) for (const e of [c.a, c.b]) if ('junction' in e) {
      const seen = splits.get(c.splitFrom) ?? new Map<Id, Id>();
      splits.set(c.splitFrom, seen.set(`${e.junction}|${c.id}`, c.id));
    }
  }
  for (const [, entries] of splits) {
    const count = new Map<Id, number>();
    for (const key of entries.keys()) { const j = key.split('|')[0]!; count.set(j, (count.get(j) ?? 0) + 1); }
    if ([...count.values()].filter((n) => n >= 2).length > 1) issue('split', 'connections', [...entries.values()][0]!);
  }
  const degrees = junctionDegrees(model);
  for (const j of model.junctions.values()) {
    // Ein Abgriff ist kein offenes Ende, er meldet aber eine fehlende oder zu kurze Schiene.
    if (j.railId) {
      const rail = model.rails.get(j.railId);
      if (!rail) issue('rail-missing', 'junctions', j.id);
      else if (j.pos[0] < rail.x1 || j.pos[0] > rail.x2) issue('rail-tap', 'junctions', j.id);
    } else if (degrees.get(j.id) === 1) issue('open-end', 'junctions', j.id);
  }
  // Gleichzeitiges Kürzen von beiden Seiten kann eine Schiene ohne Länge hinterlassen.
  const rails = [...model.rails.values()].filter((r) => {
    if (r.x1 < r.x2) return true;
    issue('rail-length', 'rails', r.id);
    return false;
  }).sort((a, b) => a.y - b.y || a.x1 - b.x1);
  const overlapping = new Set<Id>();
  for (let i = 0, reach: Rail | undefined; i < rails.length; i++) {
    const r = rails[i]!;
    if (reach && reach.y === r.y && r.x1 < reach.x2) { overlapping.add(reach.id); overlapping.add(r.id); }
    if (!reach || reach.y !== r.y || r.x2 > reach.x2) reach = r;
  }
  for (const id of overlapping) issue('rail-overlap', 'rails', id);
  for (const p of model.placements.values()) {
    if (!symbols.has(p.symbol)) issue('no-symbol', 'placements', p.id, [p.symbol]);
    if (p.deviceId && devices.size > 0 && (devices.get(p.deviceId)?.deleted ?? true)) issue('no-device', 'placements', p.id);
  }
  return issues;
}
