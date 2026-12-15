import { memo, useState, type ReactNode } from 'react';
import { APP, createLocation, createPage, createPlant, DEFAULTS, deleteEntity, KIND_NAMES, moveEntity, siteTree, T, type IndexKind, type LocationNode, type MvValue, type SiteNode } from '@voltaro/shared';
import type { ProjectSession, Snapshot } from './session';

interface Props { session: ProjectSession; snap: Snapshot; selected: string | null; onSelect: (id: string | null) => void;
  /** Öffnet eine Seite im zweiten Fenster neben dem Blatt. */
  onBeside?: ((id: string) => void) | undefined }

/** Nächstes freies Kennzeichen als Vorschlag. */
function suggest(prefix: string, used: MvValue[]): string {
  const taken = new Set(used.map((u) => u.value));
  let n = 1;
  while (taken.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

/** Gliederung des Baums, je Browser gemerkt. */
type View = keyof typeof T.treeViews;
const VIEW_KEY = `${APP.id}:tree-view`;
function readView(): View {
  try { return localStorage.getItem(VIEW_KEY) === 'site' ? 'site' : 'plant'; } catch { return 'plant'; }
}
function writeView(view: View): void {
  try { localStorage.setItem(VIEW_KEY, view); } catch { /* Speicher nicht verfügbar */ }
}

export const Tree = memo(TreeView, (a, b) => a.session === b.session && a.selected === b.selected && a.onSelect === b.onSelect
  && a.snap.tree === b.snap.tree && a.snap.issues === b.snap.issues && a.snap.peers === b.snap.peers && a.onBeside === b.onBeside && a.snap.readOnly === b.snap.readOnly && a.snap.locks === b.snap.locks);

function TreeView({ session, snap, selected, onSelect, onBeside }: Props) {
  const { doc, ctx } = session;
  const { tree, readOnly } = snap;
  const [view, setView] = useState(readView);
  const bySite = view === 'site';
  const create = (fn: () => ReturnType<typeof createPlant>, type?: 'loc' | 'page') => {
    const made = session.insert(fn);
    if (!made) return;
    if (type) session.prepare(type, made.id);
    onSelect(made.id);
  };
  const released = (kind: IndexKind, id: string) => (kind === 'locations' ? snap.locks.has(id) : kind === 'pages' && snap.locks.has(snap.index.pages.get(id)?.locationId ?? ''));
  const flagged = new Map(snap.issues.filter((i) => !i.overridden).map((i) => [i.id, i.code]));

  const node = (kind: IndexKind, item: { id: string }, siblings: { id: string }[], label: ReactNode, children?: ReactNode, add?: ReactNode) => {
    const at = siblings.findIndex((s) => s.id === item.id);
    const before = siblings[at - 1], afterNext = siblings[at + 2];
    const watchers = snap.peers.filter((p) => p.selection === item.id);
    return (
      <li key={item.id}>
        <div className={`node ${kind} ${selected === item.id ? 'selected' : ''}`}>
          <button className="label" aria-current={selected === item.id} onClick={() => onSelect(item.id)}>{label}</button>
          {kind === 'pages' && onBeside && <button className="side-open" title={T.openBeside} aria-label={`${T.openBeside}: ${typeof label === 'string' ? label : ''}`.trim()} onClick={() => onBeside(item.id)}>⧉</button>}
          {flagged.has(item.id) && <span className={`flag ${flagged.get(item.id)}`} title={T.checks}>!</span>}
          {kind === 'locations' && snap.locks.has(item.id) && <span className="tag released" title={T.releasedPage(snap.locks.get(item.id)!.label)}>{T.releasedMark} {snap.locks.get(item.id)!.label}</span>}
          {watchers.map((p) => <span key={p.clientId} className="dot" title={p.name} style={{ background: p.color }} />)}
          {/* Anlegen, Umsortieren und Löschen bleibt der Anlagenansicht vorbehalten. */}
          {!bySite && !readOnly && !released(kind, item.id) && <span className="tools">
            {add}
            <button title={T.up} aria-label={T.up} disabled={!before} onClick={() => before && session.run(() => moveEntity(doc, ctx, kind, item.id, { beforeId: before.id }))}>↑</button>
            <button title={T.down} aria-label={T.down} disabled={at < 0 || at === siblings.length - 1} onClick={() => session.run(() => moveEntity(doc, ctx, kind, item.id, afterNext ? { beforeId: afterNext.id } : {}))}>↓</button>
            <button title={T.delete} aria-label={T.delete} onClick={(e) => { const name = e.currentTarget.closest('.node')?.querySelector('.label')?.textContent?.trim() ?? KIND_NAMES[kind]; session.remove(T.deletedNamed(name), () => deleteEntity(doc, ctx, kind, item.id)); onSelect(null); }}>×</button>
          </span>}
        </div>
        {children && <ul>{children}</ul>}
      </li>
    );
  };
  const text = (main: MvValue, name: MvValue) => <><b className={main.mode}>{main.value || '?'}</b> {name.value}</>;
  const pages = (loc: LocationNode) => loc.pages.map((page) => node('pages', page, loc.pages, text(page.number, page.name)));

  const cabinets = new Map(tree.plants.flatMap((plant) => plant.locations.map((loc) => [loc.id, { plant, loc }] as const)));
  /** Bei mehreren Anlagen steht ihr Kennzeichen dabei: Schrankkennzeichen gelten nur je Anlage. */
  const cabinet = (id: string) => {
    const found = cabinets.get(id);
    if (!found) return null;
    const { plant, loc } = found;
    return node('locations', loc, [], <>{text(loc.tag, loc.name)}{tree.plants.length > 1 && <span className="muted"> · {plant.tag.value || '?'}</span>}</>, pages(loc));
  };
  const group = (site: SiteNode, key: number) => (
    <li key={key}>
      <div className="site-name">{site.name}</div>
      <ul>{site.children.map(group)}{site.locations.map((l) => cabinet(l.id))}</ul>
    </li>
  );
  const sites = bySite ? siteTree(snap.index).children : [];

  return (
    <>
      <h2>{T.tree}{!bySite && !readOnly && <button onClick={() => create(() => createPlant(doc, ctx, { tag: suggest(DEFAULTS.plantTag, tree.plants.map((p) => p.tag)), name: DEFAULTS.plantName }, 'auto'))}>+ {T.addPlant}</button>}</h2>
      <div className="view-switch" role="group" aria-label={T.treeView}>
        {(['plant', 'site'] as const).map((v) => <button key={v} aria-pressed={view === v} onClick={() => { setView(v); writeView(v); }}>{T.treeViews[v]}</button>)}
      </div>
      {bySite ? (sites.length === 0 ? <p className="muted">{T.noCabinets}</p> : <ul className="tree">{sites.map(group)}</ul>) : <>
      {tree.plants.length === 0 && <p className="muted">{T.emptyTree}</p>}
      <ul className="tree">
        {tree.plants.map((plant) => node('plants', plant, tree.plants, text(plant.tag, plant.name),
          plant.locations.map((loc) => node('locations', loc, plant.locations, text(loc.tag, loc.name),
            pages(loc),
            <>
              <button onClick={() => create(() => createPage(doc, ctx, { locationId: loc.id, name: DEFAULTS.pageName }, 'auto'), 'page')}>+ {T.addPage}</button>
              <button onClick={() => create(() => createPage(doc, ctx, { locationId: loc.id, name: T.frontPageName, type: 'front' }, 'auto'), 'page')}>+ {T.addFrontPage}</button>
            </>)),
          <button onClick={() => create(() => createLocation(doc, ctx, { plantId: plant.id, tag: suggest(DEFAULTS.locationTag, plant.locations.map((l) => l.tag)), name: DEFAULTS.locationName }, 'auto'), 'loc')}>+ {T.addLocation}</button>))}
      </ul></>}
      {tree.orphans.length > 0 && <><h3>{T.orphans}</h3><ul className="tree">{tree.orphans.map((o) => <li key={o.id}><div className={`node ${selected === o.id ? 'selected' : ''}`}><button className="label" onClick={() => onSelect(o.id)}>{KIND_NAMES[o.kind]} {(o.kind === 'pages' ? o.number : o.tag).value} {o.name.value}</button></div></li>)}</ul></>}
    </>
  );
}
