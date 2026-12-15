import { expect, it } from 'vitest';
import type { Connection, Junction, PageModel, Placement, Rail } from '@voltaro/shared';
import { shifted } from '../src/editor/gestures';

const placement = (id: string, x: number): Placement => ({ id, pos: [x, 1000], rot: 0, mirror: false, symbol: 's@1', deviceId: null, locationId: null });
const wire = (id: string, a: string, b: string, routed: 'auto' | null): Connection => ({
  id, a: { placement: a, pin: '1' }, b: { placement: b, pin: '1' }, via: [[500, 2000]], color: '', crossSection: '', number: { value: '', mode: 'auto', conflict: false, candidates: [] }, splitFrom: null, routed,
});
const model = (): PageModel => ({
  placements: new Map(['p', 'q', 'r'].map((id, i) => [id, placement(id, i * 1000)])),
  junctions: new Map<string, Junction>([['j', { id: 'j', pos: [3000, 500], railId: 'rail' }]]),
  connections: new Map([['auto', wire('auto', 'p', 'q', 'auto')], ['hand', wire('hand', 'p', 'r', null)], ['both', wire('both', 'p', 'q', null)]]),
  texts: new Map(), rails: new Map<string, Rail>([['rail', { id: 'rail', potentialId: 'pot', y: 500, x1: 0, x2: 9000 }]]), panels: new Map(), cutouts: new Map(), invalid: [],
});

it('verschiebt die Vorschau wie moveElements; selbsttätig geführte Leitungen mit einem bewegten Ende ohne Zwischenpunkte', () => {
  const one = shifted(model(), new Set(['p']), [250, 0]);
  expect(one.placements.get('p')!.pos).toEqual([250, 1000]);
  expect(one.connections.get('auto')!.via).toEqual([]);
  expect(one.connections.get('hand')!.via).toEqual([[500, 2000]]);
  const two = shifted(model(), new Set(['p', 'q']), [250, 500]);
  expect([two.connections.get('auto')!.via, two.connections.get('both')!.via]).toEqual([[[750, 2500]], [[750, 2500]]]);
  // Schiene nur senkrecht, ihr Abgriff folgt in der Höhe.
  const rail = shifted(model(), new Set(['rail']), [250, 500]);
  expect([rail.rails.get('rail')!.y, rail.junctions.get('j')!.pos]).toEqual([1000, [3000, 1000]]);
});

it('Gehäuse und Ausschnitte wandern in der Vorschau mit, nur die gewählten', () => {
  const m = { ...model(), panels: new Map([['g', { id: 'g', pos: [0, 0] as [number, number], w: 1000, h: 1000, kind: 'door' as const }]]), cutouts: new Map([['c', { id: 'c', pos: [500, 500] as [number, number], w: 2250, h: 2250, shape: 'round' as const }]]) };
  const moved = shifted(m, new Set(['g']), [250, 500]);
  expect([moved.panels.get('g')!.pos, moved.cutouts.get('c')!.pos]).toEqual([[250, 500], [500, 500]]);
});
