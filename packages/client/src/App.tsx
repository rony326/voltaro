import { useCallback, useEffect, useState } from 'react';
import { APP, T } from '@voltaro/shared';
import { api, ApiError, errorText, NetworkError, setCsrf, type Me, type ProjectInfo, type User } from './api';
import { clearLocalData, readCached, writeCached } from './local';
import { LeftBehind } from './LocalCopy';
import { Password } from './Password';
import { Projects } from './Projects';
import { ProjectView } from './ProjectView';
import { Users } from './Users';

type Auth = { state: 'loading' } | { state: 'out' } | { state: 'in'; user: User; minLength: number };
type View = { name: 'projects' } | { name: 'users' } | { name: 'password' } | { name: 'project'; id: string };

function readView(): View {
  const [, name, id] = location.hash.split('/');
  if (name === 'projekt' && id) return { name: 'project', id };
  if (name === 'passwort') return { name: 'password' };
  return name === 'konten' ? { name: 'users' } : { name: 'projects' };
}

export function App() {
  const [auth, setAuth] = useState<Auth>({ state: 'loading' });
  const [projects, setProjects] = useState<ProjectInfo[] | null>(null);
  const [view, setView] = useState<View>(readView);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const me = await api<Me>('GET', '/me');
      setCsrf(me.csrf);
      const list = await api<ProjectInfo[]>('GET', '/projects');
      writeCached({ user: me.user, projects: list });
      setProjects(list);
      setAuth((a) => (a.state === 'in' && a.user.id === me.user.id ? a : { state: 'in', user: me.user, minLength: me.passwordMinLength }));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { setAuth({ state: 'out' }); return; }
      const cached = e instanceof NetworkError ? readCached() : null;
      if (cached) { setProjects(cached.projects); setAuth((a) => (a.state === 'in' ? a : { state: 'in', user: cached.user, minLength: 12 })); }
      else { setError(errorText(e)); setAuth((a) => (a.state === 'in' ? a : { state: 'out' })); }
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const onHash = () => setView(readView());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const leave = () => { location.hash = '#/projekte'; void refresh(); };

  async function logout() {
    try { await api('POST', '/logout'); } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) { setError(e instanceof NetworkError ? T.logoutOnline : errorText(e)); return; }
    }
    setAuth({ state: 'out' });
    setProjects(null);
    location.hash = '';
    setTimeout(() => void clearLocalData(), 100); // Erst nachdem die geöffneten Dokumente geschlossen sind.
  }

  if (auth.state === 'loading') return <main className="center">{T.loading}</main>;
  if (auth.state === 'out') return <Login initialError={error} onDone={() => { setError(null); void refresh(); }} />;
  const project = view.name === 'project' ? projects?.find((p) => p.id === view.id) : undefined;
  if (view.name === 'project' && project)
    return <ProjectView key={`${project.id}:${auth.user.id}:${project.offlineAllowed}`} project={project} user={auth.user} onLeave={leave} onRefresh={refresh} onLogout={() => void logout()} />;
  return (
    <div className="page">
      <header className="bar">
        <strong className="brand">{APP.displayName}</strong>
        <nav><a href="#/projekte">{T.projects}</a>{auth.user.isSystemAdmin && <a href="#/konten">{T.users}</a>}<a href="#/passwort">{T.changePassword}</a></nav>
        <span className="spacer" /><span>{auth.user.displayName}</span><button onClick={() => void logout()}>{T.logout}</button>
      </header>
      {error && <p className="alert" role="alert">{error}</p>}
      {view.name === 'password' ? <Password minLength={auth.minLength} /> : view.name === 'users' && auth.user.isSystemAdmin ? <Users minLength={auth.minLength} ownId={auth.user.id} /> : view.name === 'project' && projects ? <main className="sheet"><p>{T.denied}</p><LeftBehind key={view.id} userId={auth.user.id} projectId={view.id} /><p><a href="#/projekte">{T.back}</a></p></main> : <Projects projects={projects ?? []} onChange={refresh} />}
    </div>
  );
}

/** Grund eines gescheiterten Rücksprungs vom Anmeldedienst. */
function signInFailure(): string | null {
  const reason = new URLSearchParams(location.search).get('anmeldung');
  const texts: Record<string, string> = T.signInFailure;
  return reason && Object.hasOwn(texts, reason) ? texts[reason]! : null;
}

function Login({ onDone, initialError }: { onDone: () => void; initialError: string | null }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(() => signInFailure() ?? initialError);
  const [busy, setBusy] = useState(false);
  const [oidc, setOidc] = useState<string | null>(null);
  useEffect(() => {
    if (location.search) history.replaceState(null, '', location.pathname + location.hash);
    api<{ oidc: { name: string } | null }>('GET', '/auth/options').then((o) => setOidc(o.oidc?.name ?? null), () => undefined);
  }, []);
  async function submit() {
    setBusy(true);
    try {
      const me = await api<Me>('POST', '/login', { email, password });
      setCsrf(me.csrf);
      onDone();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  return (
    <main className="center">
      <form className="card" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <h1>{APP.displayName}</h1>
        <label>{T.email}<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>{T.password}<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="alert" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{T.login}</button>
        {oidc && <a className="button" href="/api/oidc/start">{T.signInWith(oidc)}</a>}
      </form>
    </main>
  );
}
