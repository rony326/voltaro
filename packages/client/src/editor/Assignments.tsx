import { cableCores, combine, createStrip, createTerminal, isBlockBox, isJack, keyFunction, namingFor, pathAt, readPurposeSide, setPlain, setPurposeSide, suggestTag, symbolLetter, T, takenTags, type Id } from '@voltaro/shared';
import { MvField } from '../MvField';
import type { ProjectSession, Snapshot } from '../session';
import type { PageState } from './usePage';

interface Props { session: ProjectSession; snap: Snapshot; state: PageState; id: Id }

/** Ordnet ein Klemmensymbol einer Klemme einer Leiste zu. */
export function TerminalAssignment({ session, snap, state, id }: Props) {
  const placement = state.model.placements.get(id)!;
  const { project } = snap;
  const strip = placement.deviceId ? project.devices.get(placement.deviceId) : undefined;
  const terminal = placement.terminalId ? project.terminals.get(placement.terminalId) : undefined;
  const alive = terminal && !terminal.deleted ? terminal : undefined;
  const strips = project.strips().sort((a, b) => project.designation(a.id).localeCompare(project.designation(b.id), 'de-CH', { numeric: true }));
  const assign = (stripId: Id, locationId: Id, terminalId: Id) => (['deviceId', 'locationId', 'terminalId'] as const).map((field, i) =>
    setPlain(state.handle.doc, session.ctx, { kind: 'placements', id, field }, [stripId, locationId, terminalId][i]));
  const addTo = (stripId: Id, locationId: Id) => session.run(() => {
    const made = createTerminal(session.open('loc', locationId).doc, session.ctx, { stripId });
    return combine('Neue Klemme', made.applied, ...assign(stripId, locationId, made.id));
  });
  const addStrip = () => session.run(() => {
    const symbol = state.symbols.get(placement.symbol)!;
    const naming = namingFor(session.doc, state.page.id)!;
    const tag = suggestTag(naming.scheme, { letter: symbolLetter(session.doc, symbol), page: naming.page, path: pathAt(placement.pos[0], state.page.format, state.paths) },
      takenTags([...project.devices.values()].filter((d) => d.locationId === state.page.locationId)));
    const made = createStrip(state.location.doc, session.ctx, tag);
    const first = [...state.location.doc.getMap<{ get(k: string): unknown }>('terminals')].find(([, t]) => t.get('stripId') === made.id)![0];
    return combine('Neue Klemmenleiste', made.applied, ...assign(made.id, state.page.locationId, first));
  });

  return (
    <section aria-label={T.terminal}>
      {strip && <p className="designation" data-testid="designation">{project.designation(strip.id)}{isJack(placement.symbol) ? '' : `:${alive?.number.value ?? '?'}`}</p>}
      <label className="plain">{T.strip}<select aria-label={T.strip} value={strip?.id ?? ''} disabled={snap.readOnly}
        onChange={(e) => { const next = project.devices.get(e.target.value)!; const first = project.strip(next.id)[0]; if (first) session.run(() => combine('Leiste wechseln', ...assign(next.id, next.locationId, first.id))); }}>
        {!strip && <option value="">–</option>}{strips.map((s) => <option key={s.id} value={s.id}>{project.designation(s.id)}</option>)}
      </select></label>
      {strip && <label className="plain">{T.terminal}<select aria-label={T.terminal} value={alive?.id ?? ''} disabled={snap.readOnly}
        onChange={(e) => session.run(() => combine(T.assignTerminal, ...assign(strip.id, strip.locationId, e.target.value)))}>
        {!alive && <option value="">–</option>}{project.strip(strip.id).map((t) => <option key={t.id} value={t.id}>{t.number.value}{t.level ? ` (${T.level} ${t.level})` : ''}</option>)}
      </select></label>}
      {alive && <MvField key={alive.id} session={session} handle={session.open('loc', alive.locationId)} peers={session.open('loc', alive.locationId).peers} issues={project.issues} readOnly={snap.readOnly} kind="terminals" id={alive.id} field="number" value={alive.number} label={T.terminal + ' Nummer'} />}
      {alive && <MvField key={`${alive.id}purpose`} session={session} handle={session.open('loc', alive.locationId)} peers={session.open('loc', alive.locationId).peers} issues={project.issues} readOnly={snap.readOnly} kind="terminals" id={alive.id} field="purpose"
        value={alive.purpose.mode === 'manual' ? alive.purpose : { ...alive.purpose, value: '' }} label={T.terminalOwnPurpose} placeholder={project.terminalPurpose(alive.id).derived ? project.terminalPurpose(alive.id).text || T.terminalPurposeHint : undefined} />}
      {!snap.readOnly && <div className="actions">
        {strip && <button onClick={() => addTo(strip.id, strip.locationId)}>{T.addTerminal}</button>}
        <button onClick={addStrip}>{T.newStrip}</button>
      </div>}
      <p className="muted">{T.sideHint}</p>
    </section>
  );
}

/** Lage des Verwendungszwecks der gewählten Klemmen: rechts daneben (nicht im Block), darüber oder darunter. Gilt für alle gewählten zusammen. */
export function PurposeSideSelect({ session, state, ids, readOnly }: Pick<Props, 'session' | 'state'> & { ids: Id[]; readOnly: boolean }) {
  const terminals = ids.filter((i) => { const p = state.model.placements.get(i); return !!p?.terminalId && keyFunction(p.symbol) === 'terminal'; });
  if (!terminals.length) return null;
  // Kästchen eines Blocks haben kein «rechts»; ihre Vorgabe ist oben.
  const boxes = terminals.every((i) => isBlockBox(state.model.placements.get(i)!.symbol));
  const sides = new Set(terminals.map((i) => state.model.placements.get(i)!.purposeAt ?? (boxes ? 'top' : '')));
  const value = sides.size === 1 ? [...sides][0]! : 'mixed';
  return (
    <label className="plain">{T.purposeSide}<select aria-label={T.purposeSide} value={value} disabled={readOnly}
      onChange={(e) => session.run(() => setPurposeSide(state.handle.doc, session.ctx, terminals, readPurposeSide(e.target.value) ?? null))}>
      {value === 'mixed' && <option value="mixed" disabled>{T.purposeSideMixed}</option>}
      {!boxes && <option value="">{T.purposeSideNames.right}</option>}
      <option value="top">{T.purposeSideNames.top}</option>
      <option value="bottom">{T.purposeSideNames.bottom}</option>
    </select></label>
  );
}

/** Belegt eine Verbindung mit einer Kabelader. */
export function CoreSelect({ session, snap, state, id }: Props) {
  const connection = state.model.connections.get(id)!;
  const { index, project } = snap;
  const cables = [...index.cables.values()].filter((c) => !c.deleted).sort((a, b) => a.tag.value.localeCompare(b.tag.value, 'de-CH', { numeric: true }));
  const current = connection.coreId ? index.cores.get(connection.coreId) : undefined;
  return (
    <label className="plain">{T.cableCore}<select aria-label={T.cableCore} value={connection.coreId ?? ''} disabled={snap.readOnly}
      onChange={(e) => session.run(() => setPlain(state.handle.doc, session.ctx, { kind: 'connections', id, field: 'coreId' }, e.target.value || null))}>
      <option value="">{T.noCore}</option>
      {connection.coreId && (!current || current.deleted) && <option value={connection.coreId}>?</option>}
      {cables.map((cable) => <optgroup key={cable.id} label={`${cable.tag.value} ${cable.type}`}>
        {cableCores(index, cable.id).map((core) => <option key={core.id} value={core.id}>{cable.tag.value}/{core.name.value}{core.color && ` ${core.color}`}{project.coreUse(core.id).length ? ' •' : ''}</option>)}
      </optgroup>)}
    </select></label>
  );
}
