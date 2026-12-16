import { useEffect, useMemo } from 'react';
import { T, type Page } from '@voltaro/shared';
import type { ProjectSession, Snapshot } from '../session';
import { Canvas, type Navigation } from './Canvas';
import { readFieldSnap, readStoredFrontGrid, usePageTitle } from './PageWorkspace';
import { usePage } from './usePage';

interface Props {
  session: ProjectSession; snap: Snapshot; page: Page; nav: Navigation;
  focus: string | null; onFocused: () => void; onSwap: () => void; onClose: () => void;
}

/** Zweite Seite neben dem Blatt: nur Ansicht, mit eigenem Zoom, Ausschnitt und eigener Auswahl. */
export function SecondPage({ session, snap: current, page, nav, focus, onFocused, onSwap, onClose }: Props) {
  // Wie bei einer freigegebenen Seite: nichts lässt sich ändern.
  const snap = useMemo(() => ({ ...current, readOnly: true, canUndo: false, canRedo: false }), [current]);
  const state = usePage(session, snap, page);
  const title = usePageTitle(session, snap, page);
  const fields = useMemo(readFieldSnap, []);
  const grid = useMemo(readStoredFrontGrid, []);
  const { ready, select } = state;
  useEffect(() => {
    if (!focus || !ready) return;
    select([focus]);
    onFocused();
  }, [focus, ready, select, onFocused]);
  return (
    <section className="pane editor second" aria-label={T.secondPage} data-testid="second-page">
      <div className="toolbar" role="toolbar">
        <strong>{page.number.value} {page.name.value}</strong>
        <span className="tag">{T.secondReadOnly}</span>
        <span className="spacer" />
        <button onClick={onSwap}>{T.swapPages}</button>
        <button onClick={onClose}>{T.closeSecond}</button>
      </div>
      <div className="drawing">
        <div className="canvas-area">
          {ready ? <Canvas key={page.id} passive session={session} snap={snap} state={state} title={title} nav={nav} fields={fields} grid={grid} onProperties={() => undefined} />
            : <p className="center">{snap.status === 'connected' ? T.loading : T.pageNotLocal}</p>}
        </div>
      </div>
    </section>
  );
}
