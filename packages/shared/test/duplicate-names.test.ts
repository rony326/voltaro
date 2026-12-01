import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '../src';
import { A, B, plant, sync } from './plant';

describe('Gleichnamige und widersprüchliche Potenziale und Schienensätze', () => {
  const named = (p: ReturnType<typeof plant>) => [...S.readIndex(p.index).potentials.values()].filter((x) => !x.deleted);
  const brief = (issues: S.CheckIssue[]) => issues.map((i) => [i.code, i.kind, i.id, i.field, S.issueText(i)]);

  it('gleichzeitig platzierter Satz: doppelte Potenziale werden gemeldet, nichts wird zusammengeführt', () => {
    const p = plant(), one = p.page(p.s1, '1'), two = p.page(p.s1, '2');
    const other = new Y.Doc();
    sync(p.index, other);
    const entries = S.railSets(S.readIndex(p.index)).find((s) => s.name === 'L+N+PE')!.entries;
    const first = S.placeRailSet({ indexDoc: p.index, pageDoc: one.doc, format: 'A3L' }, A, entries, 3000);
    const second = S.placeRailSet({ indexDoc: other, pageDoc: two.doc, format: 'A3L' }, B, entries, 3000);
    sync(p.index, other);
    expect(named(p)).toHaveLength(6);
    // Die Fortsetzung hängt an der ID und bleibt aus; das darf nicht still geschehen.
    expect(p.project().continuation(first.ids[0]!)).toEqual({});
    expect(p.project().continuation(second.ids[0]!)).toEqual({});
    const found = p.codes('duplicate');
    expect(found.map((i) => i.id).sort()).toEqual(named(p).map((x) => x.id).sort());
    expect(found.every((i) => i.kind === 'potentials' && i.field === 'name' && !i.overridden && !i.pageId)).toBe(true);
    expect([...new Set(found.map((i) => S.issueText(i)))].sort()).toEqual(['L', 'N', 'PE'].map((n) => `Potenzialname ${n} ist mehrfach vergeben`));
    // Dieselben Hinweise liefert die Prüfung der Struktur, aus der die Eigenschaften lesen.
    expect(S.checkIndex(S.readIndex(p.index)).filter((i) => i.code === 'duplicate')).toEqual(found);

    // Umbenennen löst auf; eine Begründung übersteuert; gelöschte zählen nicht.
    const [l1, l2] = named(p).filter((x) => x.name.value === 'L');
    S.setValue(p.index, A, { kind: 'potentials', id: l1!.id, field: 'name' }, 'L alt');
    expect(p.codes('duplicate').map((i) => i.values[0]).sort()).toEqual(['N', 'N', 'PE', 'PE']);
    S.setValue(p.index, A, { kind: 'potentials', id: l1!.id, field: 'name' }, 'L', 'zwei Netze');
    S.setValue(p.index, A, { kind: 'potentials', id: l2!.id, field: 'name' }, 'L', 'zwei Netze');
    expect(p.codes('duplicate').filter((i) => i.values[0] === 'L').map((i) => i.overridden)).toEqual([true, true]);
    S.setPlain(p.index, A, { kind: 'potentials', id: l2!.id, field: 'deletedAt' }, 1);
    expect(p.codes('duplicate').map((i) => i.values[0]).sort()).toEqual(['N', 'N', 'PE', 'PE']);
  });

  it('gleichzeitig gesetzte Namen: je ein Hinweis, auch beim Schienensatz', () => {
    const p = plant();
    const potential = p.potential('L1');
    const set = S.createRailSet(p.index, A, 'Eigen', [{ name: 'A', style: 'solid', tap: 'dot' }]).id;
    const other = new Y.Doc();
    sync(p.index, other);
    S.setValue(p.index, A, { kind: 'potentials', id: potential, field: 'name' }, 'L1 Anna');
    S.setValue(other, B, { kind: 'potentials', id: potential, field: 'name' }, 'L1 Beat');
    S.renameRailSet(p.index, A, set, 'Anna');
    S.renameRailSet(other, B, set, 'Beat');
    sync(p.index, other);
    const found = p.codes('conflict');
    expect(brief(found).map((i) => i.slice(1, 4)).sort()).toEqual([['potentials', potential, 'name'], ['railSets', set, 'name']]);
    expect(found.map((i) => S.issueText(i)).sort()).toEqual([
      expect.stringMatching(/^Name des Schienensatzes: gleichzeitig gesetzt \((Anna \/ Beat|Beat \/ Anna)\)$/),
      expect.stringMatching(/^Potenzialname: gleichzeitig gesetzt \(L1 (Anna \/ L1 Beat|Beat \/ L1 Anna)\)$/),
    ]);
    S.renameRailSet(p.index, A, set, 'Anna');
    S.setValue(p.index, A, { kind: 'potentials', id: potential, field: 'name' }, 'L1');
    expect(p.codes('conflict')).toEqual([]);
  });

  it('gelöschte Schienensätze melden nichts', () => {
    const p = plant();
    const set = S.createRailSet(p.index, A, 'Eigen', [{ name: 'A', style: 'solid', tap: 'dot' }]).id;
    const other = new Y.Doc();
    sync(p.index, other);
    S.renameRailSet(p.index, A, set, 'Anna');
    S.renameRailSet(other, B, set, 'Beat');
    sync(p.index, other);
    S.deleteRailSet(p.index, A, set);
    expect(p.codes('conflict')).toEqual([]);
  });
});
