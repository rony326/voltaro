import { useEffect, useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent } from 'react';

/** Zustand einer Eingabe: Wert beim Betreten, Entwurf, zuletzt eigener übernommener Wert. */
export interface LiveState { start: string; draft: string | null; committed: string | null }
export type LiveEvent = { type: 'focus'; value: string } | { type: 'input'; text: string } | { type: 'pause' } | { type: 'enter' } | { type: 'blur' } | { type: 'escape' };

/**
 * Reine Übergänge der Tipp-Pause: Pause, Enter und Verlassen übernehmen den getrimmten Entwurf, wenn er vom zuletzt
 * Übernommenen (sonst vom Startwert) abweicht. Escape stellt den Startwert her, wenn schon etwas übernommen wurde.
 */
export function liveStep(state: LiveState, event: LiveEvent, opts: { required?: boolean | undefined } = {}): { state: LiveState; commit?: string; revert?: boolean } {
  switch (event.type) {
    case 'focus': return { state: { start: event.value, draft: null, committed: null } };
    case 'input': return { state: { ...state, draft: event.text } };
    case 'escape': return { state: { ...state, draft: null, committed: null }, ...(state.committed !== null ? { revert: true } : {}) };
    default: {
      if (state.draft === null) return { state };
      const text = state.draft.trim();
      if ((opts.required && !text) || text === (state.committed ?? state.start)) return { state };
      return { state: { ...state, committed: text }, commit: text };
    }
  }
}

let counter = 0;
const newKey = () => `${Date.now()}-${++counter}`;

interface Options {
  value: string;
  required?: boolean | undefined;
  /** `merge` ist je Betreten neu: Alle Übernahmen eines Tippvorgangs ergeben einen Rückgängig-Schritt. */
  onCommit: (text: string, merge: string) => void;
  /** Esc nach Übernahmen: nimmt alle Übernahmen dieses Schlüssels zurück (kein Wert, der erneut gesetzt wird). */
  onRevert: (merge: string) => void;
  /** Pause in ms; 0 schaltet die Übernahme nach Pause ab (nur Enter und Verlassen). */
  delay?: number;
  /** Wird mit `true` beim Betreten und mit `false` beim Verlassen, Escape oder Abbau gerufen. */
  onEditing?: (on: boolean) => void;
}

/** Textfeld, das nach einer Tipp-Pause übernimmt. Ist der Wert inzwischen fremd geändert, übernimmt es nichts selbst. */
export function useLiveText({ value, required, onCommit, onRevert, delay = 400, onEditing }: Options) {
  const [draft, setDraft] = useState<string | null>(null);
  const state = useRef<LiveState>({ start: value, draft: null, committed: null });
  const key = useRef('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ onCommit, onRevert, onEditing, value, required });
  latest.current = { onCommit, onRevert, onEditing, value, required };
  // Wert zum Zeitpunkt der eigenen Übernahme: Bis die Anzeige ihn kennt, gilt er nicht als fremde Änderung.
  const stale = useRef<string | null>(null);
  if (stale.current !== null && value !== stale.current) stale.current = null;
  const editing = useRef(false);

  const foreign = () => stale.current === null && state.current.draft !== null && (state.current.committed ?? state.current.start) !== latest.current.value && state.current.draft !== latest.current.value;
  const apply = (event: LiveEvent): boolean => {
    clearTimeout(timer.current);
    if (event.type !== 'escape' && event.type !== 'input' && event.type !== 'focus' && foreign()) return false;
    const skip = event.type === 'escape' && foreign();
    const r = liveStep(state.current, event, { required: latest.current.required });
    state.current = r.state;
    if (r.revert && !skip && key.current) { stale.current = latest.current.value; latest.current.onRevert(key.current); }
    if (r.commit !== undefined) { key.current ||= newKey(); stale.current = latest.current.value; latest.current.onCommit(r.commit, key.current); }
    return true;
  };
  const stopEditing = () => { if (editing.current) { editing.current = false; latest.current.onEditing?.(false); } };
  // Beim Abbau (etwa Schnellfenster schliesst per Klick daneben): ausstehenden Entwurf sofort übernehmen.
  useEffect(() => () => { apply({ type: 'pause' }); stopEditing(); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []);

  const bind = {
    value: draft ?? value,
    onFocus: (_e: FocusEvent<HTMLInputElement>) => {
      if (!editing.current) { editing.current = true; latest.current.onEditing?.(true); }
      if (draft === null) { apply({ type: 'focus', value }); key.current = newKey(); }
    },
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      const text = e.target.value;
      if (state.current.draft === null && draft === null) state.current = { start: value, draft: null, committed: null };
      apply({ type: 'input', text });
      setDraft(text);
      if (delay > 0) timer.current = setTimeout(() => apply({ type: 'pause' }), delay);
    },
    onBlur: () => {
      const done = apply({ type: 'blur' });
      stopEditing();
      if (done) { state.current = { ...state.current, draft: null }; setDraft(null); }
    },
    onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') { apply({ type: 'enter' }); e.currentTarget.blur(); }
      if (e.key === 'Escape') { apply({ type: 'escape' }); setDraft(null); stopEditing(); }
    },
  };
  const changed = draft !== null && foreign();
  /** Entwurf verwerfen (Hinweis «inzwischen geändert»). */
  const discard = () => { clearTimeout(timer.current); state.current = { ...state.current, draft: null }; setDraft(null); };
  return { text: draft ?? value, bind, changed, draft, discard };
}
