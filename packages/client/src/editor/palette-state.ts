import { APP, type SymbolDef } from '@voltaro/shared';

export interface Library { id: string; name: string; symbols: SymbolDef[] }

/** Geklappte Gruppen, zuletzt verwendete Symbole und Ansicht, je Browser gemerkt. */
const VIEW_KEY = `${APP.id}:palette-view`, GROUPS_KEY = `${APP.id}:palette-groups`, USED_KEY = `${APP.id}:palette-used`;
/** Gespeichert wird mehr als gezeigt: Symbole anderer Projekte sollen keinen Platz belegen. */
export const RECENT_SHOWN = 6, RECENT_STORED = 30;

function read(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; }
}
function write(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Speicher nicht verfügbar */ }
}

export type Groups = Readonly<Record<string, boolean>>;
export function readGroups(): Groups {
  const raw = read(GROUPS_KEY);
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter((e): e is [string, boolean] => typeof e[1] === 'boolean'));
}
export const writeGroups = (groups: Groups): void => { write(GROUPS_KEY, groups); };
export const groupOpen = (groups: Groups, key: string, initial: boolean): boolean => (Object.hasOwn(groups, key) ? groups[key]! : initial);

export type PaletteView = 'tiles' | 'list';
export const readView = (): PaletteView => (read(VIEW_KEY) === 'list' ? 'list' : 'tiles');
export const writeView = (view: PaletteView): void => { write(VIEW_KEY, view); };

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
