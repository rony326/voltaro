/**
 * Masse des kompakten Symbol-Looks (Entwurf «Symbol-Look kompakt und mittig im Pfad»), in 1/100 mm. Alle Familien
 * zeichnen aus diesen Werten, damit sie aus einem Guss sind und Anpassungen an einer Stelle geschehen.
 */

/** Polabstand, wie Klemmenblöcke und Schienensätze (`BLOCK_PITCH`, `RAIL_PITCH`). */
export const POLE = 500;
/** Anschlusshöhe der Schaltglieder (Kontakte, Schutzorgane, Spulen): ±5 mm um die Mitte. */
export const SWITCH_PIN_Y = 500;
/** Anschlusshöhe grösserer Geräte (Motoren, Umrichter, Netzteile), wo das Bild es zulässt. */
export const DEVICE_PIN_Y = 750;
/** Höhe eines Gerätekastens mit Anschlüssen nur oben und unten. */
export const BOX_HEIGHT = 1250;
/** Feste Plätze der Netzleiter dreiphasiger Geräte, gemessen ab Pfadmitte. */
export const SLOT_3PH: Readonly<Record<'L1' | 'L2' | 'L3' | 'N' | 'PE', number>> = { L1: -POLE, L2: 0, L3: POLE, N: 2 * POLE, PE: 3 * POLE };
/** Feste Plätze einphasiger Geräte (wie 1P+N): L auf der Mitte, N und PE rechts davon. */
export const SLOT_1PH: Readonly<Record<'L' | 'N' | 'PE', number>> = { L: 0, N: POLE, PE: 2 * POLE };
/**
 * Schriftgrösse des Gerätenamens im Kasten: seit dem 08.12.2026 bis 2,25 mm, wo der Kasten Platz hat, mindestens 1,8 mm.
 * Die Kastenbreite rechnet weiter mit 1,8 mm, damit kein Rahmen und kein seitlicher Anschluss wandert.
 */
export const NAME_SIZE = 225;
export const NAME_MIN = 180;

/**
 * Plätze einer Anschlussreihe, wenn alle Namen Netzleiter derselben Art sind: zuerst dreiphasig geprüft (eine Reihe
 * nur aus `N` und `PE` gilt also als dreiphasig), dann einphasig. Sonst, und für eine leere Reihe, `null`.
 */
export function slotRow(names: readonly string[]): number[] | null {
  if (names.length === 0) return null;
  for (const slots of [SLOT_3PH, SLOT_1PH] as Record<string, number>[]) {
    if (names.every((n) => Object.hasOwn(slots, n))) return names.map((n) => slots[n]!);
  }
  return null;
}
