import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  COLOR_PATTERN, copyRails, createRailSet, deleteRailSet, LINE_STYLES, railSets, readPage, renameRailSet, setPlain, sortedPotentials, T, TAP_STYLES, type Id, type Page, type RailEntry,
} from '@voltaro/shared';
import type { ProjectSession, Snapshot } from '../session';
import type { PageState, Tool } from './usePage';

/** Farbe als `#rrggbb` in Kleinbuchstaben oder keine. Geschrieben wird erst, wenn die Auswahl abgeschlossen ist. */
export function ColorField({ label, value, readOnly, onChange }: { label: string; value: string | null; readOnly: boolean; onChange: (color: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(onChange);
  latest.current = onChange;
  // Dasselbe Element bleibt bestehen, damit der Zuhörer auch für jede weitere Wahl gilt; der Wert folgt dem Dokument.
  useEffect(() => {
    const el = input.current!;
    const changed = () => { const v = el.value.toLowerCase(); if (COLOR_PATTERN.test(v)) latest.current(v); };
    el.addEventListener('change', changed);
    return () => el.removeEventListener('change', changed);
  }, []);
  useEffect(() => { input.current!.value = value ?? '#000000'; }, [value]);
  return (
    <div className="color-field">
      <label className="plain">{label}<input ref={input} type="color" aria-label={label} defaultValue={value ?? '#000000'} disabled={readOnly} className={value ? '' : 'unset'} /></label>
      {value ? <button type="button" disabled={readOnly} onClick={() => onChange(null)}>{T.noColor}</button> : <span className="muted">{T.noColor}</span>}
    </div>
  );
}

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
      <ColorField label={T.color} value={potential.color} readOnly={snap.readOnly} onChange={(c) => set('color', c)} />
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
      <p className="muted">{T.railRange(mm(rail.x1), mm(rail.x2))}</p>
    </>
  );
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
