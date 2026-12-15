import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { APP, can, issueText, linkValue, ROLE_NAMES, setValue, T, type CheckIssue } from '@voltaro/shared';
import type { Navigation } from './editor/Canvas';
import type { ProjectInfo, User } from './api';
import { Checks } from './Checks';
import { Details } from './Details';
import { Dialogs, type DialogName } from './Dialogs';
import { SearchDialog } from './SearchDialog';
import { PageWorkspace } from './editor/PageWorkspace';
import { SecondPage } from './editor/SecondPage';
import { readSecond, readSplit, shiftAtPointer, trackShift, writeSecond, writeSplit } from './editor/second-state';
import { Rejected } from './LocalCopy';
import { ProjectSession } from './session';
import { Tree } from './Tree';
import { UndoOffer } from './UndoOffer';
import { ask } from './ask-state';
import { readSide, toggleLeft, workClass, writeSide, type SideState } from './editor/side-state';
import { useNarrow } from './editor/useNarrow';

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
  const [focus, setFocus] = useState<string | null>(null);
  const [colorFocus, setColorFocus] = useState<string | null>(null);
  const [picking, setPicking] = useState<Navigation['picking']>(null);
  const [searching, setSearching] = useState(false);
  const [side, setSideState] = useState(readSide);
  // Zweites Fenster: nur im Browser gemerkt, nicht im Projekt.
  const [secondId, setSecondId] = useState(() => readSecond(project.id));
  const [secondFocus, setSecondFocus] = useState<string | null>(null);
  const [ratio, setRatioState] = useState(readSplit);
  const setRatio = useCallback((r: number) => { setRatioState(r); writeSplit(r); }, []);
  useEffect(() => trackShift(), []);
  const setSide = useCallback((change: (s: SideState) => SideState) => setSideState((s) => { const next = change(s); writeSide(next); return next; }), []);
  const narrow = useNarrow();
  const select = useCallback((id: string | null) => { setSelected(id); session.present('selection', id); }, [session]);
  const focused = useCallback(() => setFocus(null), []);
  const jumpFirst = (pageId: string, element: string) => { select(pageId); setFocus(element); };
  const openSecond = useCallback((pageId: string, element?: string) => {
    setSecondId(pageId); writeSecond(project.id, pageId); setSecondFocus(element ?? null);
  }, [project.id]);
  const closeSecond = () => { setSecondId(null); writeSecond(project.id, null); };
  // Ohne Umschalttaste bleibt ein Sprung im eigenen Fenster; mit ihr geht er ins andere.
  const jump = (pageId: string, element: string) => { if (shiftAtPointer() && !narrow) openSecond(pageId, element); else jumpFirst(pageId, element); };
  const jumpInSecond = (pageId: string, element: string) => { if (shiftAtPointer()) jumpFirst(pageId, element); else openSecond(pageId, element); };
  const nav: Navigation = {
    jump, picking, cancelPick: () => setPicking(null), startPick: (pageId, placementId) => setPicking({ pageId, placementId }),
    pick: (pageId, placementId) => {
      if (!picking) return;
      const source = session.open('page', picking.pageId);
      session.run(() => setValue(source.doc, session.ctx, { kind: 'placements', id: picking.placementId, field: 'ref' }, linkValue(pageId, placementId)));
      jumpFirst(picking.pageId, picking.placementId);
      setPicking(null);
    },
  };
  const secondNav: Navigation = { jump: jumpInSecond, picking: null, cancelPick: () => undefined, startPick: () => undefined, pick: () => undefined };
  /** Führt von einem Hinweis zur betroffenen Stelle. */
  const show = (issue: CheckIssue) => {
    if (issue.kind === 'cables' || issue.kind === 'cores') { setDialog('cables'); return; }
    if (issue.kind === 'wireColors') { setColorFocus(issue.id); setDialog('data'); return; }
    if (issue.kind === 'terminals' && !issue.pageId) { setDialog('terminals'); return; }
    if (issue.kind === 'terminals') {
      const drawn = [...snap.project.byDevice.values()].flat().find((l) => l.placement.t === issue.id);
      if (drawn) jumpFirst(drawn.pageId, drawn.placement.id);
      return;
    }
    if (!issue.pageId) { select(issue.id); return; }
    const element = issue.kind === 'devices' ? snap.project.byDevice.get(issue.id)?.find((l) => l.pageId === issue.pageId)?.placement.id : issue.id;
    if (element) jumpFirst(issue.pageId, element); else select(issue.pageId);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      // Strg+K öffnet die Schnellsuche, auch aus einem Eingabefeld heraus.
      if (e.key.toLowerCase() === 'k' && !e.shiftKey && !e.altKey) { e.preventDefault(); setSearching(true); return; }
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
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
  const page = selected ? snap.index.pages.get(selected) : undefined;
  const secondPage = secondId ? snap.index.pages.get(secondId) : undefined;
  // Eine gelöschte oder fehlende Seite schliesst das Fenster still; solange der Index lädt, bleibt es gemerkt.
  const showSecond = !!page && !page.deleted && !!secondPage && !secondPage.deleted && !narrow;
  const swap = () => { if (!page || !secondId) return; const first = page.id; select(secondId); openSecond(first); };
  const openComments = snap.comments.filter((c) => !c.doneAt).length;

  return (
    <div className="page">
      <header className="bar project">
        <div className="bar-row">
          <button onClick={() => { if (!pending || project.offlineAllowed) onLeave(); else void ask.run(T.confirmLeave, T.askLeave, () => onLeave()); }}>{T.back}</button>
          <strong className="brand">{APP.displayName}</strong><span className="project-name">{project.name}</span>
          <span className={`status ${snap.status}`} role="status" data-testid="status">{status}</span>
          {snap.readOnly && <span className="tag">{T.readOnly}, {ROLE_NAMES[project.role]}</span>}
          <span className="spacer" />
          <button onClick={() => setSearching(true)} title={T.searchShortcut} aria-keyshortcuts="Control+K">{T.search}</button>
          <div role="group" aria-label={T.groupOutput}>
            <button onClick={() => setDialog('export')}>{T.export}</button>
            <a className="button" href={`/api/projects/${project.id}/export`} download>{T.exportFile}</a>
          </div>
          <span className="peers" aria-label={T.online}>{peers.map((p) => <span key={p.id} className="avatar" title={p.name} style={{ background: p.color }}>{p.name.slice(0, 2).toUpperCase()}</span>)}
            <span className="avatar own" title={user.displayName} style={{ background: user.color }}>{user.displayName.slice(0, 2).toUpperCase()}</span></span>
          <button onClick={() => { if (!pending) onLogout(); else void ask.run(T.confirmLogout, T.logout, () => onLogout()); }}>{T.logout}</button>
        </div>
        {/* Zusammengehöriges steht beieinander; die Reihenfolge folgt dem Arbeitsablauf. */}
        <div className="bar-tools">
          <div role="group" aria-label={T.groupEdit}>
            <button disabled={!snap.canUndo} onClick={() => session.step('undo', T.partialUndo)}>{T.undo}</button>
            <button disabled={!snap.canRedo} onClick={() => session.step('redo', T.partialUndo)}>{T.redo}</button>
            <button onClick={() => setDialog('tables')}>{T.tables}</button>
            {!snap.readOnly && <button onClick={() => setDialog('renumber')}>{T.renumber}</button>}
          </div>
          <div role="group" aria-label={T.groupWiring}>
            <button onClick={() => setDialog('terminals')}>{T.terminals}</button>
            <button onClick={() => setDialog('cables')}>{T.cables}</button>
            <button onClick={() => setDialog('legends')}>{T.legends}</button>
            <button onClick={() => setDialog('lists')}>{T.lists}</button>
          </div>
          <div role="group" aria-label={T.groupReview}>
            <button onClick={() => setDialog('review')}>{T.review}</button>
            <button onClick={() => setDialog('comments')}>{T.comments}{openComments > 0 && ` (${openComments})`}</button>
            <button onClick={() => setDialog('history')}>{T.history}</button>
          </div>
          <div role="group" aria-label={T.groupSetup}>
            <button onClick={() => setDialog('data')}>{T.projectData}</button>
            <button onClick={() => setDialog('libraries')}>{T.libraries}</button>
            <button onClick={() => setDialog('settings')}>{T.settings}</button>
            {can(project.role, 'manage') && <button onClick={() => setDialog('members')}>{T.members}</button>}
          </div>
        </div>
      </header>
      {snap.denied && <p className="alert" role="alert">{T.denied}</p>}
      {snap.notice && <p className="alert" role="alert">{snap.notice}</p>}
      <Rejected session={session} snap={snap} />
      {!snap.ready ? <main className="center">{T.loading}</main> : (
        <main className={page && !page.deleted ? workClass(side, narrow) : 'work'}>
          {page && !page.deleted && !narrow && !side.left
            ? <nav className="pane strip" aria-label={T.sideAreas}><button aria-expanded={false} onClick={() => setSide(toggleLeft)}>{T.sidePages}</button></nav>
            : <section className="pane" aria-label={T.tree}>
              {page && !page.deleted && !narrow && <button className="fold" onClick={() => setSide(toggleLeft)}>‹ {T.sideCollapse}</button>}
              <Tree session={session} snap={snap} selected={selected} onSelect={select} onBeside={narrow ? undefined : openSecond} />
            </section>}
          {page && !page.deleted ? <PageWorkspace key={page.id} session={session} snap={snap} page={page} nav={nav} onIssue={show} focus={focus} onFocused={focused} side={side} narrow={narrow} onSide={setSide} ratio={ratio} onRatio={setRatio}
            second={showSecond && secondPage ? <SecondPage session={session} snap={snap} page={secondPage} nav={secondNav} focus={secondFocus} onFocused={() => setSecondFocus(null)} onSwap={swap} onClose={closeSecond} /> : null} /> : <>
            <section className="pane main" aria-label={T.properties}><h2>{T.properties}</h2><Details key={selected} session={session} snap={snap} selected={selected} /></section>
            <div className="pane"><Checks issues={snap.project.issues} onSelect={show} text={issueText} /></div>
          </>}
        </main>
      )}
      {!dialog && <UndoOffer session={session} snap={snap} />}
      {searching && <SearchDialog snap={snap} locationId={page?.locationId} onClose={() => setSearching(false)} onPick={(hit) => {
        if (hit.target.type === 'element') jumpFirst(hit.target.pageId, hit.target.elementId);
        else if (hit.target.type === 'page') select(hit.target.pageId);
        else setDialog('cables');
      }} />}
      {dialog && <Dialogs name={dialog} user={user} selected={selected} session={session} project={project} onClose={() => { setDialog(null); setColorFocus(null); }} onRefresh={onRefresh} colorFocus={colorFocus}
        onShowComment={(pageId, element) => { if (element) jumpFirst(pageId, element); else select(pageId); }} />}
    </div>
  );
}
