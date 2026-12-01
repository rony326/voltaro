import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { Shape } from '@voltaro/shared';
import { renderPdf } from '../src/pdf-render';

const fontPath = fileURLToPath(new URL('../../shared/fonts/LiberationSans-Regular.ttf', import.meta.url));

/** Strichfarben und Strichmuster der gezeichneten Linien in ihrer Reihenfolge. */
async function strokes(shapes: Shape[], blackWhite: boolean) {
  const buffer = await renderPdf({ title: 'T', fontPath, pages: [{ format: 'A4P', bookmark: '1', section: 'S', shapes, images: [] }], destinations: new Set(), blackWhite });
  const page = await (await getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise).getPage(1);
  const ops = await page.getOperatorList();
  const hex = (args: unknown) => {
    const list = args as (string | number)[];
    return typeof list[0] === 'string' ? list[0].toLowerCase() : `#${list.slice(0, 3).map((v) => Math.round(Number(v)).toString(16).padStart(2, '0')).join('')}`;
  };
  const colors: string[] = [], dashes: [number[], number][] = [];
  ops.fnArray.forEach((fn, i) => {
    if (fn === OPS.setStrokeRGBColor) colors.push(hex(ops.argsArray[i]));
    if (fn === OPS.setDash) { const [pattern, phase] = ops.argsArray[i] as [number[], number]; dashes.push([pattern.map((v) => Math.round(v)), Math.round(phase)]); }
  });
  return { colors, dashes, text: (await page.getTextContent()).items.map((x) => ('str' in x ? x.str : '')) };
}

describe('Zweifarbige Linien im PDF', () => {
  const line: Shape = { t: 'line', pts: [[2000, 2000], [12000, 2000]], dash: 'dashdot', color: '#2e9e3f', color2: '#f2d500' };
  const label: Shape = { t: 'text', at: [7000, 1940], text: 'GNGE', size: 180, anchor: 'middle' };

  it('wechseln die Striche, die Lücken bleiben', async () => {
    const { colors, dashes, text } = await strokes([line, label], false);
    expect(colors).toEqual(expect.arrayContaining(['#2e9e3f', '#f2d500']));
    // Muster in 1/100 mm; die Seite ist skaliert, die Werte bleiben.
    expect(dashes.filter(([p]) => p.length)).toEqual([[[400, 250], 0], [[50, 600], 150]]);
    expect(text).toContain('GNGE');
  });

  it('Schwarzweiss: eine schwarze strichpunktierte Linie, Kürzel lesbar', async () => {
    const { colors, dashes, text } = await strokes([line, label], true);
    expect(colors.filter((c) => c !== '#000000')).toEqual([]);
    expect(dashes.filter(([p]) => p.length)).toEqual([[[400, 100, 50, 100], 0]]);
    expect(text).toContain('GNGE');
  });

  it('durchgezogen zweifarbig: zweite Farbe in Abschnitten von 3 mm', async () => {
    const { colors, dashes } = await strokes([{ t: 'line', pts: [[2000, 2000], [12000, 2000]], color: '#ffffff', color2: '#0d2f81' }], false);
    expect(colors).toEqual(expect.arrayContaining(['#ffffff', '#0d2f81']));
    expect(dashes.filter(([p]) => p.length)).toEqual([[[300, 300], 300]]);
  });
});
