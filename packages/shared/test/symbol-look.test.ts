import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import * as S from '../src';
import { raisedWago, rebuilt, steppedFront } from './rebuilt';
import { lookVersion } from './redrawn';

describe('Pfadmitte, Schemaversion 10', () => {
  it('liest Version 9 unverändert', () => {
    const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v9.voltaro', import.meta.url))));
    const index = S.readIndex(docs.index);
    expect([index.invalid, index.schemaVersion]).toEqual([[], S.SCHEMA_VERSION]);
    for (const s of S.readSymbols(docs.index).values()) expect(s.pathX).toBeUndefined();
    for (const page of docs.pages.values()) expect(S.readPage(page).invalid).toEqual([]);
  });

  it('nimmt pathX an, nur ganzzahlig im Raster', () => {
    const base = S.LIBRARY[0]!;
    expect(S.symbolSchema.safeParse({ ...base, pathX: 500 }).success).toBe(true);
    expect(S.symbolSchema.safeParse({ ...base, pathX: 10.5 }).success).toBe(false);
    expect(S.symbolSchema.safeParse({ ...base, pathX: 100 }).success).toBe(false);
  });
});

const before: Record<string, { version: number; pins: string[]; geometry: string }> = JSON.parse(fs.readFileSync(new URL('./fixtures/symbols-before-look.json', import.meta.url), 'utf8'));
const hash = (s: S.SymbolDef) => createHash('sha1').update(JSON.stringify(s.geometry)).digest('hex');
const basis = (id: string) => S.LIBRARY.find((x) => x.id === `basis:${id}`)!;

describe('Stilmodul', () => {
  it('legt Netzleiter auf feste Plätze', () => {
    expect(S.slotRow(['L1', 'L2', 'L3', 'N', 'PE'])).toEqual([-500, 0, 500, 1000, 1500]);
    expect(S.slotRow(['L', 'N', 'PE'])).toEqual([0, 500, 1000]);
    expect(S.slotRow(['L1', 'N'])).toEqual([-500, 1000]);
    expect(S.slotRow(['L', 'L1'])).toBeNull();
    expect(S.slotRow(['1', '2'])).toBeNull();
    expect(S.slotRow([])).toBeNull();
  });
});

describe('Schaltglieder kompakt und mittig', () => {
  const SWITCHING = ['ls-1p', 'ls-3p', 'ls-1p-nt', 'ls-3p-nt', 'fi-2p', 'fi-4p', 'fils-2p', 'fils-4p', 'sicherung', 'sicherung-3p', 'ls-3x1p', 'ueberlastrelais-3p',
    'hauptkontakte-3p', 'hauptschalter-3p', 'schliesser', 'oeffner', 'wechsler', 'kanalkontakt', 'schuetz-spule', 'relais-spule', 'relais-ansprech', 'relais-rueckfall',
    'relais-ansprech-rueckfall', 'schrittschalter', 'schliesser-ansprech', 'schliesser-rueckfall', 'oeffner-ansprech', 'oeffner-rueckfall', 'taster-s', 'taster-oe', 'schalter',
    'ueberspannung-1p', 'ueberspannung-1p-melde', 'ueberspannung-2p', 'ueberspannung-2p-melde', 'ueberspannung-3p', 'ueberspannung-3p-melde', 'ueberspannung-4p', 'ueberspannung-4p-melde'];
  it.each(SWITCHING)('%s: Pfadmitte, ±5 mm, neue Version, gleiche Kennungen', (id) => {
    const s = basis(id);
    expect(s.pathX).toBe(0);
    expect(new Set(s.pins.filter((p) => p.dir === 'up' || p.dir === 'down').map((p) => Math.abs(p.y)))).toEqual(new Set([500]));
    expect(s.pins.every((p) => p.x % 250 === 0 && p.y % 250 === 0)).toBe(true);
    expect(s.version).toBe(lookVersion(s.id, before[s.id]!.version));
    expect(s.pins.map((p) => p.id)).toEqual(before[s.id]!.pins);
    expect(hash(s)).not.toBe(before[s.id]!.geometry);
  });

  it('legt Pole auf die festen Plätze', () => {
    const x = (id: string, pin: string) => basis(id).pins.find((p) => p.id === pin)!.x;
    expect(['1', '3', '5'].map((p) => x('ls-3p', p))).toEqual([-500, 0, 500]);
    expect(['1', '3', '5', 'N'].map((p) => x('ls-3p-nt', p))).toEqual([-500, 0, 500, 1000]);
    expect(['1', '3', '5', 'N'].map((p) => x('fi-4p', p))).toEqual([-500, 0, 500, 1000]);
    expect(['1', '3', '5', 'N'].map((p) => x('fils-4p', p))).toEqual([-500, 0, 500, 1000]);
    expect(['1', 'N'].map((p) => x('fi-2p', p))).toEqual([0, 500]);
    expect(['1', 'N'].map((p) => x('ls-1p-nt', p))).toEqual([0, 500]);
    expect(['L1', 'L2', 'L3', 'N', 'PE'].map((p) => x('ueberspannung-4p', p))).toEqual([-500, 0, 500, 1000, 250]);
    expect(['L1', 'L2', 'L3', 'PE'].map((p) => x('ueberspannung-3p', p))).toEqual([-500, 0, 500, 0]);
    expect(['L', 'N', 'PE'].map((p) => x('ueberspannung-2p', p))).toEqual([0, 500, 250]);
    expect(x('ls-1p', '1')).toBe(0);
    expect(['11', '12', '14'].map((p) => x('ueberspannung-4p-melde', p))).toEqual([2750, 2750, 2750]);
    expect(basis('ueberspannung-4p-melde').pins.filter((p) => ['11', '12', '14'].includes(p.id)).every((p) => p.dir === 'right')).toBe(true);
  });

  it('zeichnet den Klemmenkasten 5 × 5 mm auf der Pfadmitte', () => {
    expect([S.BLOCK_BOX.version, S.BLOCK_BOX.pathX]).toEqual([before[S.BLOCK_BOX.id]!.version + 1, 0]);
    expect(S.BLOCK_BOX.pins.map((p) => [p.id, p.x, p.y])).toEqual([['1', 0, -250], ['2', 0, 250]]);
  });
});

describe('Grundbibliothek vollständig kompakt und mittig', () => {
  it.each(S.LIBRARY.map((s) => s.id))('%s: Pfadmitte, neue Version, gleiche Kennungen, Raster', (id) => {
    const s = S.LIBRARY.find((x) => x.id === id)!;
    expect(s.pathX).toBe(0);
    const was = before[s.id];
    // Nach dem kompakten Look neu hinzugekommene Symbole beginnen mit Version 1.
    expect(s.version).toBe(was ? lookVersion(s.id, was.version) : 1);
    if (was) expect(s.pins.map((p) => p.id)).toEqual(was.pins);
    expect(s.pins.filter((p) => p.x % 250 !== 0 || p.y % 250 !== 0)).toEqual([]);
  });

  it('legt die Netzanschlüsse der Geräte auf die festen Plätze', () => {
    const x = (id: string, pins: string[]) => pins.map((n) => basis(id).pins.find((p) => p.id === n)!.x);
    expect(x('motor-3ph', ['U1', 'V1', 'W1'])).toEqual([-500, 0, 500]);
    expect(x('motor-3ph-6', ['U1', 'V1', 'W1'])).toEqual([-500, 0, 500]);
    expect(x('frequenzumrichter', ['L1', 'L2', 'L3', 'PE'])).toEqual([-500, 0, 500, 1500]);
    expect(x('netzteil', ['L', 'N'])).toEqual([0, 500]);
    expect(x('motorschutz-3p', ['1', '3', '5'])).toEqual([-500, 0, 500]);
  });

  it.each(['motorschutz-3p', 'motor-3ph', 'motor-3ph-6', 'motor-1ph', 'frequenzumrichter', 'trafo', 'netzteil', 'meldeleuchte', 'sensor-3l', 'switch-5', 'switch-8'])(
    '%s: senkrechte Anschlüsse höchstens 10 mm von der Mitte, Zeichnung kompakter', (id) => {
      const s = basis(id);
      const vertical = s.pins.filter((p) => p.dir === 'up' || p.dir === 'down');
      expect(vertical.length).toBeGreaterThan(0);
      expect(vertical.filter((p) => Math.abs(p.y) > 1000)).toEqual([]);
      expect(hash(s)).not.toBe(before[s.id]!.geometry);
    });
});

describe('Gerätekästen kompakt und mittig', () => {
  const BOX = JSON.parse(fs.readFileSync(new URL('./fixtures/device-box-before.json', import.meta.url), 'utf8')) as {
    loxoneLookPins: Record<string, [string, string, number, number, string][]>;
  };
  type Line = Extract<S.SymbolShape, { t: 'line' }>;
  type Text = Extract<S.SymbolShape, { t: 'text' }>;
  const frame = (s: S.SymbolDef) => {
    const f = s.geometry.find((g): g is Line => g.t === 'line')!;
    const xs = f.pts.map((p) => p[0]), ys = f.pts.map((p) => p[1]);
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  };
  const all = Object.values(S.VENDOR_LIBRARIES).flat();
  const boxes = all.filter((s) => !s.id.startsWith('wago-view:'));

  it('alle Gerätekästen: Pfadmitte, neue Version (drei Schritte: kompakt, Anschlusslinie oben, grössere Schrift), gleiche Kennungen, Raster, keine doppelten Lagen', () => {
    expect(boxes.length).toBeGreaterThan(400);
    for (const s of boxes) {
      const was = before[s.id]!;
      expect(was, s.id).toBeDefined();
      // Seither umgebaute Symbole (`rebuilt.ts`) haben eine weitere Version und andere Anschlüsse, WAGO-Eingangsmodule zwei weitere.
      expect([s.pathX !== undefined && s.pathX % 250 === 0, s.version], s.id).toEqual([true, was.version + (raisedWago(s) ? 5 : rebuilt(s.id) ? 4 : 3)]);
      if (!rebuilt(s.id)) expect(s.pins.map((p) => p.id), s.id).toEqual(was.pins);
      expect(s.pins.filter((p) => p.x % 250 !== 0 || p.y % 250 !== 0), s.id).toEqual([]);
      const spots = s.pins.map((p) => `${p.dir}@${p.x},${p.y}`);
      expect(spots.length, s.id).toBe(new Set(spots).size);
    }
  });

  it('Weidmüller PRO TOP3 480W: Netzanschlüsse auf festen Plätzen, Kasten 12,5 mm hoch', () => {
    const s = S.POWER_LIBRARY.find((x) => x.name.startsWith('Weidmüller PRO TOP3 480W'))!;
    expect(s.pathX).toBe(0);
    expect(['L1', 'L2', 'L3', 'PE'].map((n) => s.pins.find((p) => p.name === n)!.x)).toEqual([-500, 0, 500, 1500]);
    const f = frame(s);
    expect(f.bottom - f.top).toBe(1250);
    // Oben und unten je 2,5 mm Anschlusslinie ausserhalb des Kastens.
    for (const p of s.pins) {
      const edge = p.dir === 'up' ? f.top : f.bottom;
      expect(p.y, p.name).toBe(p.dir === 'up' ? edge - 250 : edge + 250);
      const stub = s.geometry.some((g) => g.t === 'line' && !g.closed && g.pts.length === 2 && g.pts.every((q) => q[0] === p.x) && g.pts.some((q) => q[1] === p.y) && g.pts.some((q) => q[1] === edge));
      expect(stub, p.name).toBe(true);
    }
    // Kasten umschliesst beide Reihen mit 2,5 mm Rand, breiter nur für den Gerätenamen.
    const [first, last] = [Math.min(...s.pins.map((p) => p.x)) - 250, Math.max(...s.pins.map((p) => p.x)) + 250];
    expect([f.left <= first, f.right >= last, f.left + f.right === first + last]).toEqual([true, true, true]);
    if (f.right - f.left > last - first) expect(f.right - f.left - 500).toBeLessThan(S.textWidth(s.name, S.NAME_MIN) + 400);
    const short = S.deviceBox({ id: 'box:k', name: 'PRO TOP3', category: 'K', letter: 'T', top: ['L1', 'L2', 'L3', 'PE'], bottom: ['+', '+', '-', '-', '13', '14', 'NO'] });
    expect([frame(short).left, frame(short).right]).toEqual([-1750, 1750]);
    // Gerätename in der Mitte, 1,8 bis 2,25 mm je nach Platz; Anschlussnamen innen, waagrecht.
    const name = s.geometry.find((g): g is Text => g.t === 'text' && g.text === s.name)!;
    expect([name.size >= S.NAME_MIN && name.size <= S.NAME_SIZE, name.anchor, name.at[0]]).toEqual([true, 'middle', (f.left + f.right) / 2]);
    expect(name.at[1] > f.top && name.at[1] < f.bottom).toBe(true);
    for (const p of s.pins) {
      const label = s.geometry.find((g): g is Text => g.t === 'text' && g.text === p.name && g.at[0] === p.x)!;
      expect([label.vertical, label.at[1] > f.top && label.at[1] < f.bottom], p.name).toEqual([undefined, true]);
    }
  });

  it('stellt Reihen ohne reine Netzleiter mittig', () => {
    const box = (top: string[], extra: Partial<S.BoxInput> = {}) => S.deviceBox({ id: 'box:t', name: 'T', category: 'K', letter: 'K', top, bottom: ['+', '-'], ...extra });
    const xs = (s: S.SymbolDef, dir: string) => s.pins.filter((p) => p.dir === dir).map((p) => p.x);
    const mixed = box(['L', 'N', '24V']);
    expect([xs(mixed, 'up'), xs(mixed, 'down'), mixed.pathX, mixed.version]).toEqual([[-500, 0, 500], [-250, 250], 0, 1]);
    expect(xs(box(['L', 'N', 'PE']), 'up')).toEqual([0, 500, 1000]);
    // Ohne Aussenleiter keine festen Plätze: N und PE allein stehen mittig.
    expect(xs(box(['N', 'PE']), 'up')).toEqual([-250, 250]);
    // Doppelte Namen würden auf denselben Platz fallen.
    expect(xs(box(['L', 'L']), 'up')).toEqual([-250, 250]);
    expect(box(['A'], { version: 2 }).version).toBe(2);
  });

  it('seitliche Anschlüsse: Kasten wächst im 5-mm-Raster, Anschlüsse 2,5 mm vor dem Rand', () => {
    for (const n of [1, 2, 3, 6]) {
      const s = S.deviceBox({ id: 'box:s', name: 'Seiten', category: 'K', letter: 'K', top: ['A'], bottom: ['B'], left: Array.from({ length: n }, (_, i) => `L${i + 1}`), right: ['R'] });
      const f = frame(s);
      expect((f.bottom - f.top - 1250) % 500, `${n}`).toBe(0);
      for (const p of s.pins.filter((q) => q.dir === 'left' || q.dir === 'right')) {
        expect(p.x, p.name).toBe(p.dir === 'left' ? f.left - 250 : f.right + 250);
        expect(p.y > f.top + 250 && p.y < f.bottom - 250, `${n} ${p.name}`).toBe(true);
      }
    }
  });

  it('Loxone: Anschlüsse wie im Abbild, seit Version 5 bei niedrigeren Kästen oben 2,5 mm höher und unten 5 mm tiefer', () => {
    for (const s of S.LOXONE_LIBRARY) {
      const old = BOX.loxoneLookPins[s.id]!;
      // Bisher 40 mm hoch (Kästen mit Schliesser-Zeichen): unverändert, sonst 32,5 mm hoch (−1750 bis +1500).
      const tall = old.some(([, , , y, dir]) => dir === 'up' ? y === -2250 : dir === 'down' && y === 2250);
      const shift = (y: number, dir: string) => (tall ? y : dir === 'up' ? y - 250 : dir === 'down' ? y + 500 : y);
      expect(s.pins.map((p) => [p.id, p.name, p.x, p.y, p.dir]), s.id).toEqual(old.map(([id, name, x, y, dir]) => [id, name, x, shift(y, dir), dir]));
      // Dass die Zeichnung der hohen Kästen ausser der Schrift dieselbe geblieben ist, prüft seit der grösseren Schrift `lettering.test.ts`.
    }
  });

  it('Loxone: Pfadmitte im Polraster der massgebenden Reihe, höchstens 2,5 mm neben der Kastenmitte', () => {
    for (const s of S.LOXONE_LIBRARY) {
      const f = frame(s), centre = (f.left + f.right) / 2;
      const [top, bottom] = (['up', 'down'] as const).map((d) => s.pins.filter((p) => p.dir === d).map((p) => p.x));
      const grid = (xs: number[]) => new Set(xs.map((x) => ((x % 500) + 500) % 500));
      // Gleiches Raster: alle; sonst die Reihe mit mehr Anschlüssen, bei Gleichstand die obere.
      const row = grid([...top!, ...bottom!]).size <= 1 ? [...top!, ...bottom!] : bottom!.length > top!.length ? bottom! : top!;
      expect(s.pathX, s.id).toBeDefined();
      for (const x of row) expect(((x - s.pathX!) % 500 + 500) % 500, `${s.id} ${x}`).toBe(0);
      expect(Math.abs(s.pathX! - centre), s.id).toBeLessThanOrEqual(250);
      // Bei Gleichstand die linke Stelle.
      if (row.length && Math.abs(s.pathX! - centre) === 250) expect(s.pathX, s.id).toBeLessThan(centre);
      expect(s.version, s.id).toBe(6);
    }
  });

  it('WAGO-Fronten bleiben unverändert, ausser denen der Controller', () => {
    const views = all.filter((s) => s.id.startsWith('wago-view:'));
    expect(views.length).toBeGreaterThan(0);
    // Ausser den Fronten der PFC-Controller: sie haben seit dem 15.12.2026 eine Stufenlinie (`vendor-wago.test.ts`).
    for (const s of views.filter((v) => !steppedFront(v.id))) expect([s.version, hash(s), s.pathX], s.id).toEqual([before[s.id]!.version, before[s.id]!.geometry, undefined]);
    expect(views.filter((v) => steppedFront(v.id))).toHaveLength(21);
  });
});
