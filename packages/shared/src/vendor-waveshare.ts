/**
 * Waveshare-Relaisbaugruppen. Datenblätter lagen nicht vor; die Anschlüsse stammen aus Herstellerbildern
 * (waveshare.com, abgerufen am 30.11.2026), Ausnahme vom Auftraggeber freigegeben am 01.12.2026.
 *
 * Auf dem Gehäuse steht je Kanal nur ein Kontaktzeichen. `.1` bis `.3` zählen die Klemmen eines Kanals von links nach
 * rechts und sagen nichts über Öffner, Schliesser und gemeinsamen Anschluss. Vor dem Verdrahten am Gerät prüfen.
 */
import { deviceBox } from './device-box';
import type { SymbolDef } from './symbols';

const channels = (...list: number[]) => list.flatMap((n) => [1, 2, 3].map((k) => `CH${n}.${k}`));
const SUPPLY = ['+', '-'];
const INPUTS = ['COM', 'DGND', ...Array.from({ length: 8 }, (_, i) => `DI${i + 1}`)];

const relay = (slug: string, suffix: string, article: string, top: string[], bottom: string[]): SymbolDef => deviceBox({
  id: `waveshare:modbus-poe-eth-relay${slug}`, name: `Waveshare Modbus POE ETH Relay${suffix}`, category: 'Waveshare Relais', letter: 'K', top, bottom,
  source: `Herstellerbild waveshare.com, Artikel ${article}, abgerufen 30.11.2026: Relaisklemmen eigene Namen nach Lage, nicht gegengeprüft`,
  // Version 2: kompakter Look, mittig im Pfad, bei gleichen Anschlusskennungen. Projekte behalten ihre eingefrorenen Symbole.
  version: 3,
});

export const WAVESHARE_LIBRARY: SymbolDef[] = [
  // Unten liegen Kanal 8 und 7 in dieser Reihenfolge.
  relay('', '', '24964', channels(1, 2, 3, 4, 5, 6), ['ETH', ...SUPPLY, ...channels(8, 7)]),
  relay('-b', ' (B)', '27876', channels(1, 2, 3, 4, 5, 6, 7, 8), ['ETH', ...SUPPLY, ...INPUTS]),
  relay('-c', ' (C)', '30544', channels(1, 2, 3, 4, 5, 6, 7, 8), ['ETH1', 'ETH2', ...SUPPLY, ...INPUTS]),
];
