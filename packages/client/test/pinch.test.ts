import { expect, it } from 'vitest';
import { fitScale, minScale, pinch, SCALE_LIMITS, WHEEL_ZOOM, wheelScale } from '../src/editor/pinch';

const view = { x: 100, y: 50, scale: 0.1 };
/** Blattpunkt unter einem Bildschirmpunkt. */
const under = (v: typeof view, [sx, sy]: [number, number]) => [v.x + sx / v.scale, v.y + sy / v.scale];

it('hält den Blattpunkt unter der Mitte der Finger, beim Spreizen und Verschieben', () => {
  const from: [[number, number], [number, number]] = [[100, 200], [300, 200]];
  const to: [[number, number], [number, number]] = [[80, 260], [400, 260]];
  const next = pinch(view, from, to);
  expect(next.scale).toBeCloseTo(0.1 * (320 / 200));
  expect(under(next, [240, 260])[0]).toBeCloseTo(under(view, [200, 200])[0]!);
  expect(under(next, [240, 260])[1]).toBeCloseTo(under(view, [200, 200])[1]!);
});

it('verschiebt nur, wenn der Abstand gleich bleibt', () => {
  const next = pinch(view, [[100, 100], [200, 100]], [[130, 140], [230, 140]]);
  expect(next.scale).toBe(0.1);
  expect([next.x, next.y]).toEqual([100 - 30 / 0.1, 50 - 40 / 0.1]);
});

it('begrenzt den Massstab und übersteht zusammenfallende Finger', () => {
  expect(pinch(view, [[0, 0], [10, 0]], [[0, 0], [1000, 0]]).scale).toBe(0.5);
  expect(pinch(view, [[0, 0], [1000, 0]], [[0, 0], [1, 0]]).scale).toBe(0.005);
  expect(pinch(view, [[5, 5], [5, 5]], [[0, 0], [50, 0]])).toEqual(view);
  expect(Number.isFinite(pinch(view, [[0, 0], [10, 0]], [[7, 7], [7, 7]]).scale)).toBe(true);
});

it('zoomt beim Spreizen auf dem Trackpad (Strg + Rad) viel feiner als beim Mausrad nötig', () => {
  expect(wheelScale(0.1, 100, false)).toBeCloseTo(0.1 * Math.exp(-100 * WHEEL_ZOOM.wheel));
  expect(wheelScale(0.1, -5, true)).toBeCloseTo(0.1 * Math.exp(5 * WHEEL_ZOOM.pinch));
  expect(wheelScale(0.1, -5, true)).toBeGreaterThan(wheelScale(0.1, -5, false));
  expect(wheelScale(0.4, -10_000, false)).toBe(0.5);
  expect(wheelScale(0.01, 10_000, false)).toBe(0.005);
});

it('die kleinste Vergrösserung reicht immer bis zum ganzen Blatt, auch auf einer Front 1:10', () => {
  // A3 quer 1:10 auf 1100 × 700 Bildpunkten: eingepasst kleiner als die feste Grenze.
  const fit = fitScale({ w: 1100, h: 700 }, { width: 420000, height: 297000 });
  expect(fit).toBeLessThan(SCALE_LIMITS.min);
  const min = minScale(fit);
  expect(min).toBe(fit);
  // Ein Radschritt aus dem eingepassten Blatt springt nicht auf die feste Grenze, und Wegzoomen bleibt beim ganzen Blatt.
  expect(wheelScale(fit, -1, false, min)).toBeCloseTo(fit * Math.exp(WHEEL_ZOOM.wheel));
  expect(wheelScale(fit, 1000, false, min)).toBe(fit);
  const start = { x: 0, y: 0, scale: fit };
  expect(pinch(start, [[0, 0], [200, 0]], [[0, 0], [100, 0]], min).scale).toBe(fit);
  // Stromlaufplan A3 quer: wie bisher die feste Grenze.
  expect(minScale(fitScale({ w: 1100, h: 700 }, { width: 42000, height: 29700 }))).toBe(SCALE_LIMITS.min);
});
