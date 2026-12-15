import type * as Y from 'yjs';
import { readIndex } from './index-doc';
import type { Id } from './ids';
import { pathAt, pathCount, type Device } from './page';

/** Platzhalter: {page} Seitennummer, {path} Pfad, {letter} Kennbuchstabe, {n} laufende Nummer. */
export interface Scheme { format: string; start: number }
export const PAGE_PATH: Scheme = { format: '-{page}{letter}{path}', start: 1 };
export const RUNNING: Scheme = { format: '-{letter}{n}', start: 1 };

export const takenTags = (devices: Iterable<Device>): Set<string> => new Set([...devices].filter((d) => !d.deleted).map((d) => d.tag.value));

/**
 * Nächstes freies Kennzeichen. Mit {n} wird gezählt; ohne {n} erhält ein zweites Betriebsmittel am selben
 * Ort den Zusatz .1, .2 …
 */
export function suggestTag(scheme: Scheme, at: { letter: string; page: string; path: number }, taken: ReadonlySet<string>): string {
  const base = scheme.format.replaceAll('{letter}', at.letter).replaceAll('{page}', at.page).replaceAll('{path}', String(at.path));
  if (base.includes('{n}')) {
    for (let n = scheme.start; ; n++) {
      const tag = base.replaceAll('{n}', String(n));
      if (!taken.has(tag)) return tag;
    }
  }
  if (!taken.has(base)) return base;
  for (let i = 1; ; i++) if (!taken.has(`${base}.${i}`)) return `${base}.${i}`;
}

/** Ein Format braucht den Kennbuchstaben und mindestens eine unterscheidende Angabe. */
export const validFormat = (format: string) => format.length <= 60 && format.includes('{letter}') && /\{(n|path|page)\}/.test(format);

/** Schrank übersteuert Projekt, sonst Seite und Pfad. */
export function schemeFor(indexDoc: Y.Doc, locationId: Id): Scheme {
  const settings = indexDoc.getMap('settings');
  const location = indexDoc.getMap<Y.Map<unknown>>('locations').get(locationId);
  const pick = <T>(key: string, check: (v: unknown) => v is T): T | undefined => [location?.get(key), settings.get(key)].find(check);
  return {
    format: pick('numberFormat', (v): v is string => typeof v === 'string' && validFormat(v)) ?? PAGE_PATH.format,
    start: pick('numberStart', (v): v is number => Number.isInteger(v) && (v as number) >= 0) ?? PAGE_PATH.start,
  };
}

/** Kennzeichenschema, Seitennummer und Pfad einer Lage auf der Seite; `pathAt` beachtet den Massstab der Seite. */
export function namingFor(indexDoc: Y.Doc, pageId: Id) {
  const index = readIndex(indexDoc);
  const page = index.pages.get(pageId);
  if (!page) return null;
  const count = pathCount(indexDoc, index.locations.get(page.locationId), page.format);
  // Auf Seiten mit Massstab (Front) sind die Spalten vergrössert, wie in der Auswertung (`refs/resolver.ts`).
  return { scheme: schemeFor(indexDoc, page.locationId), page: page.number.value, pathAt: (x: number) => pathAt(x / page.scale, page.format, count) };
}
