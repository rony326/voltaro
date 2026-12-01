import { APP, SYMBOL_FAMILIES, type SymbolDef, type SymbolFamily, type SymbolVariant } from '@voltaro/shared';

export interface Library { id: string; name: string; symbols: SymbolDef[] }

/** Geklappte Gruppen, zuletzt verwendete Symbole, Ansicht und Ausführungen, je Browser gemerkt. */
const VARIANTS_KEY = `${APP.id}:palette-variants`, VIEW_KEY = `${APP.id}:palette-view`, GROUPS_KEY = `${APP.id}:palette-groups`, USED_KEY = `${APP.id}:palette-used`;
/** Gespeichert wird mehr als gezeigt: Symbole anderer Projekte sollen keinen Platz belegen. */
export const RECENT_SHOWN = 6, RECENT_STORED = 30;

function read(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; }
}
function write(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Speicher nicht verfügbar */ }
}

function readRecord<V>(key: string, valid: (value: unknown) => value is V): Record<string, V> {
  const raw = read(key);
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter((e): e is [string, V] => valid(e[1])));
}

export type Groups = Readonly<Record<string, boolean>>;
export const readGroups = (): Groups => readRecord(GROUPS_KEY, (v) => typeof v === 'boolean');
export const writeGroups = (groups: Groups): void => { write(GROUPS_KEY, groups); };
export const groupOpen = (groups: Groups, key: string, initial: boolean): boolean => (Object.hasOwn(groups, key) ? groups[key]! : initial);

export type PaletteView = 'tiles' | 'list';
export const readView = (): PaletteView => (read(VIEW_KEY) === 'list' ? 'list' : 'tiles');
export const writeView = (view: PaletteView): void => { write(VIEW_KEY, view); };

/** Bauteil -> Kennung der zuletzt gewählten Ausführung. */
export type Variants = Readonly<Record<string, string>>;
export const readVariants = (): Variants => readRecord(VARIANTS_KEY, (v) => typeof v === 'string');
export const writeVariants = (variants: Variants): void => { write(VARIANTS_KEY, variants); };

export const variantSymbol = (v: SymbolVariant, option: boolean): string => (option && v.withOption) || v.symbol;
/** Gemerkte Ausführung, sonst die erste. */
export function chosenVariant(family: SymbolFamily, stored: Variants): { variant: SymbolVariant; option: boolean; symbolId: string } {
  const id = stored[family.id];
  const variant = family.variants.find((v) => id !== undefined && (v.symbol === id || v.withOption === id)) ?? family.variants[0]!;
  const option = id !== undefined && variant.withOption === id;
  return { variant, option, symbolId: variantSymbol(variant, option) };
}

/** Ein Eintrag je Bauteil, an der Stelle seines ersten Symbols. Unvollständige Bauteile bleiben einzelne Symbole. */
export function entriesOf(symbols: SymbolDef[]): (SymbolDef | SymbolFamily)[] {
  const present = new Set(symbols.map((s) => s.id));
  const owner = new Map<string, SymbolFamily>();
  for (const f of SYMBOL_FAMILIES) {
    const ids = f.variants.flatMap((v) => (v.withOption ? [v.symbol, v.withOption] : [v.symbol]));
    if (ids.every((id) => present.has(id))) for (const id of ids) owner.set(id, f);
  }
  return [...new Set(symbols.map((s) => owner.get(s.id) ?? s))];
}

export function readUsed(): string[] {
  const raw = read(USED_KEY);
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string').slice(0, RECENT_STORED) : [];
}
export function noteUsed(id: string): void {
  write(USED_KEY, [id, ...readUsed().filter((other) => other !== id)].slice(0, RECENT_STORED));
}

/** Eingebaute Symbole aus der Bibliothek, alle anderen aus dem Projekt (neuste Fassung). Unbekannte entfallen. */
export function recentSymbols(ids: string[], libraries: Library[], project: ReadonlyMap<string, SymbolDef>): SymbolDef[] {
  const known = new Map<string, SymbolDef>();
  for (const s of project.values()) if ((known.get(s.id)?.version ?? 0) < s.version) known.set(s.id, s);
  for (const library of libraries) for (const s of library.symbols) known.set(s.id, s);
  return ids.flatMap((id) => known.get(id) ?? []).slice(0, RECENT_SHOWN);
}

export function matches(query: string, text: string): boolean {
  const lower = text.toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => lower.includes(word));
}

/** Ohne Suchbegriff die gewählte Bibliothek, sonst die Treffer aller Bibliotheken, die gewählte zuerst. */
export function searchLibraries(libraries: Library[], chosen: string, query: string): Library[] {
  const own = libraries.filter((l) => l.id === chosen);
  if (!query.trim()) return own;
  return [...own, ...libraries.filter((l) => l.id !== chosen)]
    .map((l) => ({ ...l, symbols: l.symbols.filter((s) => matches(query, `${s.name} ${s.category} ${s.letter}`)) }))
    .filter((l) => l.symbols.length > 0);
}

export interface Section { key: string; category: string; symbols: SymbolDef[] }
export function sectionsOf(library: Library): Section[] {
  const sections = new Map<string, SymbolDef[]>();
  for (const s of library.symbols) sections.set(s.category, [...(sections.get(s.category) ?? []), s]);
  return [...sections].map(([category, symbols]) => ({ key: `${library.id}/${category}`, category, symbols }));
}
