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
      ['3L', true, ['L1|solid|dot', 'L2|solid|dot', 'L3|solid|dot']],
      ['N+PE', true, ['N|dash|dot', 'PE|dashdot|dot']],
      ['PE', true, ['PE|dashdot|dot']],
      ['24V/0V', true, ['24V DC|solid|dot', '0V|solid|dot']],
      ['KNX', true, ['KNX +|solid|dot', 'KNX -|solid|dot']],
      ['LoxLink', true, ['LoxLink BU|solid|loop', 'LoxLink WH|solid|loop']],
      ['Tree', true, ['Tree WH|solid|dot', 'Tree GN|solid|dot']],
      ['DALI', true, ['DA+|solid|dot', 'DA-|solid|dot']],
    ]);
    expect(new Set(sets.map((s) => s.id)).size).toBe(sets.length);
  });
  it('LoxLink BU/WH lässt vorhandene Potenziale mit früheren Namen unverändert', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const old = p.potential('LoxLink +');
    const before = S.readIndex(p.index).potentials.get(old);
    place(p, page, builtIn(p, 'LoxLink').entries);
    expect(S.readIndex(p.index).potentials.get(old)).toEqual(before);
    expect(potentials(p).map((x) => `${x.name.value}|${x.tap}`).sort()).toEqual(['LoxLink +|dot', 'LoxLink BU|loop', 'LoxLink WH|loop']);
  });
  it('eigenen Satz umbenennen: ein Rückgängig-Schritt, Einträge bleiben', () => {
    const p = plant();
    const entries: S.RailEntry[] = [{ name: 'A', style: 'dash', tap: 'loop' }];
    const id = S.createRailSet(p.index, A, 'Eigen', entries).id;
    const own = () => S.railSets(S.readIndex(p.index)).filter((s) => !s.builtIn);
    const applied = S.renameRailSet(p.index, A, id, '  Neu  ');
    expect(own()).toEqual([{ id, name: 'Neu', entries, builtIn: false }]);
    expect(S.renameRailSet(p.index, A, id, 'Neu').changes).toEqual([]);
    expect(S.undoCommand(A, applied).skipped).toBe(0);
    expect(own()[0]!.name).toBe('Eigen');
    for (const bad of ['', '  ', 'x'.repeat(101)]) expect(() => S.renameRailSet(p.index, A, id, bad)).toThrow();
    expect(own()[0]!.name).toBe('Eigen');
  });
  it('gleichzeitiges Umbenennen bleibt als Widerspruch sichtbar und lässt sich lösen', () => {
    const p = plant();
    const id = S.createRailSet(p.index, A, 'Eigen', [{ name: 'A', style: 'solid', tap: 'dot' }]).id;
    const other = new Y.Doc();
    sync(p.index, other);
    S.renameRailSet(p.index, A, id, 'Anna');
    S.renameRailSet(other, B, id, 'Beat');
    sync(p.index, other);
    const name = () => S.readIndex(p.index).railSets.get(id)!.name;
    expect([name().conflict, name().candidates.map((c) => c.v).sort()]).toEqual([true, ['Anna', 'Beat']]);
    S.renameRailSet(p.index, A, id, name().value);
    expect(name().conflict).toBe(false);
  });
  it('eigenen Satz weich löschen und zurückholen; Schienen und Potenziale bleiben', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const id = S.createRailSet(p.index, A, 'Eigen', [{ name: 'A', style: 'solid', tap: 'dot' }]).id;
    place(p, page, S.railSets(S.readIndex(p.index)).at(-1)!.entries);
    const applied = S.deleteRailSet(p.index, A, id);
    expect(S.railSets(S.readIndex(p.index)).filter((s) => !s.builtIn)).toEqual([]);
    expect(S.readIndex(p.index).railSets.get(id)).toMatchObject({ deleted: true });
    expect([rails(page).length, potentials(p).length]).toEqual([1, 1]);
    expect(S.deleteRailSet(p.index, A, id).changes).toEqual([]);
    expect(() => S.renameRailSet(p.index, A, id, 'Neu')).toThrow();
    S.undoCommand(A, applied);
    expect(S.railSets(S.readIndex(p.index)).at(-1)).toMatchObject({ id, name: 'Eigen' });
  });
  it('eingebaute und unbekannte Sätze lassen sich weder umbenennen noch löschen', () => {
    const p = plant();
    for (const id of [builtIn(p, 'KNX').id, S.newId()]) {
      expect(() => S.renameRailSet(p.index, A, id, 'Neu')).toThrow();
      expect(() => S.deleteRailSet(p.index, A, id)).toThrow();
    }
    expect(S.readIndex(p.index).railSets.size).toBe(0);
  });
  it('Verschiebung bleibt auf der Zeichenfläche und läuft nie gegen die gewünschte Richtung', () => {
    const b = S.railBounds('A4L');
    expect(S.railShift('A4L', [3000], 0)).toBe(0);
    expect(S.railShift('A4L', [b.top, 5000], -250)).toBe(0);
    expect(S.railShift('A4L', [3000, 5000], -5000)).toBe(b.top - 3000);
    expect(S.railShift('A4L', [3000], 90000)).toBe(b.bottom - 3000);
    // Ausserhalb (etwa nach einem Formatwechsel): waagrecht verschieben ändert die Höhe nicht.
    expect(S.railShift('A4L', [28000], 0)).toBe(0);
    expect(S.railShift('A4L', [28000], 250)).toBe(0);
    expect(S.railShift('A4L', [28000], -250)).toBe(-250);
    expect(S.railShift('A4L', [500], -250)).toBe(0);
    // Ohne Schienen gilt die Verschiebung unverändert.
    expect(S.railShift('A4L', [], 90000)).toBe(90000);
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
  it('Platzieren: Abstand 5 mm, seitlich Platz für den Verweistext', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const { ids } = place(p, page, builtIn(p, '3L+N').entries);
    expect(S.RAIL_PITCH).toBe(500);
    expect(rails(page).map((r) => [r.id, r.y, r.x1, r.x2])).toEqual([3000, 3500, 4000, 4500].map((y, i) => [ids[i], y, 3500, 39500]));
    expect(rails(page).map((r) => S.readIndex(p.index).potentials.get(r.potentialId)!.name.value)).toEqual(['L1', 'L2', 'L3', 'N']);
    expect(potentials(p).find((x) => x.name.value === 'N')).toMatchObject({ style: 'dash', tap: 'dot' });
    const small = p.page(p.s1, '2');
    place(p, small, builtIn(p, 'DALI').entries, 3000, 'A4P');
    expect(rails(small)[0]).toMatchObject({ x1: 3500, x2: 27000 });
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
  it('Kopie auf ein schmaleres Format wird auf dessen Zeichenfläche gekürzt', () => {
    const p = plant(), from = p.page(p.s1, '1'), to = p.page(p.s1, '2');
    place(p, from, builtIn(p, '3L+N').entries, 3000);
    place(p, from, builtIn(p, 'DALI').entries, 25000);
    S.copyRails(from.doc, to.doc, A, 'A4P');
    const b = S.railBounds('A4P');
    expect(b).toEqual({ x1: 3500, x2: 27000, top: 2000, bottom: 38750 });
    // DALI hat bei 25000 auf dem hohen Blatt Platz und bleibt; die Länge wird gekürzt.
    expect(rails(to).map((r) => [r.y, r.x1, r.x2])).toEqual([3000, 3500, 4000, 4500, 25000, 25500].map((y) => [y, 3500, 27000]));
    expect(S.copyRails(from.doc, p.page(p.s1, '3').doc, A, 'A3L').ids).toHaveLength(6);
  });
  it('mit «Zeile mittig» liegt der ganze Satz mittig in der Zeile unter dem Zeiger', () => {
    // A3 quer, 6 Zeilen: Zeile B von 57 bis 99 mm, Mitte 78 mm.
    const top = (count: number, y: number) => S.railSetY('A3L', count, y, 6);
    for (const y of [5700, 6000, 9890]) {
      expect(top(5, y)).toBe(6750); // Mitte 77,5 mm
      expect(top(2, y)).toBe(7500); // Mitte 77,5 mm
      expect(top(1, y)).toBe(7750);
    }
    expect(top(5, 9900)).toBe(11000);
    // Innerhalb der Zeichenfläche, auch wenn der Satz höher als der Abstand zum Rand ist.
    const b = S.railBounds('A3L');
    expect(top(10, 0)).toBe(b.top);
    expect(top(10, 29000)).toBe(b.bottom - 9 * S.RAIL_PITCH);
    // Ohne Zeilen und ausgeschaltet wie bisher.
    expect(S.railSetY('A3L', 2, 6130, 0)).toBe(6250);
    expect(S.railSetY('A3L', 2, 6130)).toBe(6250);
  });
  it('Satz und Enden bleiben auf der Zeichenfläche', () => {
    const b = S.railBounds('A3L');
    expect(S.railSetY('A3L', 4, 100000)).toBe(b.bottom - 3 * S.RAIL_PITCH);
    expect(S.railSetY('A3L', 4, 0)).toBe(b.top);
    expect(S.railSetY('A3L', 2, 6130)).toBe(6250);
    expect(S.railEnds('A3L', -5000, 100000)).toEqual([b.x1, b.x2]);
    expect(S.railEnds('A3L', 10120, 20000)).toEqual([10000, 20000]);
    expect(S.railEnds('A3L', 20000, 20000)).toBeNull();
    expect(S.railEnds('A3L', 50000, 60000)).toBeNull();
  });
});

describe('Fortsetzungen und Verweisformat', () => {
  it('Schrankpräfix je Format', () => {
    expect(S.qualifiedRef('.', '+S2', '13.1')).toBe('+S2/13.1');
    expect(S.qualifiedRef('/', '=A2+S2', '13/1')).toBe('=A2+S2 13/1');
    expect(S.T.pageRef('/')).toBe('Seite/Pfad');
    expect(S.T.pageRef()).toBe('Seite.Pfad');
  });
  const ends = (c: S.RailContinuation) => [c.left?.text ?? null, c.right?.text ?? null];

  /** Wie im Client: Dasselbe Verzeichnis bleibt, solange sich das Projektdokument nicht ändert. */
  const indexOf = (doc: Y.Doc) => {
    let cached: { state: string; index: S.ProjectIndex } | null = null;
    return () => {
      const state = Y.encodeStateVector(doc).join();
      if (cached?.state !== state) cached = { state, index: S.readIndex(doc) };
      return cached.index;
    };
  };

  it('Auszug enthält die lebenden Schienen', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const r = p.rail(page, 'L1', 3000, 2500, 40000);
    const gone = p.rail(page, 'L1', 3750);
    S.removeRails(page.doc, A, [gone]);
    expect(S.extractPage(S.readPage(page.doc)).r).toEqual([[r, p.potential('L1'), 3000, 2500, 40000]]);
    expect(S.EXTRACT_VERSION).toBe(7);
  });
  it('Nachbarseiten desselben Schranks mit demselben Potenzial', () => {
    const p = plant();
    const [a, b, c] = ['10', '11', '12'].map((n) => p.page(p.s1, n));
    const [ra, rb, rc] = [a!, b!, c!].map((page) => p.rail(page, 'L1', 3000));
    const project = p.project();
    expect(project.continuation(rb!)).toEqual({ left: { text: '10.10', pageId: a!.id, railId: ra }, right: { text: '12.1', pageId: c!.id, railId: rc } });
    expect(ends(project.continuation(ra!))).toEqual([null, '11.1']);
    expect(ends(project.continuation(rc!))).toEqual(['11.10', null]);
    expect(project.pageRef(b!.id, 4)).toBe('11.4');
    S.setSetting(p.index, A, 'refFormat', '/');
    expect(S.refFormat(p.index)).toBe('/');
    expect(ends(p.project().continuation(rb!))).toEqual(['10/10', '12/1']);
    expect(p.project().pageRef(b!.id, 4)).toBe('11/4');
  });
  it('unbekanntes Format gilt als Vorgabe', () => {
    const p = plant();
    expect(S.refFormat(p.index)).toBe('.');
    S.setSetting(p.index, A, 'refFormat', 'x');
    expect(S.refFormat(p.index)).toBe('.');
  });
  it('Verweis in einen anderen Schrank je Format', () => {
    const p = plant(), one = p.page(p.s1, '1'), two = p.page(p.s2, '13');
    const l1 = one.place('abbruch', 50, 50), l2 = two.place('abbruch', 50, 50);
    one.link(l1, S.linkValue(two.id, l2));
    const target = () => p.project().placements.get(l2)!;
    expect(p.project().refText(one.id, target())).toBe(`+S2/13.${target().path}`);
    S.setSetting(p.index, A, 'refFormat', '/');
    expect(p.project().refText(one.id, target())).toBe(`+S2 13/${target().path}`);
    expect(p.project().refText(two.id, target())).toBe(`13/${target().path}`);
  });
  it('Lücke: Seiten ohne Schiene dazwischen werden übersprungen', () => {
    const p = plant();
    const a = p.page(p.s1, '24'), gap = p.page(p.s1, '25'), b = p.page(p.s1, '101');
    p.rail(gap, 'L2', 3000);
    const ra = p.rail(a, 'L1', 3000), rb = p.rail(b, 'L1', 3000);
    const project = p.project();
    expect(project.continuation(ra)).toEqual({ right: { text: '101.1', pageId: b.id, railId: rb } });
    expect(ends(project.continuation(rb))).toEqual(['24.10', null]);
  });
  it('anderer Schrank mit eigenem L1 ist nicht verbunden', () => {
    const p = plant(), a = p.page(p.s1, '1'), b = p.page(p.s2, '2');
    const ra = p.rail(a, 'L1', 3000), rb = p.rail(b, 'L1', 3000);
    expect([p.project().continuation(ra), p.project().continuation(rb)]).toEqual([{}, {}]);
    expect(p.project().continuation(S.newId())).toEqual({});
  });
  it('zwei L1 auf einer Seite: nur die äussersten tragen den Pfeil', () => {
    const p = plant();
    const [a, b, c] = ['10', '11', '12'].map((n) => p.page(p.s1, n));
    p.rail(a!, 'L1', 3000); p.rail(c!, 'L1', 3000);
    const first = p.rail(b!, 'L1', 3000, 10000, 20000), second = p.rail(b!, 'L1', 3750, 22500, 30000);
    const project = p.project();
    expect(ends(project.continuation(first))).toEqual(['10.10', null]);
    expect(ends(project.continuation(second))).toEqual([null, '12.1']);
    expect(project.continuation(p.rail(a!, 'L2', 3750))).toEqual({});
    const all = p.project();
    expect(ends(all.continuation([...S.readPage(a!.doc).rails.values()].find((r) => r.potentialId === p.potential('L1'))!.id))).toEqual([null, '11.3']);
    expect(all.continuation([...S.readPage(c!.doc).rails.values()][0]!.id).left).toEqual({ text: '11.8', pageId: b!.id, railId: second });
  });
  it('Einschieben, Umsortieren, Löschen und Schrankwechsel einer Seite', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), c = p.page(p.s1, '3');
    const ra = p.rail(a, 'L1', 3000), rc = p.rail(c, 'L1', 3000);
    const extracts = new Map<string, S.PageExtract>();
    const index = indexOf(p.index);
    const pages = new Map<string, Y.Doc>([[a.id, a.doc], [c.id, c.doc]]);
    const resolver = new S.ProjectResolver();
    const resolve = () => {
      for (const [id, doc] of pages) {
        const next = S.extractPage(S.readPage(doc));
        if (JSON.stringify(next) !== JSON.stringify(extracts.get(id))) extracts.set(id, next);
      }
      return resolver.resolve({ indexDoc: p.index, index: index(), symbols: S.readSymbols(p.index), devices: new Map(), extracts });
    };
    expect(ends(resolve().continuation(ra))).toEqual([null, '3.1']);
    const b = p.page(p.s1, '2');
    pages.set(b.id, b.doc);
    S.moveEntity(p.index, A, 'pages', b.id, { beforeId: c.id });
    const rb = p.rail(b, 'L1', 3000);
    expect(ends(resolve().continuation(ra))).toEqual([null, '2.1']);
    expect(ends(resolve().continuation(rb))).toEqual(['1.10', '3.1']);
    S.removeRails(b.doc, A, [rb]);
    expect(ends(resolve().continuation(ra))).toEqual([null, '3.1']);
    const rb2 = p.rail(b, 'L1', 3000);
    expect(ends(resolve().continuation(rb2))).toEqual(['1.10', '3.1']);
    S.moveEntity(p.index, A, 'pages', a.id, {});
    let project = resolve();
    expect([ends(project.continuation(ra)), ends(project.continuation(rc))]).toEqual([['3.10', null], ['2.10', '1.1']]);
    expect(ends(project.continuation(rb))).toEqual([null, null]);
    S.deleteEntity(p.index, A, 'pages', c.id);
    project = resolve();
    expect([ends(project.continuation(ra)), project.continuation(rc)]).toEqual([['2.10', null], {}]);
    S.moveEntity(p.index, A, 'pages', b.id, { parentId: p.s2.id });
    project = resolve();
    expect([project.continuation(ra), project.continuation(rb2)]).toEqual([{}, {}]);
    const d = p.page(p.s2, '4');
    pages.set(d.id, d.doc);
    p.rail(d, 'L1', 3000);
    expect(ends(resolve().continuation(rb2))).toEqual([null, '4.1']);
  });
  it('schrittweise gleich Neuauswertung nach Zufallsänderungen', () => {
    let seed = 7;
    const random = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 16) % n; };
    const p = plant();
    const cabinets = [p.s1, p.s2];
    const list: ReturnType<typeof p.page>[] = [];
    const extracts = new Map<string, S.PageExtract>();
    const resolver = new S.ProjectResolver();
    const index = indexOf(p.index);
    const input = () => {
      for (const page of list) {
        const next = S.extractPage(S.readPage(page.doc));
        if (JSON.stringify(next) !== JSON.stringify(extracts.get(page.id))) extracts.set(page.id, next);
      }
      return { indexDoc: p.index, index: index(), symbols: S.readSymbols(p.index), devices: new Map(), extracts };
    };
    const live = () => list.filter((x) => !S.readIndex(p.index).pages.get(x.id)!.deleted);
    const snapshot = (project: S.Project) => list.flatMap((page) => [...S.readPage(page.doc).rails.keys()].map((id) => [id, project.continuation(id)]));
    for (let step = 0; step < 120; step++) {
      const action = random(8), pages = live(), some = pages[random(Math.max(1, pages.length))];
      const pick = <T,>(xs: T[]) => xs[random(xs.length)]!;
      if (action <= 1 || !some) list.push(p.page(pick(cabinets), String(step)));
      else if (action <= 3) p.rail(some, pick(['L1', 'L2']), 3000 + random(4) * 750, 2500 + random(4) * 2500, 20000 + random(4) * 5000);
      else if (action === 4) { const rails = [...S.readPage(some.doc).rails.keys()]; if (rails.length) S.removeRails(some.doc, A, [pick(rails)]); }
      else if (action === 5) { const before = pick(pages).id; S.moveEntity(p.index, A, 'pages', some.id, before === some.id ? {} : { beforeId: before }); }
      else if (action === 6) S.moveEntity(p.index, A, 'pages', some.id, { parentId: pick(cabinets).id });
      else if (random(3) === 0) S.deleteEntity(p.index, A, 'pages', some.id);
      if (random(3) === 0) S.setSetting(p.index, A, 'refFormat', pick(['.', '/']));
      const value = input();
      expect(snapshot(resolver.resolve(value))).toEqual(snapshot(S.resolveProject(value)));
    }
    expect(snapshot(resolver.resolve(input())).filter(([, c]) => Object.keys(c as object).length).length).toBeGreaterThan(3);
  });
});

describe('Netze, Prüfungen und Klemmenplan', () => {
  const external = (p: ReturnType<typeof plant>, stripId: string) => S.terminalPlan(p.project(), stripId).map((r) => r.external.targets);

  it('Auszug: die Suche nach Gegenstellen endet an der Schiene', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const r = p.rail(page, 'L1', 3000);
    const fuse = page.place('sicherung', 90, 60), other = page.place('sicherung', 130, 60);
    const t = page.tap(r, 9000, fuse);
    page.tap(r, 13000, other);
    const x = S.extractPage(page.model());
    const i = x.p.findIndex((e) => e[0] === fuse);
    expect(x.w.filter((w) => w[0] === i)).toEqual([[i, '1', -2, r, '', '']]);
    const project = p.project();
    expect(project.wiresAt(project.placements.get(fuse)!, '1')).toEqual([{ far: undefined, farPin: '', rail: r, number: '', core: '' }]);
    // Ohne Schiene ist der Abgriff ein gewöhnlicher Verbindungspunkt.
    S.removeRails(page.doc, A, [r]);
    expect(S.extractPage(page.model()).w.filter((w) => w[0] === i)).toEqual([[i, '1', -1, '', '', '']]);
    expect(page.model().junctions.has(t)).toBe(true);
  });
  it('Klemme an L1: Ziel ist der Potenzialname', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const r = p.rail(page, 'L1', 3000);
    const term = page.place('klemme', 90, 100);
    page.tap(r, 9000, term, '2');
    expect(external(p, page.stripOf(term))).toEqual([['L1']]);
  });
  it('durchgeschlauft: Nachbarn links und rechts, am Rand die Fortsetzung', () => {
    const p = plant(), page = p.page(p.s1, '1');
    S.createPotential(p.index, A, 'LoxLink +', { tap: 'loop' });
    const r = p.rail(page, 'LoxLink +', 3000);
    const fuse = page.place('sicherung', 50, 100), [t1, t2, t3] = [100, 150, 200].map((x) => page.place('klemme', x, 100));
    page.tap(r, 5000, fuse);
    page.tap(r, 10000, t1, '2'); page.tap(r, 15000, t2, '2'); page.tap(r, 20000, t3, '2');
    const stripId = page.stripOf(t1!);
    const project = p.project();
    const names = [t1!, t2!, t3!].map((t) => project.endName(project.placements.get(t)!, '2'));
    expect(names.map((n) => n.split(':')[1])).toEqual(['1', '2', '3']);
    expect(external(p, stripId)).toEqual([[`${page.tag(fuse)}:1`, names[1]], [names[0], names[2]], [names[1]]]);
    // Rechts geht es auf der nächsten Seite weiter.
    const next = p.page(p.s1, '2');
    p.rail(next, 'LoxLink +', 3000);
    expect(external(p, stripId)[2]).toEqual([names[1], '→ 2.1']);
  });
  it('KNX + mit KNX - verbunden: widersprüchliche Potenziale, je Schrank ein Netz', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const plus = p.rail(page, 'KNX +', 3000), minus = p.rail(page, 'KNX -', 3750);
    page.join(page.tap(plus, 5000), page.tap(minus, 5000));
    expect(p.codes('potentials').map((i) => i.values)).toEqual([['KNX +', 'KNX -']]);
    // Ein zweiter Kurzschluss auf derselben Schiene ist dasselbe Netz.
    const other = p.page(p.s1, '2');
    const plus2 = p.rail(other, 'KNX +', 3000), minus2 = p.rail(other, 'KNX -', 3750);
    other.join(other.tap(plus2, 8000), other.tap(minus2, 8000));
    expect(p.codes('potentials')).toHaveLength(1);
    // Ein anderer Schrank ist ein eigenes Netz.
    const far = p.page(p.s2, '3');
    far.join(far.tap(p.rail(far, 'KNX +', 3000), 5000), far.tap(p.rail(far, 'KNX -', 3750), 5000));
    expect(p.codes('potentials')).toHaveLength(2);
  });
  it('gültiger Abgriff ist kein offenes Ende; verkürzte Schiene meldet rail-tap', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const r = p.rail(page, 'L1', 3000, 2500, 40000);
    const fuse = page.place('sicherung', 90, 60);
    const t = page.tap(r, 9000, fuse);
    expect([page.checks('open-end'), page.checks('rail-tap')]).toEqual([[], []]);
    S.resizeRail(page.doc, A, r, 10000, 40000);
    expect(page.checks('rail-tap').map((i) => [i.kind, i.id])).toEqual([['junctions', t]]);
    expect(page.checks('open-end')).toEqual([]);
    // Ein freier Verbindungspunkt mit einer Leitung bleibt ein offenes Ende.
    const free = S.createJunction(page.doc, A, [9000, 9000]).id;
    S.connect(page.doc, A, S.readSymbols(p.index), { type: 'pin', placement: fuse, pin: '2' }, { type: 'junction', id: free });
    expect(page.checks('open-end').map((i) => i.id)).toEqual([free]);
  });
  it('rail-missing: Abgriff an gelöschter Schiene', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const r = p.rail(page, 'L1', 3000);
    const t = page.tap(r, 9000, page.place('sicherung', 90, 60));
    expect(page.checks('rail-missing')).toEqual([]);
    S.removeRails(page.doc, A, [r]);
    expect(page.checks('rail-missing').map((i) => [i.kind, i.id])).toEqual([['junctions', t]]);
  });
  it('rail-potential: Potenzial gelöscht, fehlt oder wurde mit einem Satz rückgängig gemacht', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const r = p.rail(page, 'L1', 3000);
    expect(p.codes('rail-potential')).toEqual([]);
    S.deleteEntity(p.index, A, 'potentials', p.potential('L1'));
    expect(p.codes('rail-potential').map((i) => [i.kind, i.id, i.pageId])).toEqual([['rails', r, page.id]]);
    const unknown = S.createRail(page.doc, A, { potentialId: S.newId(), y: 4500, x1: 2500, x2: 10000 }).id;
    expect(p.codes('rail-potential').map((i) => i.id)).toEqual([r, unknown]);
    // Ein Satz legt Potenziale an; die zweite Seite übernimmt die Schienen, dann wird der Satz rückgängig gemacht.
    const q = plant(), one = q.page(q.s1, '1'), two = q.page(q.s1, '2');
    const set = S.railSets(S.readIndex(q.index)).find((s) => s.name === 'KNX')!;
    const history = new S.CommandHistory(A);
    history.push(S.placeRailSet({ indexDoc: q.index, pageDoc: one.doc, format: 'A3L' }, A, set.entries, 3000).applied);
    S.copyRails(one.doc, two.doc, A);
    history.undo();
    expect(q.codes('rail-potential').map((i) => i.pageId)).toEqual([two.id, two.id]);
  });
  it('rail-overlap: gleiche Höhe und überlappende Bereiche', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const a = p.rail(page, 'L1', 3000, 2500, 20000);
    p.rail(page, 'L2', 3000, 20000, 30000);
    p.rail(page, 'L3', 3750, 2500, 30000);
    expect(page.checks('rail-overlap')).toEqual([]);
    const b = p.rail(page, 'L1', 3000, 15000, 17500);
    expect(page.checks('rail-overlap').map((i) => i.id).sort()).toEqual([a, b].sort());
  });
  it('rail-length: gleichzeitiges Kürzen von beiden Seiten', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const r = p.rail(page, 'L1', 3000, 2500, 40000);
    const copy = new Y.Doc();
    sync(page.doc, copy);
    S.resizeRail(page.doc, A, r, 30000, 40000);
    S.resizeRail(copy, B, r, 2500, 10000);
    sync(page.doc, copy);
    expect(page.model().rails.get(r)).toMatchObject({ x1: 30000, x2: 10000 });
    expect(page.checks('rail-length').map((i) => [i.kind, i.id])).toEqual([['rails', r]]);
    expect(page.checks('rail-overlap')).toEqual([]);
  });
  it('neue Prüfcodes haben Texte', () => {
    for (const code of ['rail-tap', 'rail-missing', 'rail-potential', 'rail-overlap', 'rail-length'] as const)
      expect(S.issueText({ code, kind: 'rails', id: 'x', values: [] })).toMatch(/Schiene|Abgriff/);
  });
  it('netPotentials: Leitungen bis zum nächsten Gerät, nur eindeutige Netze', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const n = p.rail(page, 'N', 3000), l1 = p.rail(page, 'L1', 3750);
    const fuse = page.place('sicherung', 90, 60), lamp = page.place('sicherung', 90, 120);
    const t = page.tap(n, 9000);
    const mid = S.createJunction(page.doc, A, [9000, 4500]).id;
    page.join(t, mid);
    S.connect(page.doc, A, S.readSymbols(p.index), { type: 'pin', placement: fuse, pin: '1' }, { type: 'junction', id: mid });
    page.wire(fuse, '2', lamp, '1');
    const short1 = page.tap(l1, 20000), short2 = page.tap(n, 20000);
    page.join(short1, short2);
    const model = page.model();
    const map = S.netPotentials(model);
    const tapped = [...model.connections.values()].filter((c) => [c.a, c.b].some((e) => 'junction' in e && (e.junction === t || e.junction === mid)));
    expect(tapped).toHaveLength(2);
    for (const c of tapped) expect(map.get(c.id)).toBe(p.potential('N'));
    const behind = [...model.connections.values()].find((c) => [c.a, c.b].some((e) => 'placement' in e && e.placement === lamp))!;
    expect(map.has(behind.id)).toBe(false);
    expect([...map.values()].filter((v) => v === p.potential('L1'))).toEqual([]);
  });
});

describe('Abbruchstelle zu einer Schiene', () => {
  /** Klemme an einer Abbruchstelle; deren Gegenstelle im anderen Schrank greift an der Schiene ab. */
  const scene = (tapStyle: 'dot' | 'loop') => {
    const p = plant(), a = p.page(p.s1, '1'), c = p.page(p.s2, '4');
    S.createPotential(p.index, A, 'L1', { tap: tapStyle });
    const term = a.place('klemme', 90, 100), out = a.place('abbruch', 90, 160);
    a.wire(term, '2', out, '1');
    const r = p.rail(c, 'L1', 3000);
    const far = c.place('abbruch', 90, 100);
    c.tap(r, 9000, far);
    a.link(out, S.linkValue(c.id, far));
    const external = () => S.terminalPlan(p.project(), a.stripOf(term))[0]!.external.targets;
    return { p, a, c, term, out, far, r, external };
  };
  /** Zwei Nachbarn links und rechts des Abgriffs der Abbruchstelle. */
  const neighbours = ({ c, r }: ReturnType<typeof scene>) => {
    const left = c.place('sicherung', 50, 100), right = c.place('sicherung', 130, 100);
    c.tap(r, 5000, left);
    c.tap(r, 13000, right);
    return [`+S2${c.tag(left)}:1`, `+S2${c.tag(right)}:1`];
  };
  it('Klemmenplan nennt bei «Punkt» den Potenzialnamen', () => {
    expect(scene('dot').external()).toEqual(['L1']);
  });
  it('Klemmenplan nennt bei «durchgeschlauft» die Nachbarn', () => {
    const s = scene('loop');
    const names = neighbours(s);
    expect(s.external()).toEqual(names.sort());
  });
  it('Verweis an der Abbruchstelle nennt die Ziele an der Schiene', () => {
    const dot = scene('dot');
    expect(dot.p.texts(dot.out)).toEqual(['→ +S2/4.2 L1']);
    const loop = scene('loop');
    const names = neighbours(loop).map((n) => n.slice(3));
    expect(loop.p.texts(loop.out)).toEqual([`→ +S2/4.2 ${names.join(' ')}`]);
  });
  it('Aderenden nennen die Ziele an der Schiene statt des Verweises', () => {
    const ends = (s: ReturnType<typeof scene>) => {
      const connection = [...s.a.model().connections.keys()][0]!;
      const core = S.newId();
      S.setPlain(s.a.doc, A, { kind: 'connections', id: connection, field: 'coreId' }, core);
      return s.p.project().coreEnds(core).map((e) => [e.locationId === s.p.s2.id, e.name]).sort();
    };
    const dot = scene('dot');
    expect(ends(dot)).toEqual([[false, expect.stringMatching(/:1$/)], [true, 'L1']]);
    const loop = scene('loop');
    const names = neighbours(loop).map((n) => n.slice(3));
    expect(ends(loop)).toEqual([[false, expect.stringMatching(/:1$/)], ...names.sort().map((n) => [true, n])]);
  });
  for (const format of ['.', '/'] as const) it(`Fortsetzung hinter der Abbruchstelle nennt den fremden Schrank (Format «${format}»)`, () => {
    const s = scene('loop');
    S.setSetting(s.p.index, A, 'refFormat', format);
    s.p.rail(s.p.page(s.p.s2, '5'), 'L1', 3000);
    const next = `→ +S2${format === '/' ? ' ' : '/'}5${format}1`;
    expect(s.external()).toEqual([next]);
    expect(s.p.texts(s.out)).toEqual([`→ +S2${format === '/' ? ' ' : '/'}4${format}2 ${next}`]);
    // Die Kabelliste setzt den Schrank selbst davor.
    const cable = S.createCable(s.p.index, A, { type: 'NYM', cores: 1, crossSection: '1.5' }).id;
    const [core] = S.cableCores(S.readIndex(s.p.index), cable);
    S.setPlain(s.a.doc, A, { kind: 'connections', id: [...s.a.model().connections.keys()][0]!, field: 'coreId' }, core!.id);
    const context = { projectName: '', indexDoc: s.p.index, project: s.p.project(), symbols: S.readSymbols(s.p.index), pages: new Map() };
    expect(S.cableList(context, s.p.s1.id).rows[0]!.cells[6]).toBe(`+S2 → 5${format}1`);
  });
  it('Fortsetzung am eigenen Abgriff bleibt kurz', () => {
    const p = plant(), page = p.page(p.s1, '1');
    S.createPotential(p.index, A, 'L1', { tap: 'loop' });
    const term = page.place('klemme', 90, 100);
    page.tap(p.rail(page, 'L1', 3000), 9000, term, '2');
    p.rail(p.page(p.s1, '2'), 'L1', 3000);
    expect(S.terminalPlan(p.project(), page.stripOf(term))[0]!.external.targets).toEqual(['→ 2.1']);
  });
  it('Kabelliste trennt Schrank und Potenzialname', () => {
    const s = scene('dot');
    const cable = S.createCable(s.p.index, A, { type: 'NYM', cores: 1, crossSection: '1.5' }).id;
    const [core] = S.cableCores(S.readIndex(s.p.index), cable);
    S.setPlain(s.a.doc, A, { kind: 'connections', id: [...s.a.model().connections.keys()][0]!, field: 'coreId' }, core!.id);
    const context = { projectName: '', indexDoc: s.p.index, project: s.p.project(), symbols: S.readSymbols(s.p.index), pages: new Map() };
    expect(S.cableList(context, s.p.s1.id).rows[0]!.cells[6]).toBe('+S2 L1');
  });
});

describe('Abgreifen, Kopieren und Löschen', () => {
  const setup = () => {
    const p = plant(), page = p.page(p.s1, '1');
    const symbols = () => S.readSymbols(p.index);
    const r = p.rail(page, 'L1', 3000, 2500, 40000);
    const fuse = page.place('sicherung', 90, 60);
    const pin: S.WireTarget = { type: 'pin', placement: fuse, pin: '1' };
    const at = (x: number, rail = r): S.WireTarget => ({ type: 'rail', rail, x });
    const connect = (a: S.WireTarget, b: S.WireTarget) => S.connect(page.doc, A, symbols(), a, b);
    return { p, page, symbols, r, fuse, pin, at, connect };
  };
  const taps = (model: S.PageModel) => [...model.junctions.values()].filter((j) => j.railId);

  it('Schiene zu Anschluss legt einen Abgriff bei gerastetem x an', () => {
    const s = setup();
    const done = s.connect(s.at(9100), s.pin)!;
    const [tap] = taps(s.page.model());
    expect(tap).toEqual({ id: expect.any(String), pos: [9000, 3000], railId: s.r });
    expect([...s.page.model().connections.values()].map((c) => [c.a, c.b])).toEqual([[{ junction: tap!.id }, { placement: s.fuse, pin: '1' }]]);
    S.undoCommand(A, done.applied);
    expect([s.page.model().junctions.size, s.page.model().connections.size]).toEqual([0, 0]);
  });
  it('zweiter Abgriff an derselben Stelle verwendet den vorhandenen', () => {
    const s = setup();
    s.connect(s.pin, s.at(9000));
    expect(s.connect({ type: 'pin', placement: s.fuse, pin: '2' }, s.at(8900))).not.toBeNull();
    expect(taps(s.page.model())).toHaveLength(1);
    expect(s.page.model().connections.size).toBe(2);
    // Dieselbe Leitung entsteht nicht doppelt.
    expect(s.connect(s.at(9000), s.pin)).toBeNull();
    expect(s.page.model().connections.size).toBe(2);
  });
  it('ohne Länge oder ausserhalb der Schiene entsteht nichts', () => {
    const s = setup();
    expect(s.connect(s.at(9000), s.at(9100))).toBeNull();
    expect(s.connect(s.pin, s.at(41000))).toBeNull();
    expect(s.connect(s.pin, s.at(9000, S.newId()))).toBeNull();
    S.removeRails(s.page.doc, A, [s.r]);
    expect(s.connect(s.pin, s.at(9000))).toBeNull();
    expect([s.page.model().junctions.size, s.page.model().connections.size]).toEqual([0, 0]);
  });
  it('verbindet zwei Schienen miteinander', () => {
    const s = setup();
    const other = s.p.rail(s.page, 'L1', 6000);
    expect(s.connect(s.at(9000), s.at(9000, other))).not.toBeNull();
    expect(taps(s.page.model()).map((j) => j.pos).sort()).toEqual([[9000, 3000], [9000, 6000]]);
  });

  /** Ausschnitt aus Sicherung und Abgriff an L1, auf einer zweiten Seite eingefügt. */
  const paste = (prepare: (target: ReturnType<ReturnType<typeof plant>['page']>, p: ReturnType<typeof plant>) => void, at: [number, number] = [20000, 9000]) => {
    const s = setup();
    s.connect(s.pin, s.at(9000));
    const [tap] = taps(s.page.model());
    S.saveMacro(s.p.index, 'Abgang', S.extractFragment(s.page.model(), s.symbols(), [s.fuse, tap!.id]));
    const macro = S.readMacros(s.p.index)[0]!;
    const next = s.p.page(s.p.s1, '2');
    prepare(next, s.p);
    const done = S.insertFragment(next.target, A, macro.fragment, at);
    const model = next.model();
    return { ...s, macro, next, model, done, junction: [...model.junctions.values()][0]! };
  };
  it('Makro mit Abgriff L1 hängt sich auf der Zielseite an deren L1', () => {
    let target = '';
    const s = paste((next, p) => { p.rail(next, 'N', 4500); target = p.rail(next, 'L1', 15000); });
    expect(s.macro.fragment.junctions).toEqual([{ ref: expect.any(String), pos: expect.any(Array), rail: s.p.potential('L1') }]);
    expect(s.model.rails.size).toBe(2);
    const x = 20000 + s.macro.fragment.junctions[0]!.pos[0];
    expect(s.junction).toEqual({ id: expect.any(String), pos: [x, 15000], railId: target });
    expect(s.done.ids).toContain(s.junction.id);
    expect(s.model.connections.size).toBe(1);
  });
  it('mehrere Schienen desselben Potenzials: die nächstgelegene gewinnt', () => {
    let near = '';
    const s = paste((next, p) => { p.rail(next, 'L1', 24000); near = p.rail(next, 'L1', 7500); });
    expect(s.junction.railId).toBe(near);
  });
  it('ohne passende Schiene oder mit fremdem Potenzial wird der Abgriff ein freier Punkt', () => {
    for (const prepare of [
      () => {},
      (next: { doc: Y.Doc }, p: ReturnType<typeof plant>) => { p.rail(next, 'N', 3000); },
      // Die Schiene liegt nicht an dieser Stelle.
      (next: { doc: Y.Doc }, p: ReturnType<typeof plant>) => { p.rail(next, 'L1', 3000, 2500, 15000); },
      (next: { doc: Y.Doc }, p: ReturnType<typeof plant>) => { S.removeRails(next.doc, A, [p.rail(next, 'L1', 3000)]); },
    ]) {
      const s = paste(prepare);
      const rel = s.macro.fragment.junctions[0]!.pos;
      expect(s.junction).toEqual({ id: expect.any(String), pos: [20000 + rel[0], 9000 + rel[1]] });
      expect(s.model.connections.size).toBe(1);
    }
  });
  it('Einfügen auf einen vorhandenen Abgriff verwendet ihn', () => {
    const s = paste((next, p) => { p.rail(next, 'L1', 15000); });
    const rel = s.macro.fragment.junctions[0]!.pos, existing = s.junction.id;
    expect(s.junction.pos).toEqual([20000 + rel[0], 15000]);
    const again = S.insertFragment(s.next.target, A, s.macro.fragment, [20000, 9000]);
    const model = s.next.model();
    expect([...model.junctions.keys()]).toEqual([existing]);
    expect(again.ids).not.toContain(existing);
    expect(model.connections.size).toBe(2);
    for (const c of model.connections.values()) expect([c.a, c.b]).toContainEqual({ junction: existing });
    S.undoCommand(A, again.applied);
    expect([s.next.model().junctions.has(existing), s.next.model().connections.size]).toEqual([true, 1]);
  });
  it('zwei kopierte Abgriffe an derselben Stelle werden einer, ohne Leitung auf sich selbst', () => {
    const s = setup();
    const other = s.p.rail(s.page, 'L1', 6000);
    s.connect(s.at(9000), s.at(9000, other));
    s.connect(s.at(9000), s.pin);
    const fragment = S.extractFragment(s.page.model(), s.symbols(), [s.fuse, ...taps(s.page.model()).map((j) => j.id)]);
    expect([fragment.junctions.length, fragment.connections.length]).toEqual([2, 2]);
    const next = s.p.page(s.p.s1, '2');
    s.p.rail(next, 'L1', 4500);
    const done = S.insertFragment(next.target, A, fragment, [20000, 3000]);
    const model = next.model();
    expect(model.junctions.size).toBe(1);
    const [tap] = [...model.junctions.keys()];
    expect(done.ids.filter((id) => id === tap)).toHaveLength(1);
    expect([...model.connections.values()].map((c) => [c.a, c.b].filter((e) => 'junction' in e).length)).toEqual([1]);
  });
  it('Verbindungspunkte ohne lebende Schiene merken sich kein Potenzial', () => {
    const s = setup();
    s.connect(s.pin, s.at(9000));
    S.removeRails(s.page.doc, A, [s.r]);
    const fragment = S.extractFragment(s.page.model(), s.symbols(), [s.fuse, taps(s.page.model())[0]!.id, s.r]);
    expect(fragment.junctions.map((j) => Object.keys(j).sort())).toEqual([['pos', 'ref']]);
  });

  it('removeElements löscht die Schiene und lässt die Leitungen stehen; Rückgängig stellt sie her', () => {
    const s = setup();
    s.connect(s.pin, s.at(9000));
    const before = s.page.model();
    const applied = S.removeElements(s.page.doc, A, [s.r]);
    const model = s.page.model();
    expect(model.rails.size).toBe(0);
    expect([model.connections, model.junctions]).toEqual([before.connections, before.junctions]);
    S.undoCommand(A, applied);
    expect(s.page.model()).toEqual(before);
  });
  it('Verschieben einer Auswahl bewegt die Schiene nur senkrecht', () => {
    const s = setup();
    s.connect(s.pin, s.at(9000));
    const before = s.page.model();
    const tap = taps(before)[0]!.id;
    const applied = S.moveElements(s.page.doc, A, [s.r, s.fuse], [1000, 750]);
    const model = s.page.model();
    expect(model.rails.get(s.r)).toMatchObject({ y: 3750, x1: 2500, x2: 40000 });
    expect(model.placements.get(s.fuse)!.pos).toEqual([10000, 6750]);
    expect(model.junctions.get(tap)!.pos).toEqual([9000, 3750]);
    S.undoCommand(A, applied);
    expect(s.page.model()).toEqual(before);
    expect(() => S.moveElements(s.page.doc, A, [s.r, s.fuse], [0, 100])).toThrow();
    expect(s.page.model()).toEqual(before);
  });
  it('eine Schiene ohne Länge blockiert das Verschieben nicht', () => {
    const s = setup();
    const other = new Y.Doc();
    sync(s.page.doc, other);
    S.resizeRail(s.page.doc, A, s.r, 30000, 40000);
    S.resizeRail(other, B, s.r, 2500, 10000);
    sync(s.page.doc, other);
    S.moveElements(s.page.doc, A, [s.r, s.fuse], [0, 750]);
    expect(s.page.model().rails.get(s.r)).toMatchObject({ y: 3750, x1: 30000, x2: 10000 });
    expect(s.page.model().placements.get(s.fuse)!.pos).toEqual([9000, 6750]);
    S.moveRails(s.page.doc, A, [s.r], 750);
    expect(s.page.model().rails.get(s.r)!.y).toBe(4500);
  });
  it('senkrechtes Verschieben eines Abgriffs überschreibt kein gleichzeitiges waagrechtes', () => {
    const s = setup();
    s.connect(s.pin, s.at(9000));
    const tap = taps(s.page.model())[0]!.id;
    const other = new Y.Doc();
    sync(s.page.doc, other);
    S.moveElements(s.page.doc, A, [tap], [1000, 0]);
    S.moveElements(other, B, [s.r, tap], [0, 750]);
    sync(s.page.doc, other);
    for (const doc of [s.page.doc, other]) expect(S.readPage(doc).junctions.get(tap)!.pos).toEqual([10000, 3750]);
  });
});

describe('Darstellung', () => {
  const TITLE = { project: '', plant: '', location: '', pageNumber: '1', pageName: '' };
  const shapes = (p: ReturnType<typeof plant>, page: { id: string; model: () => S.PageModel }, rows = 0) => {
    const project = p.project();
    return S.pageShapes({
      model: page.model(), symbols: S.readSymbols(p.index), devices: project.devices, format: 'A3L', paths: 10, rows, title: TITLE,
      potentials: S.readIndex(p.index).potentials, continuation: project.continuation, annotations: project.annotations,
    });
  };
  type Line = Extract<S.Shape, { t: 'line' }>;
  const lines = (list: S.Shape[]) => list.filter((s): s is Line => s.t === 'line');
  const through = (list: S.Shape[], pt: S.Pt) => lines(list).filter((s) => s.pts.some((q) => q[0] === pt[0] && q[1] === pt[1]));
  const dots = (list: S.Shape[], at: S.Pt) => list.filter((s) => s.t === 'circle' && s.fill && s.c[0] === at[0] && s.c[1] === at[1]);

  it('Zeilen A bis F im Heftrand links vom Rahmen', () => {
    const letters = S.sheetShapes('A3L', 10, TITLE, 6).filter((s) => s.t === 'text' && /^[A-J]$/.test(s.text)) as Extract<S.Shape, { t: 'text' }>[];
    expect(letters.map((s) => s.text)).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    for (const l of letters) expect(l.at[0]).toBeLessThan(2000);
    expect(letters.map((l) => l.at[0])).toEqual(Array(6).fill(1750));
    const ys = letters.map((l) => l.at[1]);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    expect(Math.min(...ys)).toBeGreaterThan(1500);
    expect(Math.max(...ys)).toBeLessThan(29700 - 3000);
    expect(S.sheetShapes('A3L', 10, TITLE, 0)).toEqual(S.sheetShapes('A3L', 10, TITLE));
    expect(S.sheetShapes('A4P', 10, TITLE, 10).filter((s) => s.t === 'text' && /^[A-J]$/.test(s.text))).toHaveLength(10);
  });
  it('Zeilenzahl: Vorgaben, Projekt und Schrank', () => {
    const p = plant();
    const count = (f: S.PageFormat) => S.rowCount(p.index, S.readIndex(p.index).locations.get(p.s1.id), f);
    expect(S.PAGE_FORMATS.map(count)).toEqual([6, 6, 6]);
    S.setSetting(p.index, A, 'rowsA3L', 0);
    S.setSetting(p.index, A, 'rowsA4L', 8);
    expect(S.PAGE_FORMATS.map(count)).toEqual([0, 6, 8]);
    S.setPlain(p.index, A, { kind: 'locations', id: p.s1.id, field: 'rowsA3L' }, 5);
    expect(S.PAGE_FORMATS.map(count)).toEqual([5, 6, 8]);
    expect(S.rowCount(p.index, S.readIndex(p.index).locations.get(p.s2.id), 'A3L')).toBe(0);
    S.setSetting(p.index, A, 'rowsA4P', 11);
    expect(count('A4P')).toBe(6);
  });
  it('Seite zeigt die Zeilen nur mit rows', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const letters = (rows: number) => shapes(p, page, rows).filter((s) => s.t === 'text' && s.at[0] === 1750).length;
    expect([letters(0), letters(6)]).toEqual([0, 6]);
  });
  it('N-Abgriff bis zum ersten Gerät gestrichelt, dahinter durchgezogen', () => {
    const p = plant(), page = p.page(p.s1, '1');
    S.createPotential(p.index, A, 'N', { style: 'dash' });
    const r = p.rail(page, 'N', 3000);
    const contact = page.place('schliesser', 90, 60);
    page.tap(r, 9000, contact, '13');
    const free = S.createJunction(page.doc, A, [9000, 9000]).id;
    S.connect(page.doc, A, S.readSymbols(p.index), { type: 'pin', placement: contact, pin: '14' }, { type: 'junction', id: free });
    const list = shapes(p, page);
    const rail = lines(list).find((s) => s.pts[0]![1] === 3000 && s.pts[1]![1] === 3000 && s.pts[0]![0] !== s.pts[1]![0])!;
    expect(rail.dash).toBe(true);
    expect(through(list, [9000, 3000]).filter((s) => s !== rail).map((s) => s.dash)).toEqual([true]);
    expect(through(list, [9000, 9000]).map((s) => s.dash ?? false)).toEqual([false]);
    // PE strichpunktiert.
    S.createPotential(p.index, A, 'PE', { style: 'dashdot' });
    p.rail(page, 'PE', 3750);
    expect(lines(shapes(p, page)).filter((s) => s.dash === 'dashdot')).toHaveLength(1);
    expect(S.dashPattern('dashdot')).toEqual([400, 100, 50, 100]);
  });
  it('Abgriff «Punkt» mit Punkt, «durchgeschlauft» schräg ohne Punkt', () => {
    const p = plant(), page = p.page(p.s1, '1');
    S.createPotential(p.index, A, 'LoxLink +', { tap: 'loop' });
    const l1 = p.rail(page, 'L1', 3000), lox = p.rail(page, 'LoxLink +', 3750);
    const a = page.place('sicherung', 90, 60), b = page.place('sicherung', 130, 60);
    page.tap(l1, 9000, a);
    page.tap(lox, 13000, b);
    const list = shapes(p, page);
    expect([dots(list, [9000, 3000]).length, dots(list, [13000, 3750]).length]).toEqual([1, 0]);
    // Die letzten 2,5 mm laufen schräg nach rechts.
    const wire = through(list, [13000, 5500])[0]!;
    expect(wire.pts.slice(-2)).toEqual([[13000, 4000], [13250, 3750]]);
    expect(S.tapPath([[0, 0], [0, 1000]])).toEqual([[0, 0], [0, 750], [250, 1000]]);
    expect(S.tapPath([[0, 1000], [0, 0]])).toEqual([[0, 1000], [0, 250], [250, 0]]);
    expect(S.tapPath([[0, 0], [0, 250]])).toEqual([[0, 0], [250, 250]]);
  });
  it('widersprüchliches Netz bleibt durchgezogen', () => {
    const p = plant(), page = p.page(p.s1, '1');
    S.createPotential(p.index, A, 'N', { style: 'dash' });
    const l1 = p.rail(page, 'L1', 3000), n = p.rail(page, 'N', 3750);
    page.join(page.tap(l1, 5000), page.tap(n, 5000));
    expect(through(shapes(p, page), [5000, 3000]).filter((s) => s.pts.length === 2 && s.pts[1]![0] === 5000).map((s) => s.dash ?? false)).toEqual([false]);
  });
  it('Fortsetzung: Pfeil und Verweis mit Sprungziel an der äussersten Schiene', () => {
    const p = plant();
    const [a, b, c] = ['10', '11', '12'].map((n) => p.page(p.s1, n));
    p.rail(a!, 'L1', 3000); const rb = p.rail(b!, 'L1', 3000); p.rail(c!, 'L1', 3000);
    const texts = shapes(p, b!).filter((s): s is Extract<S.Shape, { t: 'text' }> => s.t === 'text' && Boolean(s.to));
    expect(texts.map((t) => [t.text, t.to])).toEqual([['10.10', a!.id], ['12.1', c!.id]]);
    const rail = S.readPage(b!.doc).rails.get(rb)!;
    expect(texts[0]!.at[0]).toBeLessThan(rail.x1);
    expect(texts[1]!.at[0]).toBeGreaterThan(rail.x2);
    // Ohne Nachbar kein Pfeil.
    const alone = S.railShapes(rail, undefined, {});
    expect([alone.length, alone.filter((s) => s.t === 'line' && s.fill).length]).toEqual([2, 0]);
    expect(S.railShapes(rail, undefined, p.project().continuation(rb)).filter((s) => s.t === 'line' && s.fill)).toHaveLength(2);
  });
  it('Seitenvergleich zeigt die geänderte Schiene', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const r = p.rail(page, 'L1', 3000);
    const before = S.readProjectFile(S.writeProjectFile(p.docs(), 'P', new Date(Date.UTC(2026, 0, 1)))).docs;
    S.moveRails(page.doc, A, [r], 750);
    const result = S.compareStates(before, p.docs());
    expect(result.changes.find((c) => c.kind === 'rails')?.fields.map((f) => f.field)).toEqual(['y']);
    expect(result.pages).toHaveLength(1);
    const at = (list: S.Shape[], y: number) => lines(list).some((s) => s.pts.length === 2 && s.pts.every((q) => q[1] === y));
    expect([at(result.pages[0]!.removed, 3000), at(result.pages[0]!.added, 3750)]).toEqual([true, true]);
  });
});

describe('Schienen trennen', () => {
  const potentialOf = (page: { doc: Y.Doc }, rail: string) => S.readPage(page.doc).rails.get(rail)?.potentialId;
  const setup = () => {
    const p = plant();
    const a = p.page(p.s1, '1'), b = p.page(p.s1, '2');
    const pot = S.createPotential(p.index, A, '24V DC', { style: 'dash', tap: 'loop' }).id;
    const mk = (page: { doc: Y.Doc }, name = '24V DC', y = 3000) => S.createRail(page.doc, A, { potentialId: name === '24V DC' ? pot : p.potential(name), y, x1: S.drawingArea('A3L').x, x2: S.drawingArea('A3L').right }).id;
    return { p, a, b, pot, mk };
  };
  const count = (p: ReturnType<typeof plant>) => S.readIndex(p.index).potentials.size;

  it('trennt eine Schiene: nur ihr Potenzial ändert sich, Darstellung vom bisherigen', () => {
    const { p, a, b, pot, mk } = setup();
    const ra = mk(a), rb = mk(b);
    const result = S.splitRailPotential({ indexDoc: p.index, pageDoc: a.doc }, A, ra, '24V DC 2');
    const created = S.readIndex(p.index).potentials.get(result.potentialId)!;
    expect(created.name.value).toBe('24V DC 2');
    expect([created.style, created.tap, created.colorId]).toEqual(['dash', 'loop', S.readIndex(p.index).potentials.get(pot)!.colorId]);
    expect(potentialOf(a, ra)).toBe(result.potentialId);
    expect(potentialOf(b, rb)).toBe(pot);
    expect(result.ids).toEqual([ra]);
    expect(p.codes('rail-potential')).toEqual([]);
  });

  it('ab hier: nimmt gleichnamige Schienen der Folgeseiten mit', () => {
    const { p, a, b, pot, mk } = setup();
    const c = p.page(p.s1, '3'), before = p.page(p.s1, '0'), other = p.page(p.s2, '1');
    const [ra, rb, rc, rbefore, rother] = [mk(a), mk(b), mk(c), mk(before), mk(other)];
    const result = S.splitRailPotential({ indexDoc: p.index, pageDoc: a.doc, later: [b.doc, c.doc] }, A, ra, 'N2');
    expect(result.ids).toHaveLength(3);
    expect([potentialOf(a, ra), potentialOf(b, rb), potentialOf(c, rc)]).toEqual([result.potentialId, result.potentialId, result.potentialId]);
    expect([potentialOf(before, rbefore), potentialOf(other, rother)]).toEqual([pot, pot]);
  });

  it('Schienen anderer Potenziale und gelöschte Schienen bleiben', () => {
    const { p, a, b, pot, mk } = setup();
    const ra = mk(a), rb = mk(b), zero = mk(b, '0V', 4000), gone = mk(b, '24V DC', 5000);
    S.removeRails(b.doc, A, [gone]);
    const result = S.splitRailPotential({ indexDoc: p.index, pageDoc: a.doc, later: [b.doc] }, A, ra, 'X');
    expect(result.ids).toEqual([ra, rb]);
    expect(potentialOf(b, zero)).toBe(p.potential('0V'));
    expect(S.readPage(b.doc).rails.get(gone)).toBeUndefined();
    const raw = S.readEntities(b.doc, 'rails', []).find((e) => e.id === gone)!;
    expect(raw.plain.deletedAt).not.toBeNull();
    expect(raw.plain.potentialId).toBe(pot);
    expect(S.readPage(b.doc).rails.get(rb)!.potentialId).toBe(result.potentialId);
  });

  it('ignoriert die eigene Seite in `later`', () => {
    const { p, a, mk } = setup();
    const ra = mk(a), other = mk(a, '24V DC', 5000);
    const result = S.splitRailPotential({ indexDoc: p.index, pageDoc: a.doc, later: [a.doc] }, A, ra, 'X');
    expect(result.ids).toEqual([ra]);
    expect(potentialOf(a, other)).toBe(S.readPage(a.doc).rails.get(other)!.potentialId);
    expect(potentialOf(a, other)).not.toBe(result.potentialId);
  });

  it('Abgriffe folgen der Schiene', () => {
    const { p, a, mk } = setup();
    const rail = mk(a);
    const tap = a.tap(rail, 5000);
    S.splitRailPotential({ indexDoc: p.index, pageDoc: a.doc }, A, rail, 'Neu');
    expect(S.readPage(a.doc).junctions.get(tap)!.railId).toBe(rail);
    expect(p.project().issues.filter((i) => i.code === 'rail-missing')).toEqual([]);
  });

  it('lehnt ab und schreibt nichts', () => {
    const { p, a, mk } = setup();
    const rail = mk(a);
    p.potential('0V');
    const before = count(p);
    for (const name of ['', '   ', 'x'.repeat(101), '0V']) {
      expect(() => S.splitRailPotential({ indexDoc: p.index, pageDoc: a.doc }, A, rail, name)).toThrow();
    }
    expect(count(p)).toBe(before);
    expect(S.readIndex(p.index).potentials.get(S.readPage(a.doc).rails.get(rail)!.potentialId)!.name.value).toBe('24V DC');
  });

  it('Name wird getrimmt', () => {
    const { p, a, mk } = setup();
    const result = S.splitRailPotential({ indexDoc: p.index, pageDoc: a.doc }, A, mk(a), '  24V DC 2  ');
    expect(S.readIndex(p.index).potentials.get(result.potentialId)!.name.value).toBe('24V DC 2');
  });

  it('Sperre auf einer Folgeseite: kein Teilergebnis', () => {
    const { p, a, b, pot, mk } = setup();
    const c = p.page(p.s1, '3');
    const [ra, rb, rc] = [mk(a), mk(b), mk(c)];
    const before = count(p);
    const ctx = { ...A, guard: (doc: Y.Doc) => { if (doc === c.doc) throw new Error('gesperrt'); } };
    expect(() => S.splitRailPotential({ indexDoc: p.index, pageDoc: a.doc, later: [b.doc, c.doc] }, ctx, ra, 'Neu')).toThrow('gesperrt');
    expect(count(p)).toBe(before);
    expect([potentialOf(a, ra), potentialOf(b, rb), potentialOf(c, rc)]).toEqual([pot, pot, pot]);
  });

  it('unbekannte oder gelöschte Schiene wirft', () => {
    const { p, a, mk } = setup();
    const rail = mk(a);
    expect(() => S.splitRailPotential({ indexDoc: p.index, pageDoc: a.doc }, A, 'unbekannt', 'Neu')).toThrow();
    S.removeRails(a.doc, A, [rail]);
    expect(() => S.splitRailPotential({ indexDoc: p.index, pageDoc: a.doc }, A, rail, 'Neu')).toThrow();
  });

  it('Rückgängig stellt alle Dokumente wieder her', () => {
    const { p, a, b, pot, mk } = setup();
    const [ra, rb] = [mk(a), mk(b)];
    const result = S.splitRailPotential({ indexDoc: p.index, pageDoc: a.doc, later: [b.doc] }, A, ra, 'Neu');
    const tap = a.tap(ra, 6000);
    S.undoCommand(A, result.applied);
    expect([potentialOf(a, ra), potentialOf(b, rb)]).toEqual([pot, pot]);
    expect(S.readPage(a.doc).junctions.get(tap)!.railId).toBe(ra);
  });
});
