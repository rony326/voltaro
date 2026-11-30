import { useState, useSyncExternalStore } from 'react';
import { addCore, cableCores, CORE_COLORS, createCable, setPlain, setValue, T, type EntityKind, type Id, type MvValue } from '@voltaro/shared';
import type { ProjectSession } from './session';
import { ValueInput } from './ValueInput';

const PAGE_SIZE = 50;

export function Cables({ session }: { session: ProjectSession }) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const { index, project, readOnly } = snap;
  const [form, setForm] = useState({ tag: '', type: '', cores: '3', crossSection: '1.5' });
  const [limit, setLimit] = useState(PAGE_SIZE);
  const cables = [...index.cables.values()].filter((c) => !c.deleted).sort((a, b) => a.tag.value.localeCompare(b.tag.value, 'de-CH', { numeric: true }));
  const set = (kind: EntityKind, id: Id, field: string, value: unknown) => session.run(() => setPlain(session.doc, session.ctx, { kind, id, field }, value));
  const name = (kind: EntityKind, id: Id, field: string, label: string, value: MvValue) => <>
    <ValueInput label={label} value={value.value} readOnly={readOnly} conflict={value.conflict} onSave={(v) => session.run(() => setValue(session.doc, session.ctx, { kind, id, field }, v))} />
    {value.conflict && value.candidates.map((c) => <button key={c.id} onClick={() => session.run(() => setValue(session.doc, session.ctx, { kind, id, field }, c.v))}>{T.use}: {c.v}</button>)}
  </>;
  const usage = (coreId: Id) => project.coreUse(coreId).map((u) => `${index.locations.get(u.locationId)?.tag.value ?? ''}/${index.pages.get(u.pageId)?.number.value ?? '?'}`).join(', ') || T.unused;
  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value })) });

  return (
    <>
      {!readOnly && <form className="row" onSubmit={(e) => { e.preventDefault(); const made = session.insert(() => createCable(session.doc, session.ctx, { tag: form.tag.trim(), type: form.type.trim(), cores: Number(form.cores), crossSection: form.crossSection.trim() })); if (made) setForm((f) => ({ ...f, tag: '' })); }}>
        <input aria-label={T.cableTag} placeholder={`${T.cableTag} (-W…)`} maxLength={200} {...field('tag')} />
        <input aria-label={T.cableType} placeholder={T.cableType} maxLength={100} {...field('type')} />
        <input aria-label={T.coreCount} type="number" min={0} max={200} required {...field('cores')} />
        <input aria-label={T.crossSection} placeholder={T.crossSection} maxLength={20} {...field('crossSection')} />
        <button className="primary">{T.newCable}</button>
      </form>}
      {cables.length === 0 && <p className="muted">{T.noCables}</p>}
      {cables.slice(0, limit).map((cable) => (
        <details key={cable.id} className="cable" open={cables.length <= 3}>
          <summary>{cable.tag.value} <span className="muted">{cable.type} · {cableCores(index, cable.id).length} × {T.core}</span></summary>
          <div className="row">
            {name('cables', cable.id, 'tag', T.cableTag, cable.tag)}
            <ValueInput label={`${T.cableType} ${cable.tag.value}`} value={cable.type} readOnly={readOnly} onSave={(v) => set('cables', cable.id, 'type', v.slice(0, 100))} />
            {!readOnly && <><button onClick={() => session.run(() => addCore(session.doc, session.ctx, cable.id).applied)}>{T.addCore}</button>
              <button onClick={() => session.remove(T.deletedNamed(cable.tag.value), () => setPlain(session.doc, session.ctx, { kind: 'cables', id: cable.id, field: 'deletedAt' }, Date.now()))}>{T.delete}</button></>}
          </div>
          <table className="grid"><thead><tr><th>{T.core}</th><th>{T.coreColor}</th><th>{T.crossSection}</th><th>{T.usage}</th><th /></tr></thead>
            <tbody>{cableCores(index, cable.id).map((core) => <tr key={core.id}>
              <td>{name('cores', core.id, 'name', `${T.core} ${cable.tag.value} ${core.name.value}`, core.name)}</td>
              <td><select aria-label={`${T.coreColor} ${core.name.value}`} value={core.color} disabled={readOnly} onChange={(e) => set('cores', core.id, 'color', e.target.value)}><option value="">–</option>{[...new Set([...CORE_COLORS, core.color].filter(Boolean))].map((c) => <option key={c}>{c}</option>)}</select></td>
              <td><ValueInput label={`${T.crossSection} ${core.name.value}`} value={core.crossSection} readOnly={readOnly} onSave={(v) => set('cores', core.id, 'crossSection', v.slice(0, 20))} /></td>
              <td>{usage(core.id)}</td>
              <td>{!readOnly && <button aria-label={`${T.delete} ${T.core} ${core.name.value}`} onClick={() => set('cores', core.id, 'deletedAt', Date.now())}>×</button>}</td>
            </tr>)}</tbody></table>
        </details>
      ))}
      {cables.length > limit && <button onClick={() => setLimit(limit + PAGE_SIZE)}>{T.more}</button>}
    </>
  );
}
