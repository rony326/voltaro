import { describe, expect, it } from 'vitest';
import * as S from '../src';
import { A, plant } from './plant';

describe('Stellen eines Potenzials', () => {
  it('in Blattreihenfolge: Schienen, Leitungen und Symbole, über Seiten hinweg', () => {
    const p = plant();
    const one = p.page(p.s1, '1'), two = p.page(p.s1, '2');
    const rail = p.rail(one, 'L1', 5000);
    const [k1, k2] = [two.place('klemme', 50, 50), two.place('klemme', 50, 100)];
    two.wire(k1, '2', k2, '1');
    const wire = [...two.model().connections.keys()][0]!;
    const l1 = p.potential('L1');
    S.setPlain(two.doc, A, { kind: 'connections', id: wire, field: 'potentialId' }, l1);
    const uses = p.project().potentialUses(l1);
    expect(uses).toEqual([{ pageId: one.id, kind: 'rails', id: rail }, { pageId: two.id, kind: 'connections', id: wire }]);
    expect(p.project().potentialUses(p.potential('N'))).toEqual([]);
  });
});
