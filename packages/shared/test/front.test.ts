import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import * as Y from 'yjs';
import * as S from '../src';
import { A, plant } from './plant';

/** Schrankfront als eigene Seitenart mit Massstab, Gehäusen und Ausschnitten (Schemaversion 15). */
const fixture = () => S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v14.voltaro', import.meta.url))));

/** Objekt von Hand anlegen; Befehle dafür folgen später. */
const put = (doc: Y.Doc, kind: S.EntityKind, fields: Record<string, unknown>) => {
  const id = S.newId();
  doc.getMap(kind).set(id, new Y.Map(Object.entries(fields)));
  return id;
};

describe('Front, Schemaversion 15', () => {
  it('kennt die Seitenart und die Massstäbe', () => {
    expect(S.PAGE_TYPES).toContain('front');
    expect(S.PAGE_TYPE_NAMES.front).toBe('Front');
    expect(S.PAGE_SCALES).toEqual([1, 2, 5, 10]);
    expect([S.readPageScale(5), S.readPageScale(3), S.readPageScale(undefined), S.readPageScale('5')]).toEqual([5, 1, 1, 1]);
  });

  it('gibt jeder Seite ihren Massstab, ohne gültige Angabe 1', () => {
    const p = plant();
    const loc = p.s1.id;
    const front = S.createPage(p.index, A, { locationId: loc, name: 'Tür', type: 'front' }).id;
    const read = () => S.readIndex(p.index).pages.get(front)!;
    expect([read().type, read().scale]).toEqual(['front', 5]);
    S.setPlain(p.index, A, { kind: 'pages', id: front, field: 'scale' }, 10);
    expect(read().scale).toBe(10);
    // Ein ungültig gespeicherter Wert (fremder Stand) wird beim Lesen übergangen.
    (p.index.getMap('pages').get(front) as Y.Map<unknown>).set('scale', 3);
    expect([read().scale, S.readIndex(p.index).invalid]).toEqual([1, []]);
  });

  it('beachtet den Massstab nur auf einer Front: andere Seiten lesen immer 1', () => {
    const p = plant();
    const page = S.createPage(p.index, A, { locationId: p.s1.id, name: 'Plan' }).id;
    (p.index.getMap('pages').get(page) as Y.Map<unknown>).set('scale', 5);
    expect(S.readIndex(p.index).pages.get(page)!.scale).toBe(1);
  });

  it('prüft Gehäuse', () => {
    const ok = (more: Record<string, unknown>) => S.KINDS.panels.plain.safeParse({ pos: [0, 0], w: 80000, h: 60000, kind: 'door', ...more }).success;
    expect([ok({}), ok({ kind: 'plate' }), ok({ kind: 'enclosure' })]).toEqual([true, true, true]);
    expect([ok({ w: 0 }), ok({ h: 249 }), ok({ w: 1_000_001 }), ok({ w: 250.5 }), ok({ kind: 'x' })]).toEqual([false, false, false, false, false]);
    expect([S.KINDS.panels.doc, S.KINDS.panels.mv, S.KIND_NAMES.panels]).toEqual(['page', [], 'Gehäuse']);
  });

  it('prüft Ausschnitte', () => {
    const ok = (more: Record<string, unknown>) => S.KINDS.cutouts.plain.safeParse({ pos: [0, 0], w: 2250, h: 2250, shape: 'round', ...more }).success;
    expect([ok({}), ok({ shape: 'rect' })]).toEqual([true, true]);
    expect([ok({ w: 0 }), ok({ shape: 'x' }), ok({ pos: [0] })]).toEqual([false, false, false]);
    expect([S.KINDS.cutouts.doc, S.KINDS.cutouts.mv, S.KIND_NAMES.cutouts]).toEqual(['page', [], 'Ausschnitt']);
  });

  it('behält Gehäuse und Ausschnitte in der Projektdatei und im Vergleich', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const before = S.readProjectFile(S.writeProjectFile(p.docs(), 'vorher', new Date(0))).docs;
    const panel = put(page.doc, 'panels', { pos: [0, 0], w: 80000, h: 60000, kind: 'door' });
    const cutout = put(page.doc, 'cutouts', { pos: [1000, 1000], w: 2250, h: 2250, shape: 'round' });
    const after = S.readProjectFile(S.writeProjectFile(p.docs(), 'nachher', new Date(0))).docs;
    const doc = after.pages.get(page.id)!;
    expect([doc.getMap('panels').has(panel), doc.getMap('cutouts').has(cutout)]).toEqual([true, true]);
    const changes = S.compareStates(before, after).changes.map((c) => [c.kind, c.change, c.label]);
    expect(changes).toEqual([['panels', 'added', 'Türe (Seite 1 +S1)'], ['cutouts', 'added', 'Ausschnitt rund (Seite 1 +S1)']]);
    // Art und Form erscheinen deutsch, nicht als gespeicherter Wert.
    const earlier = S.readProjectFile(S.writeProjectFile(after, 'davor', new Date(0))).docs;
    (doc.getMap('panels').get(panel) as Y.Map<unknown>).set('kind', 'plate');
    (doc.getMap('cutouts').get(cutout) as Y.Map<unknown>).set('shape', 'rect');
    const later = S.readProjectFile(S.writeProjectFile(after, 'später', new Date(0))).docs;
    const fields = S.compareStates(earlier, later).changes.map((c) => [c.label, c.fields.map((f) => [f.field, f.before, f.after])]);
    expect(fields).toEqual([['Montageplatte (Seite 1 +S1)', [['kind', 'Türe', 'Montageplatte']]], ['Ausschnitt eckig (Seite 1 +S1)', [['shape', 'rund', 'eckig']]]]);
  });

  it('liest Version 14 unverändert: Alle Seiten haben Massstab 1', () => {
    const { docs } = fixture();
    const index = S.readIndex(docs.index);
    expect([index.invalid, index.schemaVersion, S.SCHEMA_VERSION, S.MIN_CLIENT_SCHEMA]).toEqual([[], 15, 15, 6]);
    expect(docs.pages.size).toBeGreaterThan(0);
    expect([...index.pages.values()].map((x) => x.scale)).toEqual([1, 1]);
    for (const doc of docs.pages.values()) expect(S.readPage(doc).invalid).toEqual([]);
    expect(S.MIGRATIONS[14]).toBeTypeOf('function');
  });
});
