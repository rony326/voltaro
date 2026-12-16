import { describe, expect, it } from 'vitest';
import { emptyPage, FRONT22, LIBRARY, type Placement, type ProjectDevice, type Pt } from '@voltaro/shared';
import { alignPoints, cabinetDevices, DEFAULT_FRONT_GRID, drawnArea, frontLibraries, frontSnap, guideLines, HOLE_22, mmText, mmValue, readFrontGrid } from '../src/editor/front-state';

it('ein Gehäuse spannt sich zwischen zwei Ecken auf, in jeder Richtung, im Raster', () => {
  expect(drawnArea('panel', [10000, 8000], [1000, 2010])).toEqual({ pos: [1000, 2000], w: 9000, h: 6000, kind: 'door' });
  expect(drawnArea('panel', [1000, 1000], [1000, 5000])).toBeNull();
});

it('ein Ausschnitt zieht sich von der Mitte auf; ein Klick setzt eine Bohrung 22,5 mm', () => {
  expect(drawnArea('cutout', [5000, 5000], [5000, 5000])).toEqual({ pos: [5000, 5000], shape: 'round', w: HOLE_22, h: HOLE_22 });
  expect(drawnArea('cutout', [5000, 5000], [3000, 6000])).toEqual({ pos: [5000, 5000], shape: 'rect', w: 4000, h: 2000 });
  expect(drawnArea('cutout', [5000, 5000], [5000, 6000])).toBeNull();
});

it('die Palette einer Front zeigt nur Ansichtssymbole', () => {
  const libs = frontLibraries([{ id: 'basis', name: 'b', symbols: LIBRARY }, { id: 'front22', name: 'f', symbols: FRONT22 }]);
  expect(libs.map((l) => [l.id, l.symbols.length])).toEqual([['front22', FRONT22.length]]);
});

it('Geräte aus dem Schrank: noch nicht auf der Seite, ohne Klemmenleisten, mit Vorschlag', () => {
  const device = (id: string, tag: string, locationId = 'S1', deleted = false): ProjectDevice => ({ id, tag: { value: tag, mode: 'auto', conflict: false, candidates: [] }, deleted, locationId } as unknown as ProjectDevice);
  const main: Record<string, string> = { a: 'basis:notaus-oe@1', b: 'basis:schuetz-spule@1', c: 'basis:taster-s@1', x: 'basis:klemme@1' };
  const model = emptyPage();
  model.placements.set('p', { id: 'p', deviceId: 'c' } as Placement);
  const list = cabinetDevices([device('b', '-K10'), device('a', '-S2'), device('c', '-S1'), device('d', '-K2', 'S2'), device('e', '-H1', 'S1', true), device('x', '-X1')], 'S1', model, (id) => main[id]);
  expect(list.map((d) => [d.device.tag.value, d.suggestions])).toEqual([['-K10', []], ['-S2', ['front22-view:notaus']]]);
});

it('Masse in Millimetern: im Raster von 2,5 mm, positiv, mit Komma oder Punkt', () => {
  expect(['22,5', '22.5', ' 600 ', '0', '-5', '1', 'x', '', '10000.25'].map(mmValue)).toEqual([2250, 2250, 60000, null, null, null, null, null, null]);
  expect([mmText(2250), mmText(60000)]).toEqual(['22,5', '600']);
});

describe('Fluchten auf der Front', () => {
  const model = {
    ...emptyPage(),
    placements: new Map([['a', { id: 'a', pos: [10_000, 20_000] as Pt } as Placement]]),
    cutouts: new Map([['c', { id: 'c', pos: [30_000, 40_000] as Pt, shape: 'round' as const, w: 2250, h: 2250 }]]),
    panels: new Map([['p', { id: 'p', pos: [0, 0] as Pt, w: 80_250, h: 60_000, kind: 'door' as const }]]),
  };

  it('nimmt Geräte, Ausschnitte und Gehäusemitte als Bezug, die bewegten nicht', () => {
    expect(alignPoints(model, new Set())).toEqual([[10_000, 20_000], [30_000, 40_000], [40_125, 30_000]]);
    expect(alignPoints(model, new Set(['a', 'p']))).toEqual([[30_000, 40_000]]);
  });

  it('rastet je Achse einzeln auf den nächsten Bezug in Reichweite, sonst aufs Raster', () => {
    const targets = alignPoints(model, new Set());
    expect(frontSnap([10_600, 33_130], targets, 1000, 250)).toEqual([10_000, 33_250]);
    expect(frontSnap([29_500, 20_900], targets, 1000, 250)).toEqual([30_000, 20_000]);
  });

  it('bleibt im Raster, auch wenn die Gehäusemitte daneben liegt', () => {
    expect(frontSnap([40_300, 5000], alignPoints(model, new Set()), 1000, 250)).toEqual([40_250, 5000]);
  });

  it('rastet ohne Bezug auf das gewählte Raster; der Bezug hat Vorrang', () => {
    expect(frontSnap([12_600, 13_400], [], 0, 1000)).toEqual([13_000, 13_000]);
    expect(frontSnap([10_200, 13_400], [[10_250, 99_000]], 500, 5000)).toEqual([10_250, 15_000]);
  });

  it('bringt beim Gehäuse die Ecke aufs Raster, nicht die Mitte', () => {
    // Mitte 40 125 / 30 000, Ecke 0 / 0: um 2600 gezogen, die Ecke landet auf 3000.
    expect(frontSnap([42_725, 32_600], [], 0, 1000, [2600, 2600])).toEqual([43_125, 33_000]);
  });

  it('liest nur bekannte Rasterweiten', () => {
    expect(readFrontGrid('500')).toBe(500);
    expect([readFrontGrid(null), readFrontGrid('300'), readFrontGrid('x')]).toEqual([DEFAULT_FRONT_GRID, DEFAULT_FRONT_GRID, DEFAULT_FRONT_GRID]);
  });

  it('zeigt Hilfslinien nur, wo der Punkt fluchtet', () => {
    const targets = alignPoints(model, new Set());
    expect(guideLines([10_000, 40_000], targets)).toEqual([{ axis: 0, at: 10_000 }, { axis: 1, at: 40_000 }]);
    expect(guideLines([12_000, 12_000], targets)).toEqual([]);
  });
});
