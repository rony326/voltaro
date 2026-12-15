import { expect, it } from 'vitest';
import { PAGE_FORMATS, type Annotation, type Page, type PageModel, type Placement } from '@voltaro/shared';
import { pageRouting } from '../src/editor/routing';

const placement = (x: number, labels?: Placement['labels']): Placement => ({ id: 'k', pos: [x, 10000], rot: 0, mirror: false, symbol: 's@1', deviceId: null, locationId: null, ...(labels ? { labels } : {}) });
const model = (p: Placement): PageModel => ({ placements: new Map([[p.id, p]]), junctions: new Map(), connections: new Map(), texts: new Map(), rails: new Map(), panels: new Map(), cutouts: new Map(), invalid: [] });
const note = (key: string): Annotation => ({ kind: 'info', key, shape: { t: 'text', at: [10300, 10080], text: 'Licht Küche', size: 220, anchor: 'start' } });
const routing = (notes: Annotation[]) => pageRouting(
  { page: { format: PAGE_FORMATS[0] } as Page, model: model(placement(10000)), symbols: new Map(), devices: new Map() },
  new Map(), { get: (id) => (id === 'k' ? notes : undefined) },
);
/** Liegt ein Hindernis über dem Punkt? */
const covers = (boxes: number[][], [x, y]: [number, number]) => boxes.some((b) => b[0]! <= x && x <= b[2]! && b[1]! <= y && y <= b[3]!);

it('der Zweck neben einer Klemme ist ein Hindernis, andere Hinweise nicht', () => {
  const field = routing([note('purpose')]).field(model(placement(10000)), new Set());
  expect(covers(field.boxes, [10800, 10000])).toBe(true);
  const other = routing([note('coil')]).field(model(placement(10000)), new Set());
  expect(covers(other.boxes, [10800, 10000])).toBe(false);
});

it('der Zweck wandert mit, wenn die Klemme seit der Auswertung verschoben wurde, samt eigenem Versatz', () => {
  const field = routing([note('purpose')]).field(model(placement(15000, { purpose: [0, 1000] })), new Set());
  expect(covers(field.boxes, [10800, 10000])).toBe(false);
  expect(covers(field.boxes, [15800, 11000])).toBe(true);
});
