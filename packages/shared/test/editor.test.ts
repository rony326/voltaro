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
    const a = s.place('ls-1p', 5000, 5000), b = s.place('sicherung', 7000, 5000), pe = s.place('pe', 9000, 5000);
    expect([s.tagOf(a), s.tagOf(b)]).toEqual(['-F1', '-F2']);
    expect(s.model().placements.get(pe)!.deviceId).toBeNull();
    expect(s.devices().values().next().value!.tag.mode).toBe('auto');
    S.setSetting(s.target.indexDoc, A, 'letter:basis:ls-1p', 'FC');
    expect(s.tagOf(s.place('ls-1p', 11000, 5000))).toBe('-FC1');
  });
  it('bildet eine Netzliste und behält Verbindungen beim Verschieben', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5000), k = s.place('schliesser', 5000, 10000);
    s.wire(s.pin(f, '2'), s.pin(k, '13'));
    expect(S.computeNets(s.model(), s.symbols())).toEqual([{ pins: [{ placement: f, pin: '2' }, { placement: k, pin: '13' }], connections: [expect.any(String)] }]);
    S.moveElements(s.target.pageDoc, A, [k], [2500, 0]);
    const path = S.connectionRoute(s.model(), s.symbols(), [...s.model().connections.values()][0]!)!;
    expect([path[0], path.at(-1)]).toEqual([[5000, 5750], [7500, 9250]]);
  });
  it('verhindert doppelte und sich selbst schliessende Verbindungen', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5000), k = s.place('schliesser', 5000, 10000);
    expect(s.wire(s.pin(f, '2'), s.pin(f, '2'))).toBeNull();
    expect(s.wire(s.pin(f, '2'), s.pin(k, '13'))).not.toBeNull();
    expect(s.wire(s.pin(k, '13'), s.pin(f, '2'))).toBeNull();
    S.removeElements(s.target.pageDoc, A, [k]);
    expect(s.wire(s.pin(f, '1'), s.pin(k, '13'))).toBeNull();
  });
  it('setzt beim T-Abzweig einen Verbindungspunkt, übernimmt Aderdaten und lässt sich rückgängig machen', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5000), k = s.place('schliesser', 5000, 15000), lamp = s.place('meldeleuchte', 10000, 15000);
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
    const f = s.place('ls-1p', 5000, 5000), k = s.place('schliesser', 5000, 20000), x = s.place('klemme', 10000, 10000), y = s.place('klemme', 10000, 15000);
    s.wire(s.pin(f, '2'), s.pin(k, '13'));
    const id = [...s.model().connections.keys()][0]!;
    const other = new Y.Doc();
    sync(s.target.pageDoc, other);
    const check = () => S.checkPage(s.model(), s.symbols(), s.devices()).filter((i) => i.code === 'split');
    s.wire({ type: 'wire', connection: id, point: [5000, 10000] }, s.pin(x, '1'));
    expect(check()).toEqual([]);
    s.wire({ type: 'wire', connection: id, point: [5000, 15000] }, s.pin(y, '1'), other);
    sync(s.target.pageDoc, other);
    expect(check()).toHaveLength(1);
    const s2 = sheet();
    const [a, b, c, d] = [s2.place('ls-1p', 5000, 5000), s2.place('schliesser', 5000, 20000), s2.place('klemme', 10000, 10000), s2.place('klemme', 10000, 15000)];
    s2.wire(s2.pin(a, '2'), s2.pin(b, '13'));
    s2.wire({ type: 'wire', connection: [...s2.model().connections.keys()][0]!, point: [5000, 10000] }, s2.pin(c, '1'));
    const lower = [...s2.model().connections.values()].find((w) => 'placement' in w.b && w.b.placement === b)!;
    s2.wire({ type: 'wire', connection: lower.id, point: [5000, 15000] }, s2.pin(d, '1'));
    expect(S.checkPage(s2.model(), s2.symbols(), s2.devices()).filter((i) => i.code === 'split')).toEqual([]);
  });
  it('zeigt eine Verbindung ohne Ziel, wenn der Anschluss gleichzeitig gelöscht wurde', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5000), k = s.place('schliesser', 5000, 10000);
    const other = new Y.Doc();
    sync(s.target.pageDoc, other);
    S.removeElements(other, B, [k]);
    s.wire(s.pin(f, '2'), s.pin(k, '13'));
    sync(s.target.pageDoc, other);
    expect(S.checkPage(s.model(), s.symbols(), s.devices()).map((i) => i.code)).toContain('dangling');
  });
  it('löscht angehängte Verbindungen und verwaiste Verbindungspunkte mit', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5000);
    s.wire(s.pin(f, '2'), { type: 'free', point: [5000, 10000] });
    expect(S.checkPage(s.model(), s.symbols(), s.devices()).map((i) => i.code)).toEqual(['open-end']);
    S.removeElements(s.target.pageDoc, A, [f]);
    expect([s.model().connections.size, s.model().junctions.size]).toEqual([0, 0]);
  });
  it('dreht und spiegelt', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5000);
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
    const coil = s.place('schuetz-spule', 5000, 5000), contact = s.place('schliesser', 10000, 5000), lamp = s.place('meldeleuchte', 15000, 5000);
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
    const f = s.place('ls-1p', 5000, 5000);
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
    const top = s.place('sicherung', 5000, 5000), under = s.place('schliesser', 5000, 15000), side = s.place('schliesser', 10000, 15000);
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
    const f = s.place('ls-1p', 5000, 5000), k = s.place('schliesser', 10000, 15000);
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
    const f = s.place('ls-1p', 5000, 5000), k = s.place('schliesser', 5000, 10000);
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
    const a = s.place('ls-1p', 5000, 5000), b = s.place('ls-1p', 10000, 5000);
    s.wire(s.pin(a, '2'), s.pin(b, '2'));
    const id = [...s.model().connections.keys()][0]!;
    const path = () => S.connectionRoute(s.model(), s.symbols(), s.model().connections.get(id)!)!;
    expect(path()).toHaveLength(4);
    S.moveSegment(s.target.pageDoc, A, s.symbols(), id, 1, 5750 - path()[1]![1]);
    expect(path()).toEqual([[5000, 5750], [10000, 5750]]);
  });
  it('verschiebt weder Verbindungspunkte noch Abgriffe', () => {
    const s = sheet();
    const f = s.place('ls-1p', 5000, 5000);
    const potential = S.createPotential(s.target.indexDoc, A, 'L1').id;
    S.run(s.target.pageDoc, A, 'Schiene', (r) => { r.create('rails', { potentialId: potential, y: 12000, x1: 2000, x2: 20000 }); });
    const rail = [...s.model().rails.keys()][0]!;
    s.wire(s.pin(f, '2'), { type: 'rail', rail, x: 5000 });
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

describe('Einrasten auf die Felder', () => {
  const both = { row: true, column: true };

  it('rastet auf die Mitte von Spalte 2 und Zeile B, auf 2,5 mm gerundet', () => {
    // A3 quer: Spalte 2 von 59 bis 98 mm, Zeile B von 57 bis 99 mm.
    expect(S.snapToField([6100, 9800], 'A3L', 10, 6, both)).toEqual([7750, 7750]);
    // A4 hoch: Spalte 2 von 38 bis 56 mm, Zeile B wie oben.
    expect(S.snapToField([5500, 5800], 'A4P', 10, 6, both)).toEqual([4750, 7750]);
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
