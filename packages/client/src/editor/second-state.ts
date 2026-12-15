import { APP } from '@voltaro/shared';

/** Zweites Fenster neben dem Blatt: gewählte Seite und Anteil des ersten Fensters an der Breite. */
export const SPLIT_MIN = 0.2;
export const SPLIT_MAX = 0.8;
export const SPLIT_DEFAULT = 0.5;
const SPLIT_KEY = `${APP.id}:split`;
const secondKey = (projectId: string) => `${APP.id}:second:${projectId}`;

export const clampSplit = (ratio: number): number => (Number.isFinite(ratio) ? Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, ratio)) : SPLIT_DEFAULT);

/** Gespeicherte Seitenkennung; leere oder fremde Werte ergeben `null`. */
export function parseSecond(raw: string | null): string | null {
  try {
    const v = JSON.parse(raw ?? 'null') as unknown;
    return typeof v === 'string' && v !== '' ? v : null;
  } catch { return null; }
}
export function parseSplit(raw: string | null): number {
  try {
    const v = JSON.parse(raw ?? 'null') as unknown;
    return typeof v === 'number' ? clampSplit(v) : SPLIT_DEFAULT;
  } catch { return SPLIT_DEFAULT; }
}

export function readSecond(projectId: string): string | null {
  try { return parseSecond(localStorage.getItem(secondKey(projectId))); } catch { return null; }
}
export function writeSecond(projectId: string, pageId: string | null): void {
  try {
    if (pageId) localStorage.setItem(secondKey(projectId), JSON.stringify(pageId)); else localStorage.removeItem(secondKey(projectId));
  } catch { /* Speicher nicht verfügbar */ }
}
export function readSplit(): number {
  try { return parseSplit(localStorage.getItem(SPLIT_KEY)); } catch { return SPLIT_DEFAULT; }
}
export function writeSplit(ratio: number): void {
  try { localStorage.setItem(SPLIT_KEY, JSON.stringify(clampSplit(ratio))); } catch { /* Speicher nicht verfügbar */ }
}

/** Umschalttaste beim letzten Zeigerereignis: Sprünge aus der Zeichnung kennen das Ereignis nicht mehr. */
let shiftHeld = false;
export const shiftAtPointer = (): boolean => shiftHeld;
/** Meldet sich einmal am Fenster an; liefert die Abmeldung. */
export function trackShift(target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window): () => void {
  const on = (e: Event) => { shiftHeld = (e as PointerEvent).shiftKey === true; };
  target.addEventListener('pointerdown', on, true);
  target.addEventListener('pointerup', on, true);
  return () => { target.removeEventListener('pointerdown', on, true); target.removeEventListener('pointerup', on, true); };
}
