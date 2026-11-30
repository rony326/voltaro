import { deviceBox, type BoxInput } from './device-box';
import type { SymbolDef } from './symbols';
import { LOXONE_LIBRARY } from './vendor-loxone';

export { LOXONE_LIBRARY };

/**
 * KNX- und Loxone-Geräte als neutrale Gerätekästen ohne Logos; die Namen dienen nur der Beschreibung.
 *
 * Alle sind `review: unverified`: Loxone ist aus Datenblättern abgelesen (siehe `vendor-loxone.ts`), aber nicht
 * gegengeprüft; bei KNX sind die Anschlüsse Platzhalter. Vor der Verwendung in Plänen prüfen.
 */
const UNCHECKED = 'Anschlüsse Platzhalter, nicht geprüft';

const knx = (id: string, name: string, letter: string, pins: Omit<BoxInput, 'id' | 'name' | 'category' | 'letter'>): SymbolDef =>
  deviceBox({ id: `knx:${id}`, name, category: 'KNX', letter, source: UNCHECKED, ...pins });

export const KNX_LIBRARY: SymbolDef[] = [
  knx('spannungsversorgung', 'KNX Spannungsversorgung', 'T', { top: ['L', 'N', 'PE'], bottom: ['KNX+', 'KNX-', 'AUX+', 'AUX-'] }),
];

export const VENDOR_LIBRARIES = { knx: KNX_LIBRARY, loxone: LOXONE_LIBRARY };
