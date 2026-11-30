import { useState } from 'react';
import { FIELD_NAMES, firstParent, KIND_NAMES, moveEntity, PAGE_FORMAT_NAMES, PAGE_TYPE_NAMES, setValue, T, unlockValue, type EntityKind, type MvValue } from '@voltaro/shared';
import type { ProjectSession, Snapshot } from './session';

export function Details({ session, snap, selected }: { session: ProjectSession; snap: Snapshot; selected: string | null }) {
  const item = selected ? (snap.index.plants.get(selected) ?? snap.index.locations.get(selected) ?? snap.index.pages.get(selected)) : undefined;
  if (!item || item.deleted) return <p className="muted">{T.select}</p>;
  const orphan = snap.tree.orphans.find((o) => o.id === item.id);
  const fields: [string, MvValue][] = item.kind === 'pages' ? [['number', item.number], ['name', item.name]] : [['tag', item.tag], ['name', item.name]];
  return (
    <div className="details">
      <h3>{KIND_NAMES[item.kind]}</h3>
      {orphan && !snap.readOnly && <button onClick={() => { const parentId = firstParent(session.doc, orphan.kind); if (parentId) session.run(() => moveEntity(session.doc, session.ctx, orphan.kind, orphan.id, { parentId })); }}>{T.reattach}</button>}
      {fields.map(([field, value]) => <MvField key={field} session={session} snap={snap} kind={item.kind} id={item.id} field={field} value={value} />)}
      {item.kind === 'pages' && <p className="muted">{T.type}: {PAGE_TYPE_NAMES[item.type]} · {T.format}: {PAGE_FORMAT_NAMES[item.format]}</p>}
    </div>
  );
}

interface FieldProps { session: ProjectSession; snap: Snapshot; kind: EntityKind; id: string; field: string; value: MvValue }

function MvField({ session, snap, kind, id, field, value }: FieldProps) {
  // Entwurf samt Ausgangswert: So fällt auf, wenn jemand den Wert während der Eingabe ändert.
  const [draft, setDraft] = useState<{ text: string; base: string } | null>(null);
  const [reason, setReason] = useState('');
  const target = { kind, id, field };
  const key = `${id}:${field}`;
  const set = (text: string, why?: string) => session.run(() => setValue(session.doc, session.ctx, target, text.trim(), why));
  const changed = draft !== null && draft.base !== value.value && draft.text !== value.value;
  const finish = () => {
    session.present('editing', null);
    if (!draft || changed) return;
    if (draft.text !== draft.base) set(draft.text);
    setDraft(null);
  };
  const other = snap.peers.find((p) => p.editing === key);
  const duplicate = snap.issues.find((i) => i.code === 'duplicate' && i.id === id && i.field === field && !i.overridden);
  const label = FIELD_NAMES[field] ?? field;

  return (
    <div className="field">
      <label>{label}
        <input value={draft?.text ?? value.value} readOnly={snap.readOnly} maxLength={200}
          onFocus={() => { if (!snap.readOnly) { session.present('editing', key); setDraft((d) => d ?? { text: value.value, base: value.value }); } }}
          onChange={(e) => setDraft((d) => ({ text: e.target.value, base: d?.base ?? value.value }))}
          onBlur={finish}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setDraft(null); session.present('editing', null); } }} />
      </label>
      {value.mode === 'manual'
        ? <span className="pin" title={T.pinned}>● {T.pinned}{!snap.readOnly && field !== 'name' && !value.conflict && <button onClick={() => session.run(() => unlockValue(session.doc, session.ctx, target))}>{T.unlock}</button>}</span>
        : <span className="muted">{T.automatic}</span>}
      {other && <p className="hint" style={{ borderColor: other.color }}>{T.editing(other.name)}</p>}
      {changed && <p className="hint">{T.changedMeanwhile(value.value)} <button onClick={() => { set(draft.text); setDraft(null); }}>{T.keepMine}</button> <button onClick={() => setDraft(null)}>{T.discardMine}</button></p>}
      {value.conflict && <div className="hint conflict" role="group" aria-label={T.conflict}><p>{T.conflict}</p>{value.candidates.map((c) => <button key={c.id} disabled={snap.readOnly} onClick={() => set(c.v)}>{T.use}: {c.v}</button>)}</div>}
      {duplicate && !snap.readOnly && <form className="hint" onSubmit={(e) => { e.preventDefault(); set(value.value, reason.trim()); setReason(''); }}><input aria-label={T.overrideReason} placeholder={T.overrideReason} required value={reason} onChange={(e) => setReason(e.target.value)} /><button>{T.override}</button></form>}
    </div>
  );
}
