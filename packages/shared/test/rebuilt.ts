/**
 * Symbole, die nach den festgehaltenen Vergleichsständen (`fixtures/symbols-before-look.json`, `device-box-before.json`,
 * `boxes-before-lettering.json`) mit Absicht umgebaut wurden. Die Vergleichstests lassen sie aus; was für sie gilt, prüft
 * der jeweils genannte Test.
 *
 * - Alle WAGO-Schemasymbole (Auftraggeber, 10.12.2026): Beschriftung in Zeilen, Schutzleiterzeichen, ETH
 *   (`wago-lettering.test.ts`, dort auch: Anschlüsse und Rahmen der Module wie vorher); Controller mit SUB-D-Steckern
 *   (`PLUGGED`): Stecker als ein Anschluss (`vendor-wago.test.ts`).
 * - Reine Eingangsmodule von WAGO (DI, AI) und LOGO! (AM2, AM2 RTD) tragen alle Anschlüsse oben (Auftraggeber, 13.12.2026):
 *   `vendor-wago.test.ts`, `vendor-siemens.test.ts`; für WAGO ist das ein weiterer Schritt der Version (`raisedWago`).
 */
import type { SymbolDef } from '../src';

export const PLUGGED = ['750-8102', '750-8112', '750-8202', '750-8203', '750-8204', '750-8206', '750-8207', '750-8208', '750-8212', '750-8213', '750-8214', '750-8215', '750-8216', '750-8217', '750-8302'];
/** Fronten der PFC-Controller mit der senkrechten Stufenlinie (Auftraggeber, 15.12.2026): Version 2 (`vendor-wago.test.ts`). */
/** Fronten mit WAGO-Logo: Controller und Koppler (auf ausdrückliches Verlangen, 15.12.2026). */
export const brandedFront = (id: string) => /^wago-view:750-(8\d{3}|849|889)$/.test(id);
export const steppedFront = (id: string) => /^wago-view:750-8[1-3]\d\d$/.test(id);
export const RAISED_LOGO = ['siemens:logo-am2', 'siemens:logo-am2-rtd'];
export const rebuilt = (id: string) => id.startsWith('wago:') || RAISED_LOGO.includes(id);
/** WAGO-Eingangsmodul mit den Anschlüssen oben. */
export const raisedWago = (s: SymbolDef) => /^WAGO [DA]I$/.test(s.category) && s.pins.length > 0 && s.pins.every((p) => p.dir === 'up');
