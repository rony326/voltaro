import { describe, expect, it } from 'vitest';
import * as S from '../src';

describe('A4 auf A3-grosser Zeichenfläche', () => {
  it('zeichnet A4 auf A3-Mass und gibt auf echtem A4 aus', () => {
    expect(S.SHEETS.A4L).toEqual({ width: 42000, height: 29700 });
    expect(S.SHEETS.A4P).toEqual({ width: 29700, height: 42000 });
    expect(S.SHEETS.A3L).toEqual({ width: 42000, height: 29700 });
    expect(S.PAPER.A3L).toEqual({ width: 42000, height: 29700 });
    expect(S.PAPER.A4P).toEqual({ width: 21000, height: 29700 });
    expect(S.PAPER.A4L).toEqual({ width: 29700, height: 21000 });
  });
  it('berechnet den Druckmassstab aus Papier- und Zeichenbreite', () => {
    expect(S.printScale('A3L')).toBe(1);
    expect(S.printScale('A4L')).toBeCloseTo(0.7071, 4);
    expect(S.printScale('A4P')).toBeCloseTo(0.7071, 4);
  });
  it('lässt den gedruckten Inhalt nie über das Papier ragen', () => {
    for (const f of ['A3L', 'A4L', 'A4P'] as const) {
      expect(S.SHEETS[f].width * S.printScale(f)).toBeLessThanOrEqual(S.PAPER[f].width + 1e-9);
      expect(S.SHEETS[f].height * S.printScale(f)).toBeLessThanOrEqual(S.PAPER[f].height + 1e-9);
    }
  });
  it('gibt A4 quer wie A3 quer sechs Zeilen und gleiche Raster', () => {
    expect(S.DEFAULT_ROWS.A4L).toBe(6);
    expect(S.pathEdges('A4L', 10)).toEqual(S.pathEdges('A3L', 10));
    expect(S.rowEdges('A4L', 6)).toEqual(S.rowEdges('A3L', 6));
    expect(S.pathAt(30000, 'A4L', 10)).toBe(S.pathAt(30000, 'A3L', 10));
  });
  it('lässt bestehende A4-Koordinaten stehen, nur der Pfad ändert sich', () => {
    // Früher (A4 quer, Breite 29700): x = 20000 lag im Pfad 7.
    expect(S.pathAt(20000, 'A4L', 10)).toBe(5);
  });
  it('bricht Tabellenblätter bei A4 wie bei A3 um', () => {
    const rows = Array.from({ length: 200 }, (_, i) => ({ cells: [`-F${i}`, 'Text '.repeat(i % 9)] }));
    const cols = [{ label: 'a', width: 1 }, { label: 'b', width: 2 }];
    const a3 = S.paginateTable('A3L', cols, rows), a4 = S.paginateTable('A4L', cols, rows);
    expect(a4.widths).toEqual(a3.widths);
    expect(a4.pages.map((p) => p.length)).toEqual(a3.pages.map((p) => p.length));
  });
});
