import { z } from 'zod';
import { APP } from './app-config';
import { symbolSchema, type SymbolDef } from './symbols';

/** Bibliothek als einzelne Datei. Quelle, Lizenz und Urheber reisen an jedem Symbol mit. */
export const libraryFileSchema = z.object({ format: z.literal(`${APP.id}-library`), version: z.literal(1), name: z.string().min(1).max(100), symbols: z.array(symbolSchema).max(20_000) });

export function libraryFile(name: string, symbols: SymbolDef[]) {
  const attributions = [...new Set(symbols.filter((s) => s.license !== 'proprietär').map((s) => `${s.author} (${s.license})`))].sort();
  return { format: `${APP.id}-library` as const, version: 1 as const, name, ...(attributions.length ? { attributions } : {}), symbols };
}
