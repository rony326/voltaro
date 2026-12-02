import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import * as Y from 'yjs';
import * as S from '../src';

let clock = 1000;
const ctx = (userId: string): S.CommandContext => ({ userId, now: () => ++clock });
const A = ctx('anna'), B = ctx('beat');
const sync = (a: Y.Doc, b: Y.Doc) => { Y.applyUpdate(b, Y.encodeStateAsUpdate(a)); Y.applyUpdate(a, Y.encodeStateAsUpdate(b)); };
const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`)!;

function sheet() {
  const target = { indexDoc: new Y.Doc(), locationDoc: new Y.Doc(), pageDoc: new Y.Doc(), locationId: S.newId() };
  const place = (id: string, x: number, y: number, who = A) => S.insertFragment(target, who, S.symbolFragment(lib(id)), [x, y]).ids[0]!;
  const model = () => S.readPage(target.pageDoc);
  const symbols = () => S.readSymbols(target.indexDoc);
  const devices = () => S.readDevices(target.locationDoc);
  const tagOf = (id: string) => devices().get(model().placements.get(id)!.deviceId!)!.tag.value;
  const pin = (placement: string, p: string): S.WireTarget => ({ type: 'pin', placement, pin: p });
  const wire = (a: S.WireTarget, b: S.WireTarget, doc = target.pageDoc) => S.connect(doc, A, symbols(), a, b);
  return { target, place, model, symbols, devices, tagOf, pin, wire };
}

describe('Grundbibliothek', () => {
  it('besteht aus gültigen Symbolen mit Anschlüssen im Raster', () => {
    expect(new Set(S.LIBRARY.map((s) => s.id)).size).toBe(S.LIBRARY.length);
    for (const s of S.LIBRARY) {
      expect(S.symbolSchema.safeParse(s).error, s.id).toBeUndefined();
      expect(new Set(s.pins.map((p) => p.id)).size, s.id).toBe(s.pins.length);
      for (const p of s.pins) expect([Math.abs(p.x % S.GRID), Math.abs(p.y % S.GRID)], `${s.id} ${p.id}`).toEqual([0, 0]);
      expect(s.review).toBe('unverified');
    }
  });
});

describe('Geometrie', () => {
  it('dreht im Uhrzeigersinn und spiegelt zuvor', () => {
    expect(S.transform([0, -750], 90, false)).toEqual([750, 0]);
    expect(S.transform([250, 0], 0, true)).toEqual([-250, 0]);
    expect(S.transformDir('up', 90, false)).toBe('right');
    expect(S.transformDir('left', 0, true)).toBe('right');
  });
  it('führt immer rechtwinklig', () => {
    const dirs = [null, 'up', 'down', 'left', 'right'] as const;
    for (const a of dirs) for (const b of dirs) {
      const path = S.route([0, 0], a, [1250, 2000], b, [[500, 750]]);
      expect(path[0]).toEqual([0, 0]);
      expect(path.at(-1)).toEqual([1250, 2000]);
      expect(path).toContainEqual(expect.anything());
      for (let i = 1; i < path.length; i++) expect(path[i]![0] === path[i - 1]![0] || path[i]![1] === path[i - 1]![1]).toBe(true);
    }
    expect(S.route([0, 0], 'down', [0, 1000], 'up')).toEqual([[0, 0], [0, 1000]]);
  });
});

describe('Platzieren und Verdrahten', () => {
  it('schlägt Kennzeichen je Buchstabe vor, ohne Betriebsmittel bei Erdung, Buchstabe je Projekt änderbar', () => {
    const s = sheet();
    const a = s.place('ls-1p', 5000, 5250), b = s.place('sicherung', 7000, 5250), pe = s.place('pe', 9000, 5000);
    expect([s.tagOf(a), s.tagOf(b)]).toEqual(['-F1', '-F2']);
    expect(s.model().placements.get(pe)!.deviceId).toBeNull();
    expect(s.devices().values().next().value!.tag.mode).toBe('auto');
    S.setSetting(s.target.indexDoc, A, 'letter:basis:ls-1p', 'FC');
    expect(s.tagOf(s.place('ls-1p', 11000, 5250))).toBe('-FC1');
  });
  it('bildet eine Netzliste und behält Verbindungen beim Verschieben', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5250), k = s.place('schliesser', 5000, 9750);
    s.wire(s.pin(f, '2'), s.pin(k, '13'));
    expect(S.computeNets(s.model(), s.symbols())).toEqual([{ pins: [{ placement: f, pin: '2' }, { placement: k, pin: '13' }], connections: [expect.any(String)] }]);
    S.moveElements(s.target.pageDoc, A, [k], [2500, 0]);
    const path = S.connectionRoute(s.model(), s.symbols(), [...s.model().connections.values()][0]!)!;
    expect([path[0], path.at(-1)]).toEqual([[5000, 5750], [7500, 9250]]);
  });
  it('verhindert doppelte und sich selbst schliessende Verbindungen', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5250), k = s.place('schliesser', 5000, 9750);
    expect(s.wire(s.pin(f, '2'), s.pin(f, '2'))).toBeNull();
    expect(s.wire(s.pin(f, '2'), s.pin(k, '13'))).not.toBeNull();
    expect(s.wire(s.pin(k, '13'), s.pin(f, '2'))).toBeNull();
    S.removeElements(s.target.pageDoc, A, [k]);
    expect(s.wire(s.pin(f, '1'), s.pin(k, '13'))).toBeNull();
  });
  it('setzt beim T-Abzweig einen Verbindungspunkt, übernimmt Aderdaten und lässt sich rückgängig machen', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5250), k = s.place('schliesser', 5000, 14750), lamp = s.place('meldeleuchte', 10000, 15000);
    s.wire(s.pin(f, '2'), s.pin(k, '13'));
    const first = [...s.model().connections.values()][0]!;
    S.setPlain(s.target.pageDoc, A, { kind: 'connections', id: first.id, field: 'color' }, 'BK');
    S.setValue(s.target.pageDoc, A, { kind: 'connections', id: first.id, field: 'number' }, '7');
    const h = new S.CommandHistory(A);
    h.push(s.wire({ type: 'wire', connection: first.id, point: [5020, 10010] }, s.pin(lamp, 'X1'))!.applied);
    const m = s.model();
    expect(m.connections.size).toBe(3);
    expect([...m.junctions.values()][0]!.pos).toEqual([5000, 10000]);
    expect([...m.connections.values()].filter((c) => c.color === 'BK' && c.number.value === '7' && c.number.mode === 'manual')).toHaveLength(2);
    expect(S.computeNets(m, s.symbols())[0]!.pins).toHaveLength(3);
    expect(S.pageShapes({ model: m, symbols: s.symbols(), devices: s.devices(), format: 'A3L', paths: 10, title: { project: '', plant: '', location: '', pageNumber: '1', pageName: '' } }).filter((x) => x.t === 'circle' && x.fill)).toHaveLength(1);
    h.undo();
    expect([...s.model().connections.keys()]).toEqual([first.id]);
    expect(s.model().junctions.size).toBe(0);
  });
  it('meldet gleichzeitiges Teilen derselben Leitung, einzelnes und nacheinander nicht', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5250), k = s.place('schliesser', 5000, 19750), x = s.place('klemme', 10000, 10000), y = s.place('klemme', 10000, 15000);
    s.wire(s.pin(f, '2'), s.pin(k, '13'));
    const id = [...s.model().connections.keys()][0]!;
    const other = new Y.Doc();
    sync(s.target.pageDoc, other);
    const check = () => S.checkPage(s.model(), s.symbols(), s.devices(), new Map()).filter((i) => i.code === 'split');
    s.wire({ type: 'wire', connection: id, point: [5000, 10000] }, s.pin(x, '1'));
    expect(check()).toEqual([]);
    s.wire({ type: 'wire', connection: id, point: [5000, 15000] }, s.pin(y, '1'), other);
    sync(s.target.pageDoc, other);
    expect(check()).toHaveLength(1);
    const s2 = sheet();
    const [a, b, c, d] = [s2.place('ls-1p', 5000, 5250), s2.place('schliesser', 5000, 19750), s2.place('klemme', 10000, 10000), s2.place('klemme', 10000, 15000)];
    s2.wire(s2.pin(a, '2'), s2.pin(b, '13'));
    s2.wire({ type: 'wire', connection: [...s2.model().connections.keys()][0]!, point: [5000, 10000] }, s2.pin(c, '1'));
    const lower = [...s2.model().connections.values()].find((w) => 'placement' in w.b && w.b.placement === b)!;
    s2.wire({ type: 'wire', connection: lower.id, point: [5000, 15000] }, s2.pin(d, '1'));
    expect(S.checkPage(s2.model(), s2.symbols(), s2.devices(), new Map()).filter((i) => i.code === 'split')).toEqual([]);
  });
  it('zeigt eine Verbindung ohne Ziel, wenn der Anschluss gleichzeitig gelöscht wurde', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5250), k = s.place('schliesser', 5000, 9750);
    const other = new Y.Doc();
    sync(s.target.pageDoc, other);
    S.removeElements(other, B, [k]);
    s.wire(s.pin(f, '2'), s.pin(k, '13'));
    sync(s.target.pageDoc, other);
    expect(S.checkPage(s.model(), s.symbols(), s.devices(), new Map()).map((i) => i.code)).toContain('dangling');
  });
  it('löscht angehängte Verbindungen und verwaiste Verbindungspunkte mit', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5250);
    s.wire(s.pin(f, '2'), { type: 'free', point: [5000, 10000] });
    expect(S.checkPage(s.model(), s.symbols(), s.devices(), new Map()).map((i) => i.code)).toEqual(['open-end']);
    S.removeElements(s.target.pageDoc, A, [f]);
    expect([s.model().connections.size, s.model().junctions.size]).toEqual([0, 0]);
  });
  it('dreht und spiegelt', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5250);
    S.orientElements(s.target.pageDoc, A, [f], 'rotate');
    S.orientElements(s.target.pageDoc, A, [f], 'mirror');
    expect(s.model().placements.get(f)).toMatchObject({ rot: 270, mirror: true });
  });
  it('macht Platzieren über beide Dokumente rückgängig, fremde Änderungen bleiben', () => {
    const s = sheet();
    const h = new S.CommandHistory(A);
    const inserted = S.insertFragment(s.target, A, S.symbolFragment(lib('ls-1p')), [5000, 5000]);
    h.push(inserted.applied);
    h.push(S.moveElements(s.target.pageDoc, A, inserted.ids, [250, 250]));
    S.moveElements(s.target.pageDoc, B, inserted.ids, [1000, 0]);
    expect(h.undo()!.skipped).toBe(1);
    expect(s.model().placements.get(inserted.ids[0]!)!.pos).toEqual([6250, 5250]);
    h.undo();
    expect([s.model().placements.size, [...s.devices().values()].filter((d) => !d.deleted).length]).toEqual([0, 0]);
    h.redo();
    expect([s.model().placements.size, [...s.devices().values()].filter((d) => !d.deleted).length]).toEqual([1, 1]);
  });
});

describe('Ausschnitte und Makros', () => {
  it('kopiert Teile samt Verbindungen, Abzweig und gemeinsamem Betriebsmittel mit neuen Kennzeichen', () => {
    const s = sheet();
    const coil = s.place('schuetz-spule', 5000, 5000), contact = s.place('schliesser', 10000, 4750), lamp = s.place('meldeleuchte', 15000, 5000);
    S.setPlain(s.target.pageDoc, A, { kind: 'placements', id: contact, field: 'deviceId' }, s.model().placements.get(coil)!.deviceId);
    s.wire(s.pin(coil, 'A2'), s.pin(contact, '14'));
    s.wire({ type: 'wire', connection: [...s.model().connections.keys()][0]!, point: [7500, 7000] }, s.pin(lamp, 'X2'));
    S.saveMacro(s.target.indexDoc, 'Start', S.extractFragment(s.model(), s.symbols(), [coil, contact, lamp]));
    const fresh = sheet();
    const macro = S.readMacros(s.target.indexDoc)[0]!;
    const { ids } = S.insertFragment(fresh.target, A, macro.fragment, [20000, 10000]);
    expect([fresh.model().placements.size, fresh.model().connections.size, fresh.model().junctions.size]).toEqual([3, 3, 1]);
    expect(fresh.tagOf(ids[0]!)).toBe(fresh.tagOf(ids[1]!));
    expect(fresh.devices().size).toBe(2);
  });
  it('weist fremde Daten ab', () => {
    const s = sheet();
    expect(() => S.insertFragment(s.target, A, { symbols: [], placements: [{ ref: 'x', pos: [0.5, 0], rot: 45 }] } as never, [0, 0])).toThrow();
  });
});

describe('Pfadraster', () => {
  it('nimmt 10, dann den Projektwert, dann den Schrankwert', () => {
    const doc = new Y.Doc();
    const plant = S.createPlant(doc, A, { tag: '=A', name: '' }).id;
    const id = S.createLocation(doc, A, { plantId: plant, tag: '+S', name: '' }).id;
    const count = (f: S.PageFormat) => S.pathCount(doc, S.readIndex(doc).locations.get(id), f);
    expect([count('A3L'), count('A4P'), count('A4L')]).toEqual([10, 10, 10]);
    S.setSetting(doc, A, 'pathsA4P', 6);
    expect(count('A4P')).toBe(6);
    S.setPlain(doc, A, { kind: 'locations', id, field: 'pathsA4P' }, 8);
    expect([count('A4P'), count('A3L')]).toEqual([8, 10]);
    S.setPlain(doc, A, { kind: 'locations', id, field: 'pathsA4P' }, null);
    expect(count('A4P')).toBe(6);
    S.setSetting(doc, A, 'pathsA4P', 99);
    expect(count('A4P')).toBe(10);
    expect([S.pathAt(2000, 'A3L', 10), S.pathAt(40999, 'A3L', 10), S.pathAt(0, 'A3L', 10)]).toEqual([1, 10, 1]);
  });
});

describe('Projektdatei Version 2', () => {
  it('liest eine Datei aus Version 1', () => {
    const { docs, projectName } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v1.voltaro', import.meta.url))));
    expect(projectName).toBe('Altbestand');
    expect(S.buildTree(S.readIndex(docs.index)).plants[0]!.locations[0]!.pages).toHaveLength(1);
    expect([docs.locations.size, docs.pages.size]).toEqual([0, 0]);
  });
  it('übersteht den Rundlauf mit Seiten, Betriebsmitteln, Symbolen, Makros und Einstellungen', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5250);
    s.wire(s.pin(f, '2'), { type: 'free', point: [5000, 9000] });
    S.saveMacro(s.target.indexDoc, 'M', S.extractFragment(s.model(), s.symbols(), [f]));
    S.setSetting(s.target.indexDoc, A, 'pathsA3L', 8);
    const pageId = S.newId();
    const docs = { index: s.target.indexDoc, locations: new Map([[s.target.locationId, s.target.locationDoc]]), pages: new Map([[pageId, s.target.pageDoc]]) };
    const back = S.readProjectFile(S.writeProjectFile(docs, 'P', new Date())).docs;
    expect(S.readPage(back.pages.get(pageId)!)).toEqual(s.model());
    expect(S.readDevices(back.locations.get(s.target.locationId)!)).toEqual(s.devices());
    expect(S.readSymbols(back.index)).toEqual(s.symbols());
    expect(S.readMacros(back.index)).toHaveLength(1);
    expect(back.index.getMap('settings').get('pathsA3L')).toBe(8);
  });
});

describe('Aderbeschriftung', () => {
  const connection = { id: 'c', a: { junction: 'a' }, b: { junction: 'b' }, via: [], color: 'BK', crossSection: '2.5', splitFrom: null, number: { value: '1', mode: 'manual' as const, conflict: false, candidates: [] } };
  const label = (path: S.Pt[]) => S.connectionShapes(connection, path).find((s) => s.t === 'text')!;
  it('läuft an senkrechten Leitungen mit, damit benachbarte sich nicht überdecken', () => {
    expect(label([[1000, 0], [1000, 4000]])).toMatchObject({ vertical: true, at: [940, 2000], anchor: 'middle' });
    expect(label([[0, 1000], [4000, 1000]])).not.toHaveProperty('vertical');
  });
});

describe('Verbindungspunkte', () => {
  const dots = (s: ReturnType<typeof sheet>) => S.branchPoints(s.model(), s.symbols()).map((p) => p.join(',')).sort();
  it('markiert Verzweigungen ab einem Anschluss, nicht aber Ecken oder Kreuzungen fremder Netze', () => {
    const s = sheet();
    const top = s.place('sicherung', 5000, 5250), under = s.place('schliesser', 5000, 14750), side = s.place('schliesser', 10000, 14750);
    s.wire(s.pin(top, '2'), s.pin(under, '13'));
    expect(dots(s)).toEqual([]);
    s.wire(s.pin(top, '2'), s.pin(side, '13'));
    expect(dots(s)).toEqual(['5000,10000']);
    const left = s.place('klemme', 2500, 8000), right = s.place('klemme', 7500, 8000);
    s.wire({ type: 'pin', placement: left, pin: '2' }, { type: 'pin', placement: right, pin: '1' });
    expect(dots(s)).toEqual(['5000,10000']);
  });
  it('führt zwei gleich gerichtete Anschlüsse mit Abstand an den Symbolen vorbei', () => {
    expect(S.route([0, 1000], 'up', [4000, 1000], 'up')).toEqual([[0, 1000], [0, 500], [4000, 500], [4000, 1000]]);
    expect(S.route([0, 1000], 'down', [4000, 2000], 'down')).toEqual([[0, 1000], [0, 2500], [4000, 2500], [4000, 2000]]);
    expect(S.route([1000, 0], 'right', [1000, 4000], 'right')).toEqual([[1000, 0], [1500, 0], [1500, 4000], [1000, 4000]]);
  });
});

describe('Teilstücke ziehen', () => {
  /** Zwei Anschlüsse mit Versatz: Weg unten – quer – unten. */
  function wired() {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5250), k = s.place('schliesser', 10000, 14750);
    s.wire(s.pin(f, '2'), s.pin(k, '13'));
    const id = [...s.model().connections.keys()][0]!;
    const connection = () => s.model().connections.get(id)!;
    const path = () => S.connectionRoute(s.model(), s.symbols(), connection())!;
    const move = (segment: number, offset: number) => S.moveSegment(s.target.pageDoc, A, s.symbols(), id, segment, offset);
    return { ...s, f, k, id, connection, path, move };
  }
  const rectangular = (path: S.Pt[]) => path.slice(1).every((p, i) => (p[0] === path[i]![0]) !== (p[1] === path[i]![1]));

  it('verschiebt ein mittleres waagrechtes Teilstück nur in der Höhe, aufs Raster', () => {
    const s = wired();
    expect(s.path()).toEqual([[5000, 5750], [5000, 10000], [10000, 10000], [10000, 14250]]);
    s.move(1, 1100);
    expect(s.path()).toEqual([[5000, 5750], [5000, 11000], [10000, 11000], [10000, 14250]]);
    expect(s.connection().via).toEqual([[5000, 11000], [10000, 11000]]);
    expect(rectangular(s.path())).toBe(true);
    // Das senkrechte Teilstück wandert nur waagrecht; am Anschluss entsteht ein Eckpunkt.
    s.move(0, -1000);
    expect(s.path()).toEqual([[5000, 5750], [4000, 5750], [4000, 11000], [10000, 11000], [10000, 14250]]);
  });
  it('lässt beim ersten und letzten Teilstück die Enden stehen und ergänzt Ecken', () => {
    const s = wired();
    s.move(2, 500);
    expect(s.path()).toEqual([[5000, 5750], [5000, 10000], [10500, 10000], [10500, 14250], [10000, 14250]]);
    expect(rectangular(s.path())).toBe(true);
  });
  it('zieht eine gerade Leitung zu einem Bogen und wieder gerade', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5250), k = s.place('schliesser', 5000, 9750);
    s.wire(s.pin(f, '2'), s.pin(k, '13'));
    const id = [...s.model().connections.keys()][0]!;
    const path = () => S.connectionRoute(s.model(), s.symbols(), s.model().connections.get(id)!)!;
    S.moveSegment(s.target.pageDoc, A, s.symbols(), id, 0, 750);
    expect(path()).toEqual([[5000, 5750], [5750, 5750], [5750, 9250], [5000, 9250]]);
    S.moveSegment(s.target.pageDoc, A, s.symbols(), id, 1, -750);
    expect(path()).toEqual([[5000, 5750], [5000, 9250]]);
  });
  it('legt ein Teilstück zwischen gleich gerichteten Anschlüssen gerade, statt wieder aussen herum zu führen', () => {
    const s = sheet();
    const a = s.place('ls-1p', 5000, 5250), b = s.place('ls-1p', 10000, 5250);
    s.wire(s.pin(a, '2'), s.pin(b, '2'));
    const id = [...s.model().connections.keys()][0]!;
    const path = () => S.connectionRoute(s.model(), s.symbols(), s.model().connections.get(id)!)!;
    expect(path()).toHaveLength(4);
    S.moveSegment(s.target.pageDoc, A, s.symbols(), id, 1, 5750 - path()[1]![1]);
    expect(path()).toEqual([[5000, 5750], [10000, 5750]]);
  });
  it('verschiebt keine freien Verbindungspunkte', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5250);
    s.wire(s.pin(f, '2'), { type: 'free', point: [5000, 12000] });
    const id = [...s.model().connections.keys()][0]!;
    S.moveSegment(s.target.pageDoc, A, s.symbols(), id, 0, 1000);
    expect([...s.model().junctions.values()][0]!.pos).toEqual([5000, 12000]);
    expect(S.connectionRoute(s.model(), s.symbols(), s.model().connections.get(id)!)).toEqual([[5000, 5750], [6000, 5750], [6000, 12000], [5000, 12000]]);
  });
  it('ändert nichts bei Versatz 0, unter halbem Raster, fremdem Teilstück oder unbekannter Leitung', () => {
    const s = wired();
    for (const applied of [s.move(1, 0), s.move(1, 124), s.move(3, 500), s.move(-1, 500), S.moveSegment(s.target.pageDoc, A, s.symbols(), 'x', 0, 500)])
      expect(applied.changes).toEqual([]);
    expect(s.connection().via).toEqual([]);
  });
  it('ändert nichts, wenn mehr als 200 Zwischenpunkte entstünden', () => {
    const s = wired();
    // Treppe mit 200 Zwischenpunkten, der letzte senkrecht über dem Ziel.
    const via = Array.from({ length: 200 }, (_, i): S.Pt => [i === 199 ? 10000 : 5000 + Math.ceil(i / 2) * 250, 6000 + Math.floor(Math.min(i, 198) / 2) * 250]);
    S.setPlain(s.target.pageDoc, A, { kind: 'connections', id: s.id, field: 'via' }, via);
    expect(s.move(0, 500).changes).toEqual([]);
    expect(s.connection().via).toEqual(via);
    expect(s.move(5, 500).changes).toHaveLength(1);
  });
  it('lässt sich rückgängig machen und auf die selbsttätige Führung zurücksetzen', () => {
    const s = wired();
    const auto = s.path();
    const h = new S.CommandHistory(A);
    h.push(s.move(1, 1000));
    h.undo();
    expect([s.connection().via, s.path()]).toEqual([[], auto]);
    h.redo();
    expect(s.path()).not.toEqual(auto);
    const reset = S.resetRoute(s.target.pageDoc, A, [s.id, s.f, 'x']);
    expect([reset.changes.length, s.connection().via, s.path()]).toEqual([1, [], auto]);
    expect(S.resetRoute(s.target.pageDoc, A, [s.id]).changes).toEqual([]);
    S.undoCommand(A, reset);
    expect(s.connection().via).toEqual([[5000, 11000], [10000, 11000]]);
  });
  it('achtet die Sperre', () => {
    const s = wired();
    const locked: S.CommandContext = { ...A, guard: () => { throw new S.LockedError(); } };
    expect(() => S.moveSegment(s.target.pageDoc, locked, s.symbols(), s.id, 1, 500)).toThrow(S.LockedError);
    expect(s.connection().via).toEqual([]);
  });
  it('findet das Teilstück unter dem Zeiger ohne Raster', () => {
    const path: S.Pt[] = [[0, 0], [0, 1000], [250, 1000], [250, 2000]];
    expect([S.segmentAt(path, [40, 940]), S.segmentAt(path, [120, 1030]), S.segmentAt(path, [290, 1060]), S.segmentAt([[0, 0]], [0, 0])]).toEqual([0, 1, 2, null]);
  });
});

describe('Teilstücke an Schienenabgriffen ziehen', () => {
  /** Schiene L1 auf 120 mm von 20 bis 200 mm, ein Schalter darüber (Anschluss 2 bei 50/57,5). */
  function railed() {
    const s = sheet();
    const potential = S.createPotential(s.target.indexDoc, A, 'L1').id;
    const rail = (y: number, x1 = 2000, x2 = 20000) => S.createRail(s.target.pageDoc, A, { potentialId: potential, y, x1, x2 }).id;
    const top = rail(12000);
    const f = s.place('ls-1p', 5000, 5250);
    /** Neue Leitung; liefert ihre Kennung. */
    const wire = (from: S.WireTarget, to: S.WireTarget, via: S.Pt[] = []) => {
      const before = new Set(s.model().connections.keys());
      S.connect(s.target.pageDoc, A, s.symbols(), from, to, via);
      return [...s.model().connections.keys()].find((id) => !before.has(id))!;
    };
    const tap = (x: number, y = 12000) => [...s.model().junctions.values()].find((j) => j.pos[0] === x && j.pos[1] === y);
    const path = (id: string) => S.connectionRoute(s.model(), s.symbols(), s.model().connections.get(id)!)!;
    const move = (id: string, segment: number, offset: number) => S.moveSegment(s.target.pageDoc, A, s.symbols(), id, segment, offset);
    const onRail = (x: number, railId = top): S.WireTarget => ({ type: 'rail', rail: railId, x });
    return { ...s, top, rail, f, wire, tap, path, move, onRail };
  }
  const rectangular = (path: S.Pt[]) => path.slice(1).every((p, i) => (p[0] === path[i]![0]) !== (p[1] === path[i]![1]));

  it('nimmt den Abgriff beim waagrechten Ziehen mit, ohne zusätzliche Ecke an der Schiene', () => {
    const s = railed();
    const via: S.Pt[] = [[5000, 8000], [10000, 8000]];
    const id = s.wire(s.pin(s.f, '2'), s.onRail(10000), via);
    const junction = s.tap(10000)!.id;
    s.move(id, 2, 1100);
    expect(s.model().junctions.get(junction)!.pos).toEqual([11000, 12000]);
    expect(s.path(id)).toEqual([[5000, 5750], [5000, 8000], [11000, 8000], [11000, 12000]]);
    // Waagrechte Teilstücke wandern nur in der Höhe; der Abgriff bleibt.
    s.move(id, 1, 500);
    expect(s.model().junctions.get(junction)!.pos).toEqual([11000, 12000]);
    expect(s.path(id)).toEqual([[5000, 5750], [5000, 8500], [11000, 8500], [11000, 12000]]);
  });
  it('lässt das andere Ende angeschlossen: neue Ecke am Anschluss', () => {
    const s = railed();
    const id = s.wire(s.pin(s.f, '2'), s.onRail(5000));
    s.move(id, 0, 1000);
    expect(s.tap(6000)).toBeDefined();
    expect(s.path(id)).toEqual([[5000, 5750], [6000, 5750], [6000, 12000]]);
  });
  it('gilt auch, wenn die Leitung an der Schiene beginnt', () => {
    const s = railed();
    const id = s.wire(s.onRail(5000), s.pin(s.f, '2'));
    s.move(id, 0, 1000);
    expect(s.tap(6000)).toBeDefined();
    expect(s.path(id)).toEqual([[6000, 12000], [6000, 5750], [5000, 5750]]);
  });
  it('begrenzt den Abgriff auf die Schiene', () => {
    const s = railed();
    const id = s.wire(s.pin(s.f, '2'), s.onRail(5000));
    s.move(id, 0, -10000);
    expect(s.path(id)).toEqual([[5000, 5750], [2000, 5750], [2000, 12000]]);
    expect(s.move(id, 1, -500).changes).toEqual([]);
    s.move(id, 1, 50000);
    expect(s.path(id)).toEqual([[5000, 5750], [20000, 5750], [20000, 12000]]);
  });
  it('holt einen Abgriff ausserhalb der Schiene nur in Richtung Schiene', () => {
    const s = railed();
    const id = s.wire(s.pin(s.f, '2'), s.onRail(5000));
    S.resizeRail(s.target.pageDoc, A, s.top, 7500, 20000);
    expect(s.move(id, 0, -500).changes).toEqual([]);
    s.move(id, 0, 500);
    expect(s.tap(5500)).toBeDefined();
  });
  it('weitere Leitungen am selben Abgriff bleiben angeschlossen und rechtwinklig, in einem Rückgängig-Schritt', () => {
    const s = railed();
    const k = s.place('schliesser', 15000, 15750), g = s.place('schliesser', 10000, 17750), h = s.place('schliesser', 18000, 15750);
    const dragged = s.wire(s.pin(s.f, '2'), s.onRail(10000), [[5000, 8000], [10000, 8000]]);
    const junction = s.tap(10000)!.id;
    const at: S.WireTarget = { type: 'junction', id: junction };
    // Eine läuft senkrecht weg, eine gerade zum Anschluss darunter, eine der Schiene entlang (selbsttätig).
    const down = s.wire(at, s.pin(k, '13'), [[10000, 14000], [15000, 14000]]);
    const straight = s.wire(s.pin(g, '13'), at);
    const along = s.wire(at, s.pin(h, '13'));
    const state = () => ({ tap: s.model().junctions.get(junction)!.pos, paths: [dragged, down, straight, along].map(s.path) });
    const before = state();
    const history = new S.CommandHistory(A);
    history.push(s.move(dragged, 2, 1000));
    const after = state();
    expect(after.tap).toEqual([11000, 12000]);
    expect(after.paths).toEqual([
      [[5000, 5750], [5000, 8000], [11000, 8000], [11000, 12000]],
      [[11000, 12000], [11000, 14000], [15000, 14000], [15000, 15250]],
      [[10000, 17250], [11000, 17250], [11000, 12000]],
      [[11000, 12000], [18000, 12000], [18000, 15250]],
    ]);
    expect(after.paths.every(rectangular)).toBe(true);
    // Die selbsttätig geführte Leitung bleibt selbsttätig.
    expect(s.model().connections.get(along)!.via).toEqual([]);
    expect(history.undo()!.skipped).toBe(0);
    expect(state()).toEqual(before);
    expect(history.canUndo).toBe(false);
    history.redo();
    expect(state()).toEqual(after);
  });
  it('zwischen zwei Schienen wandern beide Abgriffe, so weit beide Schienen reichen', () => {
    const s = railed();
    const lower = s.rail(16000, 2000, 8000);
    const id = s.wire(s.onRail(5000), s.onRail(5000, lower));
    s.move(id, 0, 10000);
    expect(s.path(id)).toEqual([[8000, 12000], [8000, 16000]]);
    expect([s.tap(8000), s.tap(8000, 16000)].every(Boolean)).toBe(true);
    expect(s.model().connections.get(id)!.via).toEqual([]);
  });
  it('an einer gelöschten Schiene bleibt der Verbindungspunkt stehen', () => {
    const s = railed();
    const id = s.wire(s.pin(s.f, '2'), s.onRail(5000));
    S.removeRails(s.target.pageDoc, A, [s.top]);
    s.move(id, 0, 1000);
    expect(s.tap(5000)).toBeDefined();
    expect(s.path(id)).toEqual([[5000, 5750], [6000, 5750], [6000, 12000], [5000, 12000]]);
  });
});

describe('Einrasten auf die Felder', () => {
  const both = { row: true, column: true };

  it('rastet auf die Mitte von Spalte 2 und Zeile B, auf 2,5 mm gerundet', () => {
    // A3 quer: Spalte 2 von 59 bis 98 mm, Zeile B von 57 bis 99 mm.
    expect(S.snapToField([6100, 9800], 'A3L', 10, 6, both)).toEqual([7750, 7750]);
    // A4 hoch (A3 hoch gezeichnet, 297 mm breit): Spalte 2 von 46,7 bis 73,4 mm, Zeile B von 77,5 bis 140 mm.
    expect(S.snapToField([6500, 9800], 'A4P', 10, 6, both)).toEqual([6000, 11000]);
  });

  it('rastet eine ausgeschaltete Richtung wie bisher aufs Raster', () => {
    expect(S.snapToField([6110, 9810], 'A3L', 10, 6, { row: true, column: false })).toEqual([6000, 7750]);
    expect(S.snapToField([6110, 9810], 'A3L', 10, 6, { row: false, column: true })).toEqual([7750, 9750]);
    expect(S.snapToField([6110, 9810], 'A3L', 10, 6, { row: false, column: false })).toEqual([6000, 9750]);
  });

  it('lässt ohne Zeilen die Höhe unverändert', () => {
    expect(S.snapToField([6110, 9810], 'A3L', 10, 0, both)).toEqual([7750, 9750]);
  });

  it('nimmt ausserhalb des Zeichenfelds das nächste Feld', () => {
    expect(S.snapToField([0, 0], 'A3L', 10, 6, both)).toEqual([4000, 3500]);
    expect(S.snapToField([42000, 29700], 'A3L', 10, 6, both)).toEqual([39000, 24500]);
  });

  describe('«Spalte mittig» nach Anschluss', () => {
    /** Nullpunkt eines Symbols, das mit «Spalte mittig» am Punkt (6100, 9800) gesetzt wird. */
    const origin = (id: string, rot: S.Rot = 0, mirror = false, mode = both): S.Pt => {
      const symbol = lib(id);
      const placement = { pos: [0, 0] as S.Pt, rot, mirror, symbol: S.symbolKey(symbol) };
      return S.snapToField([6100, 9800], 'A3L', 10, 6, mode, S.columnOffset([placement], new Map([[placement.symbol, symbol]])));
    };
    const pinAt = (id: string, pin: string, rot: S.Rot = 0, mirror = false): S.Pt => {
      const p = lib(id).pins.find((x) => x.id === pin)!;
      return S.add(origin(id, rot, mirror), S.transform([p.x, p.y], rot, mirror));
    };

    it('legt die Pfadmitte des vierpoligen Schalters und des Drehstrommotors in die Spaltenmitte, Pol unter Pol', () => {
      expect(pinAt('fi-4p', '3')[0]).toBe(7750);
      expect(pinAt('fi-4p', '1')[0]).toBe(7250);
      expect(['U1', 'V1', 'W1'].map((p) => pinAt('motor-3ph', p)[0])).toEqual(['1', '3', '5'].map((p) => pinAt('fi-4p', p)[0]));
      expect(origin('fi-4p')).toEqual([7750, 7750]);
      expect(origin('motor-3ph')).toEqual([7750, 7750]);
    });

    it('beachtet Drehung und Spiegelung', () => {
      // Gespiegelt liegen N bzw. W1 links; Schalter und Motor bleiben mit ihrer Pfadmitte in der Spalte.
      expect(pinAt('fi-4p', '3', 0, true)[0]).toBe(7750);
      expect(pinAt('fi-4p', 'N', 0, true)[0]).toBe(6750);
      expect(pinAt('motor-3ph', 'V1', 0, true)[0]).toBe(7750);
      expect(pinAt('motor-3ph', 'W1', 0, true)[0]).toBe(7250);
      // Um 180 Grad gedreht ebenso; PE zeigt dann nach links.
      expect(pinAt('motor-3ph', 'V1', 180)[0]).toBe(7750);
      expect(pinAt('motor-3ph', 'PE', 180)[0]).toBeLessThan(7750);
      // Um 90 Grad gedreht liegt PE auf der Pfadmitte.
      expect(pinAt('motor-3ph', 'PE', 90)[0]).toBe(7750);
      expect(pinAt('motor-3ph', 'PE', 270)[0]).toBe(7750);
    });

    it('nimmt ohne senkrechten Anschluss den linkesten, ohne Anschluss den Ursprung', () => {
      const pins = (list: [number, S.Dir][]) => new Map([['s', { pins: list.map(([x, dir], i) => ({ id: String(i), name: '', x, y: 0, dir, required: false })) }]]);
      const one = [{ pos: [0, 0] as S.Pt, rot: 0 as const, mirror: false, symbol: 's' }];
      expect(S.columnOffset(one, pins([[500, 'right'], [-1250, 'left']]))).toBe(-1250);
      expect(S.columnOffset(one, pins([[-1250, 'left'], [250, 'down'], [750, 'up']]))).toBe(250);
      expect(S.columnOffset(one, pins([]))).toBe(0);
      expect(S.columnOffset(one, new Map())).toBe(0);
      expect(S.columnOffset([], new Map())).toBe(0);
    });

    it('nimmt pathX vor den Anschlüssen', () => {
      const sym = new Map([['s', { pathX: 0, pins: [-500, 0, 500, 1000].map((x, i) => ({ id: String(i), name: '', x, y: -500, dir: 'up' as const, required: false })) }]]);
      const at = (rot: S.Rot, mirror: boolean) => [{ pos: [0, 0] as S.Pt, rot, mirror, symbol: 's' }];
      expect(S.columnOffset(at(0, false), sym)).toBe(0);
      expect(S.columnOffset(at(0, true), sym)).toBe(0);
      expect(S.columnOffset(at(180, false), sym)).toBe(0);
    });

    it('rechnet pathX mit Lage und Spiegelung um', () => {
      const sym = new Map([['s', { pathX: 500, pins: [{ id: '1', name: '', x: 0, y: -500, dir: 'up' as const, required: false }] }]]);
      expect(S.columnOffset([{ pos: [0, 0] as S.Pt, rot: 0 as const, mirror: true, symbol: 's' }], sym)).toBe(-500);
      expect(S.columnOffset([{ pos: [1000, 0] as S.Pt, rot: 0 as const, mirror: false, symbol: 's' }], sym)).toBe(1500);
    });

    it('richtet Symbole ohne pathX wie bisher am linkesten Anschluss aus', () => {
      const sym = new Map([['s', { pins: [{ id: '1', name: '', x: 0, y: -750, dir: 'up' as const, required: false }, { id: '3', name: '', x: 500, y: -750, dir: 'up' as const, required: false }] }]]);
      expect(S.columnOffset([{ pos: [0, 0] as S.Pt, rot: 0 as const, mirror: false, symbol: 's' }], sym)).toBe(0);
      expect(S.columnOffset([{ pos: [0, 0] as S.Pt, rot: 0 as const, mirror: true, symbol: 's' }], sym)).toBe(-500);
    });

    it('nimmt bei mehreren Darstellungen den linkesten solchen Anschluss, eine Pfadmitte vorab', () => {
      const pole = (x: number) => ({ id: String(x), name: '', x, y: -750, dir: 'up' as const, required: false });
      const symbols = new Map<string, Pick<S.SymbolDef, 'pins' | 'pathX'>>([['a', { pins: [pole(0), pole(500)] }], ['b', { pins: [pole(-500), pole(0)] }], ...['fi-4p', 'motor-3ph'].map((id) => [S.symbolKey(lib(id)), lib(id)] as const)]);
      const at = (symbol: string, x: number) => ({ pos: [x, 0] as S.Pt, rot: 0 as const, mirror: false, symbol });
      expect(S.columnOffset([at('a', 2000), at('b', 1000)], symbols)).toBe(500);
      expect(S.columnOffset([at('a', 0), at('b', 3000)], symbols)).toBe(0);
      const key = (id: string) => S.symbolKey(lib(id));
      expect(S.columnOffset([at(key('fi-4p'), 2000), at('b', 1000)], symbols)).toBe(2000);
      expect(S.columnOffset([at(key('fi-4p'), 2000), at(key('motor-3ph'), 1000)], symbols)).toBe(1000);
      expect(S.columnOffset([at(key('fi-4p'), 0), at(key('motor-3ph'), 3000)], symbols)).toBe(0);
    });

    it('hält die Anschlüsse im Raster und lässt «Zeile mittig» und das Raster beim Ursprung', () => {
      expect(origin('motor-3ph', 0, false, { row: true, column: false })).toEqual([6000, 7750]);
      expect(origin('motor-3ph', 0, false, { row: false, column: false })).toEqual([6000, 9750]);
      expect(origin('motor-3ph', 0, false, { row: false, column: true })).toEqual([7750, 9750]);
      // Auch ein Anschluss neben dem Raster verschiebt den Nullpunkt nicht aus dem Raster.
      expect(S.snapToField([6100, 9800], 'A3L', 10, 6, both, 130)[0] % S.GRID).toBe(0);
    });
  });

  it('liegt in der Mitte der gezeichneten Felder', () => {
    for (const format of ['A3L', 'A4P', 'A4L'] as const) {
      const labels = S.sheetShapes(format, 7, { project: '', plant: '', location: '', pageNumber: '', pageName: '' }, 5)
        .flatMap((s) => (s.t === 'text' && s.size === 300 ? [s] : []));
      for (const [i, name] of ['1', '2', '3', '4', '5', '6', '7'].entries()) {
        const x = labels.find((s) => s.text === name)!.at[0];
        expect(S.snapToField([x, 0], format, 7, 5, both)[0], `${format} ${i}`).toBe(S.snap(x));
      }
      for (const name of ['A', 'B', 'C', 'D', 'E']) {
        // Die Beschriftung steht 105 unter der Zeilenmitte.
        const y = labels.find((s) => s.text === name)!.at[1] - 105;
        expect(Math.abs(S.snapToField([0, y], format, 7, 5, both)[1] - y), `${format} ${name}`).toBeLessThanOrEqual(S.GRID / 2 + 1);
      }
    }
  });
});

describe('Abschlaufen an Anschlüssen', () => {
  const TITLE = { project: '', plant: '', location: '', pageNumber: '1', pageName: '' };
  /** Sicherung bei (100 mm, 50 mm); ihr Anschluss 2 liegt unten bei (10000, 5750). */
  function setup() {
    const s = sheet();
    const f = s.place('sicherung', 10000, 5250);
    /** Leitung vom Anschluss zu einem neuen Schliesser; liefert die neue Verbindung. */
    const to = (x: number, y = 10000) => {
      const k = s.place('schliesser', x, y - 250);
      if (S.canConnect(s.model(), s.pin(f, '2'))) return added(() => s.wire(s.pin(f, '2'), s.pin(k, '13')));
      // Mehr als zwei Leiter lassen sich nicht zeichnen, entstehen aber beim gleichzeitigen Arbeiten: Ende nachträglich umhängen.
      const spare = S.createJunction(s.target.pageDoc, A, [0, 0]).id;
      const id = added(() => s.wire({ type: 'junction', id: spare }, s.pin(k, '13')));
      S.setPlain(s.target.pageDoc, A, { kind: 'connections', id, field: 'a' }, { placement: f, pin: '2' });
      S.setPlain(s.target.pageDoc, A, { kind: 'junctions', id: spare, field: 'deletedAt' }, 1);
      return id;
    };
    const added = (action: () => unknown) => {
      const before = new Set(s.model().connections.keys());
      action();
      return [...s.model().connections.keys()].find((id) => !before.has(id))!;
    };
    const shapes = () => S.pageShapes({ model: s.model(), symbols: s.symbols(), devices: s.devices(), format: 'A3L', paths: 10, title: TITLE });
    const dots = () => shapes().flatMap((x) => (x.t === 'circle' && x.fill ? [x.c.join()] : []));
    const paths = () => S.wirePaths(s.model(), s.symbols(), undefined);
    const logical = (id: string) => S.connectionRoute(s.model(), s.symbols(), s.model().connections.get(id)!)!;
    const loops = () => Object.fromEntries(S.pinLoops(s.model(), s.symbols()));
    const join = (id: string, value: string | null) => S.setPlain(s.target.pageDoc, A, { kind: 'connections', id, field: 'join' }, value);
    return { ...s, f, to, added, shapes, dots, paths, logical, loops, join };
  }

  it('führt die zweite Leitung am Anschluss schräg und ohne Punkt, die erste normal', () => {
    const s = setup();
    const first = s.to(12500), second = s.to(7500);
    expect(s.loops()).toEqual({ [second]: ['a'] });
    expect(s.paths().get(first)).toEqual(s.logical(first));
    expect(s.paths().get(second)).toEqual([[10000, 5750], [9750, 6000], [9750, 7500], [7500, 7500], [7500, 9250]]);
    expect(s.dots()).toEqual([]);
    // Bildschirm und PDF zeichnen dieselben Formen.
    expect(s.shapes()).toContainEqual({ t: 'line', pts: s.paths().get(second) });
  });
  it('zeichnet mit «Punkt» wie bisher, und die Vorgabe lässt sich wiederherstellen', () => {
    const s = setup();
    s.to(12500);
    const second = s.to(7500);
    s.join(second, 'dot');
    expect(s.loops()).toEqual({});
    expect(s.paths().get(second)).toEqual(s.logical(second));
    expect(s.dots()).toEqual(['10000,7500']);
    s.join(second, null);
    expect(s.dots()).toEqual([]);
  });
  it('führt mit «durchgeschlauft» an der ersten Leitung die nächste normal', () => {
    const s = setup();
    const first = s.to(12500), second = s.to(7500);
    s.join(first, 'loop');
    expect(s.loops()).toEqual({ [first]: ['a'] });
    // Sind alle so eingestellt, bleibt trotzdem die erste die normale.
    s.join(second, 'loop');
    expect(s.loops()).toEqual({ [second]: ['a'] });
  });
  it('lässt eine einzelne Leitung immer normal und die verbleibende nach dem Löschen der ersten', () => {
    const s = setup();
    const first = s.to(12500);
    s.join(first, 'loop');
    expect(s.loops()).toEqual({});
    s.join(first, null);
    const second = s.to(7500);
    S.removeElements(s.target.pageDoc, A, [first]);
    expect(s.loops()).toEqual({});
    expect(s.paths().get(second)).toEqual(s.logical(second));
  });
  it('behält beim Abzweig mitten auf einer Leitung den Punkt, auch auf der durchgeschlauften', () => {
    const s = setup();
    const first = s.to(12500), second = s.to(7500);
    const lamp = s.place('meldeleuchte', 15000, 15000);
    s.wire({ type: 'wire', connection: first, point: [12500, 8500] }, s.pin(lamp, 'X1'));
    expect(s.dots()).toEqual(['12500,8500']);
    // Die Hälften der ersten Leitung bleiben die ältere: Die zweite läuft weiter schräg.
    expect(Object.keys(s.loops())).toEqual([second]);
    const other = s.place('meldeleuchte', 5000, 15000);
    s.wire({ type: 'wire', connection: second, point: [7500, 8500] }, s.pin(other, 'X1'));
    expect(s.dots().sort()).toEqual(['12500,8500', '7500,8500']);
    expect(Object.values(s.loops())).toEqual([['a']]);
  });
  it('behält den Punkt, wenn der Abzweig auf dem ersten Teilstück der durchgeschlauften Leitung sitzt', () => {
    const s = setup();
    s.to(12500);
    // Gerade nach unten: Die Verbindung wird 2,5 mm daneben geführt und mitten darauf angezapft.
    const straight = s.to(10000, 15000);
    const lamp = s.place('meldeleuchte', 5000, 20000);
    s.wire({ type: 'wire', connection: straight, point: [10000, 11000] }, s.pin(lamp, 'X1'));
    expect(s.dots()).toContain('10000,11000');
    expect(s.dots()).not.toContain('10000,5750');
  });
  it('ändert weder Netzliste noch Auszug', () => {
    const s = setup();
    s.to(12500);
    const second = s.to(7500);
    const looped = [S.computeNets(s.model(), s.symbols()), S.extractPage(s.model())];
    s.join(second, 'dot');
    expect([S.computeNets(s.model(), s.symbols()), S.extractPage(s.model())]).toEqual(looped);
  });
  it('staffelt mehrere Leitungen und trennt gleich verlaufende ohne Punkt', () => {
    const s = setup();
    const first = s.to(12500), second = s.to(7500), third = s.to(5000);
    expect(s.paths().get(second)).toEqual([[10000, 5750], [9750, 6000], [9750, 7500], [7500, 7500], [7500, 9250]]);
    expect(s.paths().get(third)).toEqual([[10000, 5750], [9500, 6000], [9500, 7000], [5000, 7000], [5000, 9250]]);
    expect(s.paths().get(first)).toEqual(s.logical(first));
    // Auch auf derselben Seite wie die erste.
    const fourth = s.to(15000);
    expect(s.paths().get(fourth)).toEqual([[10000, 5750], [10250, 6000], [10250, 7250], [15000, 7250], [15000, 9250]]);
    expect(s.dots()).toEqual([]);
  });
  it('führt eine gerade Leitung daneben und rechtwinklig an ihr anderes Ende zurück', () => {
    const s = setup();
    s.to(12500);
    const straight = s.to(10000, 15000);
    // Die erste biegt nach rechts ab, die gerade weicht nach links aus.
    expect(s.paths().get(straight)).toEqual([[10000, 5750], [9750, 6000], [9750, 14000], [10000, 14000], [10000, 14250]]);
    expect(s.dots()).toEqual([]);
  });
  it('behandelt sehr kurze erste Teilstücke und seitlich wegführende Leitungen', () => {
    const s = setup();
    s.to(12500);
    const drawn = (via: S.Pt[], x = 5000) => {
      const k = s.place('schliesser', x, 9750);
      const id = s.added(() => S.connect(s.target.pageDoc, A, s.symbols(), s.pin(s.f, '2'), s.pin(k, '13'), via));
      const path = s.paths().get(id)!, ends = [s.logical(id)[0], s.logical(id).at(-1)];
      S.removeElements(s.target.pageDoc, A, [id, k]);
      expect([path[0], path.at(-1)]).toEqual(ends);
      return path;
    };
    // Ecke schon nach 2,5 mm: eine Schräge direkt auf das Querstück.
    expect(drawn([[10000, 6000], [5000, 6000]]).slice(0, 2)).toEqual([[10000, 5750], [9750, 6000]]);
    // Kürzer als 2,5 mm (neben dem Raster): Die Schräge wird flacher, nie rückwärts.
    expect(drawn([[10000, 5850], [5000, 5850]]).slice(0, 2)).toEqual([[10000, 5750], [9750, 5850]]);
    // Seitlich aus dem Anschluss: Schräge nach aussen, in Richtung des Anschlusses.
    const side = S.createJunction(s.target.pageDoc, A, [5000, 5750]).id;
    const id = s.added(() => s.wire(s.pin(s.f, '2'), { type: 'junction', id: side }));
    expect(s.paths().get(id)).toEqual([[10000, 5750], [9750, 6000], [5250, 6000], [5250, 5750], [5000, 5750]]);
  });
  it('läuft eine gerade Leitung an beiden Anschlüssen schräg, wenn an beiden schon eine hängt', () => {
    const s = setup();
    s.to(12500);
    const k = s.place('schliesser', 10000, 14750), lamp = s.place('meldeleuchte', 5000, 20000);
    s.wire(s.pin(k, '13'), s.pin(lamp, 'X1'));
    const straight = s.added(() => s.wire(s.pin(s.f, '2'), s.pin(k, '13')));
    const path = s.paths().get(straight)!;
    expect(path).toHaveLength(4);
    expect([path[0], path.at(-1)]).toEqual([[10000, 5750], [10000, 14250]]);
    expect(path[1]![0]).toBe(path[2]![0]);
  });
  it('läuft an beiden Anschlüssen schräg, wenn an beiden schon eine Leitung hängt', () => {
    const s = setup();
    s.to(12500);
    const k = s.place('schliesser', 7500, 9750), lamp = s.place('meldeleuchte', 5000, 15000);
    s.wire(s.pin(k, '13'), s.pin(lamp, 'X1'));
    const both = s.added(() => s.wire(s.pin(s.f, '2'), s.pin(k, '13')));
    expect(s.loops()[both]).toEqual(['a', 'b']);
    const path = s.paths().get(both)!;
    const slanted = (i: number) => path[i]![0] !== path[i + 1]![0] && path[i]![1] !== path[i + 1]![1];
    expect([slanted(0), slanted(path.length - 2)]).toEqual([true, true]);
    expect([path[0], path.at(-1)]).toEqual([[10000, 5750], [7500, 9250]]);
  });
  it('läuft gerade an eine durchgeschlaufte Schiene an beiden Enden schräg nach rechts ein', () => {
    const s = setup();
    s.to(12500);
    const potential = S.createPotential(s.target.indexDoc, A, 'LoxLink +', { tap: 'loop' }).id;
    const rail = S.createRail(s.target.pageDoc, A, { potentialId: potential, y: 15000, x1: 5000, x2: 15000 }).id;
    const id = s.added(() => s.wire(s.pin(s.f, '2'), { type: 'rail', rail, x: 10000 }));
    const path = S.wirePaths(s.model(), s.symbols(), S.readIndex(s.target.indexDoc).potentials).get(id)!;
    expect(path).toEqual([[10000, 5750], [9750, 6000], [9750, 14750], [10000, 15000]]);
  });
  it('ist unabhängig von der Reihenfolge im Dokument', () => {
    const s = setup();
    s.to(12500); s.to(7500); s.to(5000);
    const model = s.model();
    const reversed = { ...model, connections: new Map([...model.connections].reverse()) };
    expect(S.pinLoops(reversed, s.symbols())).toEqual(S.pinLoops(model, s.symbols()));
    expect(S.wirePaths(reversed, s.symbols(), undefined)).toEqual(S.wirePaths(model, s.symbols(), undefined));
  });
  it('liest unbekannte Werte als Vorgabe, ohne die Leitung zu verlieren', () => {
    const s = setup();
    const first = s.to(12500);
    s.join(first, 'sonstwie');
    expect(s.model().connections.get(first)!.join).toBeNull();
    expect(s.model().invalid).toEqual([]);
  });
  it('kopiert Einstellung und Reihenfolge mit dem Ausschnitt', () => {
    const s = setup();
    const first = s.to(12500), second = s.to(7500);
    s.join(first, 'loop');
    const model = s.model();
    const reversed = { ...model, connections: new Map([...model.connections].reverse()) };
    const fragment = S.extractFragment(reversed, s.symbols(), [...model.placements.keys()]);
    expect(fragment.connections.map((c) => c.join)).toEqual(['loop', undefined]);
    expect(S.fragmentSchema.parse(fragment).connections[0]!.join).toBe('loop');
    const copy = sheet();
    S.insertFragment(copy.target, A, fragment, [10000, 5000]);
    expect([...copy.model().connections.values()].map((c) => c.join)).toEqual(['loop', null]);
    expect(S.pinLoops(copy.model(), copy.symbols()).size).toBe(1);
    expect(second).toBeDefined();
  });
});

describe('Abschlaufen neben fremden Netzen', () => {
  type Seg = [S.Pt, S.Pt];
  const segments = (path: S.Pt[]): Seg[] => path.slice(1).map((b, i) => [path[i]!, b]);
  const cross = (o: S.Pt, a: S.Pt, b: S.Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const on = (p: S.Pt, [a, b]: Seg) => cross(a, b, p) === 0 && [0, 1].every((i) => Math.min(a[i]!, b[i]!) <= p[i]! && p[i]! <= Math.max(a[i]!, b[i]!));
  /** Berührpunkte zweier Teilstücke: Enden des einen auf dem anderen. Reine Kreuzungen zählen nicht. */
  const touching = (x: Seg, y: Seg) => [...x.filter((p) => on(p, y)), ...y.filter((p) => on(p, x))];

  function board() {
    const s = sheet();
    const added = (action: () => unknown) => {
      const before = new Set(s.model().connections.keys());
      action();
      return [...s.model().connections.keys()].find((id) => !before.has(id))!;
    };
    const fuse = (x: number, y = 5000) => s.place('sicherung', x, y + 250);
    /** Leitung vom Anschluss 2 einer Sicherung zu einem neuen Schliesser bei (x, y). */
    const to = (f: string, x: number, y = 15000) => { const k = s.place('schliesser', x, y - 250); return added(() => s.wire(s.pin(f, '2'), s.pin(k, '13'))); };
    const potentials = () => S.readIndex(s.target.indexDoc).potentials;
    const paths = () => S.wirePaths(s.model(), s.symbols(), potentials());
    const logical = (id: string) => S.connectionRoute(s.model(), s.symbols(), s.model().connections.get(id)!)!;
    const dots = () => S.pageShapes({ model: s.model(), symbols: s.symbols(), devices: s.devices(), format: 'A3L', paths: 10, title: { project: '', plant: '', location: '', pageNumber: '1', pageName: '' }, potentials: potentials() })
      .flatMap((x) => (x.t === 'circle' && x.fill ? [x.c.join()] : []));
    /** Stellen, an denen eine gezeichnete Leitung ein fremdes Netz, eine Schiene oder einen fremden Anschluss berührt, ohne dass es der logische Weg tut. */
    const faults = () => {
      const model = s.model(), drawn = paths();
      const nets = S.computeNets(model, s.symbols());
      const found: string[] = [];
      /** Logischer Weg samt dem schrägen Ende an Schienen, das es auch ohne Abschlaufen gibt. */
      const before = (id: string) => [...segments(logical(id)), ...segments(S.tapPath(logical(id))), ...segments(S.tapPath([...logical(id)].reverse()))];
      const check = (id: string, other: Seg[], otherBefore: Seg[], name: string) => {
        for (const x of segments(drawn.get(id)!)) for (const y of other) for (const p of touching(x, y))
          if (!before(id).some((a) => otherBefore.some((b) => on(p, a) && on(p, b) && touching(a, b).length))) found.push(`${name} bei ${p.join()}`);
      };
      for (const net of nets) for (const id of net.connections) {
        for (const foreign of nets) if (foreign !== net) for (const o of foreign.connections) check(id, segments(drawn.get(o)!), before(o), 'Leitung');
        for (const r of model.rails.values()) { const line: Seg[] = [[[r.x1, r.y], [r.x2, r.y]]]; check(id, line, line, 'Schiene'); }
        for (const p of model.placements.values()) for (const pin of s.symbols().get(p.symbol)!.pins) {
          if (net.pins.some((q) => q.placement === p.id && q.pin === pin.id)) continue;
          const at = S.resolveEndpoint(model, s.symbols(), { placement: p.id, pin: pin.id })!.pos;
          check(id, [[at, at]], [[at, at]], 'Anschluss');
        }
      }
      return found;
    };
    return { ...s, added, fuse, to, paths, logical, dots, faults };
  }

  it('legt Leitungen benachbarter Anschlüsse im Abstand von 5 mm nicht aufeinander', () => {
    const s = board();
    const f = s.fuse(10000), g = s.fuse(10500);
    s.to(f, 5000); s.to(g, 15000);
    const left = s.to(f, 10000, 20000), right = s.to(g, 10500, 20000);
    expect(s.faults()).toEqual([]);
    // Beide bleiben durchgeschlauft, nur nicht auf derselben Spalte.
    for (const id of [left, right]) expect(s.paths().get(id)).not.toEqual(s.logical(id));
    expect(s.paths().get(left)![1]![0]).not.toBe(s.paths().get(right)![1]![0]);
    expect(s.dots()).toEqual([]);
  });
  it('hält auch bei drei Leitungen je Seite Abstand zum Nachbaranschluss', () => {
    const s = board();
    const f = s.fuse(15000), g = s.fuse(15500);
    for (const [i, x] of [2500, 5000, 7500].entries()) { s.to(f, x, 12500 + i * 2500); s.to(g, 30000 - x, 12500 + i * 2500); }
    for (const [i, x] of [20000, 22500, 25000].entries()) s.to(f, x + 7500, 22500 + i * 2500);
    for (const [i, x] of [10000, 7500, 5000].entries()) s.to(g, x - 3500, 22500 + i * 2500);
    expect(s.faults()).toEqual([]);
  });
  it('weicht einer Schiene aus, die am verschobenen Teilstück endet', () => {
    const s = board();
    const f = s.fuse(10000);
    s.to(f, 12500, 10000);
    const potential = S.createPotential(s.target.indexDoc, A, 'N').id;
    S.createRail(s.target.pageDoc, A, { potentialId: potential, y: 6000, x1: 5000, x2: 9750 });
    const second = s.to(f, 7500, 10000);
    expect(s.faults()).toEqual([]);
    expect(s.paths().get(second)).not.toEqual(s.logical(second));
  });
  it('bleibt beim Punkt, wenn kein Platz frei ist', () => {
    const s = board();
    const f = s.fuse(10000);
    s.to(f, 12500, 10000);
    // Fremde Leitungen enden auf der Höhe der Schräge und sperren jede Spalte links und rechts.
    for (const [x1, x2] of [[5000, 9875], [10125, 15000]] as const) s.wire({ type: 'free', point: [x1, 6000] }, { type: 'free', point: [x2, 6000] });
    const second = s.to(f, 7500, 10000);
    expect(s.paths().get(second)).toEqual(s.logical(second));
    expect(s.dots()).toEqual(['10000,7500']);
    expect(s.faults()).toEqual([]);
  });
  it('berührt auf dicht belegten Blättern nie ein fremdes Netz', () => {
    for (let seed = 1; seed <= 40; seed++) {
      let state = seed;
      const random = (n: number) => { state = (state * 48271) % 2147483647; return state % n; };
      const s = board();
      const sources = Array.from({ length: 5 }, (_, i) => s.fuse(10000 + i * 500, 5000 + random(2) * 250));
      for (let i = 0; i < 12; i++) s.to(sources[random(sources.length)]!, 2500 + random(40) * 500, 10000 + random(12) * 750);
      // Was sich schon logisch deckt, bleibt ausser Betracht; geprüft wird nur, was das Zeichnen hinzufügt.
      expect(s.faults(), `Lauf ${seed}`).toEqual([]);
      const model = s.model();
      const reversed = { ...model, connections: new Map([...model.connections].reverse()) };
      expect(S.wirePaths(reversed, s.symbols(), undefined)).toEqual(S.wirePaths(model, s.symbols(), undefined));
    }
  }, 60_000);
});
