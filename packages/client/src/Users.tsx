import { useCallback, useEffect, useState } from 'react';
import { T } from '@voltaro/shared';
import { api, errorText, type Account } from './api';

export function Users({ minLength, ownId }: { minLength: number; ownId: string }) {
  const [users, setUsers] = useState<Account[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ email: '', displayName: '', password: '' });
  const [reset, setReset] = useState<{ id: string; password: string } | null>(null);
  const load = useCallback(async () => { try { setUsers(await api<Account[]>('GET', '/users')); } catch (e) { setError(errorText(e)); } }, []);
  useEffect(() => { void load(); }, [load]);
  const run = async (task: () => Promise<unknown>) => { setError(null); try { await task(); await load(); return true; } catch (e) { setError(errorText(e)); return false; } };
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <main className="sheet">
      <h1>{T.users}</h1>
      {error && <p className="alert" role="alert">{error}</p>}
      <ul className="list">{users.map((u) => (
        <li key={u.id}><span>{u.displayName} <span className="muted">{u.email}{u.isSystemAdmin && `, ${T.systemAdmin}`}{u.disabledAt && `, ${T.disabled}`}{u.oidcLinked && `, ${T.oidcLinked}`}</span></span>
          {u.id !== ownId && reset?.id === u.id && <form className="row" onSubmit={(e) => { e.preventDefault(); void run(() => api('PATCH', `/users/${u.id}`, { password: reset.password })).then((ok) => ok && setReset(null)); }}>
            <input type="password" autoComplete="new-password" aria-label={T.newPasswordFor(u.email)} placeholder={T.minLength(minLength)} required minLength={minLength} value={reset.password} onChange={(e) => setReset({ id: u.id, password: e.target.value })} />
            <button className="primary">{T.save}</button><button type="button" onClick={() => setReset(null)}>{T.cancel}</button></form>}
          {u.id !== ownId && <span><button onClick={() => setReset({ id: u.id, password: '' })}>{T.setPassword}</button>{u.oidcLinked && <button onClick={() => void run(() => api('PATCH', `/users/${u.id}`, { oidcUnlink: true }))}>{T.oidcUnlink}</button>}
            <button onClick={() => void run(() => api('PATCH', `/users/${u.id}`, { disabled: !u.disabledAt }))}>{u.disabledAt ? T.enable : T.disable}</button></span>}</li>))}
      </ul>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(() => api('POST', '/users', form)).then((ok) => ok && setForm({ email: '', displayName: '', password: '' })); }}>
        <label>{T.email}<input type="email" required value={form.email} onChange={set('email')} /></label>
        <label>{T.displayName}<input required maxLength={100} value={form.displayName} onChange={set('displayName')} /></label>
        <label>{T.password} <span className="muted">{T.minLength(minLength)}</span><input type="password" autoComplete="new-password" required minLength={minLength} value={form.password} onChange={set('password')} /></label>
        <button className="primary">{T.create}</button>
      </form>
    </main>
  );
}
