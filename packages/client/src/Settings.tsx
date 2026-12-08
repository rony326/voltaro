import { useState, useSyncExternalStore } from 'react';
import { LIBRARY, MAX_PATHS, MAX_ROWS, PROJECT_FORMATS, projectFormat, refFormat, rowCount, PAGE_FORMAT_NAMES, PAGE_FORMATS, PAGE_PATH, pathCount, setSetting, readSymbols, symbolLetter, T, validFormat } from '@voltaro/shared';
import { NumberingFields } from './NumberingFields';
import type { ProjectSession } from './session';
import { ask } from './ask-state';

export function Settings({ session }: { session: ProjectSession }) {
  useSyncExternalStore(session.main.subscribe, session.main.getRevision);
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [, force] = useState(0);
  const set = (key: string, value: unknown) => { session.run(() => setSetting(session.doc, session.ctx, key, value)); force((n) => n + 1); };
  return (
    <>
      <h3>{T.sheetFormat}</h3>
      <p className="muted">{T.sheetFormatHint}</p>
      <label className="plain">{T.sheetFormat}
        <select aria-label={T.sheetFormat} value={projectFormat(session.doc) ?? ''} disabled={snap.readOnly} onChange={(e) => set('sheetFormat', e.target.value || null)}>
          <option value="">{T.sheetFormatPerPage}</option>
          {PROJECT_FORMATS.map((f) => <option key={f} value={f}>{PAGE_FORMAT_NAMES[f]}</option>)}
        </select>
      </label>
      <h3>{T.paths}</h3>
      {PAGE_FORMATS.map((f) => (
        <label className="plain" key={f}>{PAGE_FORMAT_NAMES[f]}
          <select aria-label={`${T.paths} ${PAGE_FORMAT_NAMES[f]}`} value={pathCount(session.doc, undefined, f)} disabled={snap.readOnly} onChange={(e) => { const value = Number(e.target.value); void ask.run(T.confirmPaths, T.askChange, () => set(`paths${f}`, value)); }}>
            {Array.from({ length: MAX_PATHS }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>))}
      <h3>{T.rows}</h3>
      <p className="muted">{T.rowsHint}</p>
      {PAGE_FORMATS.map((f) => (
        <label className="plain" key={f}>{PAGE_FORMAT_NAMES[f]}
          <select aria-label={`${T.rows} ${PAGE_FORMAT_NAMES[f]}`} value={rowCount(session.doc, undefined, f)} disabled={snap.readOnly} onChange={(e) => set(`rows${f}`, Number(e.target.value))}>
            {Array.from({ length: MAX_ROWS + 1 }, (_, i) => <option key={i} value={i}>{i}</option>)}
          </select>
        </label>))}
      <h3>{T.refFormat}</h3>
      <label className="plain">{T.refFormat}
        <select aria-label={T.refFormat} value={refFormat(session.doc)} disabled={snap.readOnly} onChange={(e) => set('refFormat', e.target.value)}>
          {(['.', '/'] as const).map((f) => <option key={f} value={f}>{T.refFormatNames[f]}</option>)}
        </select>
      </label>
      <h3>{T.numbering}</h3>
      <NumberingFields readOnly={snap.readOnly} format={(session.doc.getMap('settings').get('numberFormat') as string | undefined) ?? ''} start={(session.doc.getMap('settings').get('numberStart') as number | undefined) ?? null}
        fallback={PAGE_PATH.format} onFormat={(v) => { if (!v || validFormat(v)) set('numberFormat', v || null); }} onStart={(v) => set('numberStart', v)} />
      <h3>{T.letters}</h3>
      <p className="muted">{T.lettersHint}</p>
      <table className="letters"><tbody>{[...new Map([...LIBRARY, ...readSymbols(session.doc).values()].map((s) => [s.id, s])).values()].filter((s) => s.letter).map((s) => (
        <tr key={s.id}><td>{s.name}</td><td><input aria-label={`${T.letters} ${s.name}`} key={symbolLetter(session.doc, s)} defaultValue={symbolLetter(session.doc, s)} maxLength={3} readOnly={snap.readOnly}
          onBlur={(e) => { const v = e.target.value.trim().toUpperCase(); if (v !== symbolLetter(session.doc, s)) set(`letter:${s.id}`, v && v !== s.letter ? v : null); }} /></td></tr>))}
      </tbody></table>
    </>
  );
}
