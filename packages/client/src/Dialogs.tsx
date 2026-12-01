import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FIELD_NAMES, KIND_NAMES, ROLE_NAMES, ROLES, T, type EntityKind, type Role } from '@voltaro/shared';
import { api, errorText, type ChangeEntry, type ChangeRow, type Member, type ProjectInfo, type User } from './api';
import type { ProjectSession } from './session';
import { Renumber } from './Renumber';
import { Settings } from './Settings';
import { Cables } from './Cables';
import { ExportDialog } from './ExportDialog';
import { Legends, Lists } from './Lists';
import { Libraries } from './Libraries';
import { ProjectData } from './ProjectData';
import { AllComments } from './Comments';
import { Review } from './Review';
import { UndoOffer } from './UndoOffer';
import { Tables } from './Tables';
import { Terminals } from './Terminals';

export type DialogName = 'review' | 'comments' | 'members' | 'history' | 'settings' | 'tables' | 'renumber' | 'terminals' | 'cables' | 'export' | 'data' | 'legends' | 'lists' | 'libraries';
interface Props {
  user: User; selected: string | null; name: DialogName; project: ProjectInfo; session: ProjectSession; onClose: () => void; onRefresh: () => Promise<void>;
  onShowComment: (pageId: string, element: string | null) => void;
  /** Eintrag der Farbtabelle, zu dem ein Prüfhinweis geführt hat. */
  colorFocus: string | null;
}

export function Dialogs(props: Props) {
  const snap = useSyncExternalStore(props.session.subscribe, props.session.getSnapshot);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={props.onClose} className={['review', 'tables', 'terminals', 'cables', 'data', 'legends', 'lists', 'libraries'].includes(props.name) ? 'wide' : ''}>
      <div className="dialog-head"><h2>{T[props.name]}</h2><button onClick={() => ref.current?.close()}>{T.close}</button></div>
      {props.name === 'review' ? <Review session={props.session} />
        : props.name === 'comments' ? <Comments {...props} />
        : props.name === 'libraries' ? <Libraries project={props.project} session={props.session} user={props.user} />
        : props.name === 'export' ? <ExportDialog session={props.session} selected={props.selected} /> : props.name === 'data' ? <ProjectData session={props.session} colorFocus={props.colorFocus} />
        : props.name === 'legends' ? <Legends session={props.session} selected={props.selected} /> : props.name === 'lists' ? <Lists session={props.session} selected={props.selected} />
        : props.name === 'members' ? <Members {...props} /> : props.name === 'settings' ? <Settings session={props.session} />
        : props.name === 'terminals' ? <Terminals session={props.session} selected={props.selected} /> : props.name === 'cables' ? <Cables session={props.session} />
        : props.name === 'tables' ? <Tables session={props.session} /> : props.name === 'renumber' ? <Renumber session={props.session} selected={props.selected} /> : <History project={props.project} />}
      {/* Im Dialog, weil alles ausserhalb hinter ihm liegt und nicht bedienbar ist. */}
      <UndoOffer session={props.session} snap={snap} />
    </dialog>
  );
}

function Comments({ session, onShowComment, onClose }: Props) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  return <AllComments session={session} snap={snap} onShow={(pageId, element) => { onShowComment(pageId, element); onClose(); }} />;
}

function Members({ project, onRefresh }: Props) {
  const [members, setMembers] = useState<Member[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('editor');
  const base = `/projects/${project.id}`;
  const load = useCallback(async () => { try { setMembers(await api<Member[]>('GET', `${base}/members`)); } catch (e) { setError(errorText(e)); } }, [base]);
  useEffect(() => { void load(); }, [load]);
  const run = async (task: () => Promise<unknown>) => { setError(null); try { await task(); await onRefresh(); } catch (e) { setError(errorText(e)); } await load(); };
  const options = ROLES.map((r) => <option key={r} value={r}>{ROLE_NAMES[r]}</option>);
  return (
    <>
      {error && <p className="alert" role="alert">{error}</p>}
      <ul className="list">{members.map((m) => (
        <li key={m.id}><span>{m.displayName} <span className="muted">{m.email}</span></span>
          <span><select aria-label={`${T.role} ${m.email}`} value={m.role} onChange={(e) => void run(() => api('PUT', `${base}/members`, { email: m.email, role: e.target.value }))}>{options}</select>
            <button onClick={() => void run(() => api('DELETE', `${base}/members/${m.id}`))}>{T.remove}</button></span></li>))}
      </ul>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void run(() => api('PUT', `${base}/members`, { email, role })).then(() => setEmail('')); }}>
        <input type="email" aria-label={T.email} placeholder={T.email} required value={email} onChange={(e) => setEmail(e.target.value)} />
        <select aria-label={T.role} value={role} onChange={(e) => setRole(e.target.value as Role)}>{options}</select><button className="primary">{T.add}</button>
      </form>
      <label className="check"><input type="checkbox" checked={project.offlineAllowed} onChange={(e) => void run(() => api('PATCH', base, { offlineAllowed: e.target.checked }))} /> {T.offlineAllowed}</label>
    </>
  );
}

const show = (value: unknown): string => {
  if (value === null || value === undefined) return '–';
  if (Array.isArray(value)) return value.map(show).join(' / ');
  return typeof value === 'string' ? value : JSON.stringify(value);
};
const line = (e: ChangeEntry) => {
  const kind = KIND_NAMES[e.kind as EntityKind] ?? e.kind;
  if (e.field === 'pos' || e.field === 'via') return `${kind}: ${T.moved}`;
  if (e.field === '*') return `${kind}: ${T.new}`;
  if (e.field === 'deletedAt') return `${kind}: ${e.after == null ? 'wiederhergestellt' : 'gelöscht'}`;
  return `${kind}, ${FIELD_NAMES[e.field] ?? e.field}: ${show(e.before)} → ${show(e.after)}`;
};

function History({ project }: { project: ProjectInfo }) {
  const [rows, setRows] = useState<ChangeRow[]>([]);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async (before?: string) => {
    try {
      const next = await api<ChangeRow[]>('GET', `/projects/${project.id}/changes${before ? `?before=${before}` : ''}`);
      setRows((r) => (before ? [...r, ...next] : next));
      setMore(next.length === 100);
    } catch (e) { setError(errorText(e)); }
  }, [project.id]);
  useEffect(() => { void load(); }, [load]);
  return (
    <>
      {error && <p className="alert" role="alert">{error}</p>}
      <ul className="history">{rows.map((r) => <li key={r.id}><span className="muted">{new Date(r.at).toLocaleString('de-CH')} · {r.userName ?? T.unknownUser}</span>{r.entries.map((e, i) => <div key={i}>{line(e)}</div>)}</li>)}</ul>
      {more && <button onClick={() => void load(rows.at(-1)?.id)}>{T.more}</button>}
    </>
  );
}
