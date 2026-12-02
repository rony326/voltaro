import { expect, it } from 'vitest';
import { chipRow, quickTarget, shouldOpenAfterInsert } from '../src/editor/quick-menu';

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
