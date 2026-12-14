import { useState } from 'react';
import { blockRow, insertBlockTerminal, moveBlockTerminal, nextTerminalNumber, removeBlockTerminal, renameBlockTerminal, setBlockPurposeSide, setValue, stripTerminals, T, type AppliedCommand, type Id } from '@voltaro/shared';
import { MvField } from '../MvField';
import type { ProjectSession, Snapshot } from '../session';
import type { PageState } from './usePage';

const NOTHING: AppliedCommand = { label: '', changes: [] };

/** Eingabe mit Entwurf; `onSave` liefert einen Fehlertext oder `null`. */
function NameInput({ label, value, readOnly, onSave, placeholder }: { label: string; value: string; readOnly: boolean; onSave: (value: string) => string | null; placeholder?: string | undefined }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const commit = () => { if (draft !== null && draft !== value) setError(onSave(draft.trim())); setDraft(null); };
  return <>
    <input aria-label={label} value={draft ?? value} placeholder={placeholder} readOnly={readOnly} maxLength={200} aria-invalid={error !== null} onChange={(e) => { setDraft(e.target.value); setError(null); }}
      onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setDraft(null); setError(null); } }} />
    {error && <span className="hint" role="alert">{error}</span>}
  </>;
}

/** Eigener Verwendungszweck eines Kästchens; der abgeleitete steht als Platzhalter da. */
function BoxPurpose({ session, snap, terminalId, name }: { session: ProjectSession; snap: Snapshot; terminalId: Id; name: string }) {
  const terminal = snap.project.terminals.get(terminalId);
  if (!terminal) return null;
  const handle = session.open('loc', terminal.locationId);
  const purpose = snap.project.terminalPurpose(terminalId);
  return <div className="box-purpose"><MvField session={session} handle={handle} peers={handle.peers} issues={snap.project.issues} readOnly={snap.readOnly} kind="terminals" id={terminalId} field="purpose"
    value={terminal.purpose.mode === 'manual' ? terminal.purpose : { ...terminal.purpose, value: '' }} label={`${T.terminalOwnPurpose} ${name}`}
    placeholder={purpose.derived ? purpose.text || undefined : undefined} /></div>;
}

/** Klemmen eines gesetzten Blocks: umbenennen, verschieben, einfügen, entfernen; dazu Kennzeichen und Verwendungszweck der Leiste. */
export function BlockEditor({ session, snap, state, boxId }: { session: ProjectSession; snap: Snapshot; state: PageState; boxId: Id }) {
  const readOnly = snap.readOnly;
  const row = blockRow(state.model, boxId);
  if (!row) return <p className="muted">{T.blockNotRow}</p>;
  const doc = state.location.doc;
  const target = { pageDoc: state.handle.doc, locationDoc: doc, locationId: state.page.locationId };
  const stripId = row[0]!.deviceId!;
  const strip = snap.project.devices.get(stripId);
  const name = (terminalId: Id | null | undefined) => (terminalId ? snap.project.terminals.get(terminalId)?.number.value : undefined) ?? '?';
  /** Führt den Befehl aus; `false`, wenn er ablehnt (dann hat er nichts geändert). */
  const attempt = (make: () => AppliedCommand | null): boolean => {
    let done = false;
    session.run(() => { const applied = make(); done = applied !== null; return applied ?? NOTHING; });
    return done;
  };
  /** Das neue Kästchen gehört gleich zur Auswahl, damit der Block ganz gewählt bleibt. */
  const insert = (at: Id, side: 'before' | 'after') => {
    const free = nextTerminalNumber(stripTerminals(doc, stripId));
    const made: { id: Id | null } = { id: null };
    session.run(() => { const result = insertBlockTerminal(target, session.ctx, at, side, free); made.id = result?.id ?? null; return result?.applied ?? NOTHING; });
    if (made.id) state.select([...state.selection, made.id]);
  };
  const setStrip = (field: 'tag' | 'purpose') => (value: string) => { session.run(() => setValue(doc, session.ctx, { kind: 'devices', id: stripId, field }, value)); return null; };
  return (
    <section className="block-edit" aria-label={T.blockEdit}>
      <label className="plain">{T.blockStripTag}<NameInput label={T.blockStripTag} value={strip?.tag.value ?? ''} readOnly={readOnly} onSave={setStrip('tag')} /></label>
      <label className="plain">{T.blockPurpose}<NameInput label={T.blockPurpose} value={strip?.data?.purpose?.value ?? ''} readOnly={readOnly} onSave={setStrip('purpose')}
        placeholder={snap.project.blockPurpose(row.flatMap((q) => (q.terminalId ? [q.terminalId] : []))) || undefined} /></label>
      <label className="plain">{T.blockPurposeSide}<select aria-label={T.blockPurposeSide} value={row[0]!.blockPurposeAt ?? ''} disabled={readOnly}
        onChange={(e) => session.run(() => setBlockPurposeSide(state.handle.doc, session.ctx, row.map((q) => q.id), e.target.value === 'top' ? 'top' : null))}>
        <option value="top">{T.purposeSideNames.top}</option>
        <option value="">{T.purposeSideNames.bottom}</option>
      </select></label>
      {!readOnly && <button onClick={() => insert(row[0]!.id, 'before')}>{T.blockFirst}</button>}
      <ol className="block-rows">
        {row.map((q, i) => (
          <li key={q.id}>
            <NameInput label={`${T.blockTerminal} ${i + 1}`} value={name(q.terminalId)} readOnly={readOnly}
              onSave={(v) => (attempt(() => renameBlockTerminal(doc, session.ctx, q.terminalId!, v)) ? null : T.blockNameBad)} />
            {!readOnly && <span className="row-tools">
              <button title={T.blockLeft} aria-label={`${T.blockLeft} ${name(q.terminalId)}`} disabled={i === 0} onClick={() => attempt(() => moveBlockTerminal(target, session.ctx, q.id, -1))}>←</button>
              <button title={T.blockRight} aria-label={`${T.blockRight} ${name(q.terminalId)}`} disabled={i === row.length - 1} onClick={() => attempt(() => moveBlockTerminal(target, session.ctx, q.id, 1))}>→</button>
              <button title={T.blockAfter} aria-label={`${T.blockAfter} ${name(q.terminalId)}`} onClick={() => insert(q.id, 'after')}>+</button>
              <button title={T.blockRemove} aria-label={`${T.blockRemove} ${name(q.terminalId)}`} disabled={row.length < 2} onClick={() => session.remove(T.removedBlockTerminal(name(q.terminalId)), () => removeBlockTerminal(target, session.ctx, q.id) ?? NOTHING)}>×</button>
            </span>}
            <BoxPurpose session={session} snap={snap} terminalId={q.terminalId!} name={name(q.terminalId)} />
          </li>
        ))}
      </ol>
    </section>
  );
}
