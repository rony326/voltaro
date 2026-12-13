/**
 * Siemens LOGO! 8, Anschlüsse abgelesen aus Siemens-Dokumenten, die auf Anweisung des Auftraggebers abgerufen wurden
 * (cache.industry.siemens.com, 01.12.2026). Die Dokumente gehören nicht ins Repo; übernommen sind nur Bezeichnungen.
 *
 * - Ein Symbol je Typ für 0BA8 bis 0BA2; genannt ist die Bestellnummer der Reihe 0BA2. Bei 230RCE und 12/24RCE zeigen
 *   die Handbücher 06/2014 (0BA8) und 06/2023 (0BA2) dieselbe Klemmenreihe, bei 24CE und 24RCE ist nur 0BA0 belegt.
 * - Relaisausgänge: aufgedruckt sind Q1 und die Ziffern 1 und 2; der Punkt in `Q1.1` ist eigen.
 * - Die verbundenen Schirmklemmen der Analogmodule (im Handbuch FE) stehen einmal. Klemmen ohne Beschriftung entfallen.
 * - Reine Eingangsmodule (AM2, AM2 RTD) tragen im Schema alle Anschlüsse oben (Auftraggeber, 13.12.2026); am Gerät sitzen
 *   die Kanäle unten. Ausgänge stehen unten, die Versorgung wie bei allen Modulen oben.
 * - Abgelesen heisst nicht geprüft: Alle Symbole bleiben `unverified`.
 */
import { deviceBox } from './device-box';
import type { SymbolDef } from './symbols';

const READ = 'Anschlussbild abgelesen, nicht gegengeprüft';
const RELAY = `Relaisklemmen eigene Namen, ${READ}`;
const BASE = 'A5E46830268-AA, 2019', EXTENSION = 'A5E50250180-AC, 2023', MANUAL = 'A5E33039675-AL, 2023';

type Row = [type: string, order: string, top: string[], bottom: string[], note: string, version?: number];
const group = (category: string, document: string, rows: Row[]): SymbolDef[] => rows.map(([type, order, top, bottom, note, version = 4]) => deviceBox({
  id: `siemens:logo-${type.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name: `Siemens LOGO! ${type}`, category: `LOGO! ${category}`, letter: 'K', top, bottom,
  source: `Datenblatt Siemens ${document}, abgerufen 01.12.2026 (${order}): ${note}`,
  // Version 2: kompakter Look, mittig im Pfad, bei gleichen Anschlusskennungen. Projekte behalten ihre eingefrorenen Symbole.
  // Version 3: Anschlusslinie auch oben. Version 5 (nur Analogeingangsmodule): alle Anschlüsse oben.
  version,
}));

const inputs = (count: number) => Array.from({ length: count }, (_, i) => `I${i + 1}`);
const relays = (count: number) => Array.from({ length: count }, (_, i) => [`Q${i + 1}.1`, `Q${i + 1}.2`]).flat();
/** Ausgang und Masse je Transistorausgang. */
const transistors = (count: number) => Array.from({ length: count }, (_, i) => [`Q${i + 1}`, 'M']).flat();
const DC = ['L+', 'M'], AC = ['L1', 'N'], EITHER = ['P1', 'P2'];
const only0BA0 = (note: string) => `nur 0BA0 belegt, ${note}`;

/** Basismodul mit (1) und ohne (2) Anzeige. */
const base = (type: string, order: string, supply: string[], outputs: string[], note: string): Row[] => [['', '1'], ['o', '2']].map(([suffix, digit]): Row =>
  [`${type}${suffix}`, `6ED1052-${digit}${order}08-0BA2`, [...supply, ...inputs(8)], [...outputs, 'FE', 'LAN'], note]);
const module = (type: string, order: string, supply: string[], count: number, outputs: string[], note: string): Row =>
  [type, `6ED1055-${order}-0BA2`, [...supply, ...inputs(count)], outputs, note];
const analog = (type: string, order: string, channels: string[]): Row => [type, `6ED1055-${order}-0BA2`, [...DC, ...DC], [...channels, 'FE'], READ];
/** Analogeingänge: Kanäle und FE oben neben der Versorgung. */
const analogIn = (type: string, order: string, channels: string[]): Row => [type, `6ED1055-${order}-0BA2`, [...DC, ...DC, ...channels, 'FE'], [], READ, 5];

export const SIEMENS_LIBRARY: SymbolDef[] = [
  ...group('Basismodule', BASE, [
    ...base('12/24RCE', 'MD', DC, relays(4), RELAY),
    ...base('24CE', 'CC', DC, transistors(4), only0BA0(READ)),
    ...base('24RCE', 'HB', EITHER, relays(4), only0BA0(RELAY)),
    ...base('230RCE', 'FB', AC, relays(4), RELAY),
  ]),
  ...group('Digitalmodule', EXTENSION, [
    module('DM8 12/24R', '1MB00', DC, 4, relays(4), RELAY),
    module('DM8 24', '1CB00', DC, 4, transistors(4), READ),
    module('DM8 24R', '1HB00', EITHER, 4, relays(4), RELAY),
    module('DM8 230R', '1FB00', AC, 4, relays(4), RELAY),
    module('DM16 24', '1CB10', DC, 8, transistors(8), READ),
    module('DM16 24R', '1NB10', DC, 8, relays(8), RELAY),
    module('DM16 230R', '1FB10', AC, 8, relays(8), RELAY),
  ]),
  ...group('Analogmodule', EXTENSION, [
    analogIn('AM2', '1MA00', ['I1', 'M1', 'U1', 'I2', 'M2', 'U2']),
    analogIn('AM2 RTD', '1MD00', ['U1-', 'IC1', 'U1+', 'U2-', 'IC2', 'U2+']),
    analog('AM2 AQ', '1MM00', ['U1+', 'M1', 'I1', 'U2+', 'M2', 'I2']),
  ]),
  // Netzwerkbuchsen: X1, P1 und P2.
  ...group('Anzeige', MANUAL, [['TDE', '6ED1055-4MH08-0BA1', [...EITHER, 'FE'], ['X1 P1', 'X1 P2'], READ]]),
];
