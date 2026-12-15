import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '../src';
import { A, plant } from './plant';

/** Befehle für Gehäuse, Ausschnitte und Geräte einer Frontseite. */
const front = () => {
  const p = plant(), doc = new Y.Doc();
  return { p, doc, model: () => S.readPage(doc) };
};
const door: Omit<S.Panel, 'id'> = { pos: [0, 0], w: 80000, h: 60000, kind: 'door' };
const hole: Omit<S.Cutout, 'id'> = { pos: [5000, 5000], shape: 'round', w: 2250, h: 2250 };

describe('Gehäuse', () => {
  it('wird angelegt, Rückgängig entfernt es', () => {
    const { doc, model } = front();
    const { id, applied } = S.createPanel(doc, A, door);
    expect([...model().panels]).toEqual([[id, { id, ...door }]]);
    S.undoCommand(A, applied);
    expect(model().panels.size).toBe(0);
  });

  it('weist Masse und Lage ausserhalb von Raster und Grenzen ab', () => {
    const { doc, model } = front();
    const bad: Partial<Omit<S.Panel, 'id'>>[] = [{ w: 80100 }, { h: 60001 }, { w: 0 }, { h: -250 }, { pos: [100, 0] }, { pos: [1_000_250, 0] }, { kind: 'x' as S.PanelKind }];
    for (const more of bad) expect(() => S.createPanel(doc, A, { ...door, ...more }), JSON.stringify(more)).toThrow('Ungültiges Gehäuse');
    expect([doc.getMap('panels').size, model().invalid]).toEqual([0, []]);
  });

  it('lässt sich verschieben und in der Grösse ändern, geprüft vor dem Schreiben', () => {
    const { doc, model } = front();
    const { id } = S.createPanel(doc, A, door);
    const moved = S.movePanel(doc, A, id, [2500, 5000]);
    S.resizePanel(doc, A, id, 40000, 30000);
    expect(model().panels.get(id)).toEqual({ id, pos: [2500, 5000], w: 40000, h: 30000, kind: 'door' });
    expect(() => S.movePanel(doc, A, id, [2600, 5000])).toThrow('Ungültiges Gehäuse');
    expect(() => S.resizePanel(doc, A, id, 40000, 100)).toThrow('Ungültiges Gehäuse');
    expect(() => S.movePanel(doc, A, S.newId(), [0, 0])).toThrow();
    expect(() => S.resizePanel(doc, A, S.newId(), 250, 250)).toThrow();
    S.undoCommand(A, moved);
    expect(model().panels.get(id)).toMatchObject({ pos: [0, 0], w: 40000 });
  });

  it('wird weich gelöscht', () => {
    const { doc, model } = front();
    const { id } = S.createPanel(doc, A, door);
    const removed = S.removePanels(doc, A, [id]);
    expect(model().panels.size).toBe(0);
    expect((doc.getMap('panels').get(id) as Y.Map<unknown>).get('deletedAt')).toBeTypeOf('number');
    expect(() => S.movePanel(doc, A, id, [0, 0])).toThrow();
    S.undoCommand(A, removed);
    expect(model().panels.has(id)).toBe(true);
  });
});

describe('Ausschnitte', () => {
  it('liegen auch ausserhalb jedes Gehäuses, Rückgängig entfernt sie', () => {
    const { doc, model } = front();
    const { id, applied } = S.createCutout(doc, A, hole);
    expect([...model().cutouts]).toEqual([[id, { id, ...hole }]]);
    S.undoCommand(A, applied);
    expect(model().cutouts.size).toBe(0);
  });

  it('werden geprüft, verschoben, geändert und weich gelöscht', () => {
    const { doc, model } = front();
    for (const more of [{ w: 2200 }, { h: 0 }, { pos: [100, 0] as S.Pt }, { shape: 'x' as S.CutoutShape }])
      expect(() => S.createCutout(doc, A, { ...hole, ...more }), JSON.stringify(more)).toThrow('Ungültiger Ausschnitt');
    const { id } = S.createCutout(doc, A, { ...hole, shape: 'rect' });
    S.moveCutout(doc, A, id, [7500, 7500]);
    S.resizeCutout(doc, A, id, 4500, 3000);
    expect(model().cutouts.get(id)).toEqual({ id, pos: [7500, 7500], shape: 'rect', w: 4500, h: 3000 });
    expect(() => S.moveCutout(doc, A, id, [7600, 7500])).toThrow('Ungültiger Ausschnitt');
    expect(() => S.resizeCutout(doc, A, id, 4600, 3000)).toThrow('Ungültiger Ausschnitt');
    S.removeCutouts(doc, A, [id]);
    expect([model().cutouts.size, doc.getMap('cutouts').has(id)]).toEqual([0, true]);
  });

  it('ungültige Einträge werden gemeldet, nicht gelesen', () => {
    const { doc, model } = front();
    const panel = S.newId(), cutout = S.newId();
    doc.getMap('panels').set(panel, new Y.Map(Object.entries({ pos: [0, 0], w: 0, h: 250, kind: 'door' })));
    doc.getMap('cutouts').set(cutout, new Y.Map(Object.entries({ pos: [0, 0], w: 250, h: 250, shape: 'x' })));
    expect([model().panels.size, model().cutouts.size]).toEqual([0, 0]);
    expect(model().invalid).toEqual([{ kind: 'panels', id: panel }, { kind: 'cutouts', id: cutout }]);
  });
});

describe('Geräte der Front', () => {
  const symbol = 'front22-view:drucktaster-flach@1';
  const locationId = S.newId();

  it('steht je Seite nur einmal', () => {
    const { doc, model } = front();
    const first = S.newId(), second = S.newId();
    const { id, applied } = S.placeFrontDevice(doc, A, { symbol, deviceId: first, locationId, pos: [5000, 2500] });
    expect(model().placements.get(id)).toMatchObject({ symbol, deviceId: first, locationId, pos: [5000, 2500], rot: 0, mirror: false });
    expect(() => S.placeFrontDevice(doc, A, { symbol, deviceId: first, locationId, pos: [10000, 2500] })).toThrow('Das Betriebsmittel steht schon auf dieser Seite.');
    S.placeFrontDevice(doc, A, { symbol, deviceId: second, locationId, pos: [10000, 2500] });
    expect(model().placements.size).toBe(2);
    // Eine gelöschte Darstellung sperrt das Betriebsmittel nicht.
    S.undoCommand(A, applied);
    S.placeFrontDevice(doc, A, { symbol, deviceId: first, locationId, pos: [5000, 2500] });
    expect(model().placements.size).toBe(2);
  });

  it('nimmt nur Ansichtssymbole im Raster an', () => {
    const { doc } = front();
    const place = (more: Partial<{ symbol: string; deviceId: S.Id; locationId: S.Id; pos: S.Pt }>) => () => S.placeFrontDevice(doc, A, { symbol, deviceId: S.newId(), locationId, pos: [0, 0], ...more });
    for (const key of ['basis:schliesser@1', 'basis:klemme@1', 'qet-coil:x@1']) expect(place({ symbol: key }), key).toThrow('Auf eine Front gehören nur Ansichtssymbole.');
    expect(place({ symbol: 'front22-view:drucktaster-flach' })).toThrow('Ungültige Darstellung');
    expect(place({ pos: [100, 0] })).toThrow('Ungültige Darstellung');
    expect(place({ deviceId: 'x' })).toThrow('Ungültige Darstellung');
    expect(place({ locationId: 'x' })).toThrow('Ungültige Darstellung');
    expect(doc.getMap('placements').size).toBe(0);
  });
});

describe('Massstab der Seite', () => {
  it('eine neue Front hat 1:5, andere Seiten keinen Eintrag', () => {
    const p = plant();
    const create = (type?: S.PageType) => S.createPage(p.index, A, { locationId: p.s1.id, name: '', ...(type ? { type } : {}) }).id;
    const stored = (id: string) => (p.index.getMap('pages').get(id) as Y.Map<unknown>).get('scale');
    const front = create('front');
    expect([stored(front), S.readIndex(p.index).pages.get(front)!.scale]).toEqual([5, 5]);
    for (const id of [create(), create('schematic'), create('cover')]) expect(stored(id)).toBeUndefined();
  });

  it('setPlain weist andere Massstäbe ab', () => {
    const p = plant();
    const id = S.createPage(p.index, A, { locationId: p.s1.id, name: '', type: 'front' }).id;
    const set = (value: unknown) => S.setPlain(p.index, A, { kind: 'pages', id, field: 'scale' }, value);
    for (const bad of [3, 0, '5', 2.5]) expect(() => set(bad), String(bad)).toThrow('Ungültiger Massstab');
    expect(S.readIndex(p.index).pages.get(id)!.scale).toBe(5);
    for (const ok of S.PAGE_SCALES) { set(ok); expect(S.readIndex(p.index).pages.get(id)!.scale).toBe(ok); }
    set(null);
    expect(S.readIndex(p.index).pages.get(id)!.scale).toBe(1);
  });
});
