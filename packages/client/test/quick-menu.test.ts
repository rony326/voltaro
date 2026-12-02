import { describe, expect, it } from 'vitest';
import { chipRow, quickMenuPos, quickTarget, shouldOpenAfterInsert } from '../src/editor/quick-menu';

it('quickTarget: nur Platzierungen mit vorhandenem Betriebsmittel, keine Klemmen', () => {
  const has = (id: string) => id === 'd1';
  expect(quickTarget({ deviceId: 'd1' }, has)).toBe(true);
  expect(quickTarget({ deviceId: 'd2' }, has)).toBe(false);
  expect(quickTarget({ deviceId: 'd1', terminalId: 't1' }, has)).toBe(false);
  expect(quickTarget({}, has)).toBe(false);
  expect(quickTarget(undefined, has)).toBe(false);
});

it('chipRow: höchstens sieben, gewählter Wert immer sichtbar, Hinweis auf weitere', () => {
  const o = ['B10', 'B13', 'B16', 'C10', 'C13', 'C16', 'D16', 'K16', 'C20'];
  expect(chipRow(o, '')).toEqual({ chips: o.slice(0, 7), more: true });
  expect(chipRow(o, 'C13')).toEqual({ chips: o.slice(0, 7), more: true });
  expect(chipRow(o, 'C20')).toEqual({ chips: ['C20', ...o.slice(0, 6)], more: true });
  expect(chipRow(['B10', 'B13'], 'Sonder')).toEqual({ chips: ['Sonder', 'B10', 'B13'], more: false });
  expect(chipRow(undefined, '')).toEqual({ chips: [], more: false });
});

it('shouldOpenAfterInsert: nur ein einzelnes Betriebsmittel, nicht bei Leserecht', () => {
  expect(shouldOpenAfterInsert({ placements: [{ deviceId: 'd' }] }, false)).toBe(true);
  expect(shouldOpenAfterInsert({ placements: [{ deviceId: 'd' }] }, true)).toBe(false);
  expect(shouldOpenAfterInsert({ placements: [{ deviceId: 'd' }, { deviceId: 'e' }] }, false)).toBe(false);
  expect(shouldOpenAfterInsert({ placements: [{ deviceId: 'd', terminalId: 't' }] }, false)).toBe(false);
  expect(shouldOpenAfterInsert({ placements: [{}] }, false)).toBe(false);
});

describe('quickMenuPos', () => {
  // Zeichenfläche: nicht das ganze Fenster, rechts steht die Eigenschaften-Spalte.
  const menu = { width: 300, height: 200 }, area = { left: 400, top: 100, right: 1300, bottom: 900 };
  it('unter dem Symbol, linksbündig, 12 px Abstand', () => {
    expect(quickMenuPos({ left: 500, top: 300, right: 540, bottom: 340 }, menu, area)).toEqual([500, 352]);
  });
  it('über dem Symbol, wenn bis zum unteren Rand der Fläche kein Platz ist', () => {
    expect(quickMenuPos({ left: 500, top: 700, right: 540, bottom: 760 }, menu, area)).toEqual([500, 488]);
  });
  it('am rechten Rand der Fläche geklemmt, nicht am Fenster', () => {
    expect(quickMenuPos({ left: 1250, top: 300, right: 1290, bottom: 340 }, menu, area)).toEqual([996, 352]);
  });
  it('links nicht ausserhalb der Fläche', () => {
    expect(quickMenuPos({ left: 350, top: 300, right: 390, bottom: 340 }, menu, area)[0]).toBe(404);
  });
});
