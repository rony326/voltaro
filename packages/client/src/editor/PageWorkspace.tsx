import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { APP, fieldValues, issueText, railSets, readLogo, T, titleTemplate, type CheckIssue, type Page, type TitleInfo } from '@voltaro/shared';
import { Checks } from '../Checks';
import { PageComments } from '../Comments';
import { Details } from '../Details';
import type { ProjectSession, Snapshot } from '../session';
import { Canvas, type FieldSnap, type Navigation } from './Canvas';
import { ElementDetails } from './ElementDetails';
import { Palette } from './Palette';
import { CabinetDevices } from './Panels';
import { RailChooser } from './Rails';
import { SplitDivider } from './SplitDivider';
import { closeRight, showTab, type SideState, type SideTab } from './side-state';
import { FRONT_GRIDS, mmText, readFrontGrid } from './front-state';
import { usePage, type Tool } from './usePage';

/** Schalter «Zeile mittig» und «Spalte mittig», je Browser gemerkt. */
const SNAP_KEY = `${APP.id}:field-snap`;
function readFieldSnap(): FieldSnap {
  try {
    const stored = JSON.parse(localStorage.getItem(SNAP_KEY) ?? 'null') as Partial<FieldSnap> | null;
    return { row: stored?.row === true, column: stored?.column === true };
  } catch { return { row: false, column: false }; }
}
function writeFieldSnap(value: FieldSnap): void {
  try { localStorage.setItem(SNAP_KEY, JSON.stringify(value)); } catch { /* Speicher nicht verfügbar */ }
}

/** Rasterweite auf Front-Seiten, je Browser gemerkt. */
const FRONT_GRID_KEY = `${APP.id}:front-grid`;
export function readStoredFrontGrid(): number {
  try { return readFrontGrid(localStorage.getItem(FRONT_GRID_KEY)); } catch { return readFrontGrid(null); }
}

/** Angaben für das Schriftfeld einer Seite. */
export function usePageTitle(session: ProjectSession, snap: Snapshot, page: Page): TitleInfo {
  const location = snap.index.locations.get(page.locationId);
  const plant = location && snap.index.plants.get(location.plantId);
  const [project, plantTag, locationTag, pageNumber, pageName] = [session.project.name, plant?.tag.value ?? '', location?.tag.value ?? '', page.number.value, page.name.value];
  // Felder, Vorlage und Logo stehen im Strukturdokument.
  const revision = session.main.revision;
  const title = useMemo(() => ({
    project, plant: plantTag, location: locationTag, pageNumber, pageName,
    fields: fieldValues(session.doc, page.locationId), template: titleTemplate(session.doc), logo: readLogo(session.doc),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [session, project, plantTag, locationTag, pageNumber, pageName, page.locationId, revision]);
  return title;
}

export { readFieldSnap };

interface Props {
  session: ProjectSession; snap: Snapshot; page: Page; nav: Navigation; onIssue: (issue: CheckIssue) => void;
  /** Element, das nach einem Sprung ausgewählt werden soll. */
  focus: string | null; onFocused: () => void;
  /** Seitenbereiche rechts: Zustand, schmale Ansicht (immer offen) und Änderung. */
  side: SideState; narrow: boolean; onSide: (change: (s: SideState) => SideState) => void;
  /** Zweites Fenster rechts neben dem Blatt, `ratio` = Anteil des ersten an der Breite. */
  second?: ReactNode; ratio: number; onRatio: (ratio: number) => void;
}

export function PageWorkspace({ session, snap: current, page, nav, onIssue, focus, onFocused, side, narrow, onSide, second, ratio, onRatio }: Props) {
  // Auf freigegebenen Seiten verhält sich der Editor wie ohne Schreibrecht.
  const lock = current.locks.get(page.locationId) ?? [...current.locks.values()].find((l) => l.docs.includes(`page/${page.id}`));
  const snap = useMemo(() => (lock ? { ...current, readOnly: true, canUndo: false, canRedo: false } : current), [current, lock]);
  const state = usePage(session, snap, page);
  const title = usePageTitle(session, snap, page);
  // Auf einer Front gibt es weder Leitungen noch Schienen, dafür Gehäuse und Ausschnitte.
  const tools: [Tool['name'], string, Tool][] = state.front
    ? [['select', T.toolSelect, { name: 'select' }], ['panel', T.toolPanel, { name: 'panel' }], ['cutout', T.toolCutout, { name: 'cutout' }], ['text', T.toolText, { name: 'text' }]]
    : [['select', T.toolSelect, { name: 'select' }], ['wire', T.toolWire, { name: 'wire', poles: null }], ['rail', T.toolRail, { name: 'rail', entries: railSets(snap.index)[0]!.entries }], ['text', T.toolText, { name: 'text' }]];
  const [stored, setFields] = useState(readFieldSnap);
  // Feldmitten gelten nur ohne Massstab; auf einer Front rastet alles aufs Raster.
  const fields = state.front ? { row: false, column: false } : stored;
  const toggle = (key: keyof FieldSnap) => { const next = { ...stored, [key]: !stored[key] }; setFields(next); writeFieldSnap(next); };
  const [grid, setGrid] = useState(readStoredFrontGrid);
  const chooseGrid = (value: number) => {
    setGrid(value);
    try { localStorage.setItem(FRONT_GRID_KEY, String(value)); } catch { /* Speicher nicht verfügbar */ }
  };
  const { tool } = state;
  const issues = [...state.issues.map((i) => ({ ...i, pageId: page.id })), ...snap.project.issues];
  const openIssues = issues.filter((i) => !i.overridden).length;
  const tabs: [SideTab, string][] = [['properties', T.properties], ['comments', T.comments], ['checks', `${T.checks}${openIssues > 0 ? ` (${openIssues})` : ''}`]];
  const { ready, select } = state;
  useEffect(() => {
    if (!focus || !ready) return;
    select([focus]);
    onFocused();
  }, [focus, ready, select, onFocused]);
  return (
    <>
      <div className="dual" data-testid="dual">
      <section className="pane editor" aria-label={T.editor} style={second ? { flex: `0 0 ${ratio * 100}%` } : undefined}>
        <div className="toolbar" role="toolbar">
          {lock && <span className="tag released">{T.releasedPage(lock.label)}</span>}
          {!snap.readOnly && tools.map(([name, label, tool]) => <button key={name} aria-pressed={state.tool.name === name} onClick={() => { if (state.tool.name !== name) state.setTool(tool); }}>{label}</button>)}
          {!snap.readOnly && !state.front && ([['row', T.snapRow], ['column', T.snapColumn]] as const).map(([key, label]) => <button key={key} aria-pressed={fields[key]} onClick={() => toggle(key)}>{label}</button>)}
          {state.front && <label className="grid-choice">{T.frontGrid}<select aria-label={T.frontGrid} value={grid} onChange={(e) => { chooseGrid(Number(e.target.value)); e.target.blur(); }}>
            {FRONT_GRIDS.map((g) => <option key={g} value={g}>{mmText(g)} mm</option>)}
          </select></label>}
          <span className="spacer" />
          <a className="button" href={`/api/projects/${session.project.id}/pdf?page=${page.id}`} download>{T.pdfPage}</a>
        </div>
        <div className="drawing">
          {tool.name === 'rail' && <RailChooser session={session} snap={snap} state={state} tool={tool} />}
          {!snap.readOnly && tool.name !== 'rail' && <Palette key={state.front ? 'front' : 'plan'} session={session} tool={state.tool} symbols={state.symbols} onPick={(fragment, label, symbolId) => state.setTool({ name: 'place', fragment, label, symbolId })}
            {...(state.front ? { front: <CabinetDevices snap={snap} state={state} onPick={state.setTool} /> } : {})} />}
          <div className="canvas-area">
            {state.ready ? <Canvas key={page.id} session={session} snap={snap} state={state} title={title} nav={nav} fields={fields} grid={grid} onProperties={() => onSide((s) => showTab(s, 'properties'))} />
              : <p className="center">{snap.status === 'connected' ? T.loading : T.pageNotLocal}</p>}
            {/* Über der Zeichnung, damit ein langer Hinweis die Werkzeugleiste nicht umbricht und das Blatt nicht springt. */}
            <div className="tool-hint" data-testid="tool-hint">
              {tool.name === 'place' && <span className="tag">{tool.label} · {T.placeHint}</span>}
              {tool.name === 'wire' && <span className="tag" data-testid="wire-hint"><b>{T.poles(tool.poles, state.autoPoles)}</b> · {T.wireHint}</span>}
              {tool.name === 'rail' && <span className="tag">{T.railPlaceHint}</span>}
              {tool.name === 'panel' && <span className="tag">{T.panelHint}</span>}
              {tool.name === 'cutout' && <span className="tag">{T.cutoutHint}</span>}
              {tool.name === 'front' && <span className="tag">{T.frontPlaceHint(tool.label)}</span>}
              {nav.picking && <span className="tag">{T.pickHint} <button onClick={nav.cancelPick}>{T.cancel}</button></span>}
            </div>
          </div>
        </div>
      </section>
      {second && <><SplitDivider ratio={ratio} onRatio={onRatio} />{second}</>}
      </div>
      {side.right || narrow ? (
        <div className="pane side" onKeyDown={(e) => { if (e.key === 'Escape' && !narrow && !(e.target as HTMLElement).closest('input, textarea, select')) { onSide(closeRight); } }}>
          {!narrow && (
            <div className="side-tabs" role="tablist" aria-label={T.sideAreas}>
              {tabs.map(([id, label]) => <button key={id} role="tab" id={`side-tab-${id}`} aria-selected={side.tab === id} aria-controls="side-panel" onClick={() => onSide((s) => showTab(s, id))}>{label}</button>)}
              <span className="spacer" />
              <button className="fold" onClick={() => onSide(closeRight)}>{T.sideCollapse} ›</button>
            </div>
          )}
          <div id="side-panel" role={narrow ? undefined : 'tabpanel'} aria-labelledby={narrow ? undefined : `side-tab-${side.tab}`}>
            {(narrow || side.tab === 'properties') && <section aria-label={T.properties}><h2>{T.properties}</h2>
              {state.selection.size > 0 ? <ElementDetails key={[...state.selection].join()} session={session} snap={snap} state={state} nav={nav} /> : <Details key={page.id} session={session} snap={snap} selected={page.id} />}
            </section>}
            {(narrow || side.tab === 'comments') && <PageComments session={session} snap={snap} pageId={page.id} element={state.selection.size === 1 ? [...state.selection][0] : undefined} />}
            {(narrow || side.tab === 'checks') && <Checks issues={issues} onSelect={onIssue} text={issueText} />}
          </div>
        </div>
      ) : (
        <nav className="pane strip" aria-label={T.sideAreas}>
          {tabs.map(([id, label]) => <button key={id} aria-expanded={false} onClick={() => onSide((s) => showTab(s, id))}>{label}</button>)}
        </nav>
      )}
    </>
  );
}
