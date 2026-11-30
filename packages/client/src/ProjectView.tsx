import { useEffect, useState, useSyncExternalStore } from 'react';
import { APP, can, issueText, ROLE_NAMES, T } from '@voltaro/shared';
import type { ProjectInfo, User } from './api';
import { Details } from './Details';
import { Dialogs, type DialogName } from './Dialogs';
import { ProjectSession } from './session';
import { Tree } from './Tree';

interface Props { project: ProjectInfo; user: User; onLeave: () => void; onRefresh: () => Promise<void>; onLogout: () => void }

export function ProjectView(props: Props) {
  const { project, user, onRefresh } = props;
  const [session, setSession] = useState<ProjectSession | null>(null);
  // Genau eine Sitzung je Projekt und Benutzer; Änderungen an Name oder Rolle öffnen sie nicht neu.
  useEffect(() => {
    const s = new ProjectSession(project, user, () => void onRefresh());
    setSession(s);
    return () => { void s.destroy(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, user.id, project.offlineAllowed]);
  useEffect(() => { session?.setRole(project.role); }, [session, project.role]);
  return session ? <Workspace {...props} session={session} /> : <main className="center">{T.loading}</main>;
}

function Workspace({ project, user, session, onLeave, onRefresh, onLogout }: Props & { session: ProjectSession }) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [selected, setSelected] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogName | null>(null);
  const select = (id: string | null) => { setSelected(id); session.present('selection', id); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target instanceof HTMLElement && e.target.closest('input, textarea, select'))) return;
      const key = e.key.toLowerCase();
      const direction = key === 'z' && !e.shiftKey ? 'undo' : key === 'y' || (key === 'z' && e.shiftKey) ? 'redo' : null;
      if (direction) { e.preventDefault(); session.step(direction, T.partialUndo); }
    };
    const onUnload = (e: BeforeUnloadEvent) => { if (session.unsynced > 0) e.preventDefault(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onUnload);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('beforeunload', onUnload); };
  }, [session]);

  const pending = snap.unsynced > 0;
  const status = snap.status === 'connected' ? (pending ? T.pending(snap.unsynced) : T.connected) : snap.status === 'connecting' ? T.connecting : project.offlineAllowed ? T.offline : T.offlineNoStore;
  const peers = [...new Map(snap.peers.map((p) => [p.id, p])).values()];
  const open = snap.issues.filter((i) => !i.overridden);

  return (
    <div className="page">
      <header className="bar">
        <button onClick={() => { if (!pending || project.offlineAllowed || confirm(T.confirmLeave)) onLeave(); }}>{T.back}</button>
        <strong className="brand">{APP.displayName}</strong><span>{project.name}</span>
        <span className={`status ${snap.status}`} role="status" data-testid="status">{status}</span>
        {snap.readOnly && <span className="tag">{T.readOnly}, {ROLE_NAMES[project.role]}</span>}
        <span className="spacer" />
        <button disabled={!snap.canUndo} onClick={() => session.step('undo', T.partialUndo)}>{T.undo}</button>
        <button disabled={!snap.canRedo} onClick={() => session.step('redo', T.partialUndo)}>{T.redo}</button>
        <button onClick={() => setDialog('history')}>{T.history}</button>
        {can(project.role, 'manage') && <button onClick={() => setDialog('members')}>{T.members}</button>}
        <a className="button" href={`/api/projects/${project.id}/export`} download>{T.exportFile}</a>
        <span className="peers" aria-label={T.online}>{peers.map((p) => <span key={p.id} className="avatar" title={p.name} style={{ background: p.color }}>{p.name.slice(0, 2).toUpperCase()}</span>)}
          <span className="avatar own" title={user.displayName} style={{ background: user.color }}>{user.displayName.slice(0, 2).toUpperCase()}</span></span>
        <button onClick={() => { if (!pending || confirm(T.confirmLogout)) onLogout(); }}>{T.logout}</button>
      </header>
      {snap.denied && <p className="alert" role="alert">{T.denied}</p>}
      {snap.rejected && <p className="alert" role="alert">{T.rejected}</p>}
      {snap.notice && <p className="alert" role="alert">{snap.notice}</p>}
      {!snap.ready ? <main className="center">{T.loading}</main> : (
        <main className="work">
          <section className="pane" aria-label={T.tree}><Tree session={session} snap={snap} selected={selected} onSelect={select} /></section>
          <section className="pane main" aria-label={T.properties}><h2>{T.properties}</h2><Details key={selected} session={session} snap={snap} selected={selected} /></section>
          <section className="pane" aria-label={T.checks}><h2>{T.checks} {open.length > 0 && <span className="count">{open.length}</span>}</h2>
            {snap.issues.length === 0 && <p className="muted">{T.noIssues}</p>}
            <ul className="issues">{snap.issues.map((i) => <li key={`${i.code}${i.id}${i.field}`} className={i.overridden ? 'over' : i.code}><button onClick={() => select(i.id)}>{issueText(i)}{i.overridden && ` (${T.overridden})`}</button></li>)}</ul>
          </section>
        </main>
      )}
      {dialog && <Dialogs name={dialog} project={project} onClose={() => setDialog(null)} onRefresh={onRefresh} />}
    </div>
  );
}
