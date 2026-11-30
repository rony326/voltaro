import { useMemo } from 'react';
import { issueText, T, type CheckIssue, type Page } from '@voltaro/shared';
import { Checks } from '../Checks';
import { Details } from '../Details';
import type { ProjectSession, Snapshot } from '../session';
import { Canvas } from './Canvas';
import { ElementDetails } from './ElementDetails';
import { Palette } from './Palette';
import { usePage, type Tool } from './usePage';

export function PageWorkspace({ session, snap, page, onSelect }: { session: ProjectSession; snap: Snapshot; page: Page; onSelect: (id: string) => void }) {
  const state = usePage(session, snap, page);
  const location = snap.index.locations.get(page.locationId);
  const plant = location && snap.index.plants.get(location.plantId);
  const titleValues = [session.project.name, plant?.tag.value ?? '', location?.tag.value ?? '', page.number.value, page.name.value] as const;
  const [project, plantTag, locationTag, pageNumber, pageName] = titleValues;
  const title = useMemo(() => ({ project, plant: plantTag, location: locationTag, pageNumber, pageName }), [project, plantTag, locationTag, pageNumber, pageName]);
  const tools: [Tool['name'], string, Tool][] = [['select', T.toolSelect, { name: 'select' }], ['wire', T.toolWire, { name: 'wire' }], ['text', T.toolText, { name: 'text' }]];
  const open = (issue: CheckIssue) => {
    // Hinweise zu Betriebsmitteln führen zu ihrem ersten Symbol auf dieser Seite.
    const element = issue.kind === 'devices' ? [...state.model.placements.values()].find((p) => p.deviceId === issue.id)?.id : issue.id;
    if (element) state.select([element]);
  };
  return (
    <>
      <section className="pane editor" aria-label={T.editor}>
        <div className="toolbar" role="toolbar">
          {!snap.readOnly && tools.map(([name, label, tool]) => <button key={name} aria-pressed={state.tool.name === name} onClick={() => state.setTool(tool)}>{label}</button>)}
          {state.tool.name === 'place' && <span className="tag">{state.tool.label} · {T.placeHint}</span>}
          <span className="spacer" />
          <a className="button" href={`/api/projects/${session.project.id}/pdf?page=${page.id}`} download>{T.pdfPage}</a>
        </div>
        <div className="drawing">
          {!snap.readOnly && <Palette session={session} tool={state.tool} onPick={(fragment, label) => state.setTool({ name: 'place', fragment, label })} />}
          {state.ready ? <Canvas key={page.id} session={session} snap={snap} state={state} title={title} />
            : <p className="center">{snap.status === 'connected' ? T.loading : T.pageNotLocal}</p>}
        </div>
      </section>
      <div className="pane side">
        <section aria-label={T.properties}><h2>{T.properties}</h2>
          {state.selection.size > 0 ? <ElementDetails key={[...state.selection].join()} session={session} snap={snap} state={state} /> : <Details key={page.id} session={session} snap={snap} selected={page.id} />}
        </section>
        <Checks issues={[...snap.issues, ...state.issues]} onSelect={(i) => (i.kind === 'plants' || i.kind === 'locations' || i.kind === 'pages' ? onSelect(i.id) : open(i))} text={issueText} />
      </div>
    </>
  );
}
