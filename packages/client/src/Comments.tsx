import { useState } from 'react';
import { can, T, type Id } from '@voltaro/shared';
import type { ProjectSession, Snapshot } from './session';
import type { Comment } from './comments';

function Entry({ session, comment, where, onShow }: { session: ProjectSession; comment: Comment; where?: string; onShow?: () => void }) {
  return (
    <li className={comment.doneAt ? 'comment done' : 'comment'}>
      <div className="muted">{comment.author} · {new Date(comment.createdAt).toLocaleString('de-CH')}{comment.pending && ` · ${T.commentPending}`}{comment.doneAt && ` · ${T.commentDoneBy(comment.doneBy ?? '')}`}</div>
      {where && <button className="link" onClick={onShow}>{where}</button>}
      <p>{comment.body}</p>
      {can(session.role, 'comment') && !comment.pending && <button onClick={() => void session.comments.setDone(comment.id, !comment.doneAt)}>{comment.doneAt ? T.commentReopen : T.commentDone}</button>}
    </li>
  );
}

/** Kommentare einer Seite; neue gelten dem ausgewählten Element oder der Seite. */
export function PageComments({ session, snap, pageId, element }: { session: ProjectSession; snap: Snapshot; pageId: Id; element: Id | undefined }) {
  const [text, setText] = useState('');
  const [all, setAll] = useState(false);
  const here = snap.comments.filter((c) => c.pageId === pageId);
  const shown = here.filter((c) => (all || !c.doneAt) && (!element || c.elementId === element));
  return (
    <section aria-label={T.comments} className="comments">
      <h2>{T.comments}</h2>
      {snap.commentError && <p className="alert" role="alert">{snap.commentError}</p>}
      {here.some((c) => c.doneAt) && <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> {T.commentShowDone}</label>}
      <ul>{shown.map((c) => <Entry key={c.id} session={session} comment={c} />)}</ul>
      {can(session.role, 'comment') && (
        <form onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; session.comments.add(pageId, text.trim(), element); setText(''); }}>
          <textarea aria-label={element ? T.commentOnElement : T.commentOnPage} placeholder={element ? T.commentOnElement : T.commentOnPage} maxLength={2000} rows={2} value={text} onChange={(e) => setText(e.target.value)} />
          <button disabled={!text.trim()}>{T.commentAdd}</button>
        </form>)}
    </section>
  );
}

/** Alle Kommentare des Projekts mit Sprung zur Stelle. */
export function AllComments({ session, snap, onShow }: { session: ProjectSession; snap: Snapshot; onShow: (pageId: Id, element: Id | null) => void }) {
  const [all, setAll] = useState(false);
  const shown = snap.comments.filter((c) => all || !c.doneAt);
  const where = (c: Comment) => {
    const page = snap.index.pages.get(c.pageId);
    return page ? `${snap.index.locations.get(page.locationId)?.tag.value ?? ''}/${page.number.value} ${page.name.value}` : T.commentNoPage;
  };
  return (
    <>
      {snap.commentError && <p className="alert" role="alert">{snap.commentError}</p>}
      <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> {T.commentShowDone}</label>
      {shown.length === 0 && <p className="muted">{T.commentNone}</p>}
      <ul className="comments">{shown.map((c) => <Entry key={c.id} session={session} comment={c} where={where(c)} onShow={() => onShow(c.pageId, c.elementId)} />)}</ul>
    </>
  );
}
