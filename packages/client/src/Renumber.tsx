import { useState, useSyncExternalStore } from 'react';
import { planRenumber, readSymbols, T } from '@voltaro/shared';
import { applyRenumbering } from './apply';
import type { ProjectSession } from './session';

export function Renumber({ session, selected }: { session: ProjectSession; selected: string | null }) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const page = selected ? snap.index.pages.get(selected) : undefined;
  const location = page?.locationId ?? (selected && snap.index.locations.has(selected) ? selected : undefined);
  const [scope, setScope] = useState<'page' | 'location' | 'all'>(page ? 'page' : location ? 'location' : 'all');
  const list = planRenumber(snap.project, session.doc, readSymbols(session.doc),
    scope === 'page' && page ? { pageId: page.id } : scope === 'location' && location ? { locationId: location } : {}).filter((r) => !snap.locks.has(r.locationId));
  return (
    <>
      <p className="muted">{T.renumberHint}</p>
      <label className="plain">{T.scope}<select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
        {page && <option value="page">{T.scopePage}</option>}{location && <option value="location">{T.scopeLocation}</option>}<option value="all">{T.scopeAll}</option>
      </select></label>
      {list.length === 0 ? <p>{T.nothingToChange}</p> : <table className="grid"><thead><tr><th>{T.location}</th><th>{T.before}</th><th>{T.after}</th></tr></thead>
        <tbody>{list.slice(0, 200).map((r) => <tr key={r.deviceId}><td>{snap.index.locations.get(r.locationId)?.tag.value}</td><td>{r.from}</td><td>{r.to}</td></tr>)}</tbody></table>}
      {list.length > 200 && <p className="muted">{T.andMore(list.length - 200)}</p>}
      <button className="primary" disabled={list.length === 0 || snap.readOnly} onClick={() => applyRenumbering(session, list)}>{T.applyCount(list.length)}</button>
    </>
  );
}
