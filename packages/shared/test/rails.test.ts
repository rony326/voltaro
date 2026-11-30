import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '../src';
import { A, B, plant, sync } from './plant';

describe('Schienen und Abgriffe', () => {
  it('Abgriff folgt der Schiene in der Höhe', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const r = p.rail(page, 'L1', 3000, 2500, 40000);
    const tap = S.createJunction(page.doc, A, [5000, 3000], r).id;
    S.moveRails(page.doc, A, [r], 1500);
    const model = S.readPage(page.doc);
    expect(model.junctions.get(tap)).toEqual({ id: tap, pos: [5000, 4500], railId: r });
    expect(model.rails.get(r)).toEqual({ id: r, potentialId: p.potential('L1'), y: 4500, x1: 2500, x2: 40000 });
  });
  it('gelöschte Schiene: Abgriff behält die letzte Höhe', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const r = p.rail(page, 'L1', 3000);
    const tap = S.createJunction(page.doc, A, [5000, 3000], r).id;
    S.moveRails(page.doc, A, [r], 1500);
    S.removeRails(page.doc, A, [r]);
    const model = S.readPage(page.doc);
    expect(model.rails.size).toBe(0);
    expect(model.junctions.get(tap)!.pos).toEqual([5000, 4500]);
  });
  it('fehlt die Schiene ganz, gilt die gespeicherte Lage', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const tap = S.createJunction(page.doc, A, [5000, 3000], S.newId()).id;
    expect(S.readPage(page.doc).junctions.get(tap)!.pos).toEqual([5000, 3000]);
  });
  it('gleichzeitig löschen und abgreifen verliert nichts', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const r = p.rail(page, 'L1', 3000);
    const other = new Y.Doc();
    sync(page.doc, other);
    S.removeRails(page.doc, A, [r]);
    const tap = S.createJunction(other, B, [7500, 3000], r).id;
    sync(page.doc, other);
    for (const doc of [page.doc, other]) {
      const model = S.readPage(doc);
      expect(model.rails.size).toBe(0);
      expect(model.junctions.get(tap)).toEqual({ id: tap, pos: [7500, 3000], railId: r });
    }
  });
  it('Verkürzen ändert die Enden, Rückgängig stellt die Schiene wieder her', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const r = p.rail(page, 'L1', 3000, 2500, 40000);
    S.resizeRail(page.doc, A, r, 5000, 10000);
    expect(S.readPage(page.doc).rails.get(r)).toMatchObject({ x1: 5000, x2: 10000 });
    S.undoCommand(A, S.removeRails(page.doc, A, [r]));
    expect(S.readPage(page.doc).rails.has(r)).toBe(true);
  });
  it('x1 >= x2 oder ausserhalb des Rasters wird abgewiesen', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const potentialId = p.potential('L1');
    for (const bad of [{ y: 3000, x1: 5000, x2: 5000 }, { y: 3000, x1: 5000, x2: 2500 }, { y: 3100, x1: 2500, x2: 5000 }, { y: 3000, x1: 2600, x2: 5000 }, { y: 3000, x1: 2500, x2: 5100 }])
      expect(() => S.createRail(page.doc, A, { potentialId, ...bad })).toThrow();
    const r = p.rail(page, 'L1', 3000, 2500, 5000);
    expect(() => S.resizeRail(page.doc, A, r, 5000, 5000)).toThrow();
    expect(() => S.moveRails(page.doc, A, [r], 100)).toThrow();
    expect(S.readPage(page.doc).rails.get(r)).toMatchObject({ y: 3000, x1: 2500, x2: 5000 });
  });
  it('Schiene mit gelöschtem oder unbekanntem Potenzial bleibt lesbar', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const known = p.rail(page, 'L1', 3000);
    S.setPlain(p.index, A, { kind: 'potentials', id: p.potential('L1'), field: 'deletedAt', }, 1);
    const unknown = S.createRail(page.doc, A, { potentialId: S.newId(), y: 5000, x1: 2500, x2: 5000 }).id;
    const model = S.readPage(page.doc);
    expect([model.rails.has(known), model.rails.has(unknown), model.invalid]).toEqual([true, true, []]);
  });
  it('Potenziale haben Linienart und Abgriffart mit Vorgabe', () => {
    const p = plant();
    const id = p.potential('L1');
    expect(S.readIndex(p.index).potentials.get(id)).toMatchObject({ style: 'solid', tap: 'dot' });
    S.setPlain(p.index, A, { kind: 'potentials', id, field: 'style' }, 'dashdot');
    S.setPlain(p.index, A, { kind: 'potentials', id, field: 'tap' }, 'loop');
    expect(S.readIndex(p.index).potentials.get(id)).toMatchObject({ style: 'dashdot', tap: 'loop' });
  });
});

describe('Schienensätze', () => {
  const builtIn = (p: ReturnType<typeof plant>, name: string) => S.railSets(S.readIndex(p.index)).find((s) => s.name === name)!;
  const place = (p: ReturnType<typeof plant>, page: { doc: Y.Doc }, entries: S.RailEntry[], y = 3000, format: S.PageFormat = 'A3L', who = A) =>
    S.placeRailSet({ indexDoc: p.index, pageDoc: page.doc, format }, who, entries, y);
  const potentials = (p: ReturnType<typeof plant>) => [...S.readIndex(p.index).potentials.values()].filter((x) => !x.deleted);
  const rails = (page: { doc: Y.Doc }) => [...S.readPage(page.doc).rails.values()].sort((a, b) => a.y - b.y);

  it('eingebaute Sätze mit Linien- und Abgriffart', () => {
    const sets = S.railSets(S.readIndex(plant().index));
    expect(sets.map((s) => [s.name, s.builtIn, s.entries.map((e) => `${e.name}|${e.style}|${e.tap}`)])).toEqual([
      ['3L+N', true, ['L1|solid|dot', 'L2|solid|dot', 'L3|solid|dot', 'N|dash|dot']],
      ['3L+N+PE', true, ['L1|solid|dot', 'L2|solid|dot', 'L3|solid|dot', 'N|dash|dot', 'PE|dashdot|dot']],
      ['L+N+PE', true, ['L|solid|dot', 'N|dash|dot', 'PE|dashdot|dot']],
      ['24V/0V', true, ['24V DC|solid|dot', '0V|solid|dot']],
      ['KNX', true, ['KNX +|solid|dot', 'KNX -|solid|dot']],
      ['LoxLink', true, ['LoxLink +|solid|loop', 'LoxLink -|solid|loop']],
      ['Tree', true, ['Tree WH|solid|dot', 'Tree GN|solid|dot']],
      ['DALI', true, ['DA+|solid|dot', 'DA-|solid|dot']],
    ]);
    expect(new Set(sets.map((s) => s.id)).size).toBe(sets.length);
  });
  it('geänderte Namen wirken nicht auf die eingebauten Sätze zurück', () => {
    const p = plant();
    builtIn(p, 'DALI').entries[0]!.name = 'DA+ 1';
    expect(builtIn(p, 'DALI').entries[0]!.name).toBe('DA+');
  });
  it('eigener Satz folgt den eingebauten; gelöschte fehlen', () => {
    const p = plant();
    const entries: S.RailEntry[] = [{ name: 'A', style: 'dash', tap: 'loop' }];
    const first = S.createRailSet(p.index, A, 'Eigen', entries).id;
    const second = S.createRailSet(p.index, A, 'Weg', entries).id;
    S.setPlain(p.index, A, { kind: 'railSets', id: second, field: 'deletedAt' }, 1);
    const own = S.railSets(S.readIndex(p.index)).filter((s) => !s.builtIn);
    expect(own).toEqual([{ id: first, name: 'Eigen', entries, builtIn: false }]);
    expect(S.railSets(S.readIndex(p.index)).at(-1)!.id).toBe(first);
  });
  it('ungültige Sätze werden abgewiesen', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const entry: S.RailEntry = { name: 'A', style: 'solid', tap: 'dot' };
    expect(() => S.createRailSet(p.index, A, ' ', [entry])).toThrow();
    for (const bad of [[], Array(11).fill(entry), [{ ...entry, name: ' ' }], [{ ...entry, name: 'x'.repeat(101) }]]) {
      expect(() => S.createRailSet(p.index, A, 'Eigen', bad)).toThrow();
      expect(() => place(p, page, bad)).toThrow();
    }
    expect(() => place(p, page, [entry], 3100)).toThrow();
    expect([potentials(p), rails(page), S.readIndex(p.index).railSets.size]).toEqual([[], [], 0]);
  });
  it('Platzieren: Abstand 7,5 mm, seitlich Platz für den Verweistext', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const { ids } = place(p, page, builtIn(p, '3L+N').entries);
    expect(S.RAIL_PITCH).toBe(750);
    expect(rails(page).map((r) => [r.id, r.y, r.x1, r.x2])).toEqual([3000, 3750, 4500, 5250].map((y, i) => [ids[i], y, 3500, 39500]));
    expect(rails(page).map((r) => S.readIndex(p.index).potentials.get(r.potentialId)!.name.value)).toEqual(['L1', 'L2', 'L3', 'N']);
    expect(potentials(p).find((x) => x.name.value === 'N')).toMatchObject({ style: 'dash', tap: 'dot' });
    const small = p.page(p.s1, '2');
    place(p, small, builtIn(p, 'DALI').entries, 3000, 'A4P');
    expect(rails(small)[0]).toMatchObject({ x1: 3500, x2: 18500 });
  });
  it('zweites Platzieren verwendet gleichnamige Potenziale', () => {
    const p = plant(), one = p.page(p.s1, '1'), two = p.page(p.s2, '1');
    place(p, one, builtIn(p, '3L+N').entries);
    place(p, two, builtIn(p, '3L+N').entries);
    expect(potentials(p).map((x) => x.name.value).sort()).toEqual(['L1', 'L2', 'L3', 'N']);
    expect(rails(two).map((r) => r.potentialId)).toEqual(rails(one).map((r) => r.potentialId));
  });
  it('gelöschtes Potenzial wird nicht verwendet', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const old = p.potential('L1');
    S.setPlain(p.index, A, { kind: 'potentials', id: old, field: 'deletedAt' }, 1);
    place(p, page, builtIn(p, '3L+N').entries);
    expect(rails(page)[0]!.potentialId).not.toBe(old);
    expect(potentials(p).filter((x) => x.name.value === 'L1')).toHaveLength(1);
  });
  it('vorhandenes Potenzial behält seine Linienart', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const n = p.potential('N');
    S.setPlain(p.index, A, { kind: 'potentials', id: n, field: 'style' }, 'solid');
    place(p, page, builtIn(p, 'L+N+PE').entries);
    expect(rails(page)[1]!.potentialId).toBe(n);
    expect(S.readIndex(p.index).potentials.get(n)).toMatchObject({ style: 'solid', tap: 'dot' });
  });
  it('Platzieren ist ein Rückgängig-Schritt über beide Dokumente', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const history = new S.CommandHistory(A);
    history.push(place(p, page, builtIn(p, '3L+N').entries).applied);
    expect(history.undo()!.skipped).toBe(0);
    expect([potentials(p), rails(page), history.canUndo]).toEqual([[], [], false]);
    history.redo();
    expect([potentials(p).length, rails(page).length]).toEqual([4, 4]);
  });
  it('gesperrte Seite: Es entsteht auch kein Potenzial', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const locked: S.CommandContext = { ...A, guard: (doc) => { if (doc === page.doc) throw new S.LockedError(); } };
    expect(() => place(p, page, builtIn(p, '3L+N').entries, 3000, 'A3L', locked)).toThrow(S.LockedError);
    expect([potentials(p), rails(page)]).toEqual([[], []]);
  });
  it('Kopie hat neue IDs und ist eigenständig, in einem Rückgängig-Schritt', () => {
    const p = plant(), from = p.page(p.s1, '1'), to = p.page(p.s1, '2');
    const source = place(p, from, builtIn(p, '3L+N').entries).ids;
    S.removeRails(from.doc, A, [source[3]!]);
    const before = rails(from);
    const copy = S.copyRails(from.doc, to.doc, A);
    const strip = (list: S.Rail[]) => list.map(({ id: _id, ...rest }) => rest);
    expect(strip(rails(to))).toEqual(strip(before));
    expect(copy.ids).toEqual(rails(to).map((r) => r.id));
    expect(copy.ids.filter((id) => source.includes(id))).toEqual([]);
    S.moveRails(to.doc, A, copy.ids, 1500);
    expect(rails(from)).toEqual(before);
    S.undoCommand(A, copy.applied);
    expect(rails(to)).toEqual([]);
    expect(rails(from)).toEqual(before);
  });
});
