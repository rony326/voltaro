import fs from 'node:fs';
import { expect, it } from 'vitest';
import * as S from '../src';

/** Näherung: Textbreite = Zeichen × Schriftgrösse × 0,6, Höhe = Schriftgrösse (genau genug, um Überlappungen zu erkennen). */
const box = (t: { at: S.Pt; text: string; size: number; anchor?: string }) => {
  const w = [...t.text].length * t.size * 0.6;
  const x0 = t.anchor === 'middle' ? t.at[0] - w / 2 : t.anchor === 'end' ? t.at[0] - w : t.at[0];
  return { x0, x1: x0 + w, y0: t.at[1] - t.size, y1: t.at[1] };
};

it('im Beispielprojekt überlappen sich die Funktionstexte verschiedener Darstellungen nicht', () => {
  const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync('examples/beispiel.voltaro')));
  const symbols = S.readSymbols(docs.index);
  const devices = new Map([...docs.locations].flatMap(([, d]) => [...S.readDevices(d)]));
  let checked = 0;
  for (const [pageId, doc] of docs.pages) {
    const model = S.readPage(doc);
    const boxes = [...model.placements.values()].flatMap((p) => {
      const purpose = S.placementPurpose(p, devices);
      if (!purpose) return [];
      const shapes = S.placementShapes(p, symbols.get(p.symbol), S.placementTag(p, devices), S.placementRating(p, devices), undefined, purpose);
      return shapes.filter((s): s is Extract<S.Shape, { t: 'text' }> => s.t === 'text' && s.label === 'purpose').map((t) => ({ id: p.id, ...box(t), text: t.text }));
    });
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!, b = boxes[j]!;
      if (a.id === b.id) continue;
      checked++;
      const overlap = a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
      expect(overlap, `Seite ${pageId}: «${a.text}» und «${b.text}»`).toBe(false);
    }
  }
  expect(checked).toBeGreaterThan(0);
});
