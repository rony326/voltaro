import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as S from '../src';
import { brandedFront } from './rebuilt';

/**
 * Beschriftung der WAGO-Schemasymbole in Zeilen (Entwurf 2026-12-10-wago-design.md, Variante 1): Klemmennummer am
 * Rand, Bezeichnung dahinter, jede Zeile für sich bis 1,75 mm. Statt «Erde» steht das Schutzleiterzeichen, ETHERNET heisst
 * ETH, RS232/RS485 steht auf zwei Zeilen. `fixtures/boxes-before-lettering.json` hält Anschlüsse und Rahmen von vorher fest.
 */
type Before = Record<string, { pins: string; frame: number[] }>;
const before = JSON.parse(fs.readFileSync(new URL('./fixtures/boxes-before-lettering.json', import.meta.url), 'utf8')) as Before;
const schematic = S.WAGO_LIBRARY.filter((s) => s.id.startsWith('wago:'));
const find = (slug: string) => schematic.find((s) => s.id === `wago:${slug}`)!;
type Text = Extract<S.SymbolShape, { t: 'text' }>;
type Line = Extract<S.SymbolShape, { t: 'line' }>;
const pinHash = (s: S.SymbolDef) => createHash('sha1').update(JSON.stringify([s.pathX ?? null, s.pins.map((p) => [p.id, p.name, p.x, p.y, p.dir])])).digest('hex').slice(0, 16);
const frame = (s: S.SymbolDef) => {
  const f = s.geometry.find((g) => g.t === 'line' && g.closed && !g.fill && g.pts.length === 4) as Line;
  return [Math.min(...f.pts.map((p) => p[0])), Math.min(...f.pts.map((p) => p[1])), Math.max(...f.pts.map((p) => p[0])), Math.max(...f.pts.map((p) => p[1]))];
};
/** Reines Eingangsmodul: alle Anschlüsse oben (Auftraggeber, 13.12.2026). */
const raised = (s: S.SymbolDef) => /^WAGO [DA]I$/.test(s.category) && s.pins.length > 0 && s.pins.every((p) => p.dir === 'up');
/** Alle Texte ausser dem Gerätenamen. */
const labels = (s: S.SymbolDef) => s.geometry.filter((g): g is Text => g.t === 'text' && g.text !== s.name);
/** Zeilen an einem Anschluss, vom Rand nach innen. */
const linesAt = (s: S.SymbolDef, pin: S.Pin) => labels(s).filter((t) => t.at[0] === pin.x && (pin.dir === 'up' ? t.at[1] < nameY(s) : t.at[1] > nameY(s)))
  .sort((a, b) => (pin.dir === 'up' ? a.at[1] - b.at[1] : b.at[1] - a.at[1]));
const nameY = (s: S.SymbolDef) => (s.geometry.find((g) => g.t === 'text' && g.text === s.name) as Text).at[1];
/** Schutzleiterzeichen: dünner, geschlossener Kreiszug. */
const signs = (s: S.SymbolDef) => s.geometry.filter((g): g is Line => g.t === 'line' && !!g.closed && g.pts.length >= 12);
const centre = (l: Line): [number, number] => [Math.round(l.pts.reduce((n, p) => n + p[0], 0) / l.pts.length), Math.round(l.pts.reduce((n, p) => n + p[1], 0) / l.pts.length)];
const fit = (text: string) => Math.max(70, Math.min(175, Math.floor(460 / S.textWidth(text, 1))));

describe('WAGO: Beschriftung in Zeilen', () => {
  it('alle Schemasymbole haben Version 5, Eingangsmodule mit den Anschlüssen oben Version 6, die Fronten bleiben', () => {
    expect([...new Set(schematic.map((s) => s.version))].sort()).toEqual([5, 6]);
    expect(schematic.filter((s) => (s.version === 6) !== raised(s)).map((s) => s.id)).toEqual([]);
    // Fronten: Version 1, die der PFC-Controller 2 (Stufenlinie, `vendor-wago.test.ts`).
    expect([...new Set(S.WAGO_LIBRARY.filter((s) => s.id.startsWith('wago-view:') && !brandedFront(s.id)).map((s) => s.version))]).toEqual([1]);
  });

  it('Module: kein Anschluss wandert seitlich, Kennung und Name bleiben, kein Rahmen ändert sich', () => {
    const modules = schematic.filter((s) => s.category !== 'WAGO PFC');
    expect(modules).toHaveLength(152);
    // Eingangsmodule tragen ihre Anschlüsse seit dem 13.12.2026 oben: zurückgespiegelt an die Unterkante sind es dieselben.
    const lowered = (s: S.SymbolDef): S.SymbolDef => (raised(s) ? { ...s, pins: s.pins.map((p) => ({ ...p, y: frame(s)[3]! + 250, dir: 'down' as const })) } : s);
    expect(modules.filter(raised)).toHaveLength(92);
    expect(modules.filter((s) => pinHash(lowered(s)) !== before[s.id]!.pins).map((s) => s.id)).toEqual([]);
    expect(modules.filter((s) => frame(s).join() !== before[s.id]!.frame.join()).map((s) => s.id)).toEqual([]);
  });

  it('Controller: mit zwei Zeilen oben und unten 15 mm hoch, mit RS232/RS485 (drei Zeilen) 17,5 mm', () => {
    for (const slug of ['750-8100', '750-8101', '750-8110', '750-8111', '750-8210', '750-8211', '750-8203', '750-8213', '750-8215', '750-8302']) {
      const [, y0, , y1] = frame(find(slug));
      expect([slug, y0, y1]).toEqual([slug, -750, 750]);
      expect(find(slug).pins.map((p) => p.y).every((y) => y === -1000 || y === 1000), slug).toBe(true);
    }
    for (const slug of ['750-8102', '750-8202', '750-8204', '750-8206', '750-8207', '750-8212']) {
      const [, y0, , y1] = frame(find(slug));
      expect([slug, y0, y1]).toEqual([slug, -750, 1000]);
      expect(find(slug).pins.filter((p) => p.dir === 'down').every((p) => p.y === 1250), slug).toBe(true);
    }
    // Der Gerätename hat zu den Zeilen oben und unten mindestens 1,5 mm Luft.
    for (const s of schematic.filter((x) => x.category === 'WAGO PFC')) {
      const name = s.geometry.find((g): g is Text => g.t === 'text' && g.text === s.name)!;
      const above = Math.max(...labels(s).filter((t) => t.at[1] < name.at[1]).map((t) => t.at[1] + 40));
      const below = Math.min(...labels(s).filter((t) => t.at[1] > name.at[1]).map((t) => t.at[1] - 135));
      expect(name.at[1] - name.size * 0.75 - above, s.id).toBeGreaterThanOrEqual(140);
      expect(below - (name.at[1] + name.size * 0.2), s.id).toBeGreaterThanOrEqual(140);
    }
    for (const s of schematic) expect(s.pins.every((p) => p.x % S.GRID === 0 && p.y % S.GRID === 0), s.id).toBe(true);
  });

  it('Klemmennummer am Rand, Bezeichnung dahinter, beide 1,75 mm', () => {
    const s = find('750-430');
    const pin = s.pins.find((p) => p.name === '1 DI 1')!;
    // Eingangsmodul: Anschlüsse oben, die Nummer an der Oberkante, die Bezeichnung darunter.
    expect(pin.dir).toBe('up');
    expect(linesAt(s, pin).map((t) => [t.text, t.size, t.anchor])).toEqual([['1', 175, 'middle'], ['DI 1', 175, 'middle']]);
    expect(labels(s).some((t) => t.text === '1 DI 1')).toBe(false);
    // Ausgangsmodul: Anschlüsse unten, die Nummer an der Unterkante, die Bezeichnung darüber.
    const out = find('750-530'), q = out.pins.find((p) => p.name === '1 DO 1')!;
    expect(q.dir).toBe('down');
    expect(linesAt(out, q).map((t) => [t.text, t.size, t.anchor])).toEqual([['1', 175, 'middle'], ['DO 1', 175, 'middle']]);
    const sixteen = find('750-1405');
    // Fünf Zeichen sind bei 1,75 mm breiter als 4,6 mm und werden eingepasst.
    expect(linesAt(sixteen, sixteen.pins.find((p) => p.name === '16 DI 16')!).map((t) => [t.text, t.size])).toEqual([['16', 175], ['DI 16', 155]]);
    // Ohne Klemmennummer eine Zeile.
    const plain = find('750-535');
    expect(linesAt(plain, plain.pins.find((p) => p.name === 'DO 1')!).map((t) => [t.text, t.size])).toEqual([['DO 1', 175]]);
  });

  it('die Zeilen ergeben zusammen den Anschlussnamen', () => {
    for (const s of schematic) for (const pin of s.pins) {
      if (/Erde|\/|Stecker|Sense|HART/.test(pin.name)) continue;
      const lines = linesAt(s, pin).map((t) => t.text);
      // Eine geteilte Bezeichnung ohne Klemmennummer liest sich unten von innen zum Rand (`Schirm 1`).
      expect([lines.join(' '), [...lines].reverse().join(' ')], `${s.id} ${pin.name}`).toContain(pin.name);
      expect(lines.length, `${s.id} ${pin.name}`).toBeLessThanOrEqual(2);
    }
    const flat = find('750-1400');
    expect(linesAt(flat, flat.pins[0]!).map((t) => t.text)).toEqual(['1–20', 'Stecker']);
    // Überlange Bezeichnungen sind geteilt und von oben nach unten zu lesen; der Kasten bleibt 12,5 mm hoch.
    const sense = find('750-562');
    expect(linesAt(sense, sense.pins.find((p) => p.name === '2 +Sense AO 1')!).map((t) => t.text)).toEqual(['2', 'AO 1', '+Sense']);
    expect(frame(sense).slice(1).filter((_, i) => i !== 1)).toEqual([-750, 500]);
    const knx = find('750-849');
    expect(linesAt(knx, knx.pins[0]!).map((t) => t.text)).toEqual(['RJ-45', '1']);
    const hart = find('750-482-000-001');
    // Oben (Eingangsmodul) folgt die geteilte Bezeichnung der Nummer in Leserichtung.
    expect(linesAt(hart, hart.pins.find((p) => p.name === '1 +HART 1')!).map((t) => t.text)).toEqual(['1', '+HART', '1']);
  });

  it('jede Zeile so gross wie möglich bis 1,75 mm und höchstens 4,6 mm breit; die meisten stehen mit 1,75 mm', () => {
    const all = schematic.flatMap((s) => labels(s).map((t) => [s.id, t] as const));
    for (const [id, t] of all) {
      expect(t.size, `${id} ${t.text}`).toBe(fit(t.text));
      if (t.size > 70) expect(S.textWidth(t.text, t.size), `${id} ${t.text}`).toBeLessThanOrEqual(460);
    }
    expect(all.filter(([, t]) => t.size === 175).length / all.length).toBeGreaterThan(0.8);
    // Kleiner als 1,2 mm bleibt nur das eine lange Wort.
    expect([...new Set(all.filter(([, t]) => t.size < 120).map(([, t]) => `${t.text} ${t.size}`))]).toEqual(['Stecker 115']);
  });

  it('Schutzleiterzeichen statt «Erde»; der Anschluss heisst in Listen weiter Erde', () => {
    let count = 0;
    for (const s of schematic) {
      expect(labels(s).some((t) => /Erde/.test(t.text)), s.id).toBe(false);
      const earth = s.pins.filter((p) => /(^| )Erde$/.test(p.name));
      expect(signs(s).map((l) => centre(l)[0]).sort((a, b) => a - b), s.id).toEqual(earth.map((p) => p.x).sort((a, b) => a - b));
      count += earth.length;
    }
    expect(count).toBe(86);
    // 750-400 (Eingänge): Klemme 4 oben, Nummer am Rand, das Zeichen darunter, im Kasten.
    const top = find('750-400'), upper = top.pins.find((p) => p.name === '4 Erde')!;
    expect(linesAt(top, upper).map((t) => t.text)).toEqual(['4']);
    const above = signs(top).find((l) => centre(l)[0] === upper.x)!.pts.map((p) => p[1]);
    expect(Math.min(...above)).toBeGreaterThan(linesAt(top, upper)[0]!.at[1] + 175 * 0.2);
    expect(Math.max(...above)).toBeLessThan(nameY(top) - 225 * 0.75);
    // 750-501 (Ausgänge): Klemme 4 unten, Nummer am Rand, das Zeichen darüber, im Kasten.
    const s = find('750-501');
    const pin = s.pins.find((p) => p.name === '4 Erde')!;
    expect(linesAt(s, pin).map((t) => t.text)).toEqual(['4']);
    const sign = signs(s).find((l) => centre(l)[0] === pin.x)!;
    const ys = sign.pts.map((p) => p[1]);
    expect(Math.max(...ys)).toBeLessThan(linesAt(s, pin)[0]!.at[1] - 175 * 0.75);
    expect(Math.min(...ys)).toBeGreaterThan(nameY(s));
    expect(Math.max(...sign.pts.map((p) => p[0])) - Math.min(...sign.pts.map((p) => p[0]))).toBe(200);
    // Drei waagrechte Striche, nach unten kürzer, und der Stiel vom Kreis.
    const bars = s.geometry.filter((g): g is Line => g.t === 'line' && !g.closed && g.pts.length === 2 && g.pts[0]![1] === g.pts[1]![1] && Math.abs((g.pts[0]![0] + g.pts[1]![0]) / 2 - pin.x) < 1 && g.pts[0]![1] > Math.min(...ys) && g.pts[0]![1] < Math.max(...ys));
    expect(bars).toHaveLength(3);
    const widths = [...bars].sort((a, b) => a.pts[0]![1] - b.pts[0]![1]).map((bar) => Math.abs(bar.pts[1]![0] - bar.pts[0]![0]));
    expect(widths).toEqual([...widths].sort((a, b) => b - a));
    expect(new Set(widths).size).toBe(3);
  });

  it('ETHERNET heisst ETH', () => {
    expect(schematic.flatMap((s) => s.pins.map((p) => p.name)).filter((n) => /ETHERNET/.test(n))).toEqual([]);
    const s = find('750-8101');
    expect(s.pins.filter((p) => p.dir === 'up').map((p) => p.name)).toEqual(['X1 ETH', 'X2 ETH']);
    expect(linesAt(s, s.pins[0]!).map((t) => [t.text, t.size])).toEqual([['X1', 175], ['ETH', 175]]);
    expect(find('750-8210').pins.slice(0, 4).map((p) => p.name)).toEqual(['X1 ETH', 'X2 ETH', 'X11 ETH', 'X12 ETH']);
  });

  it('RS232/RS485 auf zwei Zeilen unter der Steckernummer', () => {
    const s = find('750-8212');
    expect(s.pins.filter((p) => p.dir === 'up').map((p) => p.name)).toEqual(['X1 ETH', 'X2 ETH', 'X3 RS232/RS485']);
    const lines = linesAt(s, s.pins.find((p) => p.name === 'X3 RS232/RS485')!);
    expect(lines.map((t) => t.text)).toEqual(['X3', 'RS232', 'RS485']);
    expect(lines[1]!.size).toBe(lines[2]!.size);
    expect(lines[1]!.size).toBeGreaterThanOrEqual(140);
    // Der PFC300 hat nur RS485.
    const pfc300 = find('750-8302');
    expect(pfc300.pins.filter((p) => p.dir === 'up').map((p) => p.name)).toEqual(['X1 ETH', 'X2 ETH', 'X3 RS485']);
    expect(linesAt(pfc300, pfc300.pins[2]!).map((t) => t.text)).toEqual(['X3', 'RS485']);
    expect(find('750-8206').pins.filter((p) => p.dir === 'up').map((p) => p.name)).toEqual(['X1 ETH', 'X2 ETH', 'X3 RS232/RS485', 'X4 CAN', 'X5 DP']);
  });

  it('kein Text überdeckt einen anderen oder ein Schutzleiterzeichen, alles liegt im Rahmen', () => {
    const box = (t: Text) => { const w = S.textWidth(t.text, t.size), x0 = t.at[0] - w / 2; return { x0, x1: x0 + w, y0: t.at[1] - t.size * 0.75, y1: t.at[1] + t.size * 0.2 }; };
    for (const s of schematic) {
      const [fx0, fy0, fx1, fy1] = frame(s);
      const boxes = [
        ...s.geometry.filter((g): g is Text => g.t === 'text').map(box),
        ...signs(s).map((l) => ({ x0: Math.min(...l.pts.map((p) => p[0])), x1: Math.max(...l.pts.map((p) => p[0])), y0: Math.min(...l.pts.map((p) => p[1])), y1: Math.max(...l.pts.map((p) => p[1])) })),
      ];
      for (let i = 0; i < boxes.length; i++) {
        const a = boxes[i]!;
        expect(a.y0 >= fy0! && a.y1 <= fy1!, `${s.id} ${i} senkrecht`).toBe(true);
        for (let j = i + 1; j < boxes.length; j++) { const o = boxes[j]!; expect(a.x0 < o.x1 && o.x0 < a.x1 && a.y0 < o.y1 && o.y0 < a.y1, `${s.id} ${i}/${j}`).toBe(false); }
      }
      expect(fx1! - fx0!).toBeGreaterThan(0);
    }
  });

  it('Zeilen gibt es nur im einfachen Kasten; andere Kästen bleiben einzeilig', () => {
    expect(() => S.deviceBox({ id: 'test:a', name: 'A', category: 'T', letter: 'K', bottom: ['1 A'], groups: [], lines: { bottom: [['1', 'A']] } })).toThrow(/lines/);
    const one = S.deviceBox({ id: 'test:b', name: 'B', category: 'T', letter: 'K', bottom: ['1 Erde'], lines: { bottom: [['1', S.EARTH_SIGN]] } });
    expect(one.pins.map((p) => [p.id, p.name])).toEqual([['1 Erde', '1 Erde']]);
    expect(signs(one)).toHaveLength(1);
    const logo = S.SIEMENS_LIBRARY[0]!;
    expect(signs(logo)).toHaveLength(0);
  });
});
