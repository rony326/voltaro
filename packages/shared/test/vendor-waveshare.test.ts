import { describe, expect, it } from 'vitest';
import * as S from '../src';

const pins = (slug: string) => S.WAVESHARE_LIBRARY.find((s) => s.id === `waveshare:${slug}`)!.pins.map((p) => p.name);
const channel = (n: number) => [1, 2, 3].map((k) => `CH${n}.${k}`);
const channels = (...list: number[]) => list.flatMap(channel);
const DI = ['COM', 'DGND', 'DI1', 'DI2', 'DI3', 'DI4', 'DI5', 'DI6', 'DI7', 'DI8'];

describe('Waveshare', () => {
  it('liefert die drei Relaisbaugruppen mit den Anschlüssen der Herstellerbilder', () => {
    expect(S.WAVESHARE_LIBRARY.map((s) => s.name)).toEqual(['Waveshare Modbus POE ETH Relay', 'Waveshare Modbus POE ETH Relay (B)', 'Waveshare Modbus POE ETH Relay (C)']);
    expect(pins('modbus-poe-eth-relay')).toEqual([...channels(1, 2, 3, 4, 5, 6), 'ETH', '+', '-', ...channels(8, 7)]);
    expect(pins('modbus-poe-eth-relay-b')).toEqual([...channels(1, 2, 3, 4, 5, 6, 7, 8), 'ETH', '+', '-', ...DI]);
    expect(pins('modbus-poe-eth-relay-c')).toEqual([...channels(1, 2, 3, 4, 5, 6, 7, 8), 'ETH1', 'ETH2', '+', '-', ...DI]);
    expect(S.VENDOR_LIBRARIES.waveshare).toBe(S.WAVESHARE_LIBRARY);
  });
  it('sind gültig, ungeprüft und nennen Herstellerbild, Artikel und eigene Namen', () => {
    for (const s of S.WAVESHARE_LIBRARY) {
      expect(S.symbolSchema.safeParse(s).error, s.id).toBeUndefined();
      expect([s.review, s.version, s.letter, s.category, S.symbolFunction(s)], s.id).toEqual(['unverified', 4, 'K', 'Waveshare Relais', 'other']);
      expect(new Set(s.pins.map((p) => p.id)).size, s.id).toBe(s.pins.length);
      expect(s.pins.every((p) => p.x % S.GRID === 0 && p.y % S.GRID === 0), s.id).toBe(true);
      expect(s.source, s.id).toMatch(/^Herstellerbild waveshare\.com, Artikel (24964|27876|30544), abgerufen 30\.11\.2026: .*eigene Namen.*nicht gegengeprüft$/);
    }
  });
});
