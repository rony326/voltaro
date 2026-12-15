import { describe, expect, it } from 'vitest';
import { clampSplit, parseSecond, parseSplit, shiftAtPointer, SPLIT_DEFAULT, SPLIT_MAX, SPLIT_MIN, trackShift } from '../src/editor/second-state';

describe('zweites Fenster: gemerkter Zustand', () => {
  it('parseSecond: eine Seitenkennung, sonst keine', () => {
    expect(parseSecond('"abc"')).toBe('abc');
    expect(parseSecond('""')).toBeNull();
    expect(parseSecond('5')).toBeNull();
    expect(parseSecond('kaputt')).toBeNull();
    expect(parseSecond(null)).toBeNull();
  });
  it('Breite bleibt im sinnvollen Bereich, Fremdes ergibt die Mitte', () => {
    expect(clampSplit(0.01)).toBe(SPLIT_MIN);
    expect(clampSplit(0.99)).toBe(SPLIT_MAX);
    expect(clampSplit(NaN)).toBe(SPLIT_DEFAULT);
    expect(parseSplit('0.35')).toBe(0.35);
    expect(parseSplit('"x"')).toBe(SPLIT_DEFAULT);
    expect(parseSplit('kaputt')).toBe(SPLIT_DEFAULT);
    expect(parseSplit(null)).toBe(SPLIT_DEFAULT);
  });
});

describe('Umschalttaste am Zeiger', () => {
  it('folgt dem letzten Zeigerereignis', () => {
    const listeners = new Map<string, (e: Event) => void>();
    const target = { addEventListener: (t: string, f: (e: Event) => void) => { listeners.set(t, f); }, removeEventListener: (t: string) => { listeners.delete(t); } };
    const off = trackShift(target);
    expect(shiftAtPointer()).toBe(false);
    listeners.get('pointerdown')!({ shiftKey: true } as unknown as Event);
    expect(shiftAtPointer()).toBe(true);
    listeners.get('pointerup')!({ shiftKey: false } as unknown as Event);
    expect(shiftAtPointer()).toBe(false);
    off();
    expect(listeners.size).toBe(0);
  });
});
