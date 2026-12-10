import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as S from '../src';
import { rebuilt } from './rebuilt';

/**
 * Grössere Schrift der Gerätekästen (Entwurf 2026-12-08-schriftgroesse-design.md, Variante A): Anschluss- und Gerätenamen
 * rund 25 % grösser, die Anschlüsse bleiben, wo sie sind. `fixtures/boxes-before-lettering.json` hält Version, Anschlüsse
 * (Prüfsumme über Pfadmitte, Kennung, Name, Lage und Richtung), Rahmen, alle Formen ausser Texten (`shapes`) und die Texte
 * ohne Grösse und Höhe (`labels`) jedes Kastens vor der Umstellung fest, dazu die Zahl der Textpaare, die sich schon
 * damals überdeckten (`overlaps`, überlange Anschlussnamen).
 */
type Before = Record<string, { version: number; pins: string; frame: number[]; shapes: string; labels: string; overlaps: number }>;
const before = JSON.parse(fs.readFileSync(new URL('./fixtures/boxes-before-lettering.json', import.meta.url), 'utf8')) as Before;
const boxes = [...S.POWER_LIBRARY, ...S.WAVESHARE_LIBRARY, ...S.KNX_LIBRARY, ...S.LOXONE_LIBRARY, ...S.WAGO_LIBRARY, ...S.SIEMENS_LIBRARY, ...S.DMX4ALL_LIBRARY].filter((s) => S.keyFunction(s.id) !== 'view');
const sha = (v: unknown) => createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 16);
const pinHash = (s: S.SymbolDef) => createHash('sha1').update(JSON.stringify([s.pathX ?? null, s.pins.map((p) => [p.id, p.name, p.x, p.y, p.dir])])).digest('hex').slice(0, 16);
const frame = (s: S.SymbolDef) => {
  const f = s.geometry.find((g) => g.t === 'line' && g.closed && !g.fill && g.pts.length === 4);
  const pts = f && f.t === 'line' ? f.pts : [];
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
};
const texts = (s: S.SymbolDef) => s.geometry.flatMap((g) => (g.t === 'text' ? [g] : []));
type Text = Extract<S.SymbolShape, { t: 'text' }>;
/** Umriss eines Texts: Breite aus `textWidth`, 0,75 der Grösse über und 0,2 unter der Grundlinie. */
const box = (t: Text) => {
  const w = S.textWidth(t.text, t.size);
  if (t.vertical) { const [y0, y1] = t.anchor === 'end' ? [t.at[1], t.at[1] + w] : t.anchor === 'middle' ? [t.at[1] - w / 2, t.at[1] + w / 2] : [t.at[1] - w, t.at[1]]; return { x0: t.at[0] - t.size * 0.75, x1: t.at[0], y0, y1 }; }
  const x0 = t.anchor === 'middle' ? t.at[0] - w / 2 : t.anchor === 'end' ? t.at[0] - w : t.at[0];
  return { x0, x1: x0 + w, y0: t.at[1] - t.size * 0.75, y1: t.at[1] + t.size * 0.2 };
};
const overlaps = (s: S.SymbolDef) => {
  const b = texts(s).map(box);
  let n = 0;
  for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (b[i]!.x0 < b[j]!.x1 && b[j]!.x0 < b[i]!.x1 && b[i]!.y0 < b[j]!.y1 && b[j]!.y0 < b[i]!.y1) n++;
  return n;
};
const find = (id: string) => boxes.find((s) => s.id === id)!;
/** Ohne die seither umgebauten Symbole (`rebuilt.ts`): nur für sie gilt der Vergleich mit dem Stand davor nicht mehr. */
const kept = boxes.filter((s) => !rebuilt(s.id));
const sizeOf = (s: S.SymbolDef, text: string) => texts(s).find((t) => t.text === text)?.size;

describe('Grössere Schrift der Gerätekästen', () => {
  it('betrifft dieselben Symbole wie vorher', () => {
    expect(boxes.map((s) => s.id).sort()).toEqual(Object.keys(before).sort());
  });

  it('kein Anschluss wandert: Kennung, Name, Lage, Richtung und Pfadmitte wie vorher', () => {
    const moved = kept.filter((s) => pinHash(s) !== before[s.id]!.pins).map((s) => s.id);
    expect(moved).toEqual([]);
  });

  it('jedes Symbol hat eine neue Version, weil sich die Zeichnung ändert', () => {
    expect(kept.filter((s) => s.version !== before[s.id]!.version + 1).map((s) => s.id)).toEqual([]);
  });

  it('nur die Schrift ändert sich: Linien, Kreise, Balken und Schliesser-Zeichen sind dieselben', () => {
    expect(kept.filter((s) => sha(s.geometry.filter((g) => g.t !== 'text')) !== before[s.id]!.shapes).map((s) => s.id)).toEqual([]);
  });

  it('jeder Text steht mit gleichem Wortlaut, gleicher Ausrichtung und an gleicher x-Stelle', () => {
    const labels = (s: S.SymbolDef) => sha(s.geometry.flatMap((g) => (g.t === 'text' ? [[g.text, g.anchor, g.vertical ?? false, g.at[0]]] : [])));
    expect(kept.filter((s) => labels(s) !== before[s.id]!.labels).map((s) => s.id)).toEqual([]);
  });

  it('kein Symbol hat mehr sich überdeckende Texte als vorher', () => {
    expect(kept.filter((s) => overlaps(s) > before[s.id]!.overlaps).map((s) => s.id)).toEqual([]);
    expect(kept.reduce((n, s) => n + overlaps(s), 0)).toBeLessThanOrEqual(kept.reduce((n, s) => n + before[s.id]!.overlaps, 0));
  });

  it('kein Rahmen ändert sich', () => {
    expect(kept.filter((s) => frame(s).join() !== before[s.id]!.frame.join()).map((s) => s.id)).toEqual([]);
  });

  it('Anschlussnamen oben und unten: bis 4 Zeichen 1,75 mm, 5 Zeichen 1,5 mm, längere bis 1,2 mm; keiner breiter als 4,6 mm ausser den längsten bei 0,7 mm', () => {
    const logo = find('siemens:logo-12-24rce');
    expect(sizeOf(logo, 'I1')).toBe(175);
    expect(sizeOf(logo, 'Q1.1')).toBe(175);
    expect(sizeOf(find('loxone:relay-extension'), 'Q10.1')).toBe(150);
    // WAGO steht seit dem 10.12.2026 in Zeilen (`wago-lettering.test.ts`).
    for (const s of boxes) for (const pin of s.pins.filter((p) => p.dir === 'up' || p.dir === 'down')) {
      const label = texts(s).find((t) => t.text === pin.name && t.anchor === 'middle' && Math.abs(t.at[0] - pin.x) < 1);
      if (!label) continue;
      expect(label.size, `${s.id} ${pin.name}`).toBeLessThanOrEqual(175);
      expect(label.size, `${s.id} ${pin.name}`).toBeGreaterThanOrEqual(70);
      if (label.size > 70) expect(S.textWidth(label.text, label.size), `${s.id} ${pin.name}`).toBeLessThanOrEqual(460);
    }
  });

  it('Gerätename im einfachen Kasten bis 2,25 mm, wo Platz ist, immer grösser als 1,8 mm, mit 1 mm Rand im Rahmen', () => {
    expect(sizeOf(find('wago:750-430'), find('wago:750-430').name)).toBe(215);
    expect(sizeOf(find('siemens:logo-12-24rce'), find('siemens:logo-12-24rce').name)).toBe(225);
    const sizes: number[] = [];
    for (const s of boxes.filter((b) => !b.id.startsWith('loxone:'))) {
      const name = texts(s).find((t) => t.text === s.name.slice(0, 100) && t.anchor === 'middle')!;
      expect(name.size, s.id).toBeGreaterThan(180);
      expect(name.size, s.id).toBeLessThanOrEqual(225);
      const [x0, , x1] = frame(s);
      // Namen, die schon bei 1,8 mm den Kasten bestimmen, behalten ihren bisherigen Rand von 2 mm.
      if (name.size > 180) expect(S.textWidth(name.text, name.size), s.id).toBeLessThanOrEqual(x1! - x0! - 200);
      sizes.push(name.size);
    }
    // Die Mehrheit der Kästen hat Platz für mindestens 2 mm.
    expect(sizes.filter((v) => v >= 200).length).toBeGreaterThan(sizes.length / 2);
  });

  it('seitliche Anschlussnamen 1,75 mm; sie überdecken den Gerätenamen nie', () => {
    const sideSizes = new Set<number>();
    for (const s of boxes.filter((b) => !b.id.startsWith('loxone:') && b.pins.some((p) => p.dir === 'left' || p.dir === 'right'))) {
      const name = texts(s).find((t) => t.text === s.name.slice(0, 100) && t.anchor === 'middle')!;
      const half = S.textWidth(name.text, name.size) / 2;
      for (const pin of s.pins.filter((p) => p.dir === 'left' || p.dir === 'right')) {
        const label = texts(s).find((t) => t.text === pin.name && t.anchor === (pin.dir === 'left' ? 'start' : 'end') && Math.abs(t.at[1] - 50 - pin.y) < 1)!;
        sideSizes.add(label.size);
        const reach = S.textWidth(label.text, label.size);
        // Nur Namen auf Höhe des Gerätenamens können ihn berühren.
        if (Math.abs(label.at[1] - name.at[1]) > 300) continue;
        if (pin.dir === 'left') expect(label.at[0] + reach, `${s.id} ${pin.name}`).toBeLessThanOrEqual(name.at[0] - half);
        else expect(label.at[0] - reach, `${s.id} ${pin.name}`).toBeGreaterThanOrEqual(name.at[0] + half);
      }
    }
    expect([...sideSizes]).toEqual([175]);
  });

  it('Loxone: Gerätename 2,1 mm, Gruppenname 2,5 mm, Pfeilschild unverändert 3,4 mm', () => {
    const mini = find('loxone:miniserver');
    expect(sizeOf(mini, mini.name)).toBe(210);
    expect(sizeOf(mini, 'Digital In')).toBe(250);
    expect(texts(mini).find((t) => t.text === 'Miniserver' && t.anchor === 'start')?.size).toBe(340);
  });
});
