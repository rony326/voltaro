import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '../src';
import { A, plant } from './plant';

/** Was der Editor auf einer Front-Seite braucht: Auswahl, Verschieben, Löschen, Kennzeichenvorschlag im Massstab. */
const door: Omit<S.Panel, 'id'> = { pos: [0, 0], w: 80000, h: 60000, kind: 'door' };
const hole: Omit<S.Cutout, 'id'> = { pos: [5000, 5000], shape: 'round', w: 2250, h: 2250 };

describe('Gehäuse und Ausschnitte in den gewöhnlichen Abläufen', () => {
  it('Verschieben wie andere Elemente, ein Rückgängig-Schritt', () => {
    const doc = new Y.Doc();
    const panel = S.createPanel(doc, A, door).id, cutout = S.createCutout(doc, A, hole).id;
    const text = S.createText(doc, A, [1000, 1000], 'x').id;
    const moved = S.moveElements(doc, A, [panel, cutout, text], [250, 500]);
    const model = S.readPage(doc);
    expect([model.panels.get(panel)!.pos, model.cutouts.get(cutout)!.pos, model.texts.get(text)!.pos]).toEqual([[250, 500], [5250, 5500], [1250, 1500]]);
    S.undoCommand(A, moved);
    expect([S.readPage(doc).panels.get(panel)!.pos, S.readPage(doc).cutouts.get(cutout)!.pos]).toEqual([[0, 0], [5000, 5000]]);
  });

  it('Verschieben ausserhalb des Rasters wird abgewiesen, nichts geschrieben', () => {
    const doc = new Y.Doc();
    const panel = S.createPanel(doc, A, door).id;
    expect(() => S.moveElements(doc, A, [panel], [10, 0])).toThrow('Ungültiges Gehäuse');
    expect(S.readPage(doc).panels.get(panel)!.pos).toEqual([0, 0]);
  });

  it('Löschen wie andere Elemente, weich und umkehrbar', () => {
    const doc = new Y.Doc();
    const panel = S.createPanel(doc, A, door).id, cutout = S.createCutout(doc, A, hole).id;
    const removed = S.removeElements(doc, A, [panel, cutout]);
    expect([S.readPage(doc).panels.size, S.readPage(doc).cutouts.size]).toEqual([0, 0]);
    expect((doc.getMap('panels').get(panel) as Y.Map<unknown>).get('deletedAt')).toBeTypeOf('number');
    S.undoCommand(A, removed);
    expect([S.readPage(doc).panels.size, S.readPage(doc).cutouts.size]).toEqual([1, 1]);
  });

  it('Kopieren mit Gehäuse in der Auswahl wirft nicht', () => {
    const doc = new Y.Doc();
    const panel = S.createPanel(doc, A, door).id;
    expect(() => S.extractFragment(S.readPage(doc), new Map(), [panel], new Map(), new Map())).not.toThrow();
  });
});

describe('Kennzeichenvorschlag auf einer Front-Seite', () => {
  it('folgt den Spalten im Massstab der Seite wie die Auswertung', () => {
    const p = plant();
    const id = S.createPage(p.index, A, { locationId: p.s1.id, name: 'Tür', number: '20', type: 'front' }).id;
    const naming = S.namingFor(p.index, id)!;
    // A3 quer, 10 Pfade, 1:5: 400 mm liegen im zweiten Pfad (wie in front-refs.test.ts).
    expect(naming.pathAt(40000)).toBe(2);
    S.setPlain(p.index, A, { kind: 'pages', id, field: 'scale' }, 10);
    expect(S.namingFor(p.index, id)!.pathAt(40000)).toBe(1);
    // Ein Gerät, das direkt auf der Front entsteht, erhält denselben Pfad.
    const doc = new Y.Doc();
    S.setPlain(p.index, A, { kind: 'pages', id, field: 'scale' }, 5);
    const view = S.FRONT22.find((s) => s.id === 'front22-view:notaus')!;
    S.insertFragment({ indexDoc: p.index, locationDoc: p.s1.doc, pageDoc: doc, locationId: p.s1.id, pageId: id }, A, S.symbolFragment(view), [40000, 10000]);
    expect([...S.readDevices(p.s1.doc).values()].map((d) => d.tag.value)).toEqual(['-20S2']);
  });
});
