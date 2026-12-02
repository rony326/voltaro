import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import fc from 'fast-check';
import * as S from '../src';

let clock = 1000;
const ctx = (userId: string): S.CommandContext => ({ userId, now: () => ++clock });
const A = ctx('anna'), B = ctx('beat');
const sync = (...docs: Y.Doc[]) => { for (let i = 0; i < 2; i++) for (const x of docs) for (const y of docs) if (x !== y) Y.applyUpdate(y, Y.encodeStateAsUpdate(x), 'remote'); };
function pair() {
  const a = new Y.Doc(), b = new Y.Doc();
  S.initIndexDoc(a);
  const plant = S.createPlant(a, A, { tag: '=A1', name: 'Halle' }).id;
  const loc = S.createLocation(a, A, { plantId: plant, tag: '+S1', name: 'Hauptschrank' }).id;
  sync(a, b);
  return { a, b, plant, loc };
}
const tagOf = (d: Y.Doc, id: string) => S.readIndex(d).locations.get(id)!.tag;

describe('Mehrwertfelder', () => {
  it('behält gleichzeitig gesetzte Kennzeichen und zeigt überall denselben Wert', () => {
    const { a, b, loc } = pair();
    S.setValue(a, A, { kind: 'locations', id: loc, field: 'tag' }, '+S2');
    S.setValue(b, B, { kind: 'locations', id: loc, field: 'tag' }, '+S3');
    sync(a, b);
    expect(tagOf(a, loc).conflict).toBe(true);
    expect(tagOf(a, loc).candidates.map((c) => c.v).sort()).toEqual(['+S2', '+S3']);
    expect(tagOf(a, loc)).toEqual(tagOf(b, loc));
    expect(S.checkIndex(S.readIndex(a)).some((i) => i.code === 'conflict')).toBe(true);
    S.setValue(b, B, { kind: 'locations', id: loc, field: 'tag' }, '+S2');
    sync(a, b);
    expect(tagOf(a, loc)).toMatchObject({ value: '+S2', conflict: false });
  });
  it('meldet gleichzeitig gleich gesetzte Werte nicht als Konflikt', () => {
    const { a, b, loc } = pair();
    S.setValue(a, A, { kind: 'locations', id: loc, field: 'tag' }, '+S9');
    S.setValue(b, B, { kind: 'locations', id: loc, field: 'tag' }, '+S9');
    sync(a, b);
    expect(tagOf(a, loc).conflict).toBe(false);
  });
  it('markiert vorgeschlagene Kennzeichen als automatisch, nicht als fixiert', () => {
    const { a, plant } = pair();
    const loc = S.createLocation(a, A, { plantId: plant, tag: '+S2', name: 'Vorschlag' }, 'auto').id;
    const page = S.createPage(a, A, { locationId: loc, name: 'Vorschlag' }, 'auto').id;
    const p2 = S.createPlant(a, A, { tag: '=A2', name: 'Vorschlag' }, 'auto').id;
    const i = S.readIndex(a);
    expect([i.locations.get(loc)!.tag.mode, i.locations.get(loc)!.name.mode, i.pages.get(page)!.name.mode, i.plants.get(p2)!.tag.mode]).toEqual(['auto', 'auto', 'auto', 'auto']);
  });
  it('fixiert manuell gesetzte Werte und lässt sich entsperren', () => {
    const { a, loc } = pair();
    const page = S.createPage(a, A, { locationId: loc, name: 'Einspeisung' }).id;
    const number = () => S.readIndex(a).pages.get(page)!.number;
    expect(number()).toMatchObject({ value: '1', mode: 'auto' });
    S.setValue(a, A, { kind: 'pages', id: page, field: 'number' }, '1');
    expect(number().mode).toBe('manual');
    S.unlockValue(a, A, { kind: 'pages', id: page, field: 'number' });
    expect(number()).toMatchObject({ value: '1', mode: 'auto' });
  });
});

describe('Undo je Benutzer', () => {
  it('setzt eigene Änderungen zurück und wiederholt sie', () => {
    const { a, loc } = pair();
    const h = new S.CommandHistory(A);
    h.push(S.setValue(a, A, { kind: 'locations', id: loc, field: 'tag' }, '+S2'));
    h.undo();
    expect(tagOf(a, loc)).toMatchObject({ value: '+S1', conflict: false });
    h.redo();
    expect(tagOf(a, loc)).toMatchObject({ value: '+S2', conflict: false });
  });
  it('lässt fremde Änderungen stehen und erzeugt keinen Scheinkonflikt', () => {
    const { a, b, loc } = pair();
    const h = new S.CommandHistory(A);
    h.push(S.setValue(a, A, { kind: 'locations', id: loc, field: 'tag' }, '+S2'));
    sync(a, b);
    S.setValue(b, B, { kind: 'locations', id: loc, field: 'tag' }, '+S3');
    sync(a, b);
    expect(h.undo()!.skipped).toBe(1);
    sync(a, b);
    expect(tagOf(a, loc)).toMatchObject({ value: '+S3', conflict: false });
  });
  it('macht Anlegen und Löschen rückgängig', () => {
    const { a, plant, loc } = pair();
    S.createPage(a, A, { locationId: loc, name: 'x' });
    const h = new S.CommandHistory(A);
    h.push(S.deleteEntity(a, A, 'plants', plant));
    expect(S.buildTree(S.readIndex(a)).plants).toHaveLength(0);
    h.undo();
    expect(S.buildTree(S.readIndex(a)).plants[0]!.locations[0]!.pages).toHaveLength(1);
    h.push(S.createPlant(a, A, { tag: '=A2', name: '' }).applied);
    h.undo();
    expect(S.buildTree(S.readIndex(a)).plants).toHaveLength(1);
    h.redo();
    expect(S.buildTree(S.readIndex(a)).plants).toHaveLength(2);
  });
  describe('Zusammenfassen mit Schlüssel', () => {
    const tag = (a: Y.Doc, loc: string, value: string) => S.setValue(a, A, { kind: 'locations', id: loc, field: 'tag' }, value);
    it('fasst Übernahmen eines Felds zu einem Schritt zusammen', () => {
      const { a, loc } = pair();
      const h = new S.CommandHistory(A);
      for (const v of ['+S2', '+S23', '+S234']) h.push(tag(a, loc, v), 'k1');
      expect(h.undo()!.skipped).toBe(0);
      expect(tagOf(a, loc)).toMatchObject({ value: '+S1', conflict: false });
      expect(h.canUndo).toBe(false);
      h.redo();
      expect(tagOf(a, loc)).toMatchObject({ value: '+S234', conflict: false });
    });
    it('trennt Felder mit verschiedenen Schlüsseln', () => {
      const { a, loc } = pair();
      const h = new S.CommandHistory(A);
      const name = (v: string) => S.setValue(a, A, { kind: 'locations', id: loc, field: 'name' }, v);
      h.push(tag(a, loc, '+S2'), 'tag'); h.push(tag(a, loc, '+S3'), 'tag'); h.push(name('X'), 'name'); h.push(name('XY'), 'name');
      h.undo();
      expect(tagOf(a, loc).value).toBe('+S3');
      expect(h.canUndo).toBe(true);
      h.undo();
      expect(h.canUndo).toBe(false);
      expect(tagOf(a, loc).value).toBe('+S1');
    });
    it('verschmilzt nicht über ein Undo hinweg', () => {
      const { a, loc } = pair();
      const h = new S.CommandHistory(A);
      h.push(tag(a, loc, '+S2'), 'k'); h.push(tag(a, loc, '+S3'), 'k');
      h.undo();
      h.push(tag(a, loc, '+S4'), 'k'); h.push(tag(a, loc, '+S5'), 'k');
      h.undo();
      expect(tagOf(a, loc).value).toBe('+S1');
      expect(h.canUndo).toBe(false);
      // Zwischen zwei Eingaben liegt ein Undo: zwei getrennte Schritte.
      h.redo(); h.undo();
      h.push(tag(a, loc, '+S6'), 'k'); h.undo(); h.push(tag(a, loc, '+S7'), 'k');
      h.undo();
      expect(tagOf(a, loc).value).toBe('+S1');
    });
    it('behält je Befehl einen Schritt ohne Schlüssel', () => {
      const { a, loc } = pair();
      const h = new S.CommandHistory(A);
      h.push(tag(a, loc, '+S2')); h.push(tag(a, loc, '+S3'));
      h.undo();
      expect(tagOf(a, loc).value).toBe('+S2');
      expect(h.canUndo).toBe(true);
    });
    it('verschmilzt keine Befehle mit mehreren Änderungen', () => {
      const { a, loc } = pair();
      const h = new S.CommandHistory(A);
      const two = (v: string) => S.combine('zwei', tag(a, loc, v), S.setValue(a, A, { kind: 'locations', id: loc, field: 'name' }, v));
      h.push(two('A'), 'k'); h.push(two('B'), 'k');
      h.undo();
      expect(tagOf(a, loc).value).toBe('A');
      expect(h.canUndo).toBe(true);
    });
    it('revert stellt einen automatischen Wert samt Modus her und lässt keinen Schritt zurück', () => {
      const { a, loc } = pair();
      const h = new S.CommandHistory(A);
      h.push(S.setValue(a, A, { kind: 'locations', id: loc, field: 'name' }, 'Vorher'));
      S.unlockValue(a, A, { kind: 'locations', id: loc, field: 'tag' });
      expect(tagOf(a, loc)).toMatchObject({ value: '+S1', mode: 'auto' });
      h.push(tag(a, loc, '+X'), 'k'); h.push(tag(a, loc, '+X9'), 'k');
      expect(h.revert('k')).toBe(true);
      expect(tagOf(a, loc)).toMatchObject({ value: '+S1', mode: 'auto', conflict: false });
      expect(h.canRedo).toBe(false);
      h.undo(); // nimmt die frühere Änderung zurück
      expect(h.canUndo).toBe(false);
    });
    it('revert ohne gleichen Schlüssel oder nach Undo tut nichts', () => {
      const { a, loc } = pair();
      const h = new S.CommandHistory(A);
      h.push(tag(a, loc, '+S2'), 'k');
      expect(h.revert('anders')).toBe(false);
      h.undo();
      expect(h.revert('k')).toBe(false);
    });
    it('revert in einem leeren flachen Feld entfernt es und lässt keinen Schritt zurück', () => {
      const { a, loc } = pair();
      const h = new S.CommandHistory(A);
      h.push(S.setValue(a, A, { kind: 'locations', id: loc, field: 'name' }, 'Vorher'));
      const dev = S.createDevice(a, A, '-K1');
      const purpose = (v: string) => S.setValue(a, A, { kind: 'devices', id: dev.id, field: 'purpose' }, v);
      h.push(purpose('Kü'), 'k'); h.push(purpose('Küche'), 'k');
      expect(h.revert('k')).toBe(true);
      expect(S.resolveMv(S.mvSource(S.entityMap(a, 'devices').get(dev.id) as Y.Map<unknown>, 'devices', 'purpose')).value).toBe('');
      expect(h.canRedo).toBe(false);
      h.undo();
      expect(h.canUndo).toBe(false);
    });
    it('verschmilzt auch einfache Felder', () => {
      const { a, loc } = pair();
      const h = new S.CommandHistory(A);
      const page = S.createPage(a, A, { locationId: loc, name: 'p' }).id;
      const note = (v: string) => S.setPlain(a, A, { kind: 'pages', id: page, field: 'note' }, v);
      h.push(note('a'), 'n'); h.push(note('ab'), 'n');
      h.undo();
      expect(S.readIndex(a).pages.get(page)).toBeDefined();
      expect(h.canUndo).toBe(false);
    });
  });
});

describe('Struktur', () => {
  it('zeigt Objekte unter gleichzeitig gelöschtem Elternteil als verwaist', () => {
    const { a, b, loc } = pair();
    S.deleteEntity(a, A, 'locations', loc);
    const page = S.createPage(b, B, { locationId: loc, name: 'Neu' }).id;
    sync(a, b);
    expect(S.buildTree(S.readIndex(a)).orphans.map((o) => o.id)).toEqual([page]);
    expect(S.checkIndex(S.readIndex(a))).toContainEqual(expect.objectContaining({ code: 'orphan', id: page }));
  });
  it('meldet Duplikate je Geltungsbereich, mit Begründung als übersteuert', () => {
    const { a, plant, loc } = pair();
    const second = S.createLocation(a, A, { plantId: plant, tag: '+S1', name: 'Doppelt' }).id;
    const other = S.createPlant(a, A, { tag: '=A2', name: '' }).id;
    S.createLocation(a, A, { plantId: other, tag: '+S1', name: 'erlaubt' });
    const dup = () => S.checkIndex(S.readIndex(a)).filter((i) => i.code === 'duplicate');
    expect(dup().map((i) => i.id).sort()).toEqual([loc, second].sort());
    S.setValue(a, A, { kind: 'locations', id: second, field: 'tag' }, '+S1', 'Bestand');
    expect(dup().find((i) => i.id === second)!.overridden).toBe(true);
  });
  it('verschiebt vor ein Geschwister und in einen anderen Schrank', () => {
    const { a, plant, loc } = pair();
    const ids = ['1', '2', '3'].map((n) => S.createPage(a, A, { locationId: loc, name: n }).id);
    S.moveEntity(a, A, 'pages', ids[2]!, { beforeId: ids[0]! });
    const pages = (l: string) => S.buildTree(S.readIndex(a)).plants[0]!.locations.find((x) => x.id === l)!.pages.map((p) => p.id);
    expect(pages(loc)).toEqual([ids[2], ids[0], ids[1]]);
    const l2 = S.createLocation(a, A, { plantId: plant, tag: '+S2', name: '' }).id;
    S.moveEntity(a, A, 'pages', ids[0]!, { parentId: l2 });
    expect(pages(l2)).toEqual([ids[0]]);
  });
  it('meldet ungültige Objekte, statt sie darzustellen oder zu löschen', () => {
    const { a } = pair();
    a.getMap('pages').set('kaputt', 42 as never);
    const index = S.readIndex(a);
    expect(index.invalid).toEqual([{ kind: 'pages', id: 'kaputt' }]);
    expect(a.getMap('pages').has('kaputt')).toBe(true);
  });
  it('konvergiert bei zufälligen parallelen Änderungen ohne Werteverlust', () => {
    const op = fc.record({ who: fc.nat(2), what: fc.nat(6), n: fc.nat(50), sync: fc.boolean() });
    fc.assert(fc.property(fc.array(op, { maxLength: 60 }), (ops) => {
      const { a, b, loc, plant } = pair();
      const c = new Y.Doc();
      sync(a, b, c);
      const docs = [a, b, c], users = [A, B, ctx('chris')];
      const hist = docs.map((d, i) => new S.CommandHistory(users[i]!));
      for (const o of ops) {
        const d = docs[o.who]!, u = users[o.who]!, h = hist[o.who]!;
        const pages = [...S.readIndex(d).pages.keys()].sort();
        const page = pages[o.n % Math.max(pages.length, 1)];
        if (o.what === 0) h.push(S.createPage(d, u, { locationId: loc, name: `${o.n}` }).applied);
        else if (o.what === 1) h.push(S.setValue(d, u, { kind: 'locations', id: loc, field: 'tag' }, `+S${o.n}`));
        else if (o.what === 2 && page) h.push(S.deleteEntity(d, u, 'pages', page));
        else if (o.what === 3 && page) h.push(S.moveEntity(d, u, 'pages', page, { beforeId: pages[0]! === page ? pages.at(-1)! : pages[0]! }));
        else if (o.what === 4) h.undo();
        else if (o.what === 5) h.redo();
        else h.push(S.createLocation(d, u, { plantId: plant, tag: `+L${o.n}`, name: '' }).applied);
        if (o.sync) sync(docs[o.n % 3]!, docs[(o.n + 1) % 3]!);
      }
      sync(a, b, c);
      const json = docs.map((d) => JSON.stringify(S.exportDoc(d, 'index'), (_, v: unknown) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1))) : v));
      expect(json[1]).toBe(json[0]);
      expect(json[2]).toBe(json[0]);
      expect(S.readIndex(a).invalid).toEqual([]);
      expect(S.buildTree(S.readIndex(a))).toEqual(S.buildTree(S.readIndex(c)));
    }), { numRuns: 150 });
  });
});

describe('Rechte und Dokumentnamen', () => {
  it('Prüfer und Leser dürfen nicht bearbeiten', () => {
    expect(S.ROLES.filter((r) => S.can(r, 'edit'))).toEqual(['admin', 'editor']);
    expect(S.ROLES.filter((r) => S.can(r, 'approve'))).toEqual(['admin', 'reviewer']);
    expect(S.can(null, 'read')).toBe(false);
    expect(S.can('toString' as never, 'read')).toBe(false);
  });
  it('weist abweichende Dokumentnamen ab', () => {
    const id = S.newId();
    expect(S.parseDocName(`p/${id}/index`)).toEqual({ projectId: id, type: 'index' });
    for (const bad of ['', 'index', `p/${id}`, `p/${id}/index/x`, `p/../index`, `p/${id}/page`, `p/${id}/page/x`, `P/${id}/index`, `p/${id}/derived/${id}`])
      expect(S.parseDocName(bad), bad).toBeNull();
  });
});
