import { useSyncExternalStore } from 'react';

const QUERY = '(max-width: 900px)';
const media = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null);

/** Schmale Ansicht (eine Spalte): Dort bleiben die Seitenbereiche immer offen. */
export function useNarrow(): boolean {
  return useSyncExternalStore(
    (notify) => { const m = media(); m?.addEventListener('change', notify); return () => m?.removeEventListener('change', notify); },
    () => media()?.matches ?? false,
  );
}
