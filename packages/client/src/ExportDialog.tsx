import { useState, useSyncExternalStore } from 'react';
import { DOC_PARTS, PART_NAMES, T, type DocPart, type Id } from '@voltaro/shared';
import type { ProjectSession } from './session';

export function ExportDialog({ session, selected }: { session: ProjectSession; selected: string | null }) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const here = selected ? (snap.index.pages.get(selected)?.locationId ?? (snap.index.locations.has(selected) ? selected : undefined)) : undefined;
  const [all, setAll] = useState(!here);
  const [chosen, setChosen] = useState<ReadonlySet<Id>>(new Set(here ? [here] : []));
  const [parts, setParts] = useState<ReadonlySet<DocPart>>(new Set(DOC_PARTS));
  const [blackWhite, setBlackWhite] = useState(false);
  const [mark, setMark] = useState(false);
  const toggle = <T,>(set: ReadonlySet<T>, value: T, on: boolean) => { const next = new Set(set); if (on) next.add(value); else next.delete(value); return next; };
  const query = new URLSearchParams({
    ...(all ? {} : { locations: [...chosen].join(',') }), ...(parts.size === DOC_PARTS.length ? {} : { parts: [...parts].join(',') }),
    ...(blackWhite ? { blackWhite: '1' } : {}), ...(mark ? { controlMark: '1' } : {}),
  }).toString();
  const ready = (all || chosen.size > 0) && parts.size > 0 && snap.status === 'connected';
  return (
    <>
      <fieldset><legend>{T.exportScope}</legend>
        <label className="check"><input type="radio" name="scope" checked={all} onChange={() => setAll(true)} /> {T.allCabinets}</label>
        <label className="check"><input type="radio" name="scope" checked={!all} onChange={() => setAll(false)} /> {T.scopeSelection}</label>
        {!all && snap.tree.plants.map((plant) => plant.locations.map((l) => <label key={l.id} className="check indent"><input type="checkbox" checked={chosen.has(l.id)} onChange={(e) => setChosen(toggle(chosen, l.id, e.target.checked))} /> {plant.tag.value}{l.tag.value} {l.name.value}</label>))}
      </fieldset>
      <fieldset><legend>{T.parts}</legend>{DOC_PARTS.map((p) => <label key={p} className="check"><input type="checkbox" checked={parts.has(p)} onChange={(e) => setParts(toggle(parts, p, e.target.checked))} /> {PART_NAMES[p]}</label>)}</fieldset>
      <label className="check"><input type="checkbox" checked={blackWhite} onChange={(e) => setBlackWhite(e.target.checked)} /> {T.blackWhite}</label>
      <label className="check"><input type="checkbox" checked={mark} onChange={(e) => setMark(e.target.checked)} /> {T.controlMark}</label>
      <p className="muted">{T.printHint}</p>
      {!all && chosen.size === 0 && <p className="hint">{T.chooseCabinet}</p>}
      {ready ? <a className="button primary" href={`/api/projects/${session.project.id}/pdf${query ? `?${query}` : ''}`} download>{T.createPdf}</a> : <button disabled>{T.createPdf}</button>}
    </>
  );
}
