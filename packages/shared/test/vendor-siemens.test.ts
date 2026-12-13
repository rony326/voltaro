import { describe, expect, it } from 'vitest';
import * as S from '../src';

const all = () => S.SIEMENS_LIBRARY;
const pins = (slug: string) => all().find((s) => s.id === `siemens:logo-${slug}`)!.pins.map((p) => p.name);
const inputs = (n: number) => Array.from({ length: n }, (_, i) => `I${i + 1}`);
const relays = (n: number) => Array.from({ length: n }, (_, i) => [`Q${i + 1}.1`, `Q${i + 1}.2`]).flat();
const transistors = (n: number) => Array.from({ length: n }, (_, i) => [`Q${i + 1}`, 'M']).flat();

describe('Siemens LOGO!', () => {
  it('liefert 19 gültige, ungeprüfte Symbole in Version 4, die beiden Analogeingangsmodule in Version 5', () => {
    const count: Record<string, number> = {};
    for (const s of all()) count[s.category] = (count[s.category] ?? 0) + 1;
    expect(count).toEqual({ 'LOGO! Basismodule': 8, 'LOGO! Digitalmodule': 7, 'LOGO! Analogmodule': 3, 'LOGO! Anzeige': 1 });
    expect(new Set(all().map((s) => s.id)).size).toBe(19);
    expect(new Set(all().map((s) => s.name)).size).toBe(19);
    for (const s of all()) {
      expect(S.symbolSchema.safeParse(s).error, s.id).toBeUndefined();
      expect([s.review, s.version, s.letter, S.symbolFunction(s)], s.id).toEqual(['unverified', /:logo-am2(-rtd)?$/.test(s.id) ? 5 : 4, 'K', 'coil']);
      expect(s.name, s.id).toMatch(/^Siemens LOGO! /);
      expect(new Set(s.pins.map((p) => p.id)).size, s.id).toBe(s.pins.length);
      expect(new Set(s.pins.map((p) => `${p.x},${p.y}`)).size, s.id).toBe(s.pins.length);
      expect(s.pins.every((p) => p.x % S.GRID === 0 && p.y % S.GRID === 0), s.id).toBe(true);
    }
    expect(S.VENDOR_LIBRARIES.siemens).toBe(S.SIEMENS_LIBRARY);
  });
  it('gibt die Basismodule mit und ohne Anzeige wieder', () => {
    for (const o of ['', 'o']) {
      expect(pins(`12-24rce${o}`)).toEqual(['L+', 'M', ...inputs(8), ...relays(4), 'FE', 'LAN']);
      expect(pins(`24ce${o}`)).toEqual(['L+', 'M', ...inputs(8), ...transistors(4), 'FE', 'LAN']);
      expect(pins(`24rce${o}`)).toEqual(['P1', 'P2', ...inputs(8), ...relays(4), 'FE', 'LAN']);
      expect(pins(`230rce${o}`)).toEqual(['L1', 'N', ...inputs(8), ...relays(4), 'FE', 'LAN']);
    }
  });
  it('gibt Erweiterungen und Anzeige wieder', () => {
    expect(pins('dm8-12-24r')).toEqual(['L+', 'M', ...inputs(4), ...relays(4)]);
    expect(pins('dm8-24')).toEqual(['L+', 'M', ...inputs(4), ...transistors(4)]);
    expect(pins('dm8-24r')).toEqual(['P1', 'P2', ...inputs(4), ...relays(4)]);
    expect(pins('dm8-230r')).toEqual(['L1', 'N', ...inputs(4), ...relays(4)]);
    expect(pins('dm16-24')).toEqual(['L+', 'M', ...inputs(8), ...transistors(8)]);
    expect(pins('dm16-24r')).toEqual(['L+', 'M', ...inputs(8), ...relays(8)]);
    expect(pins('dm16-230r')).toEqual(['L1', 'N', ...inputs(8), ...relays(8)]);
    expect(pins('am2')).toEqual(['L+', 'M', 'L+', 'M', 'I1', 'M1', 'U1', 'I2', 'M2', 'U2', 'FE']);
    expect(pins('am2-rtd')).toEqual(['L+', 'M', 'L+', 'M', 'U1-', 'IC1', 'U1+', 'U2-', 'IC2', 'U2+', 'FE']);
    expect(pins('am2-aq')).toEqual(['L+', 'M', 'L+', 'M', 'U1+', 'M1', 'I1', 'U2+', 'M2', 'I2', 'FE']);
    expect(pins('tde')).toEqual(['P1', 'P2', 'FE', 'X1 P1', 'X1 P2']);
  });
  it('legt bei reinen Eingangsmodulen alle Anschlüsse oben an, Ausgänge bleiben unten (Auftraggeber, 13.12.2026)', () => {
    const sides = (slug: string) => (['up', 'down'] as const).map((dir) => all().find((s) => s.id === `siemens:logo-${slug}`)!.pins.filter((p) => p.dir === dir).map((p) => p.name));
    expect(sides('am2')).toEqual([['L+', 'M', 'L+', 'M', 'I1', 'M1', 'U1', 'I2', 'M2', 'U2', 'FE'], []]);
    expect(sides('am2-rtd')).toEqual([['L+', 'M', 'L+', 'M', 'U1-', 'IC1', 'U1+', 'U2-', 'IC2', 'U2+', 'FE'], []]);
    // Das Analogausgangsmodul: Versorgung oben wie bei allen LOGO!-Modulen, Ausgänge unten.
    expect(sides('am2-aq')).toEqual([['L+', 'M', 'L+', 'M'], ['U1+', 'M1', 'I1', 'U2+', 'M2', 'I2', 'FE']]);
    // Gemischte Module unverändert: Versorgung und Eingänge oben, Ausgänge unten.
    expect(sides('dm8-24')).toEqual([['L+', 'M', ...inputs(4)], transistors(4)]);
    // Die Kennungen bleiben bei ihrem Anschluss.
    expect(all().find((s) => s.id === 'siemens:logo-am2')!.pins.map((p) => p.id)).toEqual(['L+', 'M', 'L+~2', 'M~2', 'I1', 'M1', 'U1', 'I2', 'M2', 'U2', 'FE']);
  });
  it('nennt Dokument, Abrufdatum und Bestellnummer und vermerkt, was nicht belegt ist', () => {
    const numbers = all().map((s) => /^Datenblatt Siemens A5E\S+, \d\d\d\d, abgerufen 01\.12\.2026 \((6ED105[25]-\d[A-Z]{2}\d\d-0BA\d)\): .*nicht gegengeprüft$/.exec(s.source)?.[1]);
    expect(numbers.every(Boolean)).toBe(true);
    expect(new Set(numbers).size).toBe(19);
    for (const s of all()) {
      if (s.pins.some((p) => /^Q\d\.\d$/.test(p.name))) expect(s.source, s.id).toContain('eigene Namen');
      expect(s.source.includes('nur 0BA0 belegt'), s.id).toBe(/:logo-24r?ceo?$/.test(s.id));
    }
  });
});
