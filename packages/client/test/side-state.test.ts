import { expect, it } from 'vitest';
import { closeRight, DEFAULT_SIDE, parseSide, showTab, toggleLeft, workClass } from '../src/editor/side-state';

it('beide Seitenbereiche sind voreingestellt eingeklappt', () => {
  expect(DEFAULT_SIDE).toEqual({ left: false, right: false, tab: 'properties' });
});

it('parseSide: gespeicherte Werte, bei Fehlern die Voreinstellung', () => {
  expect(parseSide('{"left":true,"right":true,"tab":"checks"}')).toEqual({ left: true, right: true, tab: 'checks' });
  expect(parseSide('{"left":1,"tab":"x"}')).toEqual(DEFAULT_SIDE);
  expect(parseSide('kaputt')).toEqual(DEFAULT_SIDE);
  expect(parseSide(null)).toEqual(DEFAULT_SIDE);
});

it('showTab klappt rechts aus und wählt den Reiter; gleicher Reiter bei offenem Bereich klappt ein', () => {
  const open = showTab(DEFAULT_SIDE, 'comments');
  expect(open).toEqual({ left: false, right: true, tab: 'comments' });
  expect(showTab(open, 'checks')).toEqual({ left: false, right: true, tab: 'checks' });
  expect(showTab(open, 'comments', { toggle: true })).toEqual({ left: false, right: false, tab: 'comments' });
  expect(showTab(open, 'comments')).toEqual(open);
});

it('closeRight und toggleLeft ändern nur ihre Seite', () => {
  expect(closeRight({ left: true, right: true, tab: 'checks' })).toEqual({ left: true, right: false, tab: 'checks' });
  expect(toggleLeft(DEFAULT_SIDE)).toEqual({ left: true, right: false, tab: 'properties' });
});

it('workClass: schmale Ansicht zeigt alles offen', () => {
  expect(workClass(DEFAULT_SIDE, false)).toBe('work drawing-open');
  expect(workClass({ left: true, right: true, tab: 'checks' }, false)).toBe('work drawing-open left-open right-open');
  expect(workClass(DEFAULT_SIDE, true)).toBe('work drawing-open left-open right-open');
});
