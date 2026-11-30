import { FRAME, SHEETS } from './page';
import type { PageFormat } from './entities';
import { TITLE_HEIGHT, type Logo, type TitleCell } from './project-data';
import type { Shape } from './symbols';

export interface Image { x: number; y: number; w: number; h: number; data: string }

/** Geschätzte Zeichenbreite in em, eher grosszügig, damit nichts über den Rand läuft. */
function charWidth(c: string): number {
  if ('il.,:;|!\'ıjt()[] f'.includes(c)) return 0.34;
  if ('mwMW@%'.includes(c)) return 0.95;
  if (c === c.toUpperCase() && c !== c.toLowerCase()) return 0.73;
  return 0.58;
}
export const textWidth = (text: string, size: number) => [...text].reduce((sum, c) => sum + charWidth(c), 0) * size;

/** Bricht an Leerzeichen um, überlange Wörter hart; höchstens `maxLines`, der Rest endet mit «…». */
export function wrapText(text: string, width: number, size: number, maxLines = 8): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word;
      if (textWidth(joined, size) <= width) { line = joined; continue; }
      if (line) lines.push(line);
      while (textWidth(word, size) > width && word.length > 1) {
        let cut = word.length - 1;
        while (cut > 1 && textWidth(word.slice(0, cut), size) > width) cut--;
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      line = word;
    }
    if (line) lines.push(line);
  }
  if (lines.length <= maxLines) return lines;
  let last = `${lines[maxLines - 1]!}…`;
  while (textWidth(last, size) > width && last.length > 2) last = `${last.slice(0, -2)}…`;
  return [...lines.slice(0, maxLines - 1), last];
}

/** Grösse eines Logos, eingepasst in ein Rechteck. */
export function fitImage(logo: Logo, x: number, y: number, w: number, h: number): Image {
  const scale = Math.min(w / logo.width, h / logo.height);
  const [width, height] = [Math.round(logo.width * scale), Math.round(logo.height * scale)];
  return { x: x + Math.round((w - width) / 2), y: y + Math.round((h - height) / 2), w: width, h: height, data: logo.data };
}

export function titleBlock(format: PageFormat, cells: TitleCell[], values: Record<string, string>, logo: Logo | null): { shapes: Shape[]; images: Image[] } {
  const { width, height } = SHEETS[format];
  const left = FRAME.left, span = width - FRAME.left - FRAME.right, top = height - FRAME.bottom - TITLE_HEIGHT;
  const shapes: Shape[] = [];
  const images: Image[] = [];
  const fill = (template: string) => template.replace(/\{([^{}]{1,60})\}/g, (_, key: string) => values[key] ?? '');
  for (const c of cells) {
    const x = left + Math.round((span * c.x) / 1000), w = Math.round((span * c.w) / 1000), y = top + c.y;
    shapes.push({ t: 'line', closed: true, w: 25, pts: [[x, y], [x + w, y], [x + w, y + c.h], [x, y + c.h]] });
    if (c.value === '{logo}') {
      if (logo) images.push(fitImage(logo, x + 100, y + 100, w - 200, c.h - 200));
      continue;
    }
    if (c.label) shapes.push({ t: 'text', at: [x + 80, y + 220], text: wrapText(c.label, w - 160, 150, 1)[0] ?? '', size: 150, anchor: 'start' });
    const available = c.h - (c.label ? 280 : 100);
    const text = fill(c.value);
    let size = Math.min(c.size, Math.max(150, available - 60));
    // Kurze Werte lieber etwas kleiner als umgebrochen.
    while (size > 220 && textWidth(text, size) > w - 160 && textWidth(text, 220) <= w - 160) size -= 10;
    const lines = wrapText(text, w - 160, size, Math.max(1, Math.floor(available / (size * 1.15))));
    lines.forEach((line, i) => shapes.push({ t: 'text', at: [x + 80, y + (c.label ? 260 : 80) + Math.round(size * (0.9 + i * 1.15))], text: line, size, anchor: 'start' }));
  }
  return { shapes, images };
}
