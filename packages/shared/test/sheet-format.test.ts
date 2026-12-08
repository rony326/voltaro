import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '../src';
import { A, lib } from './plant';

/** Blattformat je Projekt (Entwurf 2026-12-08-blattformat-design.md). */
function project() {
  const index = new Y.Doc();
  S.initDoc(index);
  const plantId = S.createPlant(index, A, { tag: '=A1', name: 'Halle' }).id;
  const cab = { id: S.createLocation(index, A, { plantId, tag: '+S1', name: 'Schrank' }).id, doc: new Y.Doc() };
  const pages = new Map<string, Y.Doc>();
  const page = (number: string, format?: S.PageFormat) => {
    const id = S.createPage(index, A, { locationId: cab.id, name: `Seite ${number}`, number, ...(format ? { format } : {}) }).id;
    pages.set(id, new Y.Doc());
    return id;
  };
  const place = (pageId: string, symbol: string, x: number, y: number) =>
    S.insertFragment({ indexDoc: index, locationDoc: cab.doc, pageDoc: pages.get(pageId)!, locationId: cab.id, pageId }, A, S.symbolFragment(lib(symbol)), [x * 100, y * 100]).ids[0]!;
  const context = (): S.DocContext => {
    const symbols = S.readSymbols(index);
    const models = new Map([...pages].map(([id, d]) => [id, S.readPage(d)]));
    const resolved = S.resolveProject({
      indexDoc: index, index: S.readIndex(index), symbols,
      devices: new Map([...S.readDevices(cab.doc)].map(([id, d]) => [id, { ...d, locationId: cab.id }] as const)),
      terminals: new Map([...S.readTerminals(cab.doc)].map(([id, t]) => [id, { ...t, locationId: cab.id }] as const)),
      extracts: new Map([...models].map(([id, m]) => [id, S.extractPage(m)])),
    });
    return { projectName: 'Anlage', indexDoc: index, project: resolved, symbols, pages: models };
  };
  const fix = (value: unknown) => S.setSetting(index, A, 'sheetFormat', value);
  const formats = () => [...S.readIndex(index).pages.values()].map((p) => [p.number.value, p.format, p.storedFormat]);
  return { index, cab, page, place, context, fix, formats };
}

describe('Blattformat je Projekt', () => {
  it('ohne Einstellung gilt das Format je Seite wie bisher', () => {
    const p = project();
    p.page('1'); p.page('2', 'A4L'); p.page('3', 'A4P');
    expect(S.projectFormat(p.index)).toBeNull();
    expect(p.formats()).toEqual([['1', 'A3L', 'A3L'], ['2', 'A4L', 'A4L'], ['3', 'A4P', 'A4P']]);
  });

  it('mit Einstellung folgen alle Querformat-Seiten dem Projekt; gespeichert bleibt, was war', () => {
    const p = project();
    p.page('1'); p.page('2', 'A4L');
    p.fix('A4L');
    expect(S.projectFormat(p.index)).toBe('A4L');
    expect(p.formats()).toEqual([['1', 'A4L', 'A3L'], ['2', 'A4L', 'A4L']]);
    p.fix('A3L');
    expect(p.formats()).toEqual([['1', 'A3L', 'A3L'], ['2', 'A3L', 'A4L']]);
    // Zurück auf «je Seite»: nichts ist verloren.
    p.fix(null);
    expect(p.formats()).toEqual([['1', 'A3L', 'A3L'], ['2', 'A4L', 'A4L']]);
  });

  it('eine als A4 hoch gespeicherte Seite bleibt A4 hoch, bis sie umgestellt wird', () => {
    const p = project();
    const id = p.page('1', 'A4P');
    p.fix('A3L');
    expect(p.formats()).toEqual([['1', 'A4P', 'A4P']]);
    S.setPlain(p.index, A, { kind: 'pages', id, field: 'format' }, 'A3L');
    p.fix('A4L');
    expect(p.formats()).toEqual([['1', 'A4L', 'A3L']]);
  });

  it('übergeht ungültige Werte, auch A4 hoch als Projektformat', () => {
    const p = project();
    p.page('1', 'A4L');
    for (const bad of ['A4P', 'A5', 7, {}, '']) {
      p.fix(bad);
      expect(S.projectFormat(p.index), JSON.stringify(bad)).toBeNull();
      expect(p.formats()).toEqual([['1', 'A4L', 'A4L']]);
    }
  });

  it('Rückgängig nimmt die Einstellung in einem Schritt zurück', () => {
    const p = project();
    p.page('1');
    const done = p.fix('A4L');
    expect(p.formats()).toEqual([['1', 'A4L', 'A3L']]);
    S.undoCommand(A, done);
    expect(S.projectFormat(p.index)).toBeNull();
    expect(p.formats()).toEqual([['1', 'A3L', 'A3L']]);
  });

  it('sheetFormat: Querformat folgt, A4 hoch nie', () => {
    expect(S.sheetFormat('A3L', 'A4L')).toBe('A4L');
    expect(S.sheetFormat('A4L', 'A3L')).toBe('A3L');
    expect(S.sheetFormat('A4P', 'A3L')).toBe('A4P');
    expect(S.sheetFormat('A4L', null)).toBe('A4L');
  });

  it('erzeugte Blätter nehmen das Projektformat, ohne Einstellung A3 quer', () => {
    const p = project();
    const page = p.page('1');
    p.place(page, 'ls-1p', 50, 50); p.place(page, 'klemme', 50, 100); p.place(page, 'klemme', 60, 100);
    S.setSetting(p.index, A, 'legend:a', { name: 'Quer', categories: ['Schutzorgane'], format: 'A3L', pageRef: false });
    S.setSetting(p.index, A, 'legend:b', { name: 'Hoch', categories: ['Schutzorgane'], format: 'A4P', pageRef: false });
    const sheets = () => S.buildDocumentation(p.context(), {});
    const byPart = () => Object.fromEntries(S.DOC_PARTS.map((part) => [part, [...new Set(sheets().filter((s) => s.part === part).map((s) => s.format))].sort()]).filter(([, f]) => (f as string[]).length));
    const before = byPart();
    for (const part of ['cover', 'toc', 'symbols', 'schematics', 'terminals', 'parts']) expect(before[part], part).toEqual(['A3L']);
    expect(before.legends).toEqual(['A3L', 'A4P']);
    p.fix('A4L');
    const after = byPart();
    for (const part of ['cover', 'toc', 'symbols', 'schematics', 'terminals', 'parts']) expect(after[part], part).toEqual(['A4L']);
    expect(after.legends).toEqual(['A4L', 'A4P']);
    // Gleiche Blattfolge und gleiche Zeichnung: A4 quer wird auf derselben Fläche gezeichnet, nur der Druck ist kleiner.
    expect(S.printScale('A4L')).toBeCloseTo(0.707, 3);
    p.fix(null);
    const plain = sheets();
    p.fix('A4L');
    const fixed = sheets();
    expect(fixed.map((s) => [s.part, s.number, s.name])).toEqual(plain.map((s) => [s.part, s.number, s.name]));
    expect(fixed.filter((s) => s.part !== 'legends').map((s) => s.draw().shapes.length)).toEqual(plain.filter((s) => s.part !== 'legends').map((s) => s.draw().shapes.length));
  });
});
