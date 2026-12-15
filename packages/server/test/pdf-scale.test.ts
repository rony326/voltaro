import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import * as Y from 'yjs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as S from '@voltaro/shared';
import { printScale, SHEETS, type PageFormat, type Shape } from '@voltaro/shared';
import { controlMark, createDocumentPdf } from '../src/pdf-document';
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
    expect(Math.abs(x1 - item.transform[4]!)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(x2 - x1 - item.width)).toBeLessThanOrEqual(0.1);
    // Die Fläche reicht von 0,25 Schrifthöhen unter bis 1 Schrifthöhe über die Grundlinie, beides skaliert.
    const size = (350 * k * 72) / 2540;
    expect(Math.abs(y1 - (item.transform[5]! - 0.25 * size))).toBeLessThanOrEqual(0.1);
    expect(Math.abs(y2 - (item.transform[5]! + size))).toBeLessThanOrEqual(0.1);
    expect(Math.abs(y2 - y1 - 1.25 * size)).toBeLessThanOrEqual(0.1);
  });
  it('zeichnet die Kontrollmarke auf dem Papier 100 mm lang', () => {
    for (const f of ['A3L', 'A4L', 'A4P'] as const) {
      const line = controlMark(SHEETS[f].height, printScale(f)).find((s) => s.t === 'line')!;
      if (line.t !== 'line') throw new Error('Linie erwartet');
      const [a, b] = line.pts;
      expect(Math.abs((b![0] - a![0]) * printScale(f) - 10000)).toBeLessThanOrEqual(1);
    }
  });
  it('bleibt bei A3 im Massstab 1', async () => {
    const page = await render('A3L', [{ t: 'text', at: [20000, 10000], text: 'Verweis', size: 350, anchor: 'start', to: 'z' }]);
    const item = ((await page.getTextContent()).items as { transform: number[] }[])[0]!;
    expect(item.transform[4]).toBeCloseTo(pt(200), 1);
    expect(item.transform[3]).toBeCloseTo(350 * 72 / 2540, 1);
  });
});

describe('PDF einer Front-Seite', () => {
  const ctx: S.CommandContext = { userId: 'anna', now: () => 1000 };
  /** Projekt mit einem Stromlaufplan (Text bei 200 mm / 100 mm) und einer Front-Seite im Massstab 1:5 (Text bei 1000 mm / 500 mm). */
  async function exported(format: PageFormat) {
    const projectId = S.newId();
    const index = new Y.Doc();
    S.initDoc(index);
    const plantId = S.createPlant(index, ctx, { tag: '=A1', name: '' }).id;
    const locationId = S.createLocation(index, ctx, { plantId, tag: '+S1', name: '' }).id;
    const schematic = S.createPage(index, ctx, { locationId, name: 'Plan', format }).id;
    const front = S.createPage(index, ctx, { locationId, name: 'Tür', type: 'front', format }).id;
    const documents = new Map<string, Uint8Array>([[S.indexDocName(projectId), Y.encodeStateAsUpdate(index)], [`p/${projectId}/loc/${locationId}`, Y.encodeStateAsUpdate(new Y.Doc())]]);
    for (const [id, text] of [[schematic, 'Plantext'], [front, 'Fronttext']] as const) {
      const doc = new Y.Doc();
      S.createText(doc, ctx, id === front ? [100000, 50000] : [20000, 10000], text);
      if (id === front) S.createPanel(doc, ctx, { pos: [10000, 10000], w: 60000, h: 80000, kind: 'door' });
      documents.set(`p/${projectId}/page/${id}`, Y.encodeStateAsUpdate(doc));
    }
    const pdf = await createDocumentPdf({ projectId, projectName: 'P', documents, request: { pages: [schematic, front], controlMark: true }, fontPath });
    if (!(pdf instanceof Uint8Array)) throw new Error(String(pdf));
    const document = await getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
    const items = async (n: number) => ((await (await document.getPage(n)).getTextContent()).items as { str: string; transform: number[] }[]);
    return { pages: document.numPages, plan: await items(1), front: await items(2), view: (await document.getPage(2)).view };
  }
  const at = (list: { str: string; transform: number[] }[], text: string) => { const hit = list.find((i) => i.str === text); if (!hit) throw new Error(`${text} fehlt in ${list.map((i) => i.str).join('|')}`); return hit.transform; };

  it('druckt A3 quer im Massstab 1:5: 1000 mm auf der Front sind 200 mm auf dem Papier', async () => {
    const out = await exported('A3L');
    expect(out.pages).toBe(2);
    expect(out.view.slice(2)).toEqual([expect.closeTo(pt(420), 1), expect.closeTo(pt(297), 1)]);
    const text = at(out.front, 'Fronttext');
    expect(text[4]).toBeCloseTo(pt(200), 1);
    expect(text[5]).toBeCloseTo(pt(297 - 100), 1);
    // Freie Texte behalten ihre Grösse auf dem Papier (3,5 mm).
    expect(text[3]).toBeCloseTo(pt(3.5), 1);
    // Der Stromlaufplan bleibt im Massstab 1.
    expect(at(out.plan, 'Plantext')[4]).toBeCloseTo(pt(200), 1);
    expect(at(out.plan, 'Plantext')[3]).toBeCloseTo(pt(3.5), 1);
    // Schriftfeld und Kontrollmarke liegen auf beiden Blättern an derselben Stelle des Papiers und gleich gross.
    // Auf 0,5 pt genau: Die Masse der Marke sind in Zeichenmassen gerundet.
    const [a, b] = [at(out.plan, 'Kontrollmass 100 mm'), at(out.front, 'Kontrollmass 100 mm')];
    for (const i of [3, 4, 5]) expect(b[i]).toBeCloseTo(a[i]!, 0);
    expect(at(out.front, 'Front (1:5)')[4]).toBeCloseTo(at(out.plan, 'Stromlaufpläne')[4]!, 1);
  });

  it('druckt A4 quer bei Nenner 5 im Gesamtmassstab 1:7,1', async () => {
    const out = await exported('A4L');
    expect(out.view.slice(2)).toEqual([expect.closeTo(pt(297), 1), expect.closeTo(pt(210), 1)]);
    const text = at(out.front, 'Fronttext');
    expect(text[4]).toBeCloseTo(pt(200 * printScale('A4L')), 1);
    expect(text[5]).toBeCloseTo(pt(210 - 100 * printScale('A4L')), 1);
    const [a, b] = [at(out.plan, 'Kontrollmass 100 mm'), at(out.front, 'Kontrollmass 100 mm')];
    for (const i of [3, 4, 5]) expect(b[i]).toBeCloseTo(a[i]!, 0);
    expect(out.front.map((i) => i.str)).toContain('Front (1:7,1)');
  });
});
