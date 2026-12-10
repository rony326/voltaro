/**
 * Symbole, die nach den festgehaltenen Vergleichsständen (`fixtures/symbols-before-look.json`, `device-box-before.json`,
 * `boxes-before-lettering.json`) mit Absicht umgebaut wurden. Die Vergleichstests lassen sie aus; was für sie gilt, prüft
 * der jeweils genannte Test.
 *
 * - Alle WAGO-Schemasymbole (Auftraggeber, 10.12.2026): Beschriftung in Zeilen, Schutzleiterzeichen, ETH
 *   (`wago-lettering.test.ts`, dort auch: Anschlüsse und Rahmen der Module wie vorher); Controller mit SUB-D-Steckern
 *   (`PLUGGED`): Stecker als ein Anschluss (`vendor-wago.test.ts`).
 */
export const PLUGGED = ['750-8102', '750-8112', '750-8202', '750-8203', '750-8204', '750-8206', '750-8207', '750-8208', '750-8212', '750-8213', '750-8214', '750-8215', '750-8216', '750-8217', '750-8302'];
export const rebuilt = (id: string) => id.startsWith('wago:');
