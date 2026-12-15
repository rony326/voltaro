import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import * as Y from 'yjs';
import { strToU8, zipSync } from 'fflate';
import * as S from '../src';

const ctx: S.CommandContext = { userId: 'anna', now: () => 5 };
function sample() {
  const doc = new Y.Doc();
  S.initIndexDoc(doc);
  const plant = S.createPlant(doc, ctx, { tag: '=A1', name: 'Halle' }).id;
  const loc = S.createLocation(doc, ctx, { plantId: plant, tag: '+S1', name: 'S' }).id;
  S.createPage(doc, ctx, { locationId: loc, name: 'Auto' });
  S.createPage(doc, ctx, { locationId: loc, name: 'Fix', number: '7a' });
  return doc;
}
const zip = (manifest: unknown, project: unknown) => zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest)), 'project.json': strToU8(JSON.stringify(project)) });
const manifest = { format: S.APP.id, schemaVersion: S.SCHEMA_VERSION, projectName: 'P', exportedAt: '' };

describe('Projektdatei', () => {
  it('übersteht Export und Import samt Fixierung und offenen Konflikten', () => {
    const doc = sample(), other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    const id = [...S.readIndex(doc).plants.keys()][0]!;
    S.setValue(doc, ctx, { kind: 'plants', id, field: 'tag' }, '=X');
    S.setValue(other, ctx, { kind: 'plants', id, field: 'tag' }, '=Y');
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
    const result = S.readProjectFile(S.writeProjectFile(S.emptyProjectDocs(doc), 'Test', new Date(0)));
    expect(result.projectName).toBe('Test');
    expect(S.readIndex(result.docs.index)).toEqual(S.readIndex(doc));
    expect(S.readIndex(result.docs.index).plants.get(id)!.tag.conflict).toBe(true);
  });
  it('bewahrt unbekannte Felder', () => {
    const doc = sample();
    const [id, entity] = [...doc.getMap<Y.Map<unknown>>('pages')][0]!;
    entity.set('zukunft', 'x');
    const back = S.readProjectFile(S.writeProjectFile(S.emptyProjectDocs(doc), 'T', new Date(0))).docs.index;
    expect(back.getMap<Y.Map<unknown>>('pages').get(id)!.get('zukunft')).toBe('x');
  });
  it('lehnt defekte, fremde und neuere Dateien verständlich ab', () => {
    const data = S.exportDoc(sample(), 'index');
    const bad: Uint8Array[] = [
      new Uint8Array([1, 2, 3]), zipSync({}), zip({ ...manifest, format: 'x' }, data), zip({ ...manifest, schemaVersion: 99 }, data),
      zip(manifest, { plants: {} }), zip(manifest, { ...data, plants: { '../x': { order: 'a0' } } }),
      zip(manifest, { ...data, plants: { [S.newId()]: { order: 'a0', tag: [{ v: 5 }] } } }),
    ];
    for (const b of bad) expect(() => S.readProjectFile(b)).toThrow(S.ProjectFileError);
  });
  it('lehnt übergrossen Inhalt ab', () => {
    const big = zipSync({ 'manifest.json': strToU8('{}'), 'x.bin': new Uint8Array(S.FILE_LIMITS.entryBytes + 1) });
    expect(() => S.readProjectFile(big)).toThrow(/zu gross/);
  });
  it('führt Migrationen der Reihe nach aus', () => {
    const steps = { 1: (d: Record<string, unknown>) => ({ ...d, a: 1 }), 2: (d: Record<string, unknown>) => ({ ...d, b: (d.a as number) + 1 }) };
    expect(S.migrate({}, 1, 3, steps)).toEqual({ a: 1, b: 2 });
    expect(() => S.migrate({}, 1, 4, steps)).toThrow(/Version 3/);
  });
  it('liest Version 6', () => {
    const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v6.voltaro', import.meta.url))));
    expect(S.readIndex(docs.index).invalid).toEqual([]);
    expect(S.readIndex(docs.index).railSets.size).toBe(0);
    for (const doc of docs.pages.values()) expect([S.readPage(doc).invalid, S.readPage(doc).rails.size]).toEqual([[], 0]);
  });
  it('hebt Version 14 auf die aktuelle Version 15', () => {
    const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v14.voltaro', import.meta.url))));
    const index = S.readIndex(docs.index);
    expect([S.SCHEMA_VERSION, index.schemaVersion, index.invalid]).toEqual([15, 15, []]);
    expect(S.migrate({}, 14)).toEqual({});
    for (const doc of docs.pages.values()) expect(S.readPage(doc).invalid).toEqual([]);
  });
  it('prüft Schienensätze', () => {
    const plain = (entries: unknown[]) => S.KINDS.railSets.plain.safeParse({ order: 'a0', entries }).success;
    expect(plain([{ name: 'L1', style: 'solid', tap: 'dot' }])).toBe(true);
    expect([plain([]), plain(Array(11).fill({ name: 'L1', style: 'solid', tap: 'dot' })), plain([{ name: 'x'.repeat(101), style: 'solid', tap: 'dot' }]), plain([{ name: 'L1', style: 'wave', tap: 'dot' }])]).toEqual([false, false, false, false]);
  });
});
