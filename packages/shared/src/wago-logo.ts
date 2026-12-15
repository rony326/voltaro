/**
 * WAGO-Logo für die Fronten von Controllern und Kopplern: Umriss der Buchstaben, aus der Vorlage der QElectroTech-
 * Sammlung (`wago_0750-8211`, Stand `661f5e9`) nachgezeichnet und auf 1/100 mm umgerechnet. Das Logo ist eine Marke der
 * WAGO GmbH & Co. KG und steht hier ausdrücklich auf Verlangen des Auftraggebers (15.12.2026, PLAN F-05). Es liest sich
 * wie in der Vorlage von unten nach oben.
 */
import type { SymbolShape } from './symbols';

export const WAGO_LOGO_SIZE = { w: 789, h: 2114 } as const;
const GREEN = '#008000', WHITE = '#ffffff';
const OUTLINES: { color: string; pts: [number, number][] }[] = [
  { color: GREEN, pts: [[216,945],[195,939],[181,927],[171,914],[165,896],[165,500],[324,500],[324,791],[466,791],[466,654],[419,654],[419,722],[371,722],[371,500],[576,500],[600,507],[612,518],[621,533],[624,552],[624,893],[620,914],[611,927],[598,937],[576,945]] },
  { color: GREEN, pts: [[675,1394],[675,1328],[789,1562],[675,1634],[675,1580],[165,1259],[165,1000],[624,1000],[624,1154],[544,1154],[544,1314]] },
  { color: GREEN, pts: [[165,1962],[378,1962],[165,1826],[165,1643],[378,1643],[114,1477],[114,1548],[0,1312],[115,1242],[115,1292],[624,1612],[624,1798],[410,1798],[624,1932],[624,2114],[165,2114]] },
  { color: GREEN, pts: [[216,445],[195,439],[181,427],[171,414],[165,396],[165,50],[169,32],[180,18],[192,9],[217,0],[576,0],[600,8],[612,19],[621,33],[624,53],[624,393],[620,413],[611,427],[598,437],[576,445]] },
  { color: WHITE, pts: [[324,290],[324,154],[466,154],[466,290]] },
  { color: WHITE, pts: [[466,1263],[466,1154],[291,1154]] },
];

/** Formen des Logos mit der linken oberen Ecke bei `at`. */
export const wagoLogo = (at: [number, number]): SymbolShape[] =>
  OUTLINES.map(({ color, pts }) => ({ t: 'line', closed: true, fill: true, color, pts: pts.map(([x, y]): [number, number] => [at[0] + x, at[1] + y]) }));
