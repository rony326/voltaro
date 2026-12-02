import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import * as S from '../src';

/** Stand vor dem Muster (Commit ff699a4): Anschlüsse der Loxone-Symbole, Prüfsummen aller übrigen Gerätekästen. */
const BEFORE = JSON.parse(fs.readFileSync(new URL('./fixtures/device-box-before.json', import.meta.url), 'utf8')) as {
  loxonePins: Record<string, [string, string, number, number, string][]>;
  otherBoxes: Record<string, string>;
};
const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);
const loxone = (slug: string) => S.LOXONE_LIBRARY.find((s) => s.id === `loxone:${slug}`)!;
type Line = Extract<S.SymbolShape, { t: 'line' }>;
type Text = Extract<S.SymbolShape, { t: 'text' }>;
const lines = (s: S.SymbolDef) => s.geometry.filter((g): g is Line => g.t === 'line');
const texts = (s: S.SymbolDef) => s.geometry.filter((g): g is Text => g.t === 'text');
/** Farbige Balken einer Gruppe: geschlossen, gefüllt, farbig. */
const bars = (s: S.SymbolDef) => lines(s).filter((l) => l.closed && l.fill && l.color);
/** Schliesser-Zeichen: Linie mit schrägem Ende. */
const contacts = (s: S.SymbolDef) => lines(s).filter((l) => l.pts.length === 3 && l.pts[2]![1] !== l.pts[1]![1]);
const { supply, link, relay, analog, bus } = S.BOX_COLORS;
/** Text im Pfeilschild: der letzte der Zeichnung. */
const arrowText = (s: S.SymbolDef) => texts(s).at(-1)!;

describe('Gerätekasten nach Muster', () => {
  it('lässt alle übrigen Gerätekästen unverändert', () => {
    const now = Object.fromEntries(Object.entries(S.VENDOR_LIBRARIES).filter(([k]) => k !== 'loxone').flatMap(([, lib]) => lib.map((s) => [s.id, digest(s)])));
    expect(now).toEqual(BEFORE.otherBoxes);
  });

  it('behält Lage und Namen aller Loxone-Anschlüsse', () => {
    const now = Object.fromEntries(S.LOXONE_LIBRARY.map((s) => [s.id, s.pins.map((p) => [p.id, p.name, p.x, p.y, p.dir])]));
    expect(now).toEqual(BEFORE.loxonePins);
  });

  it('nimmt die Farben aus dem Muster', () => {
    expect(S.BOX_COLORS).toEqual({ supply: '#92d050', link: '#1414e6', relay: '#f01414', analog: '#9a9a9a', bus: '#111111' });
  });

  it('zeichnet jedes Loxone-Gerät gestrichelt, mit Pfeilschild, Kennzeichen links oben und bleibt ungeprüft', () => {
    for (const s of S.LOXONE_LIBRARY) {
      expect(S.symbolSchema.safeParse(s).error, s.id).toBeUndefined();
      expect([s.review, s.version], s.id).toEqual(['unverified', 3]);
      const frame = lines(s)[0]!;
      expect([frame.closed, frame.dash], s.id).toEqual([true, true]);
      const left = Math.min(...frame.pts.map((p) => p[0])), top = Math.min(...frame.pts.map((p) => p[1]));
      expect(s.tagAt, s.id).toEqual({ at: [left - 150, top + 240], anchor: 'end' });
      // Name unter dem Kennzeichen.
      expect(texts(s).some((t) => t.text === s.name && t.at[0] === left - 150 && t.anchor === 'end'), s.id).toBe(true);
      // Das Pfeilschild liegt im Kasten und überdeckt keinen anderen Text.
      const arrow = arrowText(s);
      expect(arrow.size, s.id).toBeGreaterThanOrEqual(300);
      const sign = lines(s).find((l) => l.pts.length === 5 && !l.closed)!;
      const [y0, y1] = [Math.min(...sign.pts.map((p) => p[1])), Math.max(...sign.pts.map((p) => p[1]))];
      const bottom = Math.max(...frame.pts.map((p) => p[1]));
      expect(y0 > top && y1 < bottom, s.id).toBe(true);
      const x0 = Math.min(...sign.pts.map((p) => p[0]));
      for (const t of texts(s)) {
        if (t === arrow || t.at[0] < left) continue;
        const w = S.textWidth(t.text, t.size), from = t.anchor === 'middle' ? t.at[0] - w / 2 : t.anchor === 'end' ? t.at[0] - w : t.at[0];
        const overlaps = from + w > x0 && t.at[1] > y0 && t.at[1] - t.size < y1;
        expect(overlaps, `${s.id}: ${t.text}`).toBe(false);
      }
    }
  });

  it('Miniserver: Gruppen, Farben und Relaiszeichen wie im Muster', () => {
    const s = loxone('miniserver');
    expect(arrowText(s).text).toBe('Miniserver');
    const names = texts(s).map((t) => t.text);
    for (const label of ['Power', 'Link', 'Tree', 'Digital In', 'Analog In']) expect(names).toContain(label);
    expect(bars(s).map((b) => b.color)).toEqual([supply, link, supply, analog, supply, analog, ...Array(8).fill(relay)]);
    expect(contacts(s)).toHaveLength(8);
    // Je Anschluss eine Klemme (Kreis) und ein waagrechter Name.
    expect(s.geometry.filter((g) => g.t === 'circle')).toHaveLength(s.pins.length);
    expect(texts(s).filter((t) => t.text === 'Q1.1' && !t.vertical)).toHaveLength(1);
  });

  it('Relay Extension: vierzehn rote Paare mit Schliesser-Zeichen zwischen .1 und .2', () => {
    const s = loxone('relay-extension');
    expect(arrowText(s).text).toBe('Relay');
    expect(bars(s).map((b) => b.color)).toEqual([supply, link, ...Array(14).fill(relay)]);
    const pin = (name: string) => s.pins.find((p) => p.name === name)!;
    expect(contacts(s)).toHaveLength(14);
    for (let q = 1; q <= 14; q++) {
      const [a, b] = [pin(`Q${q}.1`), pin(`Q${q}.2`)];
      const c = contacts(s).filter((l) => l.pts[0]![0] > a.x - 100 && l.pts[0]![0] < b.x);
      expect(c, `Q${q}`).toHaveLength(1);
    }
    // Doppelklemmen gleichen Potenzials sind kein Relaisausgang.
    expect(contacts(loxone('nano-io-air'))).toHaveLength(0);
    // Relaisbalken ohne Gruppenname.
    expect(texts(s).filter((t) => t.size === 200).map((t) => t.text)).toEqual(['Power', 'Link']);
  });

  it('Tree Extension und KNX Extension: Bus schwarz, Tree grün', () => {
    const knx = loxone('knx-extension');
    expect(bars(knx).map((b) => b.color)).toEqual([supply, link, bus]);
    expect(texts(knx).filter((t) => t.size === 200).map((t) => t.text)).toEqual(['Power', 'Link', 'KNX']);
    expect(arrowText(knx)).toMatchObject({ text: 'KNX', size: 340 });
    const tree = loxone('miniserver-compact');
    expect(bars(tree).map((b) => b.color).slice(0, 4)).toEqual([supply, link, supply, supply]);
    const dali = loxone('dali-extension');
    expect(arrowText(dali).text).toBe('DALI');
  });

  it('Balken reicht über die Anschlüsse seiner Gruppe', () => {
    const box = S.deviceBox({ id: 'box:g', name: 'G', category: 'K', letter: 'K', top: ['A', 'B', 'C'], groups: [{ side: 'top', from: 1, count: 2, label: 'Bus', color: bus }], arrow: 'X', dashed: true });
    const [b] = bars(box);
    const [, p1, p2] = box.pins;
    expect(Math.min(...b!.pts.map((p) => p[0]))).toBe(p1!.x - 215);
    expect(Math.max(...b!.pts.map((p) => p[0]))).toBe(p2!.x + 215);
    expect(texts(box).find((t) => t.text === 'Bus')!.at[0]).toBe((p1!.x + p2!.x) / 2);
    expect(S.symbolSchema.safeParse(box).error).toBeUndefined();
  });

  it('nimmt Farben ins Symbolformat, aber nur als #rrggbb', () => {
    const base = loxone('knx-extension');
    expect(S.symbolSchema.parse(base).geometry.some((g) => 'color' in g && g.color === bus)).toBe(true);
    const bad = { ...base, geometry: [{ t: 'line', pts: [[0, 0], [1, 1]], color: 'red' }] };
    expect(S.symbolSchema.safeParse(bad).success).toBe(false);
  });
});
