import { APP } from '@voltaro/shared';

/** Reiter des rechten Seitenbereichs. */
export type SideTab = 'properties' | 'comments' | 'checks';
export interface SideState { left: boolean; right: boolean; tab: SideTab }

const TABS: readonly SideTab[] = ['properties', 'comments', 'checks'];
export const DEFAULT_SIDE: SideState = { left: false, right: false, tab: 'properties' };
const KEY = `${APP.id}:side`;

/** Gespeicherter Zustand; bei Fehlern oder fremden Werten die Voreinstellung (beide eingeklappt). */
export function parseSide(raw: string | null): SideState {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<SideState> | null;
    if (!v || typeof v.left !== 'boolean' || typeof v.right !== 'boolean' || !TABS.includes(v.tab as SideTab)) return DEFAULT_SIDE;
    return { left: v.left, right: v.right, tab: v.tab as SideTab };
  } catch { return DEFAULT_SIDE; }
}
export function readSide(): SideState {
  try { return parseSide(localStorage.getItem(KEY)); } catch { return DEFAULT_SIDE; }
}
export function writeSide(state: SideState): void {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* Speicher nicht verfügbar */ }
}

/** Klappt rechts aus und wählt den Reiter; mit `toggle` klappt ein offener, schon gewählter Reiter wieder ein. */
export function showTab(state: SideState, tab: SideTab, options: { toggle?: boolean } = {}): SideState {
  if (options.toggle && state.right && state.tab === tab) return { ...state, right: false };
  return { ...state, right: true, tab };
}
export const closeRight = (state: SideState): SideState => ({ ...state, right: false });
export const toggleLeft = (state: SideState): SideState => ({ ...state, left: !state.left });

/** Klassen der Arbeitsfläche; in der schmalen Ansicht (eine Spalte) ist alles offen. */
export function workClass(state: SideState, narrow: boolean): string {
  return ['work drawing-open', narrow || state.left ? 'left-open' : '', narrow || state.right ? 'right-open' : ''].filter(Boolean).join(' ');
}
