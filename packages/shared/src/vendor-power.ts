/**
 * Netzteile und Zähler, Anschlüsse abgelesen aus den Datenblättern, die der Auftraggeber bereitgestellt hat
 * (Stand 01.12.2026). Die Datenblätter gehören nicht ins Repo; übernommen sind nur Bezeichnungen.
 *
 * - Anschlussnamen wie im Datenblatt. Klemmen ohne Beschriftung entfallen.
 * - Weidmüller: Anzahl und Namen aus der Zeile «Anzahl Klemmen», mit dem Schema verglichen. Die Nummer im Dateinamen
 *   ist die der Anleitung, nicht die des Artikels.
 * - Abgelesen heisst nicht geprüft: Alle Symbole bleiben `unverified`.
 */
import { deviceBox } from './device-box';
import type { SymbolDef } from './symbols';

const READ = 'Anschlüsse abgelesen, nicht gegengeprüft';
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

interface Spec { name: string; document: string; top: string[]; bottom: string[]; note?: string }

const device = (id: string, vendor: string, category: string, letter: string, s: Spec): SymbolDef => deviceBox({
  id: `${id}:${slug(s.name)}`, name: `${vendor} ${s.name}`, category, letter, top: s.top, bottom: s.bottom,
  source: `Datenblatt ${s.document}: ${s.note ?? READ}`,
  // Version 2: kompakter Look, mittig im Pfad, bei gleichen Anschlusskennungen. Projekte behalten ihre eingefrorenen Symbole.
  // Version 3: Anschlusslinie auch oben.
  version: 4,
});

// Aufgedruckt sind 1 bis 8; welcher Aussenleiter wo liegt, hängt vom Netz ab (im 3-Leiter-Netz L2 an 4 und 8).
// Die Impulsausgänge tragen im Datenblatt nur Zeichen; «P1» und «P2» sind eigene Namen.
const PULSE = ['P1 -', 'P1 +', 'P2 -', 'P2 +'];
const MODBUS = ['B', 'A', 'G'];
const PULSE_NOTE = `Impulsausgänge mit eigenen Namen, ${READ}`;
const sdm630 = (type: string, bus: string[], note = PULSE_NOTE): SymbolDef => device('eastron', 'Eastron', 'Zähler Eastron', 'B', {
  name: `SDM630-${type}`, document: 'Eastron Datasheet_EastronSDM630V2_200426', top: ['1', '2', '3', '4', ...bus, ...PULSE], bottom: ['5', '6', '7', '8'], note,
});

type Row = [type: string, article: string, manual: string, minus?: 3];
const INPUT = { 'MAX': ['L', 'N', 'PE'], 'MAX3': ['L1', 'L2', 'L3', 'PE'], 'TOP1': ['L', 'N', 'PE'], 'TOP2': ['L1', 'L2', 'PE'], 'TOP3': ['L1', 'L2', 'L3', 'PE'] };
const weidmueller = (series: keyof typeof INPUT, rows: Row[]): SymbolDef[] => rows.map(([type, article, manual, minus]) =>
  device('weidmueller', 'Weidmüller', `Netzteile Weidmüller PRO ${series}`, 'T', {
    name: `PRO ${series} ${type}`, document: `Weidmüller Anleitung ${manual} (Artikel ${article})`, top: INPUT[series],
    bottom: series.startsWith('MAX') ? ['+', '+', '-', '-', '-', '11', '12', '14'] : ['1+', '2+', '1-', '2-', ...(minus ? ['3-'] : []), '14', '13', 'I/O'],
  }));

export const POWER_LIBRARY: SymbolDef[] = [
  sdm630('Modbus', MODBUS),
  sdm630('Mbus', ['bus1', 'bus2'], `Busklemmen schlecht lesbar, ${PULSE_NOTE}`),
  sdm630('MT', MODBUS),
  sdm630('Std', MODBUS),
  sdm630('Pulse', []),
  // LAN steht nicht in der Klemmenlegende, das Handbuch beschreibt den Anschluss.
  device('shelly', 'Shelly', 'Zähler Shelly', 'B', { name: 'Pro 3EM', document: 'Shelly Pro 3EM multilingual printed user and safety guide, ver. 2.0, abgerufen 30.11.2026', top: ['C', 'N', 'A', 'B'], bottom: ['IA', 'IB', 'IC', 'IN', 'LAN'] }),
  // Adern: L braun, N blau, - weiss, + orange.
  device('pulse', 'Pulse (EGSTON)', 'Netzteile Pulse (EGSTON)', 'T', { name: 'N1hFSW5 6 24V', document: 'Pulse (EGSTON) Product Datasheet 703980313, Revision A, 2021-01-15', top: ['L', 'N'], bottom: ['-', '+'] }),
  ...weidmueller('MAX', [
    ['70W 5V 14A', '1478210000', '1522970000/06/01-2020'],
    ['72W 12V 6A', '1478220000', '1522890000/06/01-2020'],
    ['120W 12V 10A', '1478230000', '1522920000/06/01-2020'],
    ['72W 24V 3A', '1478100000', '1522820000/06/01-2020'],
    ['120W 24V 5A', '1478110000', '1522830000/06/01-2020'],
    ['180W 24V 7.5A', '1478120000', '1522840000/06/01-2020'],
    ['480W 24V 20A', '1478140000', '1522870000/06/01-2020'],
    ['960W 24V 40A', '1478150000', '1522880000/06/01-2020'],
    ['240W 48V 5A', '1478240000', '1522930000/06/01-2020'],
    ['480W 48V 10A', '1478250000', '1522940000/06/01-2020'],
    ['960W 48V 20A', '1478270000', '1522950000/06/01-2020'],
  ]),
  ...weidmueller('MAX3', [
    ['120W 24V 5A', '1478170000', '1522980000/06/01-2020'],
    ['240W 24V 10A', '1478180000', '1522990000/06/01-2020'],
    ['480W 24V 20A', '1478190000', '1523000000/07/01-2020'],
    ['960W 24V 40A', '1478200000', '1523020000/06/01-2020'],
  ]),
  ...weidmueller('TOP1', [
    ['120W 12V 10A', '2466910000', '2504710000/08/09-2019', 3],
    ['120W 12V 10A EX', '2467020000', '2623610000/01/09-2019'],
    ['120W 12V 10A F', '2569000000', '2581400000/01/09-2019'],
    ['72W 24V 3A', '2466850000', '2504640000/09/09-2019', 3],
    ['72W 24V 3A CO', '2466970000', '2623560000/01/09-2019'],
    ['72W 24V 3A F', '2589000000', '2581410000/01/09-2019'],
    ['120W 24V 5A', '2466870000', '2504670000/08/09-2019', 3],
    ['120W 24V 5A EX', '2466980000', '2623570000/01/09-2019', 3],
    ['120W 24V 5A F', '2568980000', '2581420000/01/09-2019'],
    ['240W 24V 10A', '2466880000', '2504680000/07/09-2019', 3],
    ['240W 24V 10A EX', '2466990000', '2623580000/01/09-2019'],
    ['240W 24V 10A F', '2568990000', '2581430000/01/09-2019'],
    ['480W 24V 20A', '2466890000', '2504690000/08/09-2019', 3],
    ['480W 24V 20A EX', '2467000000', '2623590000/01/09-2019'],
    ['960W 24V 40A', '2466900000', '2504700000/07/09-2019', 3],
    ['960W 24V 40A EX', '2467010000', '2623600000/01/09-2019'],
    ['480W 48V 10A', '2467030000', '2504720000/08/09-2019', 3],
    ['480W 48V 10A EX', '2467040000', '2623620000/01/09-2019'],
    ['960W 48V 20A', '2466920000', '2504730000/08/09-2019', 3],
    ['960W 48V 20A CO', '2467050000', '2623630000/01/09-2019'],
  ]),
  ...weidmueller('TOP2', [
    ['120W 24V 5A UW', '2467230000', '2729050000/02/01-2023'],
    ['120W 24V 5A UW EX', '2467240000', '2729060000/04/01-2023'],
    ['240W 24V 10A UW', '2467250000', '2729070000/02/01-2023'],
    ['240W 24V 10A UW EX', '2467260000', '2729090000/03/01-2023'],
    ['240W 48V 5A UW', '2467270000', '2729100000/02/01-2023'],
  ]),
  ...weidmueller('TOP3', [
    ['120W 24V 5A', '2467060000', '2504740000/01/09-2019', 3],
    ['120W 24V 5A CO', '2467070000', '2679810000/01/09-2019', 3],
    ['240W 24V 10A CO', '2467090000', '2679820000/01/09-2019', 3],
    ['480W 24V 20A', '2467100000', '2504760000/02/11-2020'],
    ['480W 24V 20A CO', '2467110000', '2679830000/02/11-2020'],
    ['960W 24V 40A', '2467120000', '2504770000/01/09-2019', 3],
    ['960W 24V 40A CO', '2467130000', '2679840000/01/09-2019', 3],
    ['960W 36V 26,6A CO', '2467140000', '2679850000/01/09-2019', 3],
    ['480W 48V 10A', '2467150000', '2504780000/02/11-2020'],
    ['480W 48V 10A CO', '2467160000', '2679860000/01/09-2019', 3],
    ['960W 48V 20A', '2467170000', '2504790000/02/11-2020'],
    ['960W 48V 20A CO', '2467180000', '2679870000/01/09-2019', 3],
  ]),
];
