import { useRef, useState, useSyncExternalStore } from 'react';
import { csvChanges, FIELD_NAMES, KIND_NAMES, T, tableRows, toCsv, unlockValue, type EntityKind, type Row, type ValueChange } from '@voltaro/shared';
import { errorText } from './api';
import { applyValues } from './apply';
import type { ProjectSession } from './session';

const KINDS: EntityKind[] = ['devices', 'terminals', 'cables', 'cores', 'potentials', 'pages', 'locations', 'plants'];
const PAGE_SIZE = 200;

function Cell({ row, readOnly, onSave }: { row: Row; readOnly: boolean; onSave: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <input aria-label={`${KIND_NAMES[row.kind]} ${FIELD_NAMES[row.field]} ${row.context}`} className={row.conflict ? 'conflict' : ''} value={draft ?? row.value} readOnly={readOnly} maxLength={200}
    onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    onBlur={() => { if (draft !== null && draft !== row.value) onSave(draft.trim()); setDraft(null); }} />;
}

export function Tables({ session }: { session: ProjectSession }) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [kind, setKind] = useState<EntityKind>('devices');
  const [search, setSearch] = useState('');
  const [replace, setReplace] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [protect, setProtect] = useState(true);
  const [preview, setPreview] = useState<{ changes: ValueChange[]; unknown: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const all = tableRows(snap.project);
  const rows = all.filter((r) => r.kind === kind && (!search || r.value.includes(search)));

  const download = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([toCsv(all.filter((r) => r.kind === kind), protect)], { type: 'text/csv' }));
    link.download = `${session.project.name}-${KIND_NAMES[kind]}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const upload = async (f: File) => {
    setError(null);
    try { setPreview(csvChanges(tableRows(session.getSnapshot().project), await f.text())); } catch (e) { setError(errorText(e)); }
  };

  return (
    <>
      <div className="row">
        <select aria-label={T.table} value={kind} onChange={(e) => { setKind(e.target.value as EntityKind); setPreview(null); setLimit(PAGE_SIZE); }}>{KINDS.map((k) => <option key={k} value={k}>{KIND_NAMES[k]}</option>)}</select>
        <input aria-label={T.search} placeholder={T.search} value={search} onChange={(e) => { setSearch(e.target.value); setPreview(null); }} />
        {!snap.readOnly && <><input aria-label={T.replaceWith} placeholder={T.replaceWith} value={replace} onChange={(e) => { setReplace(e.target.value); setPreview(null); }} />
          <button disabled={!search} onClick={() => setPreview({ unknown: 0, changes: rows.map((row) => ({ row, to: row.value.replaceAll(search, replace) })).filter((c) => c.to !== c.row.value) })}>{T.replacePreview}</button></>}
      </div>
      <div className="row">
        <button onClick={download}>{T.csvExport}</button>
        <label className="check"><input type="checkbox" checked={protect} onChange={(e) => setProtect(e.target.checked)} /> {T.csvProtect}</label>
        {!snap.readOnly && <><button onClick={() => file.current?.click()}>{T.csvImport}</button><input ref={file} type="file" hidden accept=".csv,text/csv" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} /></>}
      </div>
      {!protect && <p className="hint">{T.csvRawWarning}</p>}
      {error && <p className="alert" role="alert">{error}</p>}
      {preview && <section className="preview-box" aria-label={T.preview}>
        <h3>{T.preview}</h3>
        {preview.unknown > 0 && <p className="hint">{T.unknownRows(preview.unknown)}</p>}
        {preview.changes.length === 0 ? <p>{T.nothingToChange}</p> : <table className="grid"><tbody>{preview.changes.slice(0, 200).map((c) => <tr key={`${c.row.id}${c.row.field}`}><td>{KIND_NAMES[c.row.kind]}, {FIELD_NAMES[c.row.field]}</td><td>{c.row.value}</td><td>→ {c.to}</td></tr>)}</tbody></table>}
        {preview.changes.length > 200 && <p className="muted">{T.andMore(preview.changes.length - 200)}</p>}
        <button className="primary" disabled={preview.changes.length === 0} onClick={() => { applyValues(session, preview.changes); setPreview(null); }}>{T.applyCount(preview.changes.length)}</button>
        <button onClick={() => setPreview(null)}>{T.cancel}</button>
      </section>}
      <table className="grid"><thead><tr><th>{T.field}</th><th>{T.value}</th><th>{T.context}</th><th /></tr></thead>
        <tbody>{rows.slice(0, limit).map((r) => <tr key={`${r.id}${r.field}`}>
          <td>{FIELD_NAMES[r.field]}</td><td><Cell row={r} readOnly={snap.readOnly} onSave={(v) => applyValues(session, [{ row: r, to: v }])} /></td><td className="muted">{r.context}</td>
          <td>{r.mode === 'manual' && <span className="pin" title={T.pinned}>●{!snap.readOnly && r.field !== 'name' && !r.conflict && <button onClick={() => session.run(() => unlockValue(r.locationId ? session.open('loc', r.locationId).doc : session.doc, session.ctx, { kind: r.kind, id: r.id, field: r.field }))}>{T.unlock}</button>}</span>}</td></tr>)}
        </tbody></table>
      {rows.length > limit && <button onClick={() => setLimit(limit + PAGE_SIZE)}>{T.more}</button>}
    </>
  );
}
