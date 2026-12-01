import { describe, expect, it } from 'vitest';
import * as S from '../src';

const all = () => S.DMX4ALL_LIBRARY;
const find = (slug: string) => all().find((s) => s.id === `dmx4all:${slug}`)!;
const pins = (slug: string) => find(slug).pins.map((p) => p.name);
const numbered = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
const grouped = (name: string, pinNames: string[]) => pinNames.map((p) => `${name} ${p}`);
const DMX = ['DMX+', 'DMX-', 'GND'], SWAPPED = ['GND', 'DMX-', 'DMX+'];
const contacts = (n: number) => numbered('', n).flatMap((k) => [`${k}.1`, `${k}.2`]);
const gndOut = (n: number) => numbered('OUT', n).flatMap((o) => ['GND', o]);

describe('DMX4ALL', () => {
  it('liefert 72 Produkte je Kategorie mit Kennbuchstabe', () => {
    const count: Record<string, number> = {};
    for (const s of all()) count[s.category] = (count[s.category] ?? 0) + 1;
    expect(count).toEqual({
      'DMX4ALL LED-Dimmer': 17, 'DMX4ALL Pixel': 12, 'DMX4ALL Relais und Analog': 12,
      'DMX4ALL Schnittstellen': 13, 'DMX4ALL Splitter und Merger': 6, 'DMX4ALL Player und Zubehör': 12,
    });
    expect(all().filter((s) => s.letter !== 'K').map((s) => [s.id, s.letter])).toEqual([['dmx4all:dcf77-sensor', 'B']]);
    expect(S.VENDOR_LIBRARIES.dmx4all).toBe(S.DMX4ALL_LIBRARY);
  });
  it('liefert gültige, ungeprüfte Symbole in Version 1 mit eindeutigen Kennungen, Namen und Anschlüssen', () => {
    const ids = [...S.LIBRARY, ...S.KNX_LIBRARY, ...S.LOXONE_LIBRARY, ...S.POWER_LIBRARY, ...all()].map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(all().map((s) => s.name)).size).toBe(72);
    for (const s of all()) {
      expect(S.symbolSchema.safeParse(s).error, s.id).toBeUndefined();
      expect([s.review, s.version, S.symbolFunction(s)], s.id).toEqual(['unverified', 1, 'other']);
      expect(s.name, s.id).toMatch(/^DMX4ALL /);
      expect(new Set(s.pins.map((p) => p.id)).size, s.id).toBe(s.pins.length);
      expect(new Set(s.pins.map((p) => `${p.x},${p.y}`)).size, s.id).toBe(s.pins.length);
      expect(s.pins.every((p) => p.x % S.GRID === 0 && p.y % S.GRID === 0), s.id).toBe(true);
      // Passt auf ein A3-Blatt.
      const at = s.geometry.flatMap((g) => (g.t === 'line' ? g.pts : []));
      expect(Math.max(...at.map((p) => p[0])) - Math.min(...at.map((p) => p[0])), s.id).toBeLessThan(38000);
      expect(Math.max(...at.map((p) => p[1])) - Math.min(...at.map((p) => p[1])), s.id).toBeLessThan(24000);
    }
    expect(all().filter((s) => s.pins.length === 0).map((s) => s.id).sort()).toEqual(['dmx4all:dcf77-key', 'dmx4all:pixxsplitter-dr8']);
  });
  it('gibt LED-Dimmer wieder', () => {
    for (const t of ['x9', 'x9hr', 'x9hr-plus', 'x9hrx', 'x9hrx-plus']) expect(pins(`dmx-led-dimmer-${t}`), t).toEqual(['GND', 'V+', 'CTRL', ...DMX, ...gndOut(9)]);
    const cc = numbered('OUT', 4).flatMap((o) => [`${o}-`, `${o}-`, `${o}+`, `${o}+`]);
    expect(pins('dmx-led-dimmer-cc4')).toEqual(['GND', 'V+', ...SWAPPED, ...cc]);
    expect(pins('artnet-led-dimmer-cc4')).toEqual(['GND', 'V+', 'Ethernet', ...SWAPPED, ...cc]);
    expect(pins('artnet-led-dimmer-6')).toEqual(['GND', 'V+', 'Ethernet', 'IN1', 'IN2', 'GND', ...gndOut(6)]);
    for (const t of ['4-mk2', '4-mk2-plus']) expect(pins(`artnet-led-dimmer-${t}`), t).toEqual(['Ethernet', 'GND', 'V+', 'OUT4', 'OUT3', 'OUT2', 'OUT1', 'V+']);
    expect(pins('dmx-led-dimmer-cc1')).toEqual([...SWAPPED, '8-48V', 'GND', 'OUT-', 'OUT+']);
    expect(pins('dmx-led-dimmer-bb4-mk2')).toEqual(['VIN 8-24V', 'GND', 'GND', ...numbered('LED', 4).flatMap((l) => [`${l}+`, `${l}-`]), 'DMX-', 'DMX+', 'GND']);
    expect(pins('dmx-led-dimmer-16xrgb')).toHaveLength(2 + 6 + 3 + 16 * 5);
    expect(find('dmx-pwm-8').source).toContain('lückenhaft');
  });
  it('gibt Relais, Analog und Antriebe wieder', () => {
    for (const t of ['8-inrush', '8-inrush-plus']) expect(pins(`dmx-relais-${t}`), t).toEqual(['GND', 'V+', ...DMX, ...contacts(8)]);
    expect(pins('dmx-relais-2')).toEqual(['1.1', '1.2', '1.3', '2.1', '2.2', '2.3', '12-24V', 'GND', ...DMX]);
    expect(pins('dmx-relais-2-inrush')).toEqual([...contacts(2), '12-24V', 'GND', ...DMX]);
    const analog = ['GND/0V', ...numbered('ANALOG', 4), 'GND/0V'];
    expect(pins('dmx-relais-analog-interface-4')).toEqual(['GND', 'V+', ...SWAPPED, ...contacts(4), ...analog]);
    expect(pins('artnet-relais-analog-interface-4')).toEqual(['GND', 'V+', 'Ethernet', ...DMX, ...contacts(4), ...analog]);
    expect(pins('dmx-relais-analog-interface-1')).toEqual([...SWAPPED, '12-24V', 'GND/0V', 'ANALOG', '1.1', '1.2']);
    expect(pins('dmx-analog-0-10v-8-kanal')).toEqual([...DMX, 'V+', 'GND', 'GND', 'GND', ...numbered('OUT', 8)]);
    expect(pins('dmx-stepper-rdm')).toEqual(['GND', 'V+', ...SWAPPED, '2B', '2A', '1B', '1A', 'IN2', 'IN1', 'GND']);
  });
  it('gibt Splitter, Merger, Schnittstellen und Player wieder', () => {
    const outs = (n: number) => numbered('OUT', n).flatMap((o) => grouped(o, SWAPPED));
    for (const t of ['6', '6-plus']) expect(pins(`dmx-splitter-${t}`), t).toEqual(['GND', '8-24V', ...grouped('IN', DMX), ...grouped('THRU', DMX), ...outs(6)]);
    expect(pins('dmx-splitter-4')).toEqual(['GND', 'V+', ...grouped('IN', DMX), ...grouped('THRU', DMX), ...outs(4)]);
    for (const t of ['rdm', 'rdm-plus']) expect(pins(`dmx-splitter-4-${t}`), t).toEqual(['GND', '8-24V', ...grouped('IN', DMX), ...outs(4)]);
    expect(pins('dmx-merger-mk3-2in-1out')).toEqual(['USB', 'GND', '7-24V', 'GND', 'DMX1-', 'DMX1+', 'GND', 'DMX2-', 'DMX2+', 'GND', 'DMX OUT-', 'DMX OUT+']);
    for (const t of ['x4', 'x8', 'x16', 'x16-plus']) expect(pins(`artnet-player-${t}`), t).toEqual(['GND', '8-24V', 'Ethernet', ...grouped('DMX2', DMX), ...grouped('DMX1', DMX), ...numbered('IN', 8), 'GND']);
    for (const t of ['rdm', 'rdm-xlr5', 'poe-xlr3', 'poe-xlr5']) expect(pins(`dmx-stage-profi-1-1-${t}`), t).toEqual(['USB / POWER 5V', 'Ethernet', ...SWAPPED]);
    expect(pins('dmx-iec62386-gateway')).toEqual(['A', 'B', 'A', 'B', '12-48V', 'GND', 'GND', 'DMX-', 'DMX+']);
    expect(pins('dmx-twinpoe-ap-rdm')).toEqual(['DMX1+', 'DMX1-', 'GND1', 'DMX2+', 'DMX2-', 'GND2', ...numbered('', 8)]);
    expect(pins('artnet-dmx-mux16')).toEqual(['GND', 'V+', 'Ethernet', ...SWAPPED, ...numbered('IN', 16), 'GND', '+5V']);
    expect(pins('artnet-pixxcontrol-px2')).toEqual(['Ethernet', '8-24V', 'GND', 'CTRL +', 'CTRL -', 'GND', 'D1', 'C1', 'V1', 'GND', 'D2', 'C2', 'V2']);
    expect(pins('dcf77-sensor')).toEqual(['5-24V', 'GND', 'DATA']);
    expect(pins('twi-analog-extension')).toEqual(['+5V', 'GND', 'SDA', 'SCL']);
  });
  it('nennt je Symbol Handbuch, Ausgabe und Prüfstand', () => {
    for (const s of all()) {
      if (s.id === 'dmx4all:pixxsplitter-dr8') { expect(s.source).toBe('Datenblatt fehlt: ohne Anschlussangaben, ungeprüft'); continue; }
      expect(s.source, s.id).toMatch(/^Datenblatt DMX4ALL [a-z0-9_]+_german, \d\d\.\d\d\.\d{4}, abgerufen 30\.11\.2026: .*(nicht gegengeprüft|ungeprüft)$/);
      if (s.pins.some((p) => /^\d\.\d$|^(IN|THRU|OUT\d) /.test(p.name))) expect(s.source, s.id).toContain('eigene Namen');
    }
    const manuals = new Set(all().flatMap((s) => /DMX4ALL ([a-z0-9_]+)_german/.exec(s.source)?.[1] ?? []));
    expect(manuals.size).toBe(64);
  });
});
