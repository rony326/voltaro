import { useId, useState } from 'react';
import { useLiveText } from './useLiveText';
import type * as Y from 'yjs';
import { FIELD_NAMES, setValue, T, unlockValue, type CheckIssue, type EntityKind, type MvValue } from '@voltaro/shared';
import type { DocHandle, Peer, ProjectSession } from './session';

interface Props {
  session: ProjectSession; handle: DocHandle; peers: Peer[]; issues: CheckIssue[]; readOnly: boolean;
  kind: EntityKind; id: string; field: string; value: MvValue; label?: string;
  /** Freiwilliger Freitext mit Vorschlägen: Die Angabe zum Vorschlags- oder Fixierstand entfällt. */
  suggestions?: string[];
  /** Für Tabellenzellen: Beschriftung nur für Vorlesegeräte, ohne Angabe zum Vorschlags- oder Fixierstand. */
  bare?: boolean;
  /** Pflichtwert: Eine leere Eingabe wird verworfen. */
  required?: boolean;
  maxLength?: number;
  /** Schnellfenster: Die Statuszeile (Vorschlag oder fixiert) entfällt, Hinweise und Konflikte bleiben. */
  compact?: boolean;
  /** Wird angezeigt, solange das Feld leer ist (etwa ein abgeleiteter Wert). */
  placeholder?: string | undefined;
}

export function MvField({ session, handle, peers, issues, readOnly, kind, id, field, value, label, suggestions, bare, required, maxLength = 200, compact, placeholder }: Props) {
  const listId = useId();
  const [reason, setReason] = useState('');
  const doc: Y.Doc = handle.doc;
  const target = { kind, id, field };
  const key = `${id}:${field}`;
  const set = (text: string, merge?: string, why?: string) => { if (!required || text.trim()) session.run(() => setValue(doc, session.ctx, target, text.trim(), why), merge); };
  // Übernimmt nach einer Tipp-Pause; Tabellenzellen (`bare`) nur mit Enter oder beim Verlassen.
  const live = useLiveText({ value: value.value, required, delay: bare ? 0 : 400, onCommit: (text, merge) => set(text, merge), onRevert: (merge) => session.revert(merge), onEditing: (on) => { if (!readOnly) handle.present('editing', on ? key : null); } });
  const { changed } = live;
  const other = peers.find((p) => p.editing === key);
  const duplicate = issues.find((i) => i.code === 'duplicate' && i.id === id && i.field === field && !i.overridden);

  return (
    <div className="field">
      <label><span className={bare ? 'sr-only' : undefined}>{label ?? FIELD_NAMES[field] ?? field}</span>
        <input {...live.bind} readOnly={readOnly} maxLength={maxLength} list={suggestions ? listId : undefined} placeholder={placeholder} />
      </label>
      {suggestions ? <datalist id={listId}>{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
        : bare || compact ? null : value.mode === 'manual'
          ? <span className="pin" title={T.pinned}>● {T.pinned}{!readOnly && field !== 'name' && !value.conflict && <button onClick={() => session.run(() => unlockValue(doc, session.ctx, target))}>{T.unlock}</button>}</span>
          : <span className="muted">{T.automatic}</span>}
      {other && <p className="hint" style={{ borderColor: other.color }}>{T.editing(other.name)}</p>}
      {changed && live.draft !== null && <p className="hint">{T.changedMeanwhile(value.value)} <button onClick={() => { set(live.draft!); live.discard(); }}>{T.keepMine}</button> <button onClick={live.discard}>{T.discardMine}</button></p>}
      {value.conflict && <div className="hint conflict" role="group" aria-label={T.conflict}><p>{T.conflict}</p>{value.candidates.map((c) => <button key={c.id} disabled={readOnly} onClick={() => set(c.v)}>{T.use}: {c.v}</button>)}</div>}
      {duplicate && !readOnly && <form className="hint" onSubmit={(e) => { e.preventDefault(); set(value.value, undefined, reason.trim()); setReason(''); }}><input aria-label={T.overrideReason} placeholder={T.overrideReason} required value={reason} onChange={(e) => setReason(e.target.value)} /><button>{T.override}</button></form>}
    </div>
  );
}
