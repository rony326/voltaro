import { useEffect, useState } from 'react';
import { T } from '@voltaro/shared';
import { errorText } from './api';
import { clearLocalProject, localDocs, saveLocalCopy } from './local';
import type { ProjectSession, Snapshot } from './session';
import { ask } from './ask-state';

/** Meldet Änderungen, die der Server nicht annimmt, und bietet Sichern und Verwerfen an. */
export function Rejected({ session, snap }: { session: ProjectSession; snap: Snapshot }) {
  const [error, setError] = useState<string | null>(null);
  const save = () => void session.saveLocalCopy().catch((e: unknown) => setError(errorText(e)));
  const discard = snap.rejected || snap.lockedPending;
  if (!discard && !snap.outdated) return null;
  return (
    <div className="alert" role="alert">
      {snap.outdated && <span>{T.outdated} </span>}
      {snap.rejected && <span>{T.rejected} </span>}
      {snap.lockedPending && <span>{T.lockedPending} </span>}
      {snap.outdated && <button onClick={() => location.reload()}>{T.reload}</button>}
      <button onClick={save}>{T.saveLocal}</button>
      {discard && <button onClick={() => { void ask.run(T.confirmDiscard, T.discardLocal, () => session.discardPending()); }}>{T.discardLocal}</button>}
      <small> {T.localHint}</small>
      {error && <span> {error}</span>}
    </div>
  );
}

/** Wer keinen Zugriff mehr hat, kann das auf dem Gerät Verbliebene sichern und löschen. */
export function LeftBehind({ userId, projectId }: { userId: string; projectId: string }) {
  const [present, setPresent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void localDocs(userId, projectId).then((d) => setPresent(d.length > 0), () => undefined); }, [userId, projectId]);
  if (!present) return null;
  return (
    <>
      <p>{T.localLeft} <span className="muted">{T.localHint}</span></p>
      {error && <p className="alert" role="alert">{error}</p>}
      <button onClick={() => void saveLocalCopy(userId, { id: projectId, name: projectId.slice(0, 8) }).catch((e: unknown) => setError(errorText(e)))}>{T.saveLocal}</button>
      <button onClick={() => { void ask.run(T.confirmDeleteLocal, T.deleteLocal, () => clearLocalProject(userId, projectId).then(() => setPresent(false))); }}>{T.deleteLocal}</button>
    </>
  );
}
