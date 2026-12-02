import { useState, useSyncExternalStore } from 'react';
import {
  addLevel, bridgeTerminals, combine, createStrip, createTerminal, moveTerminal, planTerminalRenumber, setPlain, setValue, sortTerminals, suggestTag, suggestValue, T,
  refFormat, TERMINAL_KINDS, takenTags, terminalPlan, terminalPlanSheets, unlockValue, schemeFor, type Id, type TerminalKind,
} from '@voltaro/shared';
import { Shapes } from './editor/elements';
import type { ProjectSession } from './session';
import { ValueInput } from './ValueInput';

const KIND_LABEL: Record<TerminalKind, string> = { standard: 'Standard', pe: 'PE', n: 'N' };

export function Terminals({ session, selected }: { session: ProjectSession; selected: string | null }) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const { project } = snap;
  const strips = project.strips().sort((a, b) => project.designation(a.id).localeCompare(project.designation(b.id), 'de-CH', { numeric: true }));
  const [chosen, setChosen] = useState<Id | null>(null);
  const [marked, setMarked] = useState<ReadonlySet<Id>>(new Set());
  const [renumber, setRenumber] = useState(false);
  const strip = strips.find((s) => s.id === chosen) ?? strips[0];
  const readOnly = snap.readOnly || (strip ? snap.locks.has(strip.locationId) : false);
  const here = selected ? (snap.index.pages.get(selected)?.locationId ?? (snap.index.locations.has(selected) ? selected : undefined)) : undefined;
  const location = here ?? snap.tree.plants.flatMap((p) => p.locations)[0]?.id;

  const addStrip = () => {
    if (!location) return;
    const scheme = schemeFor(session.doc, location);
    const tag = suggestTag(scheme, { letter: 'X', page: '', path: 0 }, takenTags([...project.devices.values()].filter((d) => d.locationId === location)));
    const made = session.insert(() => createStrip(session.open('loc', location).doc, session.ctx, tag));
    if (made) setChosen(made.id);
  };
  const header = (
    <div className="row">
      {strip && <select aria-label={T.strip} value={strip.id} onChange={(e) => { setChosen(e.target.value); setMarked(new Set()); setRenumber(false); }}>
        {strips.map((s) => <option key={s.id} value={s.id}>{project.designation(s.id)}</option>)}
      </select>}
      {!readOnly && location && <button onClick={addStrip}>{T.newStrip}</button>}
    </div>
  );
  if (!strip) return <>{header}<p className="muted">{T.noStrips}</p></>;

  const doc = session.open('loc', strip.locationId).doc;
  const rows = terminalPlan(project, strip.id);
  const list = rows.map((r) => r.terminal);
  const run = (command: Parameters<ProjectSession['run']>[0]) => session.run(command);
  const plan = renumber ? planTerminalRenumber(list) : [];
  const plant = snap.index.plants.get(snap.index.locations.get(strip.locationId)!.plantId);
  const sheets = terminalPlanSheets(rows, { project: session.project.name, plant: plant?.tag.value ?? '', location: snap.index.locations.get(strip.locationId)!.tag.value }, strip.tag.value, refFormat(session.doc));

  return (
    <>
      {header}
      <ValueInput key={strip.id} label={T.deviceTag} value={strip.tag.value} readOnly={readOnly} conflict={strip.tag.conflict}
        onSave={(v) => run(() => setValue(doc, session.ctx, { kind: 'devices', id: strip.id, field: 'tag' }, v))} />
      {!readOnly && <div className="actions">
        <button onClick={() => run(() => createTerminal(doc, session.ctx, { stripId: strip.id }).applied)}>{T.addTerminal}</button>
        <button onClick={() => run(() => createTerminal(doc, session.ctx, { stripId: strip.id, reserve: true }).applied)}>{T.addReserve}</button>
        <button disabled={marked.size < 2} onClick={() => run(() => bridgeTerminals(doc, session.ctx, [...marked], true))}>{T.bridgeSelected}</button>
        <button disabled={!list.some((t) => marked.has(t.id) && t.bridge)} onClick={() => run(() => bridgeTerminals(doc, session.ctx, [...marked], false))}>{T.unbridge}</button>
        <button onClick={() => run(() => sortTerminals(doc, session.ctx, strip.id))}>{T.sortByNumber}</button>
        <button onClick={() => setRenumber(!renumber)}>{T.renumberTerminals}</button>
      </div>}
      <a className="button" href={`/api/projects/${session.project.id}/pdf?strip=${strip.id}`} download>{T.terminalPdf}</a>
      {renumber && <section className="preview-box" aria-label={T.preview}>
        {plan.length === 0 ? <p>{T.nothingToChange}</p> : <table className="grid"><tbody>{plan.map((r) => <tr key={r.id}><td>{r.from}</td><td>→ {r.to}</td></tr>)}</tbody></table>}
        <button className="primary" disabled={!plan.length || readOnly} onClick={() => { run(() => combine('Klemmen nummerieren', ...plan.map((r) => suggestValue(doc, session.ctx, { kind: 'terminals', id: r.id, field: 'number' }, r.to)))); setRenumber(false); }}>{T.applyCount(plan.length)}</button>
      </section>}
      <table className="grid terminal-table">
        <thead><tr><th>{T.selectTerminal}</th><th>{T.externalTarget}</th><th>{T.cable} / {T.core}</th><th>{T.terminal}</th><th>{T.terminalKind}</th><th>{T.level}</th><th>{T.reserve}</th><th>{T.internalTarget}</th><th>{T.terminalPurpose}</th><th>{T.pageRef(refFormat(session.doc))}</th><th /></tr></thead>
        <tbody>{rows.map(({ terminal: t, external, internal, pages, purpose }, i) => {
          const set = (field: string, value: unknown) => run(() => setPlain(doc, session.ctx, { kind: 'terminals', id: t.id, field }, value));
          return (
            <tr key={t.id} data-testid="terminal-row">
              <td><input type="checkbox" aria-label={`${T.selectTerminal} ${t.number.value}`} checked={marked.has(t.id)} onChange={(e) => setMarked((m) => { const next = new Set(m); if (e.target.checked) next.add(t.id); else next.delete(t.id); return next; })} />
                {t.bridge && <span title={T.bridgeSelected}> ┃</span>}</td>
              <td className="targets-cell">{external.targets.join(', ')}</td>
              <td>{[external.cable, external.core].filter(Boolean).join(' / ')}</td>
              <td><ValueInput label={`${T.terminal} ${i + 1}`} value={t.number.value} readOnly={readOnly} conflict={t.number.conflict} onSave={(v) => run(() => setValue(doc, session.ctx, { kind: 'terminals', id: t.id, field: 'number' }, v))} />
                {t.number.mode === 'manual' && !t.number.conflict && !readOnly && <button title={T.unlock} onClick={() => run(() => unlockValue(doc, session.ctx, { kind: 'terminals', id: t.id, field: 'number' }))}>●</button>}
                {t.number.conflict && t.number.candidates.map((c) => <button key={c.id} onClick={() => run(() => setValue(doc, session.ctx, { kind: 'terminals', id: t.id, field: 'number' }, c.v))}>{T.use}: {c.v}</button>)}</td>
              <td><select aria-label={`${T.terminalKind} ${i + 1}`} value={t.kind} disabled={readOnly} onChange={(e) => set('kind', e.target.value)}>{TERMINAL_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></td>
              <td>{t.level || ''}{!readOnly && <button title={T.addLevel} aria-label={`${T.addLevel} ${i + 1}`} disabled={t.level >= 4} onClick={() => run(() => addLevel(doc, session.ctx, t.id)?.applied ?? { label: '', changes: [] })}>+</button>}</td>
              <td><input type="checkbox" aria-label={`${T.reserve} ${i + 1}`} checked={t.reserve} disabled={readOnly} onChange={(e) => set('reserve', e.target.checked)} /></td>
              <td className="targets-cell">{internal.targets.join(', ')}{internal.core && ` · ${[internal.cable, internal.core].filter(Boolean).join(' / ')}`}</td>
              <td><ValueInput label={`${T.terminalPurpose} ${i + 1}`} value={purpose.derived ? '' : purpose.text} readOnly={readOnly} placeholder={purpose.derived ? purpose.text : undefined}
                onSave={(v) => run(() => setValue(doc, session.ctx, { kind: 'terminals', id: t.id, field: 'purpose' }, v))} /></td>
              <td>{pages.join(', ')}</td>
              <td>{!readOnly && <span className="row-tools">
                <button title={T.up} aria-label={`${T.up} ${i + 1}`} disabled={i === 0} onClick={() => run(() => moveTerminal(doc, session.ctx, t.id, list[i - 1]!.id))}>↑</button>
                <button title={T.down} aria-label={`${T.down} ${i + 1}`} disabled={i === rows.length - 1} onClick={() => run(() => moveTerminal(doc, session.ctx, t.id, list[i + 2]?.id ?? null))}>↓</button>
                <button title={T.insertAfter} aria-label={`${T.insertAfter} ${i + 1}`} onClick={() => run(() => createTerminal(doc, session.ctx, { stripId: strip.id, afterId: t.id }).applied)}>+</button>
                <button title={T.delete} aria-label={`${T.delete} ${i + 1}`} onClick={() => session.remove(T.deletedTerminal(t.number.value, pages.length > 0), () => setPlain(doc, session.ctx, { kind: 'terminals', id: t.id, field: 'deletedAt' }, Date.now()))}>×</button>
              </span>}</td>
            </tr>
          );
        })}</tbody>
      </table>
      {sheets.map((s) => <svg key={s.name} className="sheet-preview" role="img" aria-label={s.name} viewBox="0 0 42000 29700" stroke="currentColor" fill="none"><Shapes shapes={s.shapes} /></svg>)}
    </>
  );
}
