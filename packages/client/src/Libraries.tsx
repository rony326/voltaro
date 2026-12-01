import { useCallback, useEffect, useRef, useState } from 'react';
import { can, T } from '@voltaro/shared';
import { api, errorText, type ProjectInfo, type User } from './api';
import type { ProjectSession } from './session';
import { SymbolEditor } from './SymbolEditor';
import { ask } from './ask-state';

export interface LibraryInfo { id: string; projectId: string | null; name: string; source: string; symbols: number }
interface Report { imported: number; failed: number; failures: { path: string; reason: string }[]; warnings: Record<string, number> }

export function Libraries({ project, session, user }: { project: ProjectInfo; session: ProjectSession; user: User }) {
  const [list, setList] = useState<LibraryInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [forAll, setForAll] = useState(false);
  const [report, setReport] = useState<{ name: string; report: Report } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => { try { setList(await api<LibraryInfo[]>('GET', `/libraries?project=${project.id}`)); } catch (e) { setError(errorText(e)); } }, [project.id]);
  useEffect(() => { void load(); }, [load]);
  const run = async (task: () => Promise<unknown>) => { setError(null); try { await task(); } catch (e) { setError(errorText(e)); } await load(); };
  const mayEdit = (l: { projectId: string | null }) => (l.projectId ? can(project.role, 'edit') : user.isSystemAdmin);
  const canCreate = can(project.role, 'edit') || user.isSystemAdmin;
  const scope = forAll || !can(project.role, 'edit') ? null : project.id;
  const upload = async (f: File) => run(async () => {
    let content: unknown;
    try { content = JSON.parse(await f.text()); } catch { throw new Error(T.fileInvalid); }
    await api('POST', `/libraries/import${scope ? `?project=${scope}` : ''}`, content);
  });

  return (
    <>
      {error && <p className="alert" role="alert">{error}</p>}
      <ul className="list">{list.map((l) => (
        <li key={l.id}><span>{l.name} <span className="muted">{l.projectId ? T.projectLibrary : T.globalLibrary} · {T.symbolCount(l.symbols)}</span></span>
          <span className="actions">
            {l.source === 'QElectroTech' && <button onClick={() => void run(async () => { const r = await api<{ report: Report | null }>('GET', `/libraries/${l.id}/report`); if (r.report) setReport({ name: l.name, report: r.report }); })}>{T.report}</button>}
            <a className="button" href={`/api/libraries/${l.id}/export`} download>{T.exportLibrary}</a>
            {mayEdit(l) && <button onClick={() => { void ask.run(T.confirmDeleteLibrary, T.delete, () => run(() => api('DELETE', `/libraries/${l.id}`))); }}>{T.delete}</button>}
          </span></li>))}
      </ul>
      {report && <section className="preview-box" aria-label={T.report}><h3>{T.report}: {report.name}</h3>
        <p>{T.reportSummary(report.report.imported, report.report.failed)}</p>
        <ul>{Object.entries(report.report.warnings).map(([w, n]) => <li key={w}>{n} × {w}</li>)}</ul>
        <table className="grid"><tbody>{report.report.failures.slice(0, 300).map((f) => <tr key={f.path}><td>{f.path}</td><td>{f.reason}</td></tr>)}</tbody></table>
        {report.report.failed > 300 && <p className="muted">{T.andMore(report.report.failed - 300)}</p>}
        <button onClick={() => setReport(null)}>{T.cancel}</button></section>}
      {canCreate && <form className="row" onSubmit={(e) => { e.preventDefault(); void run(() => api('POST', '/libraries', { name, ...(scope ? { project: scope } : {}) })).then(() => setName('')); }}>
        <input aria-label={T.libraryName} placeholder={T.libraryName} required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        {user.isSystemAdmin && <label className="check"><input type="checkbox" checked={forAll} onChange={(e) => setForAll(e.target.checked)} /> {T.libraryForAll}</label>}
        <button className="primary">{T.newLibrary}</button>
        <button type="button" onClick={() => file.current?.click()}>{T.importLibrary}</button>
        <input ref={file} type="file" hidden accept=".json,application/json" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} />
      </form>}
      <SymbolEditor libraries={list.filter(mayEdit)} onSaved={load} session={session} />
    </>
  );
}
