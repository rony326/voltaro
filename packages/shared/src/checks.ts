import type { EntityKind } from './entities';
import { buildTree, type ProjectIndex } from './index-doc';
import type { Id } from './ids';
import type { MvValue } from './mv';
import { junctionDegrees, resolveEndpoint, type Device, type PageModel } from './page';
import type { SymbolDef } from './symbols';

export type CheckCode = 'conflict' | 'duplicate' | 'orphan' | 'invalid' | 'empty' | 'dangling' | 'open-end' | 'split' | 'no-device' | 'no-symbol';
export interface CheckIssue {
  code: CheckCode;
  kind: EntityKind;
  id: string;
  field?: string;
  /** Beteiligte Werte, z. B. die widersprüchlichen Kennzeichen. */
  values: string[];
  /** Duplikat mit Begründung bewusst übersteuert. */
  overridden?: boolean;
}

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
      duplicates('pages', 'number', loc.pages.map((p) => ({ id: p.id, value: p.number })));
      for (const page of loc.pages) {
        field('pages', page.id, 'number', page.number, true);
        field('pages', page.id, 'name', page.name, false);
      }
    }
  }
  return issues;
}

/** Prüfungen einer geöffneten Seite. `devices` sind die Betriebsmittel des Schranks der Seite. */
export function checkPage(model: PageModel, symbols: Map<string, SymbolDef>, devices: Map<Id, Device>): CheckIssue[] {
  const issues: CheckIssue[] = model.invalid.map((e) => ({ code: 'invalid', kind: e.kind, id: e.id, values: [] }));
  const issue = (code: CheckCode, kind: EntityKind, id: string, values: string[] = [], field?: string) => issues.push({ code, kind, id, values, ...(field ? { field } : {}) });
  const splits = new Map<Id, Map<Id, Id>>();
  for (const c of model.connections.values()) {
    if (!resolveEndpoint(model, symbols, c.a) || !resolveEndpoint(model, symbols, c.b)) issue('dangling', 'connections', c.id);
    if (c.number.conflict) issue('conflict', 'connections', c.id, c.number.candidates.map((v) => v.v), 'number');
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
  for (const j of model.junctions.values()) if (degrees.get(j.id) === 1) issue('open-end', 'junctions', j.id);
  const tags = new Map<string, Device[]>();
  for (const d of devices.values()) {
    if (d.deleted || ![...model.placements.values()].some((p) => p.deviceId === d.id)) continue;
    if (d.tag.conflict) issue('conflict', 'devices', d.id, d.tag.candidates.map((v) => v.v), 'tag');
  }
  for (const d of devices.values()) if (!d.deleted && d.tag.value) tags.set(d.tag.value, [...(tags.get(d.tag.value) ?? []), d]);
  for (const [tag, group] of tags) {
    if (group.length < 2) continue;
    for (const d of group) if ([...model.placements.values()].some((p) => p.deviceId === d.id))
      issues.push({ code: 'duplicate', kind: 'devices', id: d.id, field: 'tag', values: [tag], overridden: Boolean(d.tag.candidates[0]?.reason) });
  }
  for (const p of model.placements.values()) {
    if (!symbols.has(p.symbol)) issue('no-symbol', 'placements', p.id, [p.symbol]);
    if (p.deviceId && devices.size > 0 && (devices.get(p.deviceId)?.deleted ?? true)) issue('no-device', 'placements', p.id);
  }
  return issues;
}
