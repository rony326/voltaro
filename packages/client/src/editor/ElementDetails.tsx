import { useMemo, useState } from 'react';
import {
  assignContactNames, assignToDevice, combine, computeNets, CORE_COLORS, createDevice, planContactRenumber, extractFragment, KIND_NAMES, namingFor, orientElements, pathAt, removeElements, saveMacro, setPlain, suggestTag, symbolLetter, T, takenTags,
  EMPTY_MV, DEVICE_DATA, symbolFunction, type Connection, type EntityKind, type Id,
} from '@voltaro/shared';
import { MvField } from '../MvField';
import type { ProjectSession, Snapshot } from '../session';
import type { Navigation } from './Canvas';
import { CoreSelect, TerminalAssignment } from './Assignments';
import { ColorField, RailDetails } from './Rails';
import { PotentialSelect, References } from './References';

/** So viele Betriebsmittel lassen sich in einer Auswahlliste überblicken; der Rest über die Suche. */
const DEVICE_LIMIT = 100;
import type { PageState } from './usePage';

function PlainInput({ label, value, readOnly, onSave }: { label: string; value: string; readOnly: boolean; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <label className="plain">{label}<input value={draft ?? value} readOnly={readOnly} maxLength={200} onChange={(e) => setDraft(e.target.value)}
    onBlur={() => { if (draft !== null && draft !== value) onSave(draft); setDraft(null); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>;
}

export function ElementDetails({ session, snap, state, nav }: { session: ProjectSession; snap: Snapshot; state: PageState; nav: Navigation }) {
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
  const rail = ids.length === 1 ? model.rails.get(id) : undefined;
  const symbol = placement && symbols.get(placement.symbol);
  const device = placement?.deviceId ? devices.get(placement.deviceId) : undefined;
  const nets = placement || connection ? computeNets(model, symbols) : [];
  const [deviceQuery, setDeviceQuery] = useState('');
  const deviceOption = (deviceId: Id) => T.deviceOption(snap.project.designation(deviceId), snap.project.devices.get(deviceId)?.data?.purpose?.value);
  /** Der Verwendungszweck steht beim Kennzeichen, bei Klemmen unter den übrigen Angaben. */
  const dataFields = DEVICE_DATA.filter((f) => f !== 'purpose' || placement?.terminalId);
  const dataField = (field: (typeof DEVICE_DATA)[number]) => device && <MvField key={`${device.id}${field}`} session={session} handle={state.deviceHandle(device.id)} peers={state.deviceHandle(device.id).peers} issues={state.issues} readOnly={readOnly} kind="devices" id={device.id} field={field}
    value={device.data?.[field] ?? EMPTY_MV} />;
  // Höchstens so viele Einträge, wie sich in einer Auswahlliste überblicken lassen; der Rest über die Suche.
  const currentDevice = ids.length === 1 ? model.placements.get(id)?.deviceId : undefined;
  const { project } = snap;
  const { list: allDevices, total: deviceTotal } = useMemo(() => {
    if (!currentDevice) return { list: [], total: 0 };
    const needle = deviceQuery.toLowerCase();
    const option = (deviceId: Id) => T.deviceOption(project.designation(deviceId), project.devices.get(deviceId)?.data?.purpose?.value);
    // Erst ganz filtern und sortieren, dann kürzen; das aktuelle Betriebsmittel bleibt immer drin.
    const matching = [...project.devices.values()].filter((d) => d.id !== currentDevice && !d.deleted && project.byDevice.has(d.id)
      && (!needle || [project.designation(d.id), d.data?.purpose?.value, option(d.id)].some((t) => t?.toLowerCase().includes(needle))));
    const label = new Map(matching.map((d) => [d.id, project.designation(d.id)]));
    matching.sort((a, b) => label.get(a.id)!.localeCompare(label.get(b.id)!, 'de-CH', { numeric: true }));
    const current = project.devices.get(currentDevice);
    const list = [...(current ? [current] : []), ...matching.slice(0, DEVICE_LIMIT)];
    return { list: list.sort((a, b) => project.designation(a.id).localeCompare(project.designation(b.id), 'de-CH', { numeric: true })), total: matching.length };
    // Betriebsmittel und Struktur bestimmen die Liste; die übrige Auswertung ändert sie nicht.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.devices, project.index, currentDevice, deviceQuery]);
  /** Ein Kontakt erhält dabei im selben Schritt die nächste freie Anschlussnummer des Geräts. */
  const assign = (placementId: Id, deviceId: Id, locationId: Id) => assignToDevice(handle.doc, session.ctx, snap.project, placementId, deviceId, locationId);
  /** Trennt eine Darstellung von ihrem Betriebsmittel und gibt ihr ein eigenes. */
  const detach = () => session.run(() => {
    const naming = namingFor(session.doc, state.page.id)!;
    const letter = symbol ? symbolLetter(session.doc, symbol) : '';
    const tag = suggestTag(naming.scheme, { letter, page: naming.page, path: pathAt(placement!.pos[0], state.page.format, state.paths) }, takenTags([...devices.values()].filter((d) => d.locationId === state.page.locationId)));
    const made = createDevice(state.location.doc, session.ctx, tag);
    return combine('Betriebsmittel trennen', made.applied, assign(id, made.id, state.page.locationId));
  });
  const contactPlan = device && !readOnly ? planContactRenumber(snap.project, device.id).filter((r) => !snap.locks.has(snap.index.pages.get(r.pageId)?.locationId ?? '')) : [];
  const renumberContacts = () => session.run(() => combine(T.renumberContacts, ...contactPlan.map((r) => assignContactNames(session.open('page', r.pageId).doc, session.ctx, r.placementId, r.to))));
  const netText = (pins: { placement: Id; pin: string }[]) => pins.map((p) => `${tagOf(p.placement)}:${p.pin}`).join(', ');

  /** Häufiges steht oben, gleich beim Namen. */
  const actions = !readOnly && <div className="actions">
        {[...selection].some((s) => model.placements.has(s)) && <>
          <button onClick={() => session.run(() => orientElements(handle.doc, session.ctx, ids, 'rotate'))}>{T.rotate}</button>
          <button onClick={() => session.run(() => orientElements(handle.doc, session.ctx, ids, 'mirror'))}>{T.mirror}</button>
        </>}
        <button onClick={() => session.run(() => removeElements(handle.doc, session.ctx, ids))}>{T.delete}</button>
      </div>;

  return (
    <div className="details">
      <h3>{ids.length > 1 ? T.selected(ids.length) : placement ? (symbol?.name ?? KIND_NAMES.placements) : connection ? KIND_NAMES.connections : text ? KIND_NAMES.texts : rail ? KIND_NAMES.rails : KIND_NAMES.junctions}</h3>
      {others.map((p) => <p key={p.clientId} className="hint" style={{ borderColor: p.color }}>{T.editingElement(p.name)}</p>)}
      {!placement && actions}
      {placement && <>
        {device && <MvField key={device.id} session={session} handle={state.deviceHandle(device.id)} peers={state.deviceHandle(device.id).peers} issues={state.issues} readOnly={readOnly} kind="devices" id={device.id} field="tag" value={device.tag} label={T.deviceTag} />}
        {!placement.terminalId && dataField('purpose')}
        {symbol && symbolFunction(symbol) === 'terminal' && <TerminalAssignment session={session} snap={snap} state={state} id={id} />}
        {device && !placement.terminalId && <p className="designation" data-testid="designation">{snap.project.designation(device.id)}</p>}
        {actions}
        {device && !placement.terminalId && <>
          {!readOnly && <input type="search" aria-label={T.searchDevice} placeholder={T.searchDevice} value={deviceQuery} onChange={(e) => setDeviceQuery(e.target.value)} />}
          <label className="plain">{T.device}<select aria-label={T.device} value={device.id} disabled={readOnly}
            onChange={(e) => { const d = devices.get(e.target.value)!; session.run(() => assign(id, d.id, d.locationId)); }}>
            {allDevices.map((d) => <option key={d.id} value={d.id}>{deviceOption(d.id)}</option>)}
          </select></label>
          {deviceTotal > DEVICE_LIMIT && <p className="muted" data-testid="device-more">{T.moreResults(DEVICE_LIMIT, deviceTotal)}</p>}
          {!readOnly && (snap.project.byDevice.get(device.id)?.length ?? 0) > 1 && <button onClick={detach}>{T.detach}</button>}
          {contactPlan.length > 0 && <details className="contact-renumber"><summary>{T.renumberContacts}</summary>
            <p className="muted">{T.renumberContactsHint}</p>
            <table className="grid preview" aria-label={T.preview}><thead><tr><th>{KIND_NAMES.pages}</th><th>{T.before}</th><th>{T.after}</th></tr></thead>
              <tbody>{contactPlan.map((r) => <tr key={r.placementId}><td>{snap.index.pages.get(r.pageId)?.number.value}</td><td>{r.from.join('/')}</td><td>{Object.values(r.to).join('/')}</td></tr>)}</tbody></table>
            <button className="primary" onClick={renumberContacts}>{T.applyCount(contactPlan.length)}</button>
          </details>}
        </>}
        {symbol && symbolFunction(symbol) === 'link' && <PotentialSelect session={session} snap={snap} state={state} kind="placements" id={id} value={placement.potentialId ?? null} />}
        {device && <details className="device-data" open={dataFields.some((f) => device.data?.[f])}><summary>{T.deviceData}</summary>
          {dataFields.map(dataField)}
        </details>}
        <References session={session} snap={snap} state={state} nav={nav} id={id} />
        {!!symbol?.pins.length && <details className="pin-names"><summary>{T.pinNames}</summary>
          {symbol.pins.map((p) => <MvField key={p.id} session={session} handle={handle} peers={peers} issues={state.issues} readOnly={readOnly} kind="placements" id={id} field={`pin:${p.id}`}
            value={placement.pinNames?.[p.id] ?? { ...EMPTY_MV, value: p.name }} label={`${T.pin} ${p.name || p.id}`} />)}
        </details>}
        <ul className="pins">{symbol?.pins.map((p) => { const net = nets.find((n) => n.pins.some((x) => x.placement === id && x.pin === p.id)); return <li key={p.id}><b>{p.name}</b> <span className="muted">{net ? netText(net.pins.filter((x) => !(x.placement === id && x.pin === p.id))) || T.openNet : '–'}</span></li>; })}</ul>
        {symbol?.review === 'unverified' && <p className="muted">{T.unverified}<br /><small>{T.symbolSource}: {symbol.source}</small></p>}
      </>}
      {connection && <>
        <MvField key={id} session={session} handle={handle} peers={peers} issues={state.issues} readOnly={readOnly} kind="connections" id={id} field="number" value={connection.number} label={T.coreNumber} />
        <label className="plain">{T.coreColor}<select value={connection.color} disabled={readOnly} onChange={(e) => set('connections', 'color', e.target.value)}>
          <option value="">–</option>{[...new Set([...CORE_COLORS, connection.color].filter(Boolean))].map((c) => <option key={c}>{c}</option>)}
        </select></label>
        <PlainInput key={`q${id}`} label={T.crossSection} value={connection.crossSection} readOnly={readOnly} onSave={(v) => set('connections', 'crossSection', v.trim().slice(0, 20))} />
        <CoreSelect session={session} snap={snap} state={state} id={id} />
        <ColorField label={T.lineColor} value={connection.lineColor ?? null} readOnly={readOnly} onChange={(c) => set('connections', 'lineColor', c)} />
        <PotentialSelect session={session} snap={snap} state={state} kind="connections" id={id} value={connection.potentialId ?? null} />
        <p className="muted">{T.net}: {netText(nets.find((n) => n.connections.includes(id))?.pins ?? []) || '–'}</p>
      </>}
      {rail && <RailDetails session={session} snap={snap} state={state} id={id} />}
      {text && <PlainInput key={id} label={KIND_NAMES.texts} value={text.text} readOnly={readOnly} onSave={(v) => set('texts', 'text', v)} />}
      {!readOnly && ids.some((s) => model.placements.has(s)) && <details className="macro-save"><summary>{T.macro}</summary><form className="row" onSubmit={(e) => { e.preventDefault(); saveMacro(session.doc, name.trim(), extractFragment(model, symbols, ids, devices)); setName(''); }}>
        <input aria-label={T.macroName} placeholder={T.macroName} required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        <button>{T.saveMacro}</button>
      </form></details>}
    </div>
  );
}
