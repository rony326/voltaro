import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '../src';

let clock = 1000;
const ctx = (userId: string): S.CommandContext => ({ userId, now: () => ++clock });
const A = ctx('anna'), B = ctx('beat');
const sync = (...docs: Y.Doc[]) => { for (let i = 0; i < 2; i++) for (const x of docs) for (const y of docs) if (x !== y) Y.applyUpdate(y, Y.encodeStateAsUpdate(x), 'remote'); };
const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`)!;

describe('Vorschläge für Kenndaten', () => {
  it('Leitungsschutzschalter: B und C je acht Stufen, dazu D16 und K16', () => {
    for (const id of ['ls-1p', 'ls-3p']) {
      const list = S.ratingSuggestions(`basis:${id}@1`);
      expect(list).toHaveLength(18);
      expect(list.slice(0, 8)).toEqual(['B6', 'B10', 'B13', 'B16', 'B20', 'B25', 'B32', 'B40']);
      expect(list).toContain('C13');
      expect(list.slice(-2)).toEqual(['D16', 'K16']);
    }
  });
  it('FI: fünf Kombinationen mit je drei Typen', () => {
    const list = S.ratingSuggestions('basis:fi-4p@1');
    expect(list).toHaveLength(15);
    expect(list[0]).toBe('25 A / 30 mA / Typ A');
    expect(list).toContain('63 A / 300 mA / Typ B');
  });
  it('FI/LS: sechs Werte', () => {
    expect(S.ratingSuggestions('basis:fils-2p@3')).toEqual(['B10 / 30 mA / Typ A', 'B13 / 30 mA / Typ A', 'B16 / 30 mA / Typ A', 'C10 / 30 mA / Typ A', 'C13 / 30 mA / Typ A', 'C16 / 30 mA / Typ A']);
  });
  it('Schmelzsicherungen: Bauformen mit gG, NH zusätzlich aM', () => {
    for (const id of ['sicherung', 'sicherung-3p']) {
      const list = S.ratingSuggestions(`basis:${id}@1`);
      expect(list).toContain('Diazed DI gG 2 A');
      expect(list).toContain('Diazed DII gG 25 A');
      expect(list).toContain('Diazed DIII gG 63 A');
      expect(list).toContain('Diazed DIV gG 100 A');
      expect(list).toContain('Neozed D01 gG 13 A');
      expect(list).toContain('Neozed D03 gG 100 A');
      expect(list).toContain('NH00 gG 160 A');
      expect(list).toContain('NH0 gG 6 A');
      expect(list).toContain('NH3 aM 630 A');
      expect(list).not.toContain('Diazed DII aM 16 A');
      expect(list).not.toContain('Neozed D02 aM 25 A');
      expect(new Set(list).size).toBe(list.length);
      // 7+7+3+2 Diazed, 6+5+2 Neozed, 13+13+7+8+4 NH, NH je gG und aM
      expect(list).toHaveLength(19 + 13 + 2 * (13 + 13 + 7 + 8 + 4));
    }
  });
  it('liefert für andere Symbole nichts, auch nicht für verwendete Werte', () => {
    expect(S.ratingSuggestions('basis:schuetzspule@1')).toEqual([]);
    expect(S.ratingSuggestions('basis:schuetzspule@1', ['X'])).toEqual([]);
  });
  it('hängt verwendete Werte an, ohne Doppelte und in stabiler Reihenfolge', () => {
    const plain = S.ratingSuggestions('basis:ls-1p@1');
    const list = S.ratingSuggestions('basis:ls-1p@1', ['C16', 'Eigener Wert', 'Eigener Wert', 'A1', '']);
    expect(list).toEqual([...plain, 'Eigener Wert', 'A1']);
    expect(S.ratingSuggestions('basis:ls-1p@1', ['A1', 'Eigener Wert'])).toEqual([...plain, 'A1', 'Eigener Wert']);
  });
});

describe('Kenndaten in Schritten', () => {
  const all = (key: string): string[] => {
    const out: string[] = [];
    const walk = (picks: string[]) => {
      const options = S.ratingStepOptions(key, picks);
      if (!options) { out.push(S.composeRating(key, picks)); return; }
      for (const o of options) walk([...picks, o]);
    };
    walk([]);
    return out;
  };
  it('Schritte je Symbolart', () => {
    expect(S.ratingSteps('basis:ls-1p@1')!.map((s) => s.options)).toEqual([['B', 'C', 'D', 'K'], ['6', '10', '13', '16', '20', '25', '32', '40']]);
    expect(S.ratingSteps('basis:ls-3p@1')!).toHaveLength(2);
    expect(S.ratingSteps('basis:fi-4p@1')!.map((s) => s.options)).toEqual([['25 A', '40 A', '63 A'], ['30 mA', '300 mA'], ['A', 'F', 'B']]);
    expect(S.ratingSteps('basis:fils-2p@3')!.map((s) => s.options)).toEqual([['B', 'C'], ['10', '13', '16']]);
    const fuse = S.ratingSteps('basis:sicherung@1')!;
    expect(fuse).toHaveLength(3);
    expect(fuse[0]!.options).toContain('Diazed DI');
    expect(fuse[1]!.options).toEqual(['gG', 'aM']);
  });
  it('setzt die Wahl zusammen', () => {
    expect(S.composeRating('basis:ls-1p@1', ['B', '16'])).toBe('B16');
    expect(S.composeRating('basis:fi-4p@1', ['40 A', '300 mA', 'B'])).toBe('40 A / 300 mA / Typ B');
    expect(S.composeRating('basis:fils-2p@3', ['C', '13'])).toBe('C13 / 30 mA / Typ A');
    expect(S.composeRating('basis:sicherung@1', ['NH00', 'aM', '160'])).toBe('NH00 aM 160 A');
    expect(S.composeRating('basis:ls-1p@1', ['B'])).toBe('');
  });
  it('fremde Symbole haben keine Schritte', () => {
    expect(S.ratingSteps('basis:schuetzspule@1')).toBeNull();
    expect(S.ratingStepOptions('basis:schuetzspule@1', [])).toBeNull();
  });
  it('die Schritte ergeben genau die Vorschläge', () => {
    for (const key of ['basis:ls-1p@1', 'basis:ls-3p@1', 'basis:fi-4p@1', 'basis:fils-2p@3', 'basis:sicherung@1', 'basis:sicherung-3p@1']) {
      expect(all(key).sort()).toEqual(S.ratingSuggestions(key).sort());
    }
  });
});

describe('Kenndaten am Betriebsmittel', () => {
  it('ist ein Angabefeld mit Namen, Legendenspalte und Stücklistenspalte', () => {
    expect(S.DEVICE_DATA).toContain('rating');
    expect(S.FIELD_NAMES.rating).toBe('Kenndaten');
    expect(S.LEGEND_FIELD_NAMES.rating).toBe('Kenndaten');
    expect(S.legendColumn('rating')).toEqual({ field: 'rating', label: 'Kenndaten', width: 22 });
    expect(S.isLazyField('devices', 'rating')).toBe(true);
  });

  function sheet() {
    const index = new Y.Doc(), loc = new Y.Doc(), page = new Y.Doc();
    S.initDoc(index);
    const plantId = S.createPlant(index, A, { tag: '=A', name: '' }).id;
    const locationId = S.createLocation(index, A, { plantId, tag: '+S', name: '' }).id;
    const pageId = S.createPage(index, A, { locationId, name: '' }).id;
    const target = { indexDoc: index, locationDoc: loc, pageDoc: page, locationId, pageId };
    const id = S.insertFragment(target, A, S.symbolFragment(lib('ls-1p')), [5000, 5000]).ids[0]!;
    const deviceId = S.readPage(page).placements.get(id)!.deviceId!;
    return { index, loc, page, locationId, pageId, target, id, deviceId };
  }
  const contextOf = (s: ReturnType<typeof sheet>): S.DocContext => {
    const symbols = S.readSymbols(s.index);
    const project = S.resolveProject({ indexDoc: s.index, index: S.readIndex(s.index), symbols, devices: new Map([...S.readDevices(s.loc)].map(([id, d]) => [id, { ...d, locationId: s.locationId }])), extracts: new Map([[s.pageId, S.extractPage(S.readPage(s.page))]]) });
    return { projectName: '', indexDoc: s.index, project, symbols, pages: new Map() };
  };

  it('gleichzeitige Eingabe ergibt einen Konflikt, nichts geht verloren', () => {
    const s = sheet();
    const other = new Y.Doc();
    sync(s.loc, other);
    S.setValue(s.loc, A, { kind: 'devices', id: s.deviceId, field: 'rating' }, 'B16');
    S.setValue(other, B, { kind: 'devices', id: s.deviceId, field: 'rating' }, 'C13');
    sync(s.loc, other);
    const v = S.readDevices(s.loc).get(s.deviceId)!.data!.rating!;
    expect(v.conflict).toBe(true);
    expect(v.candidates.map((c) => c.v).sort()).toEqual(['B16', 'C13']);
    expect(S.readDevices(other).get(s.deviceId)!.data!.rating).toEqual(v);
  });

  it('bleibt beim Kopieren und Einfügen erhalten, auch in ein anderes Projekt', () => {
    const s = sheet();
    S.setValue(s.loc, A, { kind: 'devices', id: s.deviceId, field: 'rating' }, 'C13');
    const model = S.readPage(s.page);
    const fragment = S.extractFragment(model, S.readSymbols(s.index), [s.id], S.readDevices(s.loc));
    expect(S.fragmentSchema.parse(JSON.parse(JSON.stringify(fragment))).data).toBeTruthy();
    const t = sheet();
    const copied = S.insertFragment(t.target, A, fragment, [9000, 5000]).ids[0]!;
    const copy = S.readPage(t.page).placements.get(copied)!.deviceId!;
    expect(S.readDevices(t.loc).get(copy)!.data!.rating!.value).toBe('C13');
  });

  it('erscheint in der Stückliste und als Legendenspalte', () => {
    const s = sheet();
    S.setValue(s.loc, A, { kind: 'devices', id: s.deviceId, field: 'rating' }, 'C13');
    const context = contextOf(s);
    const parts = S.partsList(context, s.locationId);
    const col = parts.columns.findIndex((c) => c.label === 'Kenndaten');
    expect(col).toBeGreaterThan(-1);
    expect(parts.rows[0]!.cells[col]).toBe('C13');
    S.setSetting(s.index, A, 'legend:x', { name: 'L', categories: ['Schutzorgane'], format: 'A4P', pageRef: false, columns: [{ field: 'tag', label: 'Nr.', width: 20 }, S.legendColumn('rating')] });
    const table = S.legendTable(contextOf(s), s.locationId, S.readLegends(s.index).find((l) => l.id === 'x')!);
    expect(table.rows[0]!.cells[1]).toBe('C13');
  });

  it('ermittelt verwendete Werte je Symbolart aus dem Projekt', () => {
    const s = sheet();
    S.setValue(s.loc, A, { kind: 'devices', id: s.deviceId, field: 'rating' }, 'Sonder 7');
    expect(S.usedRatings(contextOf(s).project, 'basis:ls-1p@1')).toEqual(['Sonder 7']);
    expect(S.usedRatings(contextOf(s).project, 'basis:fi-4p@1')).toEqual([]);
  });
});

describe('quickRatings', () => {
  it('gängige Werte je Symbolart, im Projekt verwendete zuerst, ohne Doppelte', () => {
    expect(S.quickRatings('basis:ls-1p@1', [])).toEqual(['B10', 'B13', 'B16', 'C10', 'C13', 'C16', 'D16']);
    expect(S.quickRatings('basis:fi-2p', [])).toEqual(['25 A / 30 mA / Typ A', '40 A / 30 mA / Typ A', '63 A / 30 mA / Typ A', '40 A / 300 mA / Typ A']);
    expect(S.quickRatings('basis:fils-4p', [])).toEqual(['B13 / 30 mA / Typ A', 'B16 / 30 mA / Typ A', 'C13 / 30 mA / Typ A', 'C16 / 30 mA / Typ A']);
    expect(S.quickRatings('basis:sicherung', [])).toEqual(['Neozed D01 gG 10 A', 'Neozed D01 gG 13 A', 'Neozed D01 gG 16 A', 'Neozed D02 gG 20 A', 'Neozed D02 gG 25 A']);
    expect(S.quickRatings('basis:ls-3p', ['C16', 'B40'])).toEqual(['C16', 'B40', 'B10', 'B13', 'B16', 'C10', 'C13', 'D16']);
  });
  it('jeder gängige Wert steht auch in der Standardliste', () => {
    for (const [key, values] of Object.entries(S.COMMON)) {
      const standard = S.ratingSuggestions(key);
      for (const v of values) expect(standard, `${key} ${v}`).toContain(v);
    }
  });
  it('unbekanntes Symbol: leer', () => { expect(S.quickRatings('basis:klemme', ['X'])).toEqual([]); });
});
