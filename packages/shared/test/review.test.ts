import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '../src';

let clock = 1000;
const ctx = (userId: string): S.CommandContext => ({ userId, now: () => ++clock });
const A = ctx('anna');
const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`)!;

function plant() {
  const index = new Y.Doc();
  S.initDoc(index);
  const docs = S.emptyProjectDocs(index);
  const plantId = S.createPlant(index, A, { tag: '=A1', name: 'Halle' }).id;
  const cabinet = (tag: string) => {
    const id = S.createLocation(index, A, { plantId, tag, name: `Schrank ${tag}` }).id;
    const doc = new Y.Doc();
    docs.locations.set(id, doc);
    return { id, doc };
  };
  const s1 = cabinet('+S1'), s2 = cabinet('+S2');
  const page = (cab: typeof s1, number: string) => {
    const pageId = S.createPage(index, A, { locationId: cab.id, name: `Seite ${number}`, number }).id;
    const doc = new Y.Doc();
    docs.pages.set(pageId, doc);
    const target = { indexDoc: index, locationDoc: cab.doc, pageDoc: doc, locationId: cab.id, pageId };
    const place = (symbol: string, x: number, y: number) => S.insertFragment(target, A, S.symbolFragment(lib(symbol)), [x * 100, y * 100]).ids[0]!;
    const device = (id: string) => S.readPage(doc).placements.get(id)!.deviceId!;
    return { id: pageId, doc, place, device, cab };
  };
  return { docs, index, s1, s2, page };
}
const copy = (d: Y.Doc) => { const c = new Y.Doc(); Y.applyUpdate(c, Y.encodeStateAsUpdate(d)); return c; };
const freeze = (d: S.ProjectDocs): S.ProjectDocs => S.readProjectFile(S.writeProjectFile(d, 'P', new Date(Date.UTC(2026, 0, 1)))).docs;
const tagOf = (doc: Y.Doc, id: string) => S.readDevices(doc).get(id)!.tag.value;

describe('Schrankinhalt', () => {
  it('ändert sich nur durch Seiten, Betriebsmittel und Struktureinträge dieses Schranks', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), b = p.page(p.s2, '1');
    const f = a.place('ls-1p', 60, 60);
    const before = S.cabinetContent(p.docs, p.s1.id);
    expect(S.cabinetContent(freeze(p.docs), p.s1.id)).toBe(before);
    b.place('ls-1p', 60, 60);
    S.createPotential(p.index, A, 'L1');
    expect(S.cabinetContent(p.docs, p.s1.id)).toBe(before);
    S.setValue(p.s1.doc, A, { kind: 'devices', id: a.device(f), field: 'tag' }, '-F9');
    expect(S.cabinetContent(p.docs, p.s1.id)).not.toBe(before);
  });
  it('behandelt ein fehlendes Dokument wie ein leeres', () => {
    const p = plant();
    p.page(p.s1, '1');
    const without = { ...p.docs, locations: new Map(p.docs.locations), pages: new Map<string, Y.Doc>() };
    without.locations.delete(p.s1.id);
    expect(S.cabinetContent(without, p.s1.id)).toBe(S.cabinetContent(p.docs, p.s1.id));
  });
});

describe('Sperren', () => {
  it('umfassen Schrankdokument, eingefrorene und zugeordnete Seiten, auch nach Umhängen', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const derived = new Y.Doc();
    derived.getMap('locks').set(p.s1.id, { snapshotId: S.newId(), label: 'A', approvedAt: '2026-11-30T10:00:00Z', docs: [`loc/${p.s1.id}`, `page/${a.id}`] });
    const locks = S.readLocks(derived);
    expect(locks.get(p.s1.id)!.label).toBe('A');
    S.moveEntity(p.index, A, 'pages', a.id, { parentId: p.s2.id });
    const added = p.page(p.s1, '2');
    expect([...S.lockedDocs(S.readIndex(p.index), locks)].sort()).toEqual([`loc/${p.s1.id}`, `page/${a.id}`, `page/${added.id}`].sort());
  });
  it('verhindern Befehle, bevor etwas geschrieben wird', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const f = a.place('ls-1p', 60, 60);
    const guarded: S.CommandContext = { ...A, guard: (doc) => { if (doc === p.s1.doc) throw new S.LockedError(); } };
    const before = tagOf(p.s1.doc, a.device(f));
    expect(() => S.setValue(p.s1.doc, guarded, { kind: 'devices', id: a.device(f), field: 'tag' }, '-F9')).toThrow(S.LockedError);
    expect(() => S.createDevice(p.s1.doc, guarded, '-F2')).toThrow(S.LockedError);
    expect(tagOf(p.s1.doc, a.device(f))).toBe(before);
    expect(S.readDevices(p.s1.doc).size).toBe(1);
  });
  it('nennen die nächste freie Revisionsbezeichnung', () => {
    expect(S.nextRevision([])).toBe('A');
    expect(S.nextRevision(['A', 'B'])).toBe('C');
    expect(S.nextRevision(['B', 'Sonder'])).toBe('C');
    expect(S.nextRevision(['Z'])).toBe('AA');
  });
});

describe('Vergleich', () => {
  it('meldet hinzugefügte, entfernte und geänderte Objekte mit Kennzeichen', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const f = a.place('ls-1p', 60, 60), k = a.place('ls-1p', 120, 60);
    const before = freeze(p.docs);
    S.setValue(p.s1.doc, A, { kind: 'devices', id: a.device(f), field: 'tag' }, '-F9');
    S.removeElements(a.doc, A, [k]);
    S.createText(a.doc, A, [5000, 5000], 'Neu');
    const result = S.compareStates(before, p.docs);
    const find = (kind: string, change: string) => result.changes.find((c) => c.kind === kind && c.change === change)!;
    expect(find('devices', 'changed').fields).toEqual([{ field: 'tag', before: '-1F2', after: '-F9' }]);
    expect(find('devices', 'changed').label).toBe('-F9');
    expect(find('placements', 'removed').label).toContain('Seite 1');
    expect(find('texts', 'added').label).toContain('Neu');
    expect(result.pages).toHaveLength(1);
    expect(result.pages[0]!.status).toBe('changed');
    expect(result.pages[0]!.added.some((s) => s.t === 'text' && s.text === '-F9')).toBe(true);
    expect(result.pages[0]!.removed.some((s) => s.t === 'text' && s.text === '-1F2')).toBe(true);
    expect(result.pages[0]!.same.length).toBeGreaterThan(0);
  });
  it('ist bei gleichem Stand leer, auch nach neu geschriebenen Einträgen', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const f = a.place('ls-1p', 60, 60);
    const before = freeze(p.docs);
    S.setValue(p.s1.doc, A, { kind: 'devices', id: a.device(f), field: 'tag' }, tagOf(p.s1.doc, a.device(f)));
    expect(S.compareStates(before, p.docs)).toEqual({ changes: [], pages: [] });
  });
  it('beschränkt sich auf einen Schrank und zeigt dort Folgen von Änderungen anderswo', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), b = p.page(p.s2, '1');
    const before = freeze(p.docs);
    b.place('ls-1p', 60, 60);
    expect(S.compareStates(before, p.docs, { location: p.s1.id })).toEqual({ changes: [], pages: [] });
    expect(S.compareStates(before, p.docs, { location: p.s2.id }).changes.length).toBeGreaterThan(0);
    expect(a.id).toBeTruthy();
  });
  it('meldet neue und gelöschte Seiten', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const before = freeze(p.docs);
    S.deleteEntity(p.index, A, 'pages', a.id);
    const b = p.page(p.s1, '2');
    b.place('ls-1p', 60, 60);
    expect(S.compareStates(before, p.docs).pages.map((x) => [x.number, x.status]).sort()).toEqual([['1', 'removed'], ['2', 'added']]);
  });
});

describe('Wiederherstellen', () => {
  const apply = (p: ReturnType<typeof plant>, old: S.ProjectDocs, options: S.RestoreOptions = {}) => {
    for (const step of S.restorePlan(old, p.docs, options)) {
      const target = step.type === 'index' ? p.docs.index : step.type === 'loc' ? p.docs.locations.get(step.id!)! : p.docs.pages.get(step.id!)!;
      S.restoreDoc(target, step, A);
    }
  };
  it('schreibt den alten Stand als neue Änderung und löscht später Hinzugefügtes weich', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const f = a.place('ls-1p', 60, 60);
    S.setValue(p.s1.doc, A, { kind: 'devices', id: a.device(f), field: 'purpose' }, 'Licht');
    const old = freeze(p.docs);
    const parallel = copy(p.s1.doc);
    S.setValue(p.s1.doc, A, { kind: 'devices', id: a.device(f), field: 'tag' }, '-F9');
    S.setValue(p.s1.doc, A, { kind: 'devices', id: a.device(f), field: 'type' }, 'C16');
    const k = a.place('ls-1p', 120, 60);
    S.setValue(p.index, A, { kind: 'pages', id: a.id, field: 'name' }, 'Anders');
    const later = p.page(p.s1, '2');
    S.setSetting(p.index, A, 'field:customer', 'Neu AG');
    apply(p, old);
    expect(S.compareStates(old, p.docs)).toEqual({ changes: [], pages: [] });
    expect(S.readPage(a.doc).placements.has(k)).toBe(false);
    expect(a.doc.getMap('placements').has(k)).toBe(true);
    expect(S.readIndex(p.index).pages.get(later.id)!.deleted).toBe(true);
    // Neue Änderung, kein Zurücksetzen: Ein Stand von vorher überschreibt das Ergebnis nicht.
    Y.applyUpdate(p.s1.doc, Y.encodeStateAsUpdate(parallel));
    expect(tagOf(p.s1.doc, a.device(f))).toBe('-1F2');
    expect(S.readDevices(p.s1.doc).get(a.device(f))!.data?.type?.value ?? '').toBe('');
  });
  it('holt Gelöschtes zurück und lässt andere und gesperrte Schränke unberührt', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), b = p.page(p.s2, '1');
    const f = a.place('ls-1p', 60, 60);
    const g = b.place('ls-1p', 60, 60);
    const old = freeze(p.docs);
    S.removeElements(a.doc, A, [f]);
    S.setValue(p.s2.doc, A, { kind: 'devices', id: b.device(g), field: 'tag' }, '-F7');
    apply(p, old, { location: p.s1.id });
    expect(S.readPage(a.doc).placements.has(f)).toBe(true);
    expect(tagOf(p.s2.doc, b.device(g))).toBe('-F7');
    apply(p, old, { locked: new Set([p.s2.id]) });
    expect(tagOf(p.s2.doc, b.device(g))).toBe('-F7');
    apply(p, old);
    expect(tagOf(p.s2.doc, b.device(g))).toBe('-1F2');
  });
  it('lässt Revisionseinträge stehen', () => {
    const p = plant();
    const old = freeze(p.docs);
    S.setSetting(p.index, A, `rev:${S.newId()}`, { location: p.s1.id, index: 'A', date: '30.11.2026', text: 'Erstausgabe', by: 'Anna' });
    apply(p, old);
    expect(S.readRevisions(p.index, p.s1.id)).toHaveLength(1);
  });
});
