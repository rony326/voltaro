import { useMemo, useState } from 'react';
import { composeRating, ratingStepOptions, ratingSteps, ratingSuggestions, T, usedRatings } from '@voltaro/shared';
import type { Snapshot } from '../session';

/** Vorschlagsliste (Standardwerte, dann verwendete) und die im Projekt verwendeten Werte der Symbolart; leer ohne Standardwerte. */
export function useRatingChoices(snap: Snapshot, symbolKey: string): { options?: string[]; used: string[] } {
  const { devices, byDevice } = snap.project;
  return useMemo(() => {
    if (!ratingSuggestions(symbolKey).length) return { used: [] };
    const used = usedRatings(snap.project, symbolKey);
    return { options: ratingSuggestions(symbolKey, used), used };
    // `snap.project` ändert sich mit jeder Eingabe; die Werte hängen nur an Betriebsmitteln und deren Darstellungen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [devices, byDevice, symbolKey]);
}

interface Props { symbolKey: string; value: string; used: string[]; readOnly: boolean; onSet: (value: string) => void }

/** Kenndaten in Schritten: je Teil eine Reihe von Schaltflächen, oben der zusammengesetzte Wert. Der letzte Klick setzt ihn. */
export function RatingSteps({ symbolKey, value, used, readOnly, onSet }: Props) {
  const steps = ratingSteps(symbolKey);
  const [picks, setPicks] = useState<string[]>([]);
  if (!steps) return null;
  const options = ratingStepOptions(symbolKey, picks);
  const step = picks.length < steps.length ? steps[picks.length] : undefined;
  const pick = (option: string) => {
    const next = [...picks, option];
    if (next.length === steps.length) { onSet(composeRating(symbolKey, next)); setPicks([]); }
    else setPicks(next);
  };
  const quick = used.filter((u) => u !== value).slice(0, 12);
  return (
    <div className="rating-steps" role="group" aria-label={T.ratingSteps}>
      <p className="rating-value" aria-live="polite"><span className="muted">{T.ratingValue}</span> <strong>{picks.length ? picks.join(' ') + ' …' : value || '–'}</strong></p>
      {!readOnly && <>
        {quick.length > 0 && !picks.length && <div className="rating-row"><span className="muted">{T.ratingRecent}</span>{quick.map((u) => <button key={u} type="button" onClick={() => onSet(u)}>{u}</button>)}</div>}
        {step && options && <div className="rating-row"><span className="muted">{step.label}</span>{options.map((o) => <button key={o} type="button" onClick={() => pick(o)}>{o}</button>)}</div>}
        <div className="rating-row">
          {picks.length > 0 && <button type="button" onClick={() => setPicks(picks.slice(0, -1))}>{T.ratingBack}</button>}
          {value && <button type="button" onClick={() => { setPicks([]); onSet(''); }}>{T.ratingClear}</button>}
        </div>
      </>}
    </div>
  );
}
