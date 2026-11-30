import { useState } from 'react';
import {
  computeNets, CORE_COLORS, extractFragment, KIND_NAMES, orientElements, removeElements, saveMacro, setPlain, T, type Connection, type EntityKind, type Id,
} from '@voltaro/shared';
import { MvField } from '../MvField';
import type { ProjectSession, Snapshot } from '../session';
import type { PageState } from './usePage';

function PlainInput({ label, value, readOnly, onSave }: { label: string; value: string; readOnly: boolean; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <label className="plain">{label}<input value={draft ?? value} readOnly={readOnly} maxLength={200} onChange={(e) => setDraft(e.target.value)}
    onBlur={() => { if (draft !== null && draft !== value) onSave(draft); setDraft(null); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>;
}

export function ElementDetails({ session, snap, state }: { session: ProjectSession; snap: Snapshot; state: PageState }) {
  const { model, symbols, devices, selection, handle, peers } = state;
  const readOnly = snap.readOnly;
  const [name, setName] = useState('');
  const ids = [...selection];
  const id = ids[0]!;
  const others = peers.filter((p) => p.selected?.some((s) => selection.has(s)));
  const set = (kind: EntityKind, field: string, value: unknown) => session.run(() => setPlain(handle.doc, session.ctx, { kind, id, field }, value));
  const tagOf = (placement: Id) => { const p = model.placements.get(placement); return (p?.deviceId && devices.get(p.deviceId)?.tag.value) || '?'; };
  const placement = ids.length === 1 ? model.placements.get(id) : undefined;
  const connection: Connection | undefined = ids.length === 1 ? model.connections.get(id) : undefined;
  const text = ids.length === 1 ? model.texts.get(id) : undefined;
  const symbol = placement && symbols.get(placement.symbol);
  const device = placement?.deviceId ? devices.get(placement.deviceId) : undefined;
  const nets = placement || connection ? computeNets(model, symbols) : [];
  const netText = (pins: { placement: Id; pin: string }[]) => pins.map((p) => `${tagOf(p.placement)}:${p.pin}`).join(', ');

  return (
    <div className="details">
      <h3>{ids.length > 1 ? T.selected(ids.length) : placement ? (symbol?.name ?? KIND_NAMES.placements) : connection ? KIND_NAMES.connections : text ? KIND_NAMES.texts : KIND_NAMES.junctions}</h3>
      {others.map((p) => <p key={p.clientId} className="hint" style={{ borderColor: p.color }}>{T.editingElement(p.name)}</p>)}
      {placement && <>
        {device && <MvField key={device.id} session={session} handle={state.deviceHandle(device.id)} peers={state.deviceHandle(device.id).peers} issues={state.issues} readOnly={readOnly} kind="devices" id={device.id} field="tag" value={device.tag} label={T.deviceTag} />}
        {device && <label className="plain">{T.device}<select value={device.id} disabled={readOnly} onChange={(e) => set('placements', 'deviceId', e.target.value)}>
          {[...devices.values()].filter((d) => !d.deleted && state.deviceHandle(d.id) === state.deviceHandle(device.id)).map((d) => <option key={d.id} value={d.id}>{d.tag.value}</option>)}
        </select></label>}
        <ul className="pins">{symbol?.pins.map((p) => { const net = nets.find((n) => n.pins.some((x) => x.placement === id && x.pin === p.id)); return <li key={p.id}><b>{p.name}</b> <span className="muted">{net ? netText(net.pins.filter((x) => !(x.placement === id && x.pin === p.id))) || T.openNet : '–'}</span></li>; })}</ul>
        {symbol?.review === 'unverified' && <p className="muted">{T.unverified}</p>}
      </>}
      {connection && <>
        <MvField key={id} session={session} handle={handle} peers={peers} issues={state.issues} readOnly={readOnly} kind="connections" id={id} field="number" value={connection.number} label={T.coreNumber} />
        <label className="plain">{T.coreColor}<select value={connection.color} disabled={readOnly} onChange={(e) => set('connections', 'color', e.target.value)}>
          <option value="">–</option>{[...new Set([...CORE_COLORS, connection.color].filter(Boolean))].map((c) => <option key={c}>{c}</option>)}
        </select></label>
        <PlainInput key={`q${id}`} label={T.crossSection} value={connection.crossSection} readOnly={readOnly} onSave={(v) => set('connections', 'crossSection', v.trim().slice(0, 20))} />
        <p className="muted">{T.net}: {netText(nets.find((n) => n.connections.includes(id))?.pins ?? []) || '–'}</p>
      </>}
      {text && <PlainInput key={id} label={KIND_NAMES.texts} value={text.text} readOnly={readOnly} onSave={(v) => set('texts', 'text', v)} />}
      {!readOnly && <div className="actions">
        {[...selection].some((s) => model.placements.has(s)) && <>
          <button onClick={() => session.run(() => orientElements(handle.doc, session.ctx, ids, 'rotate'))}>{T.rotate}</button>
          <button onClick={() => session.run(() => orientElements(handle.doc, session.ctx, ids, 'mirror'))}>{T.mirror}</button>
        </>}
        <button onClick={() => session.run(() => removeElements(handle.doc, session.ctx, ids))}>{T.delete}</button>
      </div>}
      {!readOnly && ids.some((s) => model.placements.has(s)) && <form className="row" onSubmit={(e) => { e.preventDefault(); saveMacro(session.doc, name.trim(), extractFragment(model, symbols, ids)); setName(''); }}>
        <input aria-label={T.macroName} placeholder={T.macroName} required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        <button>{T.saveMacro}</button>
      </form>}
    </div>
  );
}
