import * as Y from 'yjs';
import { z } from 'zod';

/**
 * Mehrwertfeld: Jeder Schreibvorgang ersetzt alle sichtbaren Einträge durch einen neuen.
 * Gleichzeitige Schreibvorgänge lassen mehrere Einträge zurück. So geht kein Wert still verloren.
 */
export const mvEntrySchema = z.looseObject({
  id: z.string().min(1).max(64),
  v: z.string().max(200),
  mode: z.enum(['auto', 'manual']),
  by: z.string().max(64),
  at: z.number().finite(),
  reason: z.string().max(500).optional(),
});
export type MvEntry = z.infer<typeof mvEntrySchema>;
export type MvArray = Y.Array<MvEntry>;

export interface MvValue {
  value: string;
  mode: 'auto' | 'manual';
  conflict: boolean;
  /** Unterschiedliche Werte, der angezeigte zuerst. */
  candidates: MvEntry[];
}

export const EMPTY_MV: MvValue = { value: '', mode: 'auto', conflict: false, candidates: [] };

const compare = (a: MvEntry, b: MvEntry) => b.at - a.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Ungültige Einträge werden übergangen, nie entfernt. */
export function readMvEntries(source: unknown): MvEntry[] {
  const raw: unknown[] = source instanceof Y.Array ? source.toArray() : Array.isArray(source) ? source : [];
  return raw.flatMap((entry) => {
    const parsed = mvEntrySchema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}

/** Deterministisch: Alle Clients zeigen bei einem Konflikt denselben Wert. */
export function resolveMv(source: unknown): MvValue {
  const entries = readMvEntries(source).sort(compare);
  const seen = new Set<string>();
  const candidates = entries.filter((e) => !seen.has(e.v) && seen.add(e.v));
  const first = candidates[0];
  if (!first) return EMPTY_MV;
  const mode = entries.some((e) => e.v === first.v && e.mode === 'manual') ? 'manual' : 'auto';
  return { value: first.v, mode, conflict: candidates.length > 1, candidates };
}

/** Einträge eines flach gespeicherten Felds. */
export const flatEntries = (entity: Y.Map<unknown>, field: string): unknown[] =>
  [...entity.keys()].filter((k) => k.startsWith(`${field}#`)).map((k) => entity.get(k));

export function writeFlat(entity: Y.Map<unknown>, field: string, entry: MvEntry): void {
  for (const key of [...entity.keys()]) if (key.startsWith(`${field}#`)) entity.delete(key);
  entity.set(`${field}#${entry.id}`, entry);
}

export function writeMv(target: MvArray, entry: MvEntry): void {
  target.delete(0, target.length);
  target.push([entry]);
}
