import type { TerminalKind } from './entities';
import type { Fragment } from './fragment';
import { LIBRARY } from './library';
import { symbolKey } from './symbols';
import { T } from './texts';

export interface TerminalBlock { id: string; name: string; fragment: Fragment }

const TERMINAL = LIBRARY.find((s) => s.id === 'basis:klemme')!;
/** Abstand der Klemmen; lässt Platz für das Kennzeichen daneben. */
const SPACING = 1750;
const CONDUCTORS: [name: string, conductors: string[]][] = [
  ['LNPE', ['L', 'N', 'PE']],
  ['3LPE', ['L1', 'L2', 'L3', 'PE']],
  ['3LNPE', ['L1', 'L2', 'L3', 'N', 'PE']],
];
const kindOf = (conductor: string): TerminalKind => (conductor === 'N' ? 'n' : conductor === 'PE' ? 'pe' : 'standard');

/**
 * Anschluss 2 der Klemme ist extern: bei der Einspeisung oben, bei der Ausspeisung unten. Dort stehen die Leiter.
 * Das Kennzeichen gedrehter Klemmen läge auf der Klemme und rückt links unten daneben, weg von den Leitern.
 */
const block = (conductors: string[], infeed: boolean): Fragment => ({
  symbols: [TERMINAL], junctions: [], connections: [],
  placements: conductors.map((c, i) => ({ ref: `k${i + 1}`, pos: [i * SPACING, 0], rot: infeed ? 180 : 0, mirror: false, symbol: symbolKey(TERMINAL), terminalKind: kindOf(c), ...(infeed ? { labels: { tag: [-400, 200] } } : {}) })),
  texts: conductors.map((c, i) => ({ pos: [i * SPACING + 75, infeed ? -250 : 425], text: c, size: 250 })),
});

/** Fertige Gruppen gewöhnlicher Klemmen, platziert wie ein Makro. Sie setzen keine Potenziale. */
export const TERMINAL_BLOCKS: TerminalBlock[] = CONDUCTORS.flatMap(([name, conductors]) => [
  { id: `${name.toLowerCase()}-ein`, name: `${name} ${T.infeed}`, fragment: block(conductors, true) },
  { id: `${name.toLowerCase()}-aus`, name: `${name} ${T.outfeed}`, fragment: block(conductors, false) },
]);
