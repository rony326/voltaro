import { useEffect, useRef, useSyncExternalStore } from 'react';
import { T } from '@voltaro/shared';
import { current, settle, subscribe, type Request } from './ask-state';

/** Zeigt die aktuelle Rückfrage. Einmal in der Anwendung, ausserhalb aller anderen Fenster. */
export function AskHost() {
  const request = useSyncExternalStore(subscribe, current);
  // Jede Frage ein neues Fenster, damit Felder und Fokus frisch beginnen.
  return request ? <Question key={request.kind === 'confirm' ? request.message : request.title} request={request} /> : null;
}

function Question({ request }: { request: Request }) {
  const ref = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const cancel = () => settle(request.kind === 'confirm' ? false : null);
  const confirmed = () => settle(request.kind === 'confirm' ? true : [...new FormData(form.current!).values()].map(String));
  return (
    // Esc und ein Klick auf den Hintergrund brechen ab; die Frage endet erst mit der Antwort.
    <dialog ref={ref} className="ask" data-testid="ask" aria-label={request.kind === 'form' ? request.title : T.askTitle}
      onCancel={(e) => { e.preventDefault(); cancel(); }} onClick={(e) => { if (e.target === ref.current) cancel(); }}>
      <form ref={form} onSubmit={(e) => { e.preventDefault(); confirmed(); }}>
        {request.kind === 'confirm'
          ? <p className="ask-message">{request.message}</p>
          : <>
            <h2>{request.title}</h2>
            {request.fields.map((f, i) => <label key={f.label} className="plain">{f.label}<input name={`f${i}`} defaultValue={f.value} required={i === 0} autoFocus={i === 0} /></label>)}
          </>}
        <div className="ask-actions">
          {/* Bei Rückfragen sitzt der Fokus auf «Abbrechen»: Ein versehentliches Enter löscht nichts. */}
          <button type="button" onClick={cancel} autoFocus={request.kind === 'confirm'}>{T.cancel}</button>
          <button type="submit" className="primary">{request.action}</button>
        </div>
      </form>
    </dialog>
  );
}
