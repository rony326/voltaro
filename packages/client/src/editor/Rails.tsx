import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { Doc } from 'yjs';
import {
  copyRails, createRailSet, deleteRailSet, LINE_STYLES, railSets, readPage, renameRailSet, setPlain, sortedPotentials, splitRailPotential, T, TAP_STYLES, type Id, type Page, type RailEntry,
} from '@voltaro/shared';
import type { ProjectSession, Snapshot } from '../session';
import { ColorSelect } from '../WireColors';
import type { PageState, Tool } from './usePage';

/** Linienart, Abgriffart und Farbe eines Potenzials; gilt für alle Schienen und Leitungen darauf. */
export function PotentialStyle({ session, snap, potentialId }: { session: ProjectSession; snap: Snapshot; potentialId: Id }) {
  const potential = snap.index.potentials.get(potentialId);
  if (!potential || potential.deleted) return null;
  const set = (field: string, value: unknown) => session.run(() => setPlain(session.doc, session.ctx, { kind: 'potentials', id: potentialId, field }, value));
  return (
    <div className="potential-style" title={T.potentialStyleHint}>
      <label className="plain">{T.lineStyle}<select aria-label={T.lineStyle} value={potential.style} disabled={snap.readOnly} onChange={(e) => set('style', e.target.value)}>
        {LINE_STYLES.map((s) => <option key={s} value={s}>{T.lineStyleNames[s]}</option>)}
      </select></label>
      <label className="plain">{T.tapStyle}<select aria-label={T.tapStyle} value={potential.tap} disabled={snap.readOnly} onChange={(e) => set('tap', e.target.value)}>
        {TAP_STYLES.map((s) => <option key={s} value={s}>{T.tapStyleNames[s]}</option>)}
      </select></label>
      <ColorSelect session={session} snap={snap} doc={session.doc} target={{ kind: 'potentials', id: potentialId, freeField: 'color' }} label={T.color} colorId={potential.colorId} free={potential.color} />
      <p className="muted">{T.potentialStyleHint}</p>
    </div>
  );
}

const mm = (v: number) => (v / 100).toLocaleString('de-CH');

/** Eigenschaften einer Schiene: ihr Potenzial und dessen Darstellung. */
export function RailDetails({ session, snap, state, id }: { session: ProjectSession; snap: Snapshot; state: PageState; id: Id }) {
  const rail = state.model.rails.get(id);
  if (!rail) return null;
  const potentials = sortedPotentials(snap.index);
  const known = potentials.some((p) => p.id === rail.potentialId);
  return (
    <>
      <label className="plain">{T.potential}<select aria-label={T.potential} value={rail.potentialId} disabled={snap.readOnly}
        onChange={(e) => session.run(() => setPlain(state.handle.doc, session.ctx, { kind: 'rails', id, field: 'potentialId' }, e.target.value))}>
        {!known && <option value={rail.potentialId}>?</option>}
        {potentials.map((p) => <option key={p.id} value={p.id}>{p.name.value}</option>)}
      </select></label>
      <PotentialStyle session={session} snap={snap} potentialId={rail.potentialId} />
      {!snap.readOnly && <SplitRail key={`${state.page.id}:${id}`} session={session} snap={snap} state={state} id={id} />}
      <p className="muted">{T.railRange(mm(rail.x1), mm(rail.x2))}</p>
    </>
  );
}

/** Kleinste freie Zahl ab 2 hinter dem bisherigen Namen. */
function suggestName(snap: Snapshot, base: string): string {
  const taken = new Set([...snap.index.potentials.values()].filter((p) => !p.deleted).map((p) => p.name.value));
  let n = 2;
  while (taken.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

/**
 * Hängt die Schiene (und auf Wunsch die der folgenden Seiten) auf ein neues Potenzial um.
 * Die Folgeseiten werden erst auf Wunsch geöffnet; der Befehl läuft, sobald alle geladen sind.
 */
function SplitRail({ session, snap, state, id }: { session: ProjectSession; snap: Snapshot; state: PageState; id: Id }) {
  const rail = state.model.rails.get(id)!;
  const base = snap.index.potentials.get(rail.potentialId)?.name.value ?? '';
  const suggestion = suggestName(snap, base);
  const [draft, setDraft] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const name = draft ?? suggestion;
  const handles = pending ? laterPages(snap, state.page).map((p) => session.open('page', p.id)) : [];
  const key = handles.map((h) => h.doc.guid).join();
  const subscribe = useCallback((notify: () => void) => {
    const offs = handles.map((h) => h.subscribe(notify));
    return () => offs.forEach((off) => off());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const loaded = useSyncExternalStore(subscribe, () => handles.filter((h) => h.ready).length);
  const taken = (text: string) => [...snap.index.potentials.values()].some((p) => !p.deleted && p.name.value === text);
  const apply = (later: Doc[]) => {
    const made = session.insert(() => splitRailPotential({ indexDoc: session.doc, pageDoc: state.handle.doc, ...(later.length ? { later } : {}) }, session.ctx, id, name.trim()));
    if (made) { setMessage(null); setDraft(null); }
  };
  const check = () => {
    if (!taken(name.trim())) return true;
    setMessage(T.splitRailTaken(name.trim()));
    return false;
  };
  useEffect(() => {
    if (!pending || loaded < handles.length) return;
    setPending(false);
    if (check()) apply(handles.map((h) => h.doc));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, loaded]);
  return (
    <div className="split-rail">
      <label className="plain">{T.splitRailName}<input maxLength={100} value={name} onChange={(e) => { setDraft(e.target.value); setMessage(null); setPending(false); }} /></label>
      <div className="row">
        <button type="button" disabled={!name.trim() || pending} onClick={() => { if (check()) apply([]); }}>{T.splitRailThis}</button>
        <button type="button" disabled={!name.trim() || pending} onClick={() => { if (check()) setPending(true); }}>{T.splitRailFollowing}</button>
      </div>
      {pending && <p className="muted">{T.splitRailLoading}</p>}
      {message && <p className="hint">{message}</p>}
    </div>
  );
}

/** Spätere Stromlaufplan-Seiten desselben Schranks in Schrankreihenfolge. */
function laterPages(snap: Snapshot, page: Page): Page[] {
  const location = snap.tree.plants.flatMap((p) => p.locations).find((l) => l.id === page.locationId);
  const pages = location?.pages ?? [];
  return pages.slice(pages.findIndex((p) => p.id === page.id) + 1).filter((p) => p.type === 'schematic');
}

/** Vorherige Stromlaufplan-Seite desselben Schranks. */
function previousPage(snap: Snapshot, page: Page): Page | undefined {
  const location = snap.tree.plants.flatMap((p) => p.locations).find((l) => l.id === page.locationId);
  const pages = location?.pages ?? [];
  const at = pages.findIndex((p) => p.id === page.id);
  return pages.slice(0, Math.max(0, at)).reverse().find((p) => p.type === 'schematic');
}

/** Umbenennen und Löschen des gewählten eigenen Satzes. Gleichzeitig gesetzte Namen werden zur Wahl gestellt. */
export function OwnRailSet({ session, snap, id, onRemove }: { session: ProjectSession; snap: Snapshot; id: Id; onRemove: () => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const name = snap.index.railSets.get(id)!.name;
  const rename = (value: string) => {
    setMissing(!value.trim());
    if (!value.trim()) return;
    session.run(() => renameRailSet(session.doc, session.ctx, id, value));
    setDraft(null);
  };
  return (
    <>
      <form className="row" onSubmit={(e) => { e.preventDefault(); rename(draft ?? name.value); }}>
        <label className="plain">{T.railSetNewName}<input maxLength={100} value={draft ?? name.value} readOnly={snap.readOnly} onChange={(e) => setDraft(e.target.value)} /></label>
        <button disabled={snap.readOnly}>{T.renameRailSet}</button>
        <button type="button" disabled={snap.readOnly} onClick={onRemove}>{T.deleteRailSet}</button>
      </form>
      {name.conflict && <div className="hint conflict" role="group" aria-label={T.conflict}><p>{T.conflict}</p>{name.candidates.map((c) => <button key={c.id} disabled={snap.readOnly} onClick={() => rename(c.v)}>{T.use}: {c.v}</button>)}</div>}
      {missing && <p className="hint">{T.railSetNameMissing}</p>}
    </>
  );
}

/** Auswahl des Schienensatzes mit änderbaren Namen; ersetzt die Symbolpalette, solange das Werkzeug aktiv ist. */
export function RailChooser({ session, snap, state, tool }: { session: ProjectSession; snap: Snapshot; state: PageState; tool: Extract<Tool, { name: 'rail' }> }) {
  const sets = useMemo(() => railSets(snap.index), [snap.index]);
  const [chosen, setChosen] = useState(sets[0]!.id);
  const [name, setName] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const previous = previousPage(snap, state.page);
  const before = previous ? session.open('page', previous.id) : null;
  const revision = useSyncExternalStore(before?.subscribe ?? noSubscribe, before?.getRevision ?? zero);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const available = useMemo(() => (before?.ready ? readPage(before.doc).rails.size : 0), [before, revision]);
  const choose = (id: string) => { const set = sets.find((s) => s.id === id); if (set) { setChosen(id); setMessage(null); state.setTool({ name: 'rail', entries: set.entries }); } };
  const rename = (i: number, value: string) => state.setTool({ name: 'rail', entries: tool.entries.map((e, k): RailEntry => (k === i ? { ...e, name: value } : e)) });
  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) { setMessage(T.railSetNameMissing); return; }
    if (tool.entries.some((e) => !e.name.trim() || e.name.trim().length > 100)) { setMessage(T.railNamesMissing); return; }
    const made = session.insert(() => createRailSet(session.doc, session.ctx, trimmed.slice(0, 100), tool.entries));
    if (made) { setChosen(made.id); setName(''); setMessage(T.railSetSaved(trimmed)); }
  };
  const own = sets.find((s) => s.id === chosen && !s.builtIn);
  const removeSet = (id: string, label: string) => {
    session.remove(T.deletedNamed(label), () => deleteRailSet(session.doc, session.ctx, id));
    setMessage(null);
    choose(sets[0]!.id);
  };
  const copy = () => {
    if (!before) return;
    const made = session.insert(() => copyRails(before.doc, state.handle.doc, session.ctx, state.page.format));
    if (made) { state.select(made.ids); state.setTool({ name: 'select' }); }
  };
  return (
    <aside className="palette rail-sets" aria-label={T.railSets}>
      <h3>{T.railSets}</h3>
      <p className="muted">{T.railHint}</p>
      {state.model.rails.size === 0 && available > 0 && <button className="primary" onClick={copy}>{T.copyPreviousRails}</button>}
      <div className="set-list" role="group" aria-label={T.railSets}>
        {sets.map((s) => <button key={s.id} className={s.id === chosen ? 'symbol active' : 'symbol'} aria-pressed={s.id === chosen} onClick={() => choose(s.id)}><span>{s.name}</span></button>)}
      </div>
      <ol className="rail-names">
        {tool.entries.map((e, i) => <li key={i}><input aria-label={T.railName(i + 1)} value={e.name} maxLength={100} onChange={(ev) => rename(i, ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Escape' || ev.key === 'Enter') ev.currentTarget.blur(); }} /></li>)}
      </ol>
      <form className="row" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <input aria-label={T.railSetName} placeholder={T.railSetPlaceholder} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        <button>{T.saveRailSet}</button>
      </form>
      {own && <OwnRailSet key={own.id} session={session} snap={snap} id={own.id} onRemove={() => removeSet(own.id, own.name)} />}
      {message && <p className="hint">{message}</p>}
    </aside>
  );
}
const noSubscribe = () => () => {};
const zero = () => 0;
