import { useState, useSyncExternalStore } from 'react';
import { LIBRARY, MAX_PATHS, PAGE_FORMAT_NAMES, PAGE_FORMATS, pathCount, setSetting, symbolLetter, T } from '@voltaro/shared';
import type { ProjectSession } from './session';

export function Settings({ session }: { session: ProjectSession }) {
  useSyncExternalStore(session.main.subscribe, session.main.getRevision);
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [, force] = useState(0);
  const set = (key: string, value: unknown) => { session.run(() => setSetting(session.doc, session.ctx, key, value)); force((n) => n + 1); };
  return (
    <>
      <h3>{T.paths}</h3>
      {PAGE_FORMATS.map((f) => (
        <label className="plain" key={f}>{PAGE_FORMAT_NAMES[f]}
          <select value={pathCount(session.doc, undefined, f)} disabled={snap.readOnly} onChange={(e) => { if (confirm(T.confirmPaths)) set(`paths${f}`, Number(e.target.value)); }}>
            {Array.from({ length: MAX_PATHS }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>))}
      <h3>{T.letters}</h3>
      <p className="muted">{T.lettersHint}</p>
      <table className="letters"><tbody>{LIBRARY.filter((s) => s.letter).map((s) => (
        <tr key={s.id}><td>{s.name}</td><td><input aria-label={`${T.letters} ${s.name}`} key={symbolLetter(session.doc, s)} defaultValue={symbolLetter(session.doc, s)} maxLength={3} readOnly={snap.readOnly}
          onBlur={(e) => { const v = e.target.value.trim().toUpperCase(); if (v !== symbolLetter(session.doc, s)) set(`letter:${s.id}`, v && v !== s.letter ? v : null); }} /></td></tr>))}
      </tbody></table>
    </>
  );
}
