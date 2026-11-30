import { buildTree, type EntityKind, type ProjectIndex } from './index-doc';
import type { MvValue } from './mv';

export type CheckCode = 'conflict' | 'duplicate' | 'orphan' | 'invalid' | 'empty';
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
