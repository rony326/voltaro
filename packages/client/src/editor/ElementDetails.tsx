import { useMemo, useState } from 'react';
import {
  assignContactNames, assignToDevice, deviceChoices, combine, computeNets, CORE_COLORS, createDevice, planContactRenumber, extractFragment, KIND_NAMES, namingFor, orientElements, resetLabels, resetRoute, saveMacro, setPlain, suggestTag, symbolLetter, T, takenTags,
  EMPTY_MV, blockMembers, isBlockBox, removeWithBlocks, DEVICE_DATA, setValue, symbolFunction, TAP_STYLES, type Connection, type EntityKind, type Id,
  channelOf, channelSource, channelsFor, channelsOf, channelSymbol, clearChannel, isChannelContactKey, keyOfChannel, setChannel, usedChannels,
} from '@voltaro/shared';
import { MvField } from '../MvField';
import type { ProjectSession, Snapshot } from '../session';
import type { Navigation } from './Canvas';
import { BlockEditor } from './BlockEditor';
import { CoreSelect, PurposeSideSelect, TerminalAssignment } from './Assignments';
import { RatingSteps, useRatingChoices } from './RatingSteps';
import { RailDetails } from './Rails';
import { AreaDetails } from './Panels';
import { ColorSelect } from '../WireColors';
import { PotentialSelect, References } from './References';
import type { PageState } from './usePage';
import { pageRouting } from './routing';
import { useLiveText } from '../useLiveText';

/** So viele Betriebsmittel lassen sich in einer Auswahlliste überblicken; der Rest über die Suche. */
const DEVICE_LIMIT = 100;

function PlainInput({ label, value, readOnly, onSave, onRevert, maxLength = 200 }: { label: string; value: string; readOnly: boolean; onSave: (v: string, merge: string) => void; onRevert: (merge: string) => void; maxLength?: number }) {
  const live = useLiveText({ value, onCommit: onSave, onRevert });
  return <label className="plain">{label}<input {...live.bind} readOnly={readOnly} maxLength={maxLength} /></label>;
}

/**
 * Kanal eines Kontakts: Liste aus den Anschlüssen des zugeordneten Geräts, nur die zum Symbol passenden, belegte mit
 * ihrem Ort. Die Wahl setzt die Anschlussnamen des Kontakts (`setChannel`). Gewöhnliche Kontakte zeigen das Feld nur an
 * einem Gerät mit Kanälen; «Kein Kanal» gibt ihnen wieder eine Nummer.
 */
function ChannelSelect({ session, snap, state, id }: { session: ProjectSession; snap: Snapshot; state: PageState; id: Id }) {
  const placement = state.model.placements.get(id)!;
  const deviceId = placement.deviceId;
  const all = deviceId ? channelsOf(channelSource(snap.project, deviceId)?.symbol) : [];
  const channels = channelsFor(all, placement.symbol);
  const contact = isChannelContactKey(placement.symbol);
  if (!contact && !all.length) return null;
  if (!deviceId || !channels.length) return <p className="muted" data-testid="channel-none">{contact ? T.noChannels : T.noFittingChannels}</p>;
  const used = usedChannels(snap.project, deviceId, id);
  const current = channelOf(channels, placement);
  const conflict = Object.values(placement.pinNames ?? {}).some((v) => v.conflict);
  return <>
    <label className="plain">{T.channel}<select aria-label={T.channel} value={current?.id ?? ''} disabled={snap.readOnly}
      onChange={(e) => {
        const c = channels.find((x) => x.id === e.target.value);
        session.run(() => (c ? setChannel(state.handle.doc, session.ctx, id, c) : clearChannel(state.handle.doc, session.ctx, id, snap.project)));
      }}>
      <option value="">{current ? T.noChannel : T.chooseChannel}</option>
      {channels.map((c) => { const at = used.get(keyOfChannel(c)); return <option key={c.id} value={c.id}>{T.channelOption(c.label, T.channelKinds[c.kind], at && snap.project.refText(state.page.id, at))}</option>; })}
    </select></label>
    {conflict && <p className="hint" data-testid="channel-conflict">{T.channelConflict}</p>}
  </>;
}

export function ElementDetails({ session, snap, state, nav }: { session: ProjectSession; snap: Snapshot; state: PageState; nav: Navigation }) {
  const { model, symbols, devices, selection, handle, peers } = state;
  const readOnly = snap.readOnly;
  const [name, setName] = useState('');
  const ids = [...selection];
  const id = ids[0]!;
  const others = peers.filter((p) => p.selected?.some((s) => selection.has(s)));
  const set = (kind: EntityKind, field: string, value: unknown, merge?: string) => session.run(() => setPlain(handle.doc, session.ctx, { kind, id, field }, value), merge);
  const tagOf = (placement: Id) => { const p = model.placements.get(placement); return (p?.deviceId && devices.get(p.deviceId)?.tag.value) || '?'; };
  const placement = ids.length === 1 ? model.placements.get(id) : undefined;
  const connection: Connection | undefined = ids.length === 1 ? model.connections.get(id) : undefined;
  const text = ids.length === 1 ? model.texts.get(id) : undefined;
  const rail = ids.length === 1 ? model.rails.get(id) : undefined;
  const panel = ids.length === 1 ? model.panels.get(id) : undefined, cutout = ids.length === 1 ? model.cutouts.get(id) : undefined;
  const symbol = placement && symbols.get(placement.symbol);
  const device = placement?.deviceId ? devices.get(placement.deviceId) : undefined;
  // Ein ganzer Klemmenblock ist gewählt: Seine Klemmen lassen sich hier bearbeiten.
  const block = ids.length > 0 && model.placements.get(id) && blockMembers(model, id).length === ids.length && ids.every((i) => blockMembers(model, id).includes(i)) && isBlockBox(model.placements.get(id)!.symbol);
  const nets = placement || connection ? computeNets(model, symbols) : [];
  const [deviceQuery, setDeviceQuery] = useState('');
  const deviceOption = (deviceId: Id) => T.deviceOption(snap.project.designation(deviceId), snap.project.devices.get(deviceId)?.data?.purpose?.value);
  /** Der Verwendungszweck steht beim Kennzeichen, bei Klemmen unter den übrigen Angaben. */
  const dataFields = DEVICE_DATA.filter((f) => (f !== 'purpose' || placement?.terminalId) && (f !== 'rating' || !placement?.terminalId));
  // Vorschläge für die Kenndaten nach der Symbolart des Betriebsmittels (seine erste Darstellung), nur wo es Standardwerte gibt.
  const ratingKey = (device && snap.project.byDevice.get(device.id)?.[0]?.placement.s) || placement?.symbol || '';
  const { options: ratingOptions, used: usedRatingValues } = useRatingChoices(snap, ratingKey);
  const dataField = (field: (typeof DEVICE_DATA)[number]) => device && <MvField key={`${device.id}${field}`} session={session} handle={state.deviceHandle(device.id)} peers={state.deviceHandle(device.id).peers} issues={state.issues} readOnly={readOnly} kind="devices" id={device.id} field={field}
    {...(field === 'rating' && ratingOptions ? { suggestions: ratingOptions } : {})} value={device.data?.[field] ?? EMPTY_MV} />;
  const currentDevice = ids.length === 1 ? model.placements.get(id)?.deviceId : undefined;
  const { project } = snap;
  const { list: allDevices, total: deviceTotal } = useMemo(() => (currentDevice ? deviceChoices(project, currentDevice, deviceQuery, DEVICE_LIMIT) : { list: [], total: 0 }),
    // Betriebsmittel und Struktur bestimmen die Liste; die übrige Auswertung ändert sie nicht.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project.devices, project.index, currentDevice, deviceQuery]);
  // Auf einer Front steht jedes Betriebsmittel höchstens einmal: Wer schon hier steht, ist keine Wahl (das eigene bleibt).
  const onPage = state.front ? new Set([...model.placements.values()].flatMap((p) => (p.id !== id && p.deviceId ? [p.deviceId] : []))) : null;
  const choices = onPage ? allDevices.filter((d) => !onPage.has(d.id)) : allDevices;
  /** Ein Kontakt erhält dabei im selben Schritt die nächste freie Anschlussnummer des Geräts. */
  const assign = (placementId: Id, deviceId: Id, locationId: Id) => assignToDevice(handle.doc, session.ctx, snap.project, placementId, deviceId, locationId);
  /** Trennt eine Darstellung von ihrem Betriebsmittel und gibt ihr ein eigenes. */
  const detach = () => session.run(() => {
    const naming = namingFor(session.doc, state.page.id)!;
    const letter = symbol ? symbolLetter(session.doc, symbol) : '';
    const tag = suggestTag(naming.scheme, { letter, page: naming.page, path: naming.pathAt(placement!.pos[0]) }, takenTags([...devices.values()].filter((d) => d.locationId === state.page.locationId)));
    const made = createDevice(state.location.doc, session.ctx, tag);
    return combine('Betriebsmittel trennen', made.applied, assign(id, made.id, state.page.locationId));
  });
  const contactPlan = device && !readOnly ? planContactRenumber(snap.project, device.id).filter((r) => !snap.locks.has(snap.index.pages.get(r.pageId)?.locationId ?? '')) : [];
  const renumberContacts = () => session.run(() => combine(T.renumberContacts, ...contactPlan.map((r) => assignContactNames(session.open('page', r.pageId).doc, session.ctx, r.placementId, r.to))));
  /** Wegsuche erst beim Klick aufbauen. */
  const routing = () => pageRouting(state, snap.project.terminals, snap.project.annotations);
  const netText = (pins: { placement: Id; pin: string }[]) => pins.map((p) => `${tagOf(p.placement)}:${p.pin}`).join(', ');

  /** Häufiges steht oben, gleich beim Namen. */
  const actions = !readOnly && <div className="actions">
        {[...selection].some((s) => model.placements.has(s)) && <>
          <button onClick={() => session.run(() => orientElements(handle.doc, session.ctx, ids, 'rotate', routing()))}>{T.rotate}</button>
          {!block && <button onClick={() => session.run(() => orientElements(handle.doc, session.ctx, ids, 'mirror', routing()))}>{T.mirror}</button>}
        </>}
        {ids.some((s) => model.placements.get(s)?.labels) && <button onClick={() => session.run(() => resetLabels(handle.doc, session.ctx, ids))}>{T.resetLabels}</button>}
        {ids.some((s) => { const c = model.connections.get(s); return !!c && (c.via.length > 0 || c.routed !== 'auto'); }) && <button onClick={() => session.run(() => resetRoute(handle.doc, session.ctx, ids, routing()))}>{T.resetRoute}</button>}
        <button onClick={() => session.run(() => removeWithBlocks({ pageDoc: handle.doc, locationDoc: state.location.doc, locationId: state.page.locationId }, session.ctx, ids, (s) => snap.project.byDevice.get(s)))}>{T.delete}</button>
      </div>;

  return (
    <div className="details">
      <h3>{block ? T.terminalBlockTool : ids.length > 1 ? T.selected(ids.length) : placement ? (symbol?.name ?? KIND_NAMES.placements) : connection ? KIND_NAMES.connections : text ? KIND_NAMES.texts : rail ? KIND_NAMES.rails : panel ? T.panelKindNames[panel.kind] : cutout ? KIND_NAMES.cutouts : KIND_NAMES.junctions}</h3>
      {others.map((p) => <p key={p.clientId} className="hint" style={{ borderColor: p.color }}>{T.editingElement(p.name)}</p>)}
      {block && <BlockEditor session={session} snap={snap} state={state} boxId={id} />}
      {!placement && actions}
      {!placement && <PurposeSideSelect session={session} state={state} ids={ids} readOnly={readOnly} />}
      {placement && <>
        {device && <MvField key={device.id} session={session} handle={state.deviceHandle(device.id)} peers={state.deviceHandle(device.id).peers} issues={state.issues} readOnly={readOnly} kind="devices" id={device.id} field="tag" value={device.tag} label={T.deviceTag} />}
        {!placement.terminalId && dataField('purpose')}
        {symbol && symbolFunction(symbol) === 'terminal' && <TerminalAssignment session={session} snap={snap} state={state} id={id} />}
        <PurposeSideSelect session={session} state={state} ids={ids} readOnly={readOnly} />
        {device && !placement.terminalId && <p className="designation" data-testid="designation">{snap.project.designation(device.id)}</p>}
        {actions}
        {device && !placement.terminalId && <>
          {!readOnly && <input type="search" aria-label={T.searchDevice} placeholder={T.searchDevice} value={deviceQuery} onChange={(e) => setDeviceQuery(e.target.value)} />}
          <label className="plain">{T.device}<select aria-label={T.device} value={device.id} disabled={readOnly}
            onChange={(e) => { const d = devices.get(e.target.value)!; session.run(() => assign(id, d.id, d.locationId)); }}>
            {choices.map((d) => <option key={d.id} value={d.id}>{deviceOption(d.id)}</option>)}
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
        {channelSymbol(placement.symbol) && <ChannelSelect session={session} snap={snap} state={state} id={id} />}
        {symbol && symbolFunction(symbol) === 'link' && <PotentialSelect session={session} snap={snap} state={state} kind="placements" id={id} value={placement.potentialId ?? null} />}
        {device && <details className="device-data" open={dataFields.some((f) => device.data?.[f])}><summary>{T.deviceData}</summary>
          {device && !placement?.terminalId && ratingOptions && <RatingSteps key={`${device.id}${ratingKey}`} symbolKey={ratingKey} value={device.data?.rating?.value ?? ''} used={usedRatingValues} readOnly={readOnly} onSet={(v) => session.run(() => setValue(state.deviceHandle(device.id).doc, session.ctx, { kind: 'devices', id: device.id, field: 'rating' }, v))} />}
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
        <PlainInput key={`q${id}`} label={T.crossSection} value={connection.crossSection} readOnly={readOnly} maxLength={20} onRevert={(m) => session.revert(m)} onSave={(v, m) => set('connections', 'crossSection', v, m)} />
        <CoreSelect session={session} snap={snap} state={state} id={id} />
        <ColorSelect session={session} snap={snap} doc={handle.doc} target={{ kind: 'connections', id, freeField: 'lineColor' }} label={T.lineColor} colorId={connection.colorId ?? null} free={connection.lineColor ?? null} />
        <PotentialSelect session={session} snap={snap} state={state} kind="connections" id={id} value={connection.potentialId ?? null} />
        {('placement' in connection.a || 'placement' in connection.b) && <>
          <label className="plain">{T.pinJoin}<select aria-label={T.pinJoin} value={connection.join ?? ''} disabled={readOnly} onChange={(e) => set('connections', 'join', e.target.value || null)}>
            <option value="">{T.pinJoinDefault}</option>{TAP_STYLES.map((s) => <option key={s} value={s}>{T.tapStyleNames[s]}</option>)}
          </select></label>
          <p className="muted">{T.pinJoinHint}</p>
        </>}
        <p className="muted">{T.net}: {netText(nets.find((n) => n.connections.includes(id))?.pins ?? []) || '–'}</p>
      </>}
      {rail && <RailDetails session={session} snap={snap} state={state} id={id} />}
      {(panel || cutout) && <AreaDetails key={id} session={session} snap={snap} state={state} id={id} />}
      {text && <PlainInput key={id} label={KIND_NAMES.texts} value={text.text} readOnly={readOnly} onRevert={(m) => session.revert(m)} onSave={(v, m) => set('texts', 'text', v, m)} />}
      {!readOnly && ids.some((s) => model.placements.has(s)) && <details className="macro-save"><summary>{T.macro}</summary><form className="row" onSubmit={(e) => { e.preventDefault(); saveMacro(session.doc, name.trim(), extractFragment(model, symbols, ids, devices, snap.project.terminals)); setName(''); }}>
        <input aria-label={T.macroName} placeholder={T.macroName} required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        <button>{T.saveMacro}</button>
      </form></details>}
    </div>
  );
}
