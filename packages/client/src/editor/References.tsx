import { useState } from 'react';
import { createPotential, linkValue, parseRef, qualifiedRef, refFormat, setPlain, setValue, sortedPotentials, symbolFunction, T, type EntityKind, type Id } from '@voltaro/shared';
import type { ProjectSession, Snapshot } from '../session';
import { PotentialStyle } from './Rails';
import type { Navigation } from './Canvas';
import type { PageState } from './usePage';

export function PotentialSelect({ session, state, snap, kind, id, value }: { session: ProjectSession; snap: Snapshot; state: PageState; kind: EntityKind; id: Id; value: Id | null }) {
  const [name, setName] = useState('');
  const assign = (potentialId: Id | null) => setPlain(state.handle.doc, session.ctx, { kind, id, field: 'potentialId' }, potentialId);
  return (
    <>
      <label className="plain">{T.potential}<select value={value ?? ''} disabled={snap.readOnly} onChange={(e) => session.run(() => assign(e.target.value || null))}>
        <option value="">–</option>{sortedPotentials(snap.index).map((p) => <option key={p.id} value={p.id}>{p.name.value}</option>)}
      </select></label>
      {value && <PotentialStyle session={session} snap={snap} potentialId={value} />}
      {!snap.readOnly && <form className="row" onSubmit={(e) => {
        e.preventDefault();
        // Ein vorhandenes Potenzial gleichen Namens wird verwendet, statt ein zweites anzulegen.
        const existing = sortedPotentials(snap.index).find((p) => p.name.value === name.trim());
        if (existing) session.run(() => assign(existing.id));
        else { const made = session.insert(() => createPotential(session.doc, session.ctx, name.trim())); if (made) session.run(() => assign(made.id)); }
        setName('');
      }}><input aria-label={T.newPotential} placeholder={T.newPotential} required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /><button>{T.add}</button></form>}
    </>
  );
}

export function References({ session, snap, state, nav, id }: { session: ProjectSession; snap: Snapshot; state: PageState; nav: Navigation; id: Id }) {
  const placement = state.model.placements.get(id)!;
  const { project } = snap;
  const isLink = symbolFunction(state.symbols.get(placement.symbol)) === 'link';
  const [query, setQuery] = useState<string | null>(null);
  const [text, setText] = useState('');
  const ref = parseRef(placement.ref?.value ?? '');
  const set = (value: string) => session.run(() => setValue(state.handle.doc, session.ctx, { kind: 'placements', id, field: 'ref' }, value));
  const label = (target: Id) => {
    const l = project.placements.get(target);
    if (!l) return T.missingTarget;
    const location = snap.index.locations.get(l.locationId);
    const potential = l.placement.p ? snap.index.potentials.get(l.placement.p)?.name.value : '';
    return `${qualifiedRef(refFormat(session.doc), location?.tag.value ?? '', project.pageRef(l.pageId, l.path))}${potential ? ` · ${potential}` : ''}`;
  };
  const candidates = query === null ? [] : project.links().filter((l) => l.placement.id !== id && label(l.placement.id).toLowerCase().includes(query.toLowerCase())).slice(0, 50);
  const value = (v: string) => { const r = parseRef(v); return r.type === 'link' ? label(r.placementId) : r.type === 'text' ? r.text : '–'; };

  return (
    <section aria-label={T.reference}>
      <h3>{T.reference}</h3>
      {placement.ref?.conflict && <div className="hint conflict" role="group" aria-label={T.conflict}><p>{T.conflict}</p>{placement.ref.candidates.map((c) => <button key={c.id} disabled={snap.readOnly} onClick={() => set(c.v)}>{T.use}: {value(c.v)}</button>)}</div>}
      <ul className="list">
        {ref.type === 'link' && <li><span>→ {label(ref.placementId)}</span><span>{project.placements.has(ref.placementId) && <button onClick={() => nav.jump(ref.pageId, ref.placementId)}>{T.jump}</button>}</span></li>}
        {ref.type === 'text' && <li><span>→ {ref.text} <span className="tag unchecked">{T.unchecked}</span></span></li>}
        {(project.incoming.get(id) ?? []).map((l) => <li key={l.placement.id}><span>← {label(l.placement.id)}</span><button onClick={() => nav.jump(l.pageId, l.placement.id)}>{T.jump}</button></li>)}
      </ul>
      {!snap.readOnly && <>
        <div className="actions">
          {isLink && <><button onClick={() => setQuery(query === null ? '' : null)}>{T.searchTarget}</button><button onClick={() => nav.startPick(state.page.id, id)}>{T.pickTarget}</button></>}
          {ref.type !== 'none' && <button onClick={() => set('')}>{T.unlink}</button>}
        </div>
        {query !== null && <div className="targets">
          <input type="search" autoFocus aria-label={T.searchTarget} value={query} onChange={(e) => setQuery(e.target.value)} />
          {candidates.map((l) => <button key={l.placement.id} onClick={() => { set(linkValue(l.pageId, l.placement.id)); setQuery(null); }}>{label(l.placement.id)}</button>)}
          {candidates.length === 0 && <p className="muted">{T.noTargets}</p>}
        </div>}
        <form className="row" onSubmit={(e) => { e.preventDefault(); set(text.trim()); setText(''); }}>
          <input aria-label={T.freeReference} placeholder={T.freeReference} required maxLength={200} value={text} onChange={(e) => setText(e.target.value)} /><button>{T.add}</button>
        </form>
      </>}
    </section>
  );
}
