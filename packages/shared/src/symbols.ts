import { z } from 'zod';
import type * as Y from 'yjs';
import { COLOR_PATTERN, coord, point } from './entities';

/** Symbolformat Version 1, dokumentiert in docs/symbolformat.md. Einheit 1/100 mm. */
const anchor = z.enum(['start', 'middle', 'end']);
const size = z.number().int().min(50).max(2000);
/** Farbe `#rrggbb`; ohne Angabe schwarz, im Schwarzweiss-PDF immer schwarz. */
const color = z.string().regex(COLOR_PATTERN).optional();
export const shapeSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('line'), pts: z.array(point).min(2).max(500), closed: z.boolean().optional(), fill: z.boolean().optional(), w: size.or(z.number().int().min(10).max(49)).optional(), dash: z.boolean().optional(), color }),
  z.object({ t: z.literal('circle'), c: point, r: z.number().int().min(1).max(100_000), fill: z.boolean().optional(), color }),
  z.object({ t: z.literal('arc'), c: point, r: z.number().int().min(1).max(100_000), from: z.number(), to: z.number() }),
  z.object({ t: z.literal('text'), at: point, text: z.string().max(200), size, anchor, vertical: z.boolean().optional(), /* Sprungziel im PDF */ to: z.string().max(80).optional(), color }),
]);
/** Form, wie sie ein Symbol speichert. */
export type SymbolShape = z.infer<typeof shapeSchema>;
type StoredLine = Extract<SymbolShape, { t: 'line' }>;
/** Farbe `#rrggbb` zur Laufzeit (Potenziale und Leitungen); ohne Angabe schwarz. */
type Colored = { color?: string | undefined };
/**
 * Wie im Symbolformat; Linien dürfen zur Laufzeit zusätzlich strichpunktiert sein (Schienen, Leitungen). Linien,
 * Kreise und Texte können farbig sein, im Symbol wie zur Laufzeit. Eine farbige Linie kann eine zweite Farbe tragen (`color2`): abwechselnde Abschnitte, bei
 * gestrichelten Linien abwechselnde Striche (`lineStrokes`). Das Symbolformat kennt eine Farbe je Form, aber keine zweite.
 */
export type Shape =
  /** `w` bei Kreis und Bogen nur zur Laufzeit (Seiten mit Massstab, `scaleShapes`); ohne Angabe `LINE_WIDTH`. */
  | (Extract<SymbolShape, { t: 'arc' }> & { w?: number })
  | (Extract<SymbolShape, { t: 'circle' }> & Colored & { w?: number })
  /** `label`: Schlüssel einer verschiebbaren Beschriftung (`LABEL_KEY`); Texte der Symbolzeichnung haben keinen. */
  | (Extract<SymbolShape, { t: 'text' }> & Colored & { label?: string })
  /** `dashScale`: Faktor für Strichmuster und Farbabschnitte (`lineStrokes`), damit sie auf Seiten mit Massstab auf dem Papier gleich lang bleiben. */
  | (Omit<StoredLine, 'dash'> & { dash?: boolean | 'dashdot' | undefined; color2?: string; dashScale?: number } & Colored);

export const pinSchema = z.object({ id: z.string().min(1).max(40), name: z.string().max(40), x: coord, y: coord, dir: z.enum(['up', 'right', 'down', 'left']), required: z.boolean().default(false) });
export type Pin = z.infer<typeof pinSchema>;

export const symbolSchema = z.object({
  format: z.literal(1),
  id: z.string().regex(/^[a-z0-9-]+:[a-z0-9-]+$/).max(100),
  version: z.number().int().min(1),
  name: z.string().min(1).max(100),
  category: z.string().min(1).max(200),
  /** `none`: Anschlussnamen stehen schon in der Zeichnung. */
  pinLabels: z.enum(['auto', 'none']).optional(),
  /** Vorgeschlagener Kennbuchstabe, leer = Symbol ohne Betriebsmittel (z. B. Erdung). */
  letter: z.string().max(3),
  geometry: z.array(shapeSchema).max(500),
  pins: z.array(pinSchema).max(200),
  /** Lage des Betriebsmittelkennzeichens. */
  tagAt: z.object({ at: point, anchor }).optional(),
  /** x-Stelle, die «Spalte mittig» in die Pfadmitte legt. */
  pathX: z.number().int().multipleOf(250).optional(),
  source: z.string().max(200),
  license: z.string().max(100),
  author: z.string().max(100),
  review: z.enum(['unverified', 'verified']),
});
export type SymbolDef = z.infer<typeof symbolSchema>;
/** `view`: Ansicht eines Geräts ohne elektrische Bedeutung (Front), nie Hauptdarstellung neben einem Schemasymbol. */
export type SymbolFunction = 'coil' | 'contact' | 'link' | 'terminal' | 'view' | 'other';
const FUNCTIONS: Record<string, SymbolFunction> = {
  'basis:schuetz-spule': 'coil', 'basis:relais-spule': 'coil', 'basis:hauptkontakte-3p': 'contact', 'basis:schliesser': 'contact', 'basis:oeffner': 'contact',
  'basis:wechsler': 'contact', 'basis:abbruch': 'link', 'basis:klemme': 'terminal', 'basis:klemmenkasten': 'terminal', 'basis:rj45': 'terminal',
  'basis:relais-ansprech': 'coil', 'basis:relais-rueckfall': 'coil', 'basis:relais-ansprech-rueckfall': 'coil', 'basis:schrittschalter': 'coil',
  'basis:schliesser-ansprech': 'contact', 'basis:schliesser-rueckfall': 'contact', 'basis:oeffner-ansprech': 'contact', 'basis:oeffner-rueckfall': 'contact',
  // Führen wie eine Spule die Hilfskontakte des Geräts im Kontaktspiegel.
  'basis:motorschutz-3p': 'coil', 'basis:ueberlastrelais-3p': 'coil',
  // Kanal eines Gerätekastens im Strompfad (`channels.ts`).
  'basis:kanalkontakt': 'contact',
  // Weitere Kontaktarten (Paket 3 der Symbolergänzung).
  'basis:schliesser-voreilend': 'contact', 'basis:oeffner-nacheilend': 'contact', 'basis:wechsler-ansprech': 'contact', 'basis:wechsler-rueckfall': 'contact',
  'basis:wischer': 'contact', 'basis:ueberlast-oe': 'contact', 'basis:ueberlast-s': 'contact', 'basis:relais-remanenz': 'coil',
};
/**
 * Funktion eines Symbols allein aus seinem Schlüssel: eigene Symbole tragen sie im Bibliotheksteil
 * (`qet-terminal:…`). So kennt sie auch die Auswertung, die nur das Seitendokument sieht.
 */
export function keyFunction(key: string): SymbolFunction {
  const id = key.split('@')[0]!;
  const suffix = /-(coil|contact|link|terminal|view):/.exec(id)?.[1] as SymbolFunction | undefined;
  return FUNCTIONS[id] ?? suffix ?? (isChannelCarrier(id) ? 'coil' : 'other');
}
/**
 * Gerätekästen, deren Kanäle sich Kanalkontakten zuordnen lassen (`channels.ts`). Sie führen wie eine Spule das Gerät an
 * und tragen den Kontaktspiegel; Anschlussnummern 13/14 vergeben sie nur gewöhnlichen Hilfskontakten (`contacts.ts`).
 */
const CHANNEL_CARRIERS = ['loxone:', 'dmx4all:', 'siemens:', 'wago:'];
export const isChannelCarrier = (key: string): boolean => CHANNEL_CARRIERS.some((prefix) => key.startsWith(prefix));
export const symbolFunction = (symbol: SymbolDef | undefined): SymbolFunction => (symbol ? keyFunction(symbol.id) : 'other');

/** Kästchen eines Klemmenblocks (`terminal-blocks.ts`); eine Klemme wie `basis:klemme`, nur anders gezeichnet. */
export const BLOCK_SYMBOL = 'basis:klemmenkasten';
export const isBlockBox = (symbolKey: string): boolean => symbolKey.split('@')[0] === BLOCK_SYMBOL;

/** RJ45-Buchse: eine Klemme wie `basis:klemme`, gezeichnet als Kästchen 5 × 5 mm mit Buchsenöffnung. */
export const RJ45_SYMBOL = 'basis:rj45';
/**
 * Buchse: ein eigenes Betriebsmittel je Symbol (Auftraggeber, 13.12.2026). Beim Einfügen entsteht je Buchse eine Leiste
 * mit einer Klemme, benannt nach Seite und Pfad wie ein Gerät; gezeigt wird nur das Kennzeichen (`-2X3`, ohne `:1`).
 */
export const isJack = (symbolKey: string): boolean => symbolKey.split('@')[0] === RJ45_SYMBOL;

export const symbolKey = (s: { id: string; version: number }) => `${s.id}@${s.version}`;

/** Im Projekt eingefrorene Symbole. Ungültige werden übergangen und beim Platzieren als unbekannt angezeigt. */
export function readSymbols(indexDoc: Y.Doc): Map<string, SymbolDef> {
  const result = new Map<string, SymbolDef>();
  for (const [key, raw] of indexDoc.getMap('symbols')) {
    const parsed = symbolSchema.safeParse(raw);
    if (parsed.success && symbolKey(parsed.data) === key) result.set(key, parsed.data);
  }
  return result;
}

export function freezeSymbol(indexDoc: Y.Doc, symbol: SymbolDef): string {
  const key = symbolKey(symbol);
  const map = indexDoc.getMap('symbols');
  if (!map.has(key)) map.set(key, symbol);
  return key;
}
