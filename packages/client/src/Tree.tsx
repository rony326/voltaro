import { memo, type ReactNode } from 'react';
import { createLocation, createPage, createPlant, DEFAULTS, deleteEntity, KIND_NAMES, moveEntity, T, type IndexKind, type MvValue } from '@voltaro/shared';
import type { ProjectSession, Snapshot } from './session';

interface Props { session: ProjectSession; snap: Snapshot; selected: string | null; onSelect: (id: string | null) => void }

/** Nächstes freies Kennzeichen als Vorschlag. */
function suggest(prefix: string, used: MvValue[]): string {
  const taken = new Set(used.map((u) => u.value));
  let n = 1;
  while (taken.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

export const Tree = memo(TreeView, (a, b) => a.session === b.session && a.selected === b.selected && a.onSelect === b.onSelect
  && a.snap.tree === b.snap.tree && a.snap.issues === b.snap.issues && a.snap.peers === b.snap.peers && a.snap.readOnly === b.snap.readOnly && a.snap.locks === b.snap.locks);

function TreeView({ session, snap, selected, onSelect }: Props) {
  const { doc, ctx } = session;
  const { tree, readOnly } = snap;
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
          {flagged.has(item.id) && <span className={`flag ${flagged.get(item.id)}`} title={T.checks}>!</span>}
          {kind === 'locations' && snap.locks.has(item.id) && <span className="tag released" title={T.releasedPage(snap.locks.get(item.id)!.label)}>{T.releasedMark} {snap.locks.get(item.id)!.label}</span>}
          {watchers.map((p) => <span key={p.clientId} className="dot" title={p.name} style={{ background: p.color }} />)}
          {!readOnly && !released(kind, item.id) && <span className="tools">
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

  return (
    <>
      <h2>{T.tree}{!readOnly && <button onClick={() => create(() => createPlant(doc, ctx, { tag: suggest(DEFAULTS.plantTag, tree.plants.map((p) => p.tag)), name: DEFAULTS.plantName }, 'auto'))}>+ {T.addPlant}</button>}</h2>
      {tree.plants.length === 0 && <p className="muted">{T.emptyTree}</p>}
      <ul className="tree">
        {tree.plants.map((plant) => node('plants', plant, tree.plants, text(plant.tag, plant.name),
          plant.locations.map((loc) => node('locations', loc, plant.locations, text(loc.tag, loc.name),
            loc.pages.map((page) => node('pages', page, loc.pages, text(page.number, page.name))),
            <button onClick={() => create(() => createPage(doc, ctx, { locationId: loc.id, name: DEFAULTS.pageName }, 'auto'), 'page')}>+ {T.addPage}</button>)),
          <button onClick={() => create(() => createLocation(doc, ctx, { plantId: plant.id, tag: suggest(DEFAULTS.locationTag, plant.locations.map((l) => l.tag)), name: DEFAULTS.locationName }, 'auto'), 'loc')}>+ {T.addLocation}</button>))}
      </ul>
      {tree.orphans.length > 0 && <><h3>{T.orphans}</h3><ul className="tree">{tree.orphans.map((o) => <li key={o.id}><div className={`node ${selected === o.id ? 'selected' : ''}`}><button className="label" onClick={() => onSelect(o.id)}>{KIND_NAMES[o.kind]} {(o.kind === 'pages' ? o.number : o.tag).value} {o.name.value}</button></div></li>)}</ul></>}
    </>
  );
}
