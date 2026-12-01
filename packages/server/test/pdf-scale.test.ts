import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { printScale, type PageFormat, type Shape } from '@voltaro/shared';
import { renderPdf } from '../src/pdf-render';

const fontPath = fileURLToPath(new URL('../../shared/fonts/LiberationSans-Regular.ttf', import.meta.url));
const pt = (mm: number) => (mm / 25.4) * 72;
async function render(format: PageFormat, shapes: Shape[]) {
  const buffer = await renderPdf({ title: 'T', fontPath, pages: [{ format, bookmark: '1', section: 'S', pageId: 'z', shapes, images: [] }], destinations: new Set(['z']) });
  return (await getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise).getPage(1);
}

describe('PDF mit Druckmassstab', () => {
  it('gibt A4 quer und hoch im Papiermass aus, A3 unverändert', async () => {
    expect((await render('A4L', [])).view.slice(2)).toEqual([expect.closeTo(pt(297), 1), expect.closeTo(pt(210), 1)]);
    expect((await render('A4P', [])).view.slice(2)).toEqual([expect.closeTo(pt(210), 1), expect.closeTo(pt(297), 1)]);
    expect((await render('A3L', [])).view.slice(2)).toEqual([expect.closeTo(pt(420), 1), expect.closeTo(pt(297), 1)]);
  });
  it('skaliert Zeichenpunkte und Klickflächen mit dem Druckmassstab', async () => {
    const k = printScale('A4L');
    const text: Shape = { t: 'text', at: [20000, 10000], text: 'Verweis', size: 350, anchor: 'start', to: 'z' };
    const page = await render('A4L', [text]);
    const item = ((await page.getTextContent()).items as { str: string; transform: number[]; width: number }[]).find((i) => i.str === 'Verweis')!;
    // Grundlinie bei y = 100 mm in Zeichenmassen, von oben gezählt; Papier ist 210 mm hoch.
    expect(item.transform[4]).toBeCloseTo(pt(200 * k), 1);
    expect(item.transform[5]).toBeCloseTo(pt(210 - 100 * k), 1);
    const [link] = await page.getAnnotations();
    const [x1, y1, x2, y2] = link!.rect as [number, number, number, number];
    expect(x1).toBeCloseTo(item.transform[4]!, 1);
    expect(x2 - x1).toBeCloseTo(item.width, 0);
    // Die Fläche reicht von 0,25 Schrifthöhen unter bis 1 Schrifthöhe über die Grundlinie, beides skaliert.
    const size = (350 * k * 72) / 2540;
    expect(y1).toBeCloseTo(item.transform[5]! - 0.25 * size, 0);
    expect(y2).toBeCloseTo(item.transform[5]! + size, 0);
  });
  it('bleibt bei A3 im Massstab 1', async () => {
    const page = await render('A3L', [{ t: 'text', at: [20000, 10000], text: 'Verweis', size: 350, anchor: 'start', to: 'z' }]);
    const item = ((await page.getTextContent()).items as { transform: number[] }[])[0]!;
    expect(item.transform[4]).toBeCloseTo(pt(200), 1);
    expect(item.transform[3]).toBeCloseTo(350 * 72 / 2540, 1);
  });
});
