import { useRef, useState } from 'react';
import { APP, ROLE_NAMES, T } from '@voltaro/shared';
import { api, errorText, type ProjectInfo } from './api';

export function Projects({ projects, onChange }: { projects: ProjectInfo[]; onChange: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const run = async (task: () => Promise<{ id: string }>) => {
    setError(null);
    try { const { id } = await task(); setName(''); await onChange(); location.hash = `#/projekt/${id}`; } catch (e) { setError(errorText(e)); }
  };
  return (
    <main className="sheet">
      <h1>{T.projects}</h1>
      {error && <p className="alert" role="alert">{error}</p>}
      {projects.length === 0 && <p className="muted">{T.noProjects}</p>}
      <ul className="list">{projects.map((p) => <li key={p.id}><a href={`#/projekt/${p.id}`}>{p.name}</a><span className="muted">{ROLE_NAMES[p.role]}</span></li>)}</ul>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void run(() => api('POST', '/projects', { name })); }}>
        <input aria-label={T.projectName} placeholder={T.projectName} required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="primary">{T.newProject}</button>
        <button type="button" onClick={() => file.current?.click()}>{T.importFile}</button>
        <input ref={file} type="file" hidden accept={`.${APP.fileExtension},.zip`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run(() => api('POST', '/projects/import', f)); }} />
      </form>
    </main>
  );
}
