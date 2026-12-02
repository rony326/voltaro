import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import * as S from '../src';

describe('Pfadmitte, Schemaversion 10', () => {
  it('liest Version 9 unverändert', () => {
    const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v9.voltaro', import.meta.url))));
    const index = S.readIndex(docs.index);
    expect([index.invalid, index.schemaVersion]).toEqual([[], 10]);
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
    expect(s.version).toBe(before[s.id]!.version + 1);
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
    expect(s.version).toBe(before[s.id]!.version + 1);
    expect(s.pins.map((p) => p.id)).toEqual(before[s.id]!.pins);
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
