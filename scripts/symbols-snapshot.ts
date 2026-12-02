/** Gibt Version, Anschlusskennungen und Geometrie-Prüfsumme aller eingebauten Symbole als sortiertes JSON aus. */
import { createHash } from 'node:crypto';
import { LIBRARY, BLOCK_BOX, POWER_LIBRARY, WAVESHARE_LIBRARY, KNX_LIBRARY, LOXONE_LIBRARY, WAGO_LIBRARY, SIEMENS_LIBRARY, DMX4ALL_LIBRARY } from '../packages/shared/src';

const all = [...LIBRARY, BLOCK_BOX, ...POWER_LIBRARY, ...WAVESHARE_LIBRARY, ...KNX_LIBRARY, ...LOXONE_LIBRARY, ...WAGO_LIBRARY, ...SIEMENS_LIBRARY, ...DMX4ALL_LIBRARY];
const out: Record<string, { version: number; pins: string[]; geometry: string }> = {};
for (const s of [...all].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)))
  out[s.id] = { version: s.version, pins: s.pins.map((p) => p.id), geometry: createHash('sha1').update(JSON.stringify(s.geometry)).digest('hex') };
console.log(JSON.stringify(out, null, 1));
