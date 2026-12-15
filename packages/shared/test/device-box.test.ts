import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import * as S from '../src';
import { rebuilt, steppedFront } from './rebuilt';

/**
 * Stände der Gerätekästen: Anschlüsse der Loxone-Symbole vor dem Muster (Commit ff699a4); Prüfsummen aller übrigen
 * Gerätekästen ausser DMX4ALL mit der grösseren Schrift vom 08.12.2026 (bewusst neu geschrieben, Entwurf
 * 2026-12-08-schriftgroesse-design.md; was sich dabei nicht ändern durfte, prüft `lettering.test.ts`), davor im kompakten Look (Entwurf «Symbol-Look kompakt und
 * mittig im Pfad»; die WAGO-Fronten sind seit dem Muster unverändert); Anschlüsse der Loxone-Symbole vor dem kompakten
 * Look (Version 3, Commit 4bf5024).
 */
const BEFORE = JSON.parse(fs.readFileSync(new URL('./fixtures/device-box-before.json', import.meta.url), 'utf8')) as {
  loxonePins: Record<string, [string, string, number, number, string][]>;
  otherBoxes: Record<string, string>;
  loxoneLookPins: Record<string, [string, string, number, number, string][]>;
  /** Anschlüsse der DMX4ALL-Kästen vor den Gruppen (Version 1, Commit e3e7973). */
  dmx4allPins: Record<string, [string, string, number, number, string][]>;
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
  it('zeichnet alle übrigen Gerätekästen wie im kompakten Look festgehalten', () => {
    // Seither umgebaute Symbole (`rebuilt.ts`) sind ausgenommen.
    const now = Object.fromEntries(Object.entries(S.VENDOR_LIBRARIES).filter(([k]) => k !== 'loxone' && k !== 'dmx4all').flatMap(([, lib]) => lib.filter((s) => !rebuilt(s.id) && !steppedFront(s.id)).map((s) => [s.id, digest(s)])));
    expect(now).toEqual(Object.fromEntries(Object.entries(BEFORE.otherBoxes).filter(([id]) => !rebuilt(id) && !steppedFront(id))));
    expect(Object.keys(BEFORE.otherBoxes).filter(rebuilt)).toHaveLength(175);
  });

  it('behält Namen und Kennungen aller Loxone-Anschlüsse, nur die Lage folgt dem Muster', () => {
    const sorted = (v: string[]) => [...v].sort();
    expect(S.LOXONE_LIBRARY.map((s) => s.id)).toEqual(Object.keys(BEFORE.loxonePins));
    for (const s of S.LOXONE_LIBRARY) {
      const before = BEFORE.loxonePins[s.id]!;
      expect(sorted(s.pins.map((p) => p.name)), s.id).toEqual(sorted(before.map((p) => p[1])));
      expect(sorted(s.pins.map((p) => p.id)), s.id).toEqual(sorted(before.map((p) => p[0])));
      // 5-mm-Raster ab 5 mm vom linken Rand, Anschlüsse nur oben und unten.
      const frame = lines(s)[0]!, left = Math.min(...frame.pts.map((p) => p[0]));
      for (const p of s.pins) expect([(p.x - left) % 250, p.x - left >= 500, p.dir === 'up' || p.dir === 'down'], `${s.id} ${p.name}`).toEqual([0, true, true]);
    }
  });

  it('lässt jede Kennung beim selben Anschluss, auch bei doppelten Namen', () => {
    for (const s of S.LOXONE_LIBRARY) {
      const before = BEFORE.loxonePins[s.id]!;
      // Kennung → Name wie in Version 2.
      expect(Object.fromEntries(s.pins.map((p) => [p.id, p.name])), s.id).toEqual(Object.fromEntries(before.map((p) => [p[0], p[1]])));
      // Bei doppelten Namen bestimmt die Nachbarschaft die Rolle (GND der Versorgung oder des Busses …): Mindestens ein
      // früherer Nachbar steht weiterhin neben dem Anschluss mit derselben Kennung.
      const names = before.map((p) => p[1]);
      const neighbours = (row: { id: string; name: string; dir: string }[], id: string) => {
        const side = row.filter((p) => p.dir === row.find((q) => q.id === id)!.dir), i = side.findIndex((p) => p.id === id);
        return [side[i - 1]?.name, side[i + 1]?.name].filter((n): n is string => n !== undefined);
      };
      const old = before.map(([id, name, , , dir]) => ({ id, name, dir }));
      for (const [id, name] of before) {
        if (names.indexOf(name) === names.lastIndexOf(name)) continue;
        const was = neighbours(old, id), now = neighbours(s.pins, id);
        expect(was.some((n) => now.includes(n)), `${s.id} ${id}: früher neben ${was.join(', ')}, jetzt neben ${now.join(', ')}`).toBe(true);
      }
    }
  });

  it('ordnet die Geräte des Musters wie dort an', () => {
    /** Breite, Höhe und Anschlüsse oben und unten mit Abstand vom linken Rand in mm. */
    const layout = (slug: string) => {
      const s = loxone(slug), frame = lines(s)[0]!;
      const [left, top] = [Math.min(...frame.pts.map((p) => p[0])), Math.min(...frame.pts.map((p) => p[1]))];
      const [right, bottom] = [Math.max(...frame.pts.map((p) => p[0])), Math.max(...frame.pts.map((p) => p[1]))];
      const row = (dir: string, y: number) => s.pins.filter((p) => p.dir === dir).map((p) => { expect(p.y).toBe(y); return `${p.name}@${(p.x - left) / 100}`; });
      return { size: [(right - left) / 100, (bottom - top) / 100], top: row('up', top - 250), bottom: row('down', bottom + 250) };
    };
    const at = (names: string[], start = 5) => names.map((n, i) => `${n}@${start + 5 * i}`);
    const numbered = (prefix: string, n: number, from = 1) => Array.from({ length: n }, (_, i) => `${prefix}${i + from}`);
    const pairs = (from: number, n: number) => numbered('Q', n, from).flatMap((q) => [`${q}.1`, `${q}.2`]);
    const link = ['+24V', 'GND', 'BU', 'WH'];
    expect(layout('miniserver')).toEqual({ size: [95, 40], top: at([...link, 'GN', 'WH', ...numbered('I', 8), ...numbered('AI', 4)]), bottom: at(['LAN', ...pairs(1, 8)]) });
    expect(layout('relay-extension')).toEqual({ size: [85, 40], top: at(pairs(1, 8)), bottom: at([...link, ...pairs(9, 6)]) });
    expect(layout('knx-extension')).toEqual({ size: [25, 40], top: at(['KNX+', 'KNX-'], 10), bottom: at(link) });
    expect(layout('dali-extension')).toEqual({ size: [25, 40], top: at(['DA +', 'DA -'], 10), bottom: at(link) });
    expect(layout('1-wire-extension')).toEqual({ size: [25, 40], top: at(['DQ', 'GND', 'VDD'], 7.5), bottom: at(link) });
    expect(layout('modbus-extension')).toEqual({ size: [25, 40], top: at(['B', 'GND', 'A'], 7.5), bottom: at(link) });
    expect(layout('di-extension')).toEqual({ size: [105, 40], top: at(numbered('I', 20)), bottom: at(link) });
    expect(layout('nano-2-relay-tree')).toEqual({ size: [25, 40], top: at(['24V', 'GND', 'Tree +', 'Tree -']), bottom: at(['UP', 'COMMON', 'DOWN'], 7.5) });
  });

  it('zeichnet alle Loxone-Kästen gleich hoch (40 mm, Oberkante −20 mm), Version 6', () => {
    for (const s of S.LOXONE_LIBRARY) {
      const ys = lines(s)[0]!.pts.map((p) => p[1]);
      expect([Math.min(...ys), Math.max(...ys), s.version], s.id).toEqual([-2000, 2000, 6]);
    }
  });

  it('nimmt die Farben aus dem Muster', () => {
    expect(S.BOX_COLORS).toEqual({ supply: '#92d050', link: '#1414e6', relay: '#f01414', analog: '#9a9a9a', bus: '#111111' });
  });

  it('zeichnet jedes Loxone-Gerät gestrichelt, mit Pfeilschild, Kennzeichen links oben und bleibt ungeprüft', () => {
    for (const s of S.LOXONE_LIBRARY) {
      expect(S.symbolSchema.safeParse(s).error, s.id).toBeUndefined();
      expect([s.review, s.version], s.id).toEqual(['unverified', 6]);
      const frame = lines(s)[0]!;
      expect([frame.closed, frame.dash], s.id).toEqual([true, true]);
      const left = Math.min(...frame.pts.map((p) => p[0])), top = Math.min(...frame.pts.map((p) => p[1]));
      expect(s.tagAt, s.id).toEqual({ at: [left - 150, top + 240], anchor: 'end' });
      // Name unter dem Kennzeichen.
      expect(texts(s).some((t) => t.text === s.name && t.at[0] === left - 150 && t.anchor === 'end'), s.id).toBe(true);
      // Das Pfeilschild liegt im Kasten und überdeckt keinen anderen Text.
      const arrow = arrowText(s);
      expect(arrow.size, s.id).toBe(340);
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
    expect(bars(s).map((b) => b.color)).toEqual([supply, link, supply, supply, analog, analog, ...Array(8).fill(relay)]);
    expect(contacts(s)).toHaveLength(8);
    // Je Anschluss eine Klemme (Kreis) und ein waagrechter Name.
    expect(s.geometry.filter((g) => g.t === 'circle')).toHaveLength(s.pins.length);
    expect(texts(s).filter((t) => t.text === 'Q1.1' && !t.vertical)).toHaveLength(1);
  });

  it('Relay Extension: vierzehn rote Paare mit Schliesser-Zeichen zwischen .1 und .2', () => {
    const s = loxone('relay-extension');
    expect(arrowText(s).text).toBe('Relay');
    expect(bars(s).map((b) => b.color)).toEqual([...Array(8).fill(relay), supply, link, ...Array(6).fill(relay)]);
    const pin = (name: string) => s.pins.find((p) => p.name === name)!;
    expect(contacts(s)).toHaveLength(14);
    for (let q = 1; q <= 14; q++) {
      const [a, b] = [pin(`Q${q}.1`), pin(`Q${q}.2`)];
      const c = contacts(s).filter((l) => l.pts[0]![0] > a.x - 100 && l.pts[0]![0] < b.x && Math.abs(l.pts[0]![1] - a.y) < 1200);
      expect(c, `Q${q}`).toHaveLength(1);
    }
    // Doppelklemmen gleichen Potenzials sind kein Relaisausgang.
    expect(contacts(loxone('nano-io-air'))).toHaveLength(0);
    // Relaisbalken ohne Gruppenname.
    expect(texts(s).filter((t) => t.size === 250).map((t) => t.text)).toEqual(['Power', 'Link']);
  });

  it('Tree Extension und KNX Extension: Bus schwarz, Tree grün', () => {
    const knx = loxone('knx-extension');
    expect(bars(knx).map((b) => b.color)).toEqual([bus, supply, link]);
    expect(texts(knx).filter((t) => t.size === 250).map((t) => t.text)).toEqual(['KNX', 'Power', 'Link']);
    expect(arrowText(knx)).toMatchObject({ text: 'KNX', size: 340 });
    const tree = loxone('miniserver-compact');
    expect(bars(tree).map((b) => b.color).slice(0, 4)).toEqual([supply, link, supply, supply]);
    const dali = loxone('dali-extension');
    expect(arrowText(dali).text).toBe('DALI');
    // Im Muster heisst die Gruppe der Modbus Extension «RS485», das Pfeilschild «Modbus».
    const modbus = loxone('modbus-extension');
    expect([texts(modbus).filter((t) => t.size === 250).map((t) => t.text), arrowText(modbus).text]).toEqual([['RS485', 'Power', 'Link'], 'Modbus']);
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

describe('Symbolfarbe, Schemaversion 9', () => {
  it('hebt die Schemaversion, ohne ältere Programmstände auszusperren', () => {
    expect([S.SCHEMA_VERSION, S.MIN_CLIENT_SCHEMA]).toEqual([14, 6]);
    expect(S.MIGRATIONS[8]).toBeTypeOf('function');
  });

  it('liest Version 8: eingefrorene Symbole ohne Farbe bleiben gültig und unverändert', () => {
    const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v8.voltaro', import.meta.url))));
    const index = S.readIndex(docs.index);
    expect([index.invalid, index.schemaVersion]).toEqual([[], S.SCHEMA_VERSION]);
    const symbols = S.readSymbols(docs.index);
    const relay = symbols.get('loxone:relay-extension@2')!;
    expect(relay.geometry.some((g) => 'color' in g)).toBe(false);
    // Alte Lage der Anschlüsse: alle Relais unten.
    expect(relay.pins.filter((p) => p.dir === 'down')).toHaveLength(28);
    for (const page of docs.pages.values()) expect(S.readPage(page).invalid).toEqual([]);
  });

  it('nimmt Symbole mit Farbe in die Projektdatei und liest sie zurück', () => {
    const docs = S.emptyProjectDocs(S.newProjectIndex());
    const key = S.freezeSymbol(docs.index, loxone('miniserver'));
    const back = S.readProjectFile(S.writeProjectFile(docs, 'P', new Date(0)));
    const colors = new Set(S.readSymbols(back.docs.index).get(key)!.geometry.flatMap((g) => ('color' in g && g.color ? [g.color] : [])));
    expect(colors).toEqual(new Set([supply, link, relay, analog]));
  });
});

describe('DMX4ALL: einfache Variante mit Gruppen', () => {
  const dmx = (slug: string) => S.DMX4ALL_LIBRARY.find((s) => s.id === `dmx4all:${slug}`)!;
  /** Anschlussname: oben 4,7 mm unter dem Anschluss (2,2 mm unter dem Rand), unten 3,5 mm über ihm, seitlich auf seiner Höhe. */
  const pinLabel = (s: S.SymbolDef, t: Text) => s.pins.some((p) => p.name === t.text && (p.dir === 'up' || p.dir === 'down'
    ? t.at[0] === p.x && t.at[1] - p.y === (p.dir === 'up' ? 470 : -350)
    : t.at[1] === p.y + 50));
  /** Gruppennamen: Texte der Grösse bis 200 ausser Anschluss- und Gerätenamen. */
  const groupTexts = (s: S.SymbolDef) => texts(s).filter((t) => t.size <= 250 && !t.vertical && !pinLabel(s, t) && t.text !== s.name);

  it('lässt Kennungen, Namen und Seiten aller Anschlüsse wie in Version 1', () => {
    expect(S.DMX4ALL_LIBRARY.map((s) => s.id)).toEqual(Object.keys(BEFORE.dmx4allPins));
    for (const s of S.DMX4ALL_LIBRARY) expect(s.pins.map((p) => [p.id, p.name, p.dir]), s.id).toEqual(BEFORE.dmx4allPins[s.id]!.map(([id, name, , , dir]) => [id, name, dir]));
  });

  it('Version 5, durchgezogener Rahmen, kein Pfeilschild, Kennzeichen links oben', () => {
    for (const s of S.DMX4ALL_LIBRARY) {
      expect(S.symbolSchema.safeParse(s).error, s.id).toBeUndefined();
      expect([s.version, s.review, s.pathX], s.id).toEqual([5, 'unverified', 0]);
      const frame = lines(s)[0]!;
      expect([frame.closed, frame.dash], s.id).toEqual([true, undefined]);
      expect(lines(s).some((l) => l.pts.length === 5 && !l.closed), s.id).toBe(false);
      const left = Math.min(...frame.pts.map((p) => p[0])), top = Math.min(...frame.pts.map((p) => p[1]));
      expect(s.tagAt, s.id).toEqual({ at: [left - 100, top + 300], anchor: 'end' });
      // Keine Kreise: Anschlüsse als Striche.
      expect(s.geometry.some((g) => g.t === 'circle'), s.id).toBe(false);
    }
  });

  it('Balken nach den Farbregeln des Musters', () => {
    expect(bars(dmx('dmx-relais-8-inrush')).map((b) => b.color)).toEqual([supply, bus, ...Array(8).fill(relay)]);
    expect(groupTexts(dmx('dmx-relais-8-inrush')).map((t) => t.text)).toEqual(['Power', 'DMX']);
    expect(bars(dmx('dmx-relais-analog-interface-4')).map((b) => b.color)).toEqual([supply, bus, ...Array(4).fill(relay), analog]);
    expect(bars(dmx('dmx-led-dimmer-x9')).map((b) => b.color)).toEqual([supply, bus, analog]);
    expect(bars(dmx('dmx-splitter-6')).map((b) => b.color)).toEqual([supply, bus, bus, ...Array(6).fill(bus)]);
    expect(groupTexts(dmx('dmx-splitter-6')).map((t) => t.text)).toEqual(['Power', 'IN', 'THRU', ...Array.from({ length: 6 }, (_, i) => `OUT${i + 1}`)]);
    // Seitliche Gruppen nur als Balken.
    expect(bars(dmx('dmx-led-dimmer-4')).map((b) => b.color)).toEqual([bus, supply, analog]);
    expect(groupTexts(dmx('dmx-led-dimmer-4'))).toEqual([]);
    // Ohne Anschlüsse keine Balken; Relaisausgänge ohne Schliesser-Zeichen.
    expect(bars(dmx('dcf77-key'))).toEqual([]);
    expect(contacts(dmx('dmx-relais-8-inrush'))).toEqual([]);
  });

  it('Gruppennamen liegen im Kasten und überdecken weder einander noch Anschluss- oder Gerätenamen', () => {
    type Box = { x0: number; x1: number; y0: number; y1: number; text: string };
    const box = (t: Text): Box => {
      if (t.vertical) {
        // Senkrecht, von unten nach oben gelesen: «end» liegt oben.
        const w = S.textWidth(t.text, t.size);
        const [y0, y1] = t.anchor === 'end' ? [t.at[1], t.at[1] + w] : [t.at[1] - w, t.at[1]];
        return { x0: t.at[0] - t.size * 0.75, x1: t.at[0], y0, y1, text: t.text };
      }
      const w = S.textWidth(t.text, t.size), x0 = t.anchor === 'middle' ? t.at[0] - w / 2 : t.anchor === 'end' ? t.at[0] - w : t.at[0];
      return { x0, x1: x0 + w, y0: t.at[1] - t.size * 0.75, y1: t.at[1] + t.size * 0.2, text: t.text };
    };
    const overlap = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    let labelled = 0;
    for (const s of S.DMX4ALL_LIBRARY) {
      const frame = lines(s)[0]!;
      const [left, right] = [Math.min(...frame.pts.map((p) => p[0])), Math.max(...frame.pts.map((p) => p[0]))];
      const groups = groupTexts(s).map(box);
      labelled += groups.length;
      const others = texts(s).filter((t) => !groupTexts(s).includes(t)).map(box);
      for (const g of groups) {
        expect(g.x0 >= left && g.x1 <= right, `${s.id}: ${g.text}`).toBe(true);
        for (const o of [...groups.filter((x) => x !== g), ...others]) expect(overlap(g, o), `${s.id}: ${g.text} / ${o.text}`).toBe(false);
      }
    }
    expect(labelled).toBeGreaterThan(100);
  });

  it('Balken in der einfachen Variante verschieben keine Anschlüsse', () => {
    const input = { id: 'box:s', name: 'S', category: 'K', letter: 'K', top: ['A', 'B', 'C'], left: ['L1', 'L2'] };
    const plain = S.deviceBox(input);
    const grouped = S.deviceBox({ ...input, bars: [{ side: 'top', from: 0, count: 2, label: 'Bus', color: bus }, { side: 'left', from: 0, count: 2, label: 'Seite', color: supply }] });
    expect(grouped.pins).toEqual(plain.pins);
    expect(grouped.tagAt).toEqual(plain.tagAt);
    const [b] = bars(grouped);
    expect(Math.min(...b!.pts.map((p) => p[0]))).toBe(grouped.pins[0]!.x - 215);
    expect(texts(grouped).find((t) => t.text === 'Bus')!.at[0]).toBe((grouped.pins[0]!.x + grouped.pins[1]!.x) / 2);
    expect(texts(grouped).some((t) => t.text === 'Seite')).toBe(false);
    // Muster und einfache Variante zugleich sind ein Fehler.
    expect(() => S.deviceBox({ ...input, groups: [], bars: [] })).toThrow(/groups.*bars/);
  });
});
