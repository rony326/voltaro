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
