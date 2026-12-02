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

describe('Schnellsuche', () => {
  const setup = () => {
    const p = plant();
    const one = p.page(p.s1, '1'), two = p.page(p.s2, '13');
    S.setValue(p.index, A, { kind: 'pages', id: two.id, field: 'name' }, 'Kraftabgänge');
    const ls = one.place('ls-1p', 50, 50), other = two.place('ls-1p', 50, 50), k = one.place('klemme', 100, 100);
    const device = (page: typeof one, id: string) => page.model().placements.get(id)!.deviceId!;
    S.setValue(p.s1.doc, A, { kind: 'devices', id: device(one, ls), field: 'rating' }, 'C13');
    S.setValue(p.s1.doc, A, { kind: 'devices', id: device(one, ls), field: 'purpose' }, 'Steckdosen Küche');
    const rail = p.rail(two, 'L1', 5000);
    const cable = S.createCable(p.index, A, { type: 'NYM', cores: 3 }).id;
    const search = (q: string, locationId?: string) => S.searchProject(p.project(), q, locationId ? { locationId } : {});
    return { p, one, two, ls, other, k, rail, cable, search, device };
  };

  it('findet Betriebsmittel nach Kennzeichen (mit und ohne Strich), Kenndaten, Zweck und Symbolname', () => {
    const t = setup();
    const tag = t.one.tag(t.ls);
    for (const q of [tag, tag.replace(/^-/, ''), tag.toLowerCase(), 'C13', 'küche', 'Leitungsschutz'])
      expect(t.search(q).some((h) => h.kind === 'device' && h.target.type === 'element' && h.target.elementId === t.ls), q).toBe(true);
    const hit = t.search(tag).find((h) => h.target.type === 'element' && h.target.elementId === t.ls)!;
    expect([hit.text, hit.detail.includes('C13'), hit.detail.includes('Steckdosen Küche')]).toEqual([tag, true, true]);
    expect(hit.where).toMatch(/^\+S1 \/ 1\.\d+$/);
  });

  it('ordnet genau vor Beginn vor enthalten, bei Gleichstand den aktuellen Schrank zuerst', () => {
    const t = setup();
    // Beide LS haben dasselbe Kennzeichen, in verschiedenen Schränken.
    const tag = t.one.tag(t.ls);
    S.setValue(t.p.s2.doc, A, { kind: 'devices', id: t.device(t.two, t.other), field: 'tag' }, tag);
    const ids = (loc: string) => t.search(tag, loc).filter((h) => h.kind === 'device').map((h) => h.target.type === 'element' ? h.target.elementId : '');
    expect(ids(t.p.s1.id)).toEqual([t.ls, t.other]);
    expect(ids(t.p.s2.id)).toEqual([t.other, t.ls]);
    const kinds = t.search('1').map((h) => h.kind);
    // «1» ist genau die Seite 1, die übrigen beginnen damit oder enthalten es.
    expect(kinds[0]).toBe('page');
  });

  it('findet Klemmen, Seiten, Schränke, Potenziale und Kabel', () => {
    const t = setup();
    const strip = t.one.tag(t.k);
    const terminal = t.search(strip.replace(/:.*/, '') + ':1').find((h) => h.kind === 'terminal');
    expect(terminal?.target).toEqual({ type: 'element', pageId: t.one.id, elementId: t.k });
    expect(t.search('kraft')[0]).toMatchObject({ kind: 'page', target: { type: 'page', pageId: t.two.id } });
    expect(t.search('+S2').find((h) => h.kind === 'location')?.target).toEqual({ type: 'page', pageId: t.two.id });
    expect(t.search('l1').find((h) => h.kind === 'potential')).toMatchObject({ target: { type: 'element', pageId: t.two.id, elementId: t.rail }, detail: '1 Seite' });
    expect(t.search('-W1').find((h) => h.kind === 'cable')?.target).toEqual({ type: 'cables', cableId: t.cable });
    expect(t.search('')).toEqual([]);
    expect(t.search('gibt es nicht')).toEqual([]);
  });

  it('zeigt höchstens 50 Treffer', () => {
    const p = plant(), page = p.page(p.s1, '1');
    for (let i = 0; i < 60; i++) page.place('ls-1p', 20 + (i % 10) * 20, 40 + Math.floor(i / 10) * 30);
    expect(S.searchProject(p.project(), 'F').length).toBe(50);
  });
});
