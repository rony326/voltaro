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

describe('Einfügen auf einer Front-Seite', () => {
  /** Plan mit Not-Halt, Schütz, Leitung und Klemme; Front-Seite dazu. */
  function setup() {
    const p = plant();
    const plan = p.page(p.s1, '1');
    const s1 = plan.place('notaus-oe', 100, 100), k1 = plan.place('schuetz-spule', 200, 100);
    plan.place('klemme', 300, 100);
    plan.wire(s1, '12', k1, 'A1');
    S.createText(plan.doc, A, [1000, 1000], 'Hinweis');
    const id = S.createPage(p.index, A, { locationId: p.s1.id, name: 'Tür', number: '20', type: 'front' }).id;
    const doc = new Y.Doc();
    const target = { indexDoc: p.index, locationDoc: p.s1.doc, pageDoc: doc, locationId: p.s1.id, pageId: id };
    const copy = (ids: string[], from = plan.model()) => S.extractFragment(from, S.readSymbols(p.index), ids, new Map([...S.readDevices(p.s1.doc)]), S.readTerminals(p.s1.doc));
    return { p, plan, doc, target, copy, devices: () => S.readDevices(p.s1.doc).size };
  }

  it('frontFragment behält nur Ansichten und Texte, sonst nichts', () => {
    const { plan, copy } = setup();
    const all = copy([...plan.model().placements.keys(), ...plan.model().connections.keys(), ...plan.model().texts.keys()]);
    expect(all.connections.length).toBe(1);
    expect(S.frontFragment(all)).toMatchObject({ placements: [], connections: [], junctions: [], texts: [{ text: 'Hinweis' }] });
    expect(S.frontFragment({ ...all, texts: [] })).toBeNull();
    const view = S.symbolFragment(S.FRONT22[0]!);
    expect(S.frontFragment(view)!.placements).toHaveLength(1);
  });

  it('insertFragment weist Schemainhalt auf einer Front ab, ohne etwas anzulegen', () => {
    const { plan, doc, target, copy, devices } = setup();
    const before = devices();
    const fragment = copy([...plan.model().placements.keys(), ...plan.model().connections.keys()]);
    expect(() => S.insertFragment(target, A, fragment, [0, 0])).toThrow(S.T.frontOnlyViews);
    expect([S.readPage(doc).placements.size, S.readPage(doc).connections.size, devices()]).toEqual([0, 0, before]);
  });

  it('eine kopierte Frontansicht wird ein neues Betriebsmittel, nie dasselbe zweimal auf der Seite', () => {
    const { p, doc, target } = setup();
    const made = S.insertFragment(target, A, S.symbolFragment(S.FRONT22.find((s) => s.id === 'front22-view:notaus')!), [10000, 10000]);
    const front = S.readPage(doc);
    const fragment = S.extractFragment(front, S.readSymbols(p.index), made.ids, new Map([...S.readDevices(p.s1.doc)]), new Map());
    S.insertFragment(target, A, fragment, [5000, 0]);
    const ids = [...S.readPage(doc).placements.values()].map((x) => x.deviceId);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });
});

describe('Ein Betriebsmittel steht höchstens einmal auf einer Front', () => {
  const view = (name: string) => S.FRONT22.find((s) => s.id === `front22-view:${name}`)!;
  function setup() {
    const p = plant();
    const plan = p.page(p.s1, '1');
    const a = plan.place('notaus-oe', 100, 100), b = plan.place('taster-s', 200, 100);
    const id = S.createPage(p.index, A, { locationId: p.s1.id, name: 'Tür', number: '20', type: 'front' }).id;
    const doc = new Y.Doc();
    const put = (name: string, deviceId: S.Id, x: number) => S.placeFrontDevice(doc, A, { symbol: S.freezeSymbol(p.index, view(name)), deviceId, locationId: p.s1.id, pos: [x, 10000] }).id;
    const device = (placement: string) => plan.model().placements.get(placement)!.deviceId!;
    return { p, plan, doc, id, put, device: { a: device(a), b: device(b) } };
  }

  it('Zuordnen eines Betriebsmittels, das schon auf der Seite steht, wird abgewiesen', () => {
    const { p, doc, put, device } = setup();
    put('notaus', device.a, 10000);
    const other = put('drucktaster-flach', device.b, 20000);
    expect(() => S.assignToDevice(doc, A, p.project(), other, device.a, p.s1.id)).toThrow('Das Betriebsmittel steht schon auf dieser Seite.');
    expect(S.readPage(doc).placements.get(other)!.deviceId).toBe(device.b);
  });

  it('im Stromlaufplan bleibt Zuordnen wie bisher (Kontakt und Spule auf einer Seite)', () => {
    const { p, plan, device } = setup();
    const contact = plan.place('schliesser', 300, 100);
    S.assignToDevice(plan.doc, A, p.project(), contact, device.a, p.s1.id);
    expect(plan.model().placements.get(contact)!.deviceId).toBe(device.a);
  });

  it('zwei Ansichten eines Betriebsmittels im Ausschnitt: auf der Front nur eine', () => {
    const { p, doc, id } = setup();
    const fragment = S.symbolFragment(view('notaus'));
    const first = fragment.placements[0]!;
    const twice: S.Fragment = { ...fragment, placements: [{ ...first, device: 'x' }, { ...first, ref: 'second', pos: [5000, 0], device: 'x' }] };
    expect(S.frontFragment(twice)!.placements).toHaveLength(1);
    expect(() => S.insertFragment({ indexDoc: p.index, locationDoc: p.s1.doc, pageDoc: doc, locationId: p.s1.id, pageId: id }, A, twice, [0, 0])).toThrow(S.T.frontOnlyViews);
    S.insertFragment({ indexDoc: p.index, locationDoc: p.s1.doc, pageDoc: doc, locationId: p.s1.id, pageId: id }, A, S.frontFragment(twice)!, [10000, 10000]);
    expect(S.readPage(doc).placements.size).toBe(1);
  });
});
