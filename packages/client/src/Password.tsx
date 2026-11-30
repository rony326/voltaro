import { useState } from 'react';
import { T } from '@voltaro/shared';
import { api, errorText } from './api';

/** Eigenes Passwort ändern; alle anderen Sitzungen des Kontos enden dabei. */
export function Password({ minLength }: { minLength: number }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  async function submit() {
    setMessage(null);
    try {
      await api('POST', '/me/password', { current, next });
      setCurrent(''); setNext('');
      setMessage({ error: false, text: T.passwordChanged });
    } catch (e) { setMessage({ error: true, text: errorText(e) }); }
  }
  return (
    <main className="sheet">
      <h1>{T.changePassword}</h1>
      {message && <p className={message.error ? 'alert' : 'muted'} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label>{T.currentPassword}<input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
        <label>{T.newPassword} <span className="muted">{T.minLength(minLength)}</span><input type="password" autoComplete="new-password" required minLength={minLength} value={next} onChange={(e) => setNext(e.target.value)} /></label>
        <button className="primary">{T.save}</button>
      </form>
    </main>
  );
}
