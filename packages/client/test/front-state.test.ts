import { expect, it } from 'vitest';
import { emptyPage, FRONT22, LIBRARY, type Placement, type ProjectDevice } from '@voltaro/shared';
import { cabinetDevices, drawnArea, frontLibraries, HOLE_22, mmText, mmValue } from '../src/editor/front-state';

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
