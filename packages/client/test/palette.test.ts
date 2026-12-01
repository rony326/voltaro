import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { KNX_LIBRARY, LIBRARY, LOXONE_LIBRARY, SYMBOL_FAMILIES, type SymbolDef } from '@voltaro/shared';
import { chosenVariant, entriesOf, groupOpen, noteUsed, readGroups, readUsed, readVariants, readView, recentSymbols, searchLibraries, sectionsOf, writeGroups, writeVariants, writeView, RECENT_SHOWN, RECENT_STORED } from '../src/editor/palette-state';

const library = (id: string, symbols: SymbolDef[]) => ({ id, name: id, symbols });
const all = [library('basis', LIBRARY), library('knx', KNX_LIBRARY), library('loxone', LOXONE_LIBRARY)];
const named = (name: string): SymbolDef => ({ ...LIBRARY[0]!, id: `test:${name}`, name });

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } });
});
afterEach(() => { vi.unstubAllGlobals(); });

it('die Suche findet Symbole aller eingebauten Bibliotheken, die gewählte zuerst', () => {
  expect(searchLibraries(all, 'basis', 'relay extension').map((r) => r.id)).toEqual(['loxone']);
  expect(searchLibraries(all, 'loxone', 'spannungsversorgung').map((r) => r.id)).toContain('knx');
  const hits = searchLibraries([library('a', [named('Melder')]), library('b', [named('Melder')])], 'b', ' MELDER ');
  expect(hits.map((r) => r.id)).toEqual(['b', 'a']);
  expect(searchLibraries(all, 'basis', 'gibtesnicht')).toEqual([]);
});

it('ohne Suchbegriff erscheint nur die gewählte Bibliothek, bei einer Serverbibliothek keine eingebaute', () => {
  expect(searchLibraries(all, 'basis', '  ').map((r) => [r.id, r.symbols.length])).toEqual([['basis', LIBRARY.length]]);
  expect(searchLibraries(all, 'server-1', '')).toEqual([]);
  expect(searchLibraries(all, 'server-1', 'sicherung').map((r) => r.id)).toContain('basis');
});

it('Gruppen behalten die Reihenfolge der Bibliothek', () => {
  const sections = sectionsOf(library('basis', LIBRARY));
  expect(sections[0]!.category).toBe('Schutzorgane');
  expect(sections.reduce((n, s) => n + s.symbols.length, 0)).toBe(LIBRARY.length);
  expect(new Set(sections.map((s) => s.key)).size).toBe(sections.length);
});

it('merkt geklappte Gruppen und übersteht unlesbare Werte', () => {
  expect(groupOpen({}, 'basis/Kontakte', false)).toBe(false);
  writeGroups({ 'basis/Kontakte': true });
  expect(groupOpen(readGroups(), 'basis/Kontakte', false)).toBe(true);
  // Ein Gruppenname wie «constructor» trifft keine geerbte Eigenschaft.
  expect(groupOpen({}, 'constructor', false)).toBe(false);
  for (const raw of ['kaputt', '[1]', '"x"', '{"a":"ja"}']) {
    vi.stubGlobal('localStorage', { getItem: () => raw });
    expect(readGroups()).toEqual({});
    expect(readUsed()).toEqual([]);
  }
  vi.stubGlobal('localStorage', { getItem: () => { throw new Error('gesperrt'); } });
  expect([readGroups(), readUsed()]).toEqual([{}, []]);
});

it('zuletzt verwendet: das neuste zuerst, ohne Doppel und begrenzt', () => {
  for (const id of ['a', 'b', 'a']) noteUsed(id);
  expect(readUsed()).toEqual(['a', 'b']);
  for (let i = 0; i < RECENT_STORED + 5; i++) noteUsed(`s${i}`);
  expect(readUsed()).toHaveLength(RECENT_STORED);
  expect(readUsed()[0]).toBe(`s${RECENT_STORED + 4}`);
});

it('zuletzt verwendet: unbekannte Symbole belegen keinen Platz, Projektsymbole in der neusten Fassung', () => {
  const own = named('Eigenes');
  const project = new Map([['x@2', { ...own, version: 2 }], ['x@1', { ...own, version: 1 }]]);
  const ids = ['fremd:1', own.id, ...LIBRARY.slice(0, 10).map((s) => s.id)];
  const found = recentSymbols(ids, all, project);
  expect(found).toHaveLength(RECENT_SHOWN);
  expect([found[0]!.id, found[0]!.version]).toEqual([own.id, 2]);
  // Eingebaute Symbole immer in der aktuellen Fassung der Bibliothek.
  const old = { ...LIBRARY[0]!, version: 99 };
  expect(recentSymbols([old.id], all, new Map([['o', old]]))).toEqual([LIBRARY[0]]);
});

it('die Ansicht ist ohne brauchbaren Wert «Kacheln» und wird gemerkt', () => {
  expect(readView()).toBe('tiles');
  writeView('list');
  expect(readView()).toBe('list');
  for (const raw of ['kaputt', '"constructor"', '[]']) {
    vi.stubGlobal('localStorage', { getItem: () => raw });
    expect(readView()).toBe('tiles');
  }
});

const family = (id: string) => SYMBOL_FAMILIES.find((f) => f.id === id)!;

it('Ausführungen stehen als ein Eintrag an der Stelle des ersten Symbols, der Rest bleibt', () => {
  const list = LIBRARY.filter((s) => s.category === 'Schutzorgane');
  const entries = entriesOf(list);
  expect(entries.map((e) => e.name)).toEqual(['Leitungsschutzschalter', 'FI-Schutzschalter', 'FI/LS-Schalter', 'Sicherung', 'Motorschutzschalter 3-polig', 'Überlastrelais 3-polig', 'Überspannungsableiter']);
  // Fehlen Symbole eines Bauteils, erscheinen die übrigen einzeln.
  expect(entriesOf([LIBRARY[0]!])).toEqual([LIBRARY[0]]);
});

it('gemerkte Ausführung samt Option; Unbrauchbares ergibt die erste', () => {
  const spd = family('ueberspannung');
  expect(chosenVariant(spd, {}).symbolId).toBe('basis:ueberspannung-1p');
  writeVariants({ ueberspannung: 'basis:ueberspannung-3p-melde' });
  expect(chosenVariant(spd, readVariants())).toMatchObject({ option: true, symbolId: 'basis:ueberspannung-3p-melde', variant: { label: '3P' } });
  expect(chosenVariant(spd, { ueberspannung: 'basis:ls-1p' }).symbolId).toBe('basis:ueberspannung-1p');
  expect(chosenVariant(family('ls'), { ls: 'weg' }).symbolId).toBe('basis:ls-1p');
  for (const raw of ['kaputt', '[]', '{"ls":3}']) {
    vi.stubGlobal('localStorage', { getItem: () => raw });
    expect(readVariants()).toEqual({});
  }
});
