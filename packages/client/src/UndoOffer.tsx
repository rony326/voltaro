import { useEffect, useState } from 'react';
import { T } from '@voltaro/shared';
import type { ProjectSession, Snapshot } from './session';

const SHOWN_MS = 15_000;

/** Steht unten, bis es angenommen, geschlossen oder durch eine weitere Änderung gegenstandslos wird. */
export function UndoOffer({ session, snap }: { session: ProjectSession; snap: Snapshot }) {
  const [held, setHeld] = useState(false);
  const text = snap.undoOffer;
  // Solange Zeiger oder Fokus darauf liegen, läuft die Zeit nicht.
  useEffect(() => {
    if (!text || held) return;
    const timer = setTimeout(() => session.dismissOffer(), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [session, text, held]);
  return (
    <div aria-live="polite">
      {text && (
        <div className="undo-offer" data-testid="undo-offer" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
          <span>{text}</span>
          <button className="primary" onClick={() => session.step('undo', T.partialUndo)}>{T.undo}</button>
          <button aria-label={T.dismiss} title={T.dismiss} onClick={() => session.dismissOffer()}>×</button>
        </div>)}
    </div>
  );
}
