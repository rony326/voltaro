import { deviceBox, type BoxInput } from './device-box';
import type { SymbolDef } from './symbols';
import { DMX4ALL_LIBRARY } from './vendor-dmx4all';
import { LOXONE_LIBRARY } from './vendor-loxone';
import { POWER_LIBRARY } from './vendor-power';
import { SIEMENS_LIBRARY } from './vendor-siemens';
import { WAGO_LIBRARY } from './vendor-wago';
import { WAVESHARE_LIBRARY } from './vendor-waveshare';

export { DMX4ALL_LIBRARY, LOXONE_LIBRARY, POWER_LIBRARY, SIEMENS_LIBRARY, WAGO_LIBRARY, WAVESHARE_LIBRARY };

/**
 * KNX-, Loxone-, DMX4ALL-, Waveshare-, WAGO-, Netzteil- und Zählergeräte als neutrale Gerätekästen ohne Logos; die Namen dienen nur der Beschreibung.
 *
 * Alle sind `review: unverified`: Loxone, DMX4ALL, LOGO!, WAGO, Netzteile und Zähler sind aus Datenblättern abgelesen, Waveshare aus Herstellerbildern (siehe `vendor-*.ts`), aber nicht
 * gegengeprüft; bei KNX sind die Anschlüsse Platzhalter. Vor der Verwendung in Plänen prüfen.
 */
const UNCHECKED = 'Anschlüsse Platzhalter, nicht geprüft';

const knx = (id: string, name: string, letter: string, pins: Omit<BoxInput, 'id' | 'name' | 'category' | 'letter'>): SymbolDef =>
  // Version 2: kompakter Look, mittig im Pfad, bei gleichen Anschlusskennungen; Version 3: Anschlusslinie auch oben.
  deviceBox({ id: `knx:${id}`, name, category: 'KNX', letter, source: UNCHECKED, version: 4, ...pins });

export const KNX_LIBRARY: SymbolDef[] = [
  knx('spannungsversorgung', 'KNX Spannungsversorgung', 'T', { top: ['L', 'N', 'PE'], bottom: ['KNX+', 'KNX-', 'AUX+', 'AUX-'] }),
];

export const VENDOR_LIBRARIES = { knx: KNX_LIBRARY, loxone: LOXONE_LIBRARY, power: POWER_LIBRARY, dmx4all: DMX4ALL_LIBRARY, waveshare: WAVESHARE_LIBRARY, siemens: SIEMENS_LIBRARY, wago: WAGO_LIBRARY };
