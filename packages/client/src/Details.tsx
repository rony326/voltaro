import {
  deleteRailSet, FIELD_NAMES, firstParent, KIND_NAMES, MAX_PATHS, MAX_ROWS, rowCount, moveEntity, PAGE_FORMAT_NAMES, PAGE_FORMATS, PAGE_SCALES, PAGE_TYPE_NAMES, pathCount, projectFormat, setPlain, SITE_FIELDS, siteSuggestions, T, validFormat, type MvValue,
} from '@voltaro/shared';
import type * as Y from 'yjs';
import { NumberingFields } from './NumberingFields';
import { MvField } from './MvField';
import { OwnRailSet, PotentialStyle } from './editor/Rails';
import type { ProjectSession, Snapshot } from './session';
import { ask } from './ask-state';

export function Details({ session, snap, selected }: { session: ProjectSession; snap: Snapshot; selected: string | null }) {
  const item = selected ? (snap.index.plants.get(selected) ?? snap.index.locations.get(selected) ?? snap.index.pages.get(selected)) : undefined;
  // Potenziale und eigene Schienensätze stehen nicht im Baum; hierher führen ihre Prüfhinweise.
  const potential = selected ? snap.index.potentials.get(selected) : undefined;
  if (potential && !potential.deleted) return (
    <div className="details">
      <h3>{KIND_NAMES.potentials}</h3>
      <MvField session={session} handle={session.main} peers={snap.peers} issues={snap.issues} readOnly={snap.readOnly} kind="potentials" id={potential.id} field="name" value={potential.name} />
      <PotentialStyle session={session} snap={snap} potentialId={potential.id} />
    </div>
  );
  const set = selected ? snap.index.railSets.get(selected) : undefined;
  if (set && !set.deleted) return (
    <div className="details">
      <h3>{KIND_NAMES.railSets}</h3>
      <OwnRailSet session={session} snap={snap} id={set.id} onRemove={() => session.remove(T.deletedNamed(set.name.value), () => deleteRailSet(session.doc, session.ctx, set.id))} />
    </div>
  );
  if (!item || item.deleted) return <p className="muted">{T.select}</p>;
  const orphan = snap.tree.orphans.find((o) => o.id === item.id);
  // Mit festem Blattformat des Projekts entfällt die Wahl je Seite.
  const fixed = projectFormat(session.doc);
  const released = item.kind === 'pages' ? snap.locks.get(item.locationId) : item.kind === 'locations' ? snap.locks.get(item.id) : undefined;
  const readOnly = snap.readOnly || released !== undefined;
  const fields: [string, MvValue][] = item.kind === 'pages' ? [['number', item.number], ['name', item.name]] : [['tag', item.tag], ['name', item.name]];
  return (
    <div className="details">
      <h3>{KIND_NAMES[item.kind]}</h3>
      {released && <p className="tag released">{T.releasedPage(released.label)}</p>}
      {orphan && !readOnly && <button onClick={() => { const parentId = firstParent(session.doc, orphan.kind); if (parentId) session.run(() => moveEntity(session.doc, session.ctx, orphan.kind, orphan.id, { parentId })); }}>{T.reattach}</button>}
      {fields.map(([field, value]) => <MvField key={field} session={session} handle={session.main} peers={snap.peers} issues={snap.issues} readOnly={readOnly} kind={item.kind} id={item.id} field={field} value={value} />)}
      {item.kind === 'pages' && <>
        {fixed === null
          ? <label className="plain">{T.format}
            <select value={item.storedFormat} disabled={readOnly} onChange={(e) => session.run(() => setPlain(session.doc, session.ctx, { kind: 'pages', id: item.id, field: 'format' }, e.target.value))}>
              {PAGE_FORMATS.map((f) => <option key={f} value={f}>{PAGE_FORMAT_NAMES[f]}</option>)}
            </select>
          </label>
          : item.storedFormat === 'A4P'
            ? <>
              <p className="muted">{T.format}: {PAGE_FORMAT_NAMES[item.format]}. {T.portraitKept}</p>
              {!readOnly && <button onClick={() => void ask.run(T.confirmToProjectFormat, T.askChange, () => session.run(() => setPlain(session.doc, session.ctx, { kind: 'pages', id: item.id, field: 'format' }, fixed)))}>{T.toProjectFormat}</button>}
            </>
            : <p className="muted">{T.format}: {T.sheetFormatProject(PAGE_FORMAT_NAMES[item.format])}</p>}
        <p className="muted">{FIELD_NAMES.type}: {PAGE_TYPE_NAMES[item.type]}</p>
        {/* Eine Front zeichnet in echten Massen; der Massstab bestimmt, wie viel aufs Blatt passt. */}
        {item.type === 'front' && <label className="plain">{T.scale}
          <select value={item.scale} disabled={readOnly} onChange={(e) => session.run(() => setPlain(session.doc, session.ctx, { kind: 'pages', id: item.id, field: 'scale' }, Number(e.target.value)))}>
            {PAGE_SCALES.map((s) => <option key={s} value={s}>{T.pageScaleNames[s]}</option>)}
          </select>
        </label>}
      </>}
      {item.kind === 'locations' && <>
        <h3>{T.site}</h3>
        {SITE_FIELDS.map((field) => <MvField key={field} session={session} handle={session.main} peers={snap.peers} issues={snap.issues} readOnly={readOnly} kind="locations" id={item.id} field={field} value={item[field]}
          suggestions={siteSuggestions(snap.index, field)} />)}
        <h3>{T.paths}</h3>
        {PAGE_FORMATS.map((f) => (
          <label className="plain" key={f}>{PAGE_FORMAT_NAMES[f]}
            <select aria-label={`${T.paths} ${PAGE_FORMAT_NAMES[f]}`} value={item.paths[f] ?? ''} disabled={readOnly}
              onChange={(e) => { const value = e.target.value ? Number(e.target.value) : null; void ask.run(T.confirmPaths, T.askChange, () => session.run(() => setPlain(session.doc, session.ctx, { kind: 'locations', id: item.id, field: `paths${f}` }, value))); }}>
              <option value="">{T.projectValue(pathCount(session.doc, undefined, f))}</option>
              {Array.from({ length: MAX_PATHS }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
          </label>))}
        <h3>{T.rows}</h3>
        {PAGE_FORMATS.map((f) => (
          <label className="plain" key={f}>{PAGE_FORMAT_NAMES[f]}
            <select aria-label={`${T.rows} ${PAGE_FORMAT_NAMES[f]}`} value={item.rows[f] ?? ''} disabled={readOnly}
              onChange={(e) => session.run(() => setPlain(session.doc, session.ctx, { kind: 'locations', id: item.id, field: `rows${f}` }, e.target.value === '' ? null : Number(e.target.value)))}>
              <option value="">{T.projectValue(rowCount(session.doc, undefined, f))}</option>
              {Array.from({ length: MAX_ROWS + 1 }, (_, i) => <option key={i} value={i}>{i}</option>)}
            </select>
          </label>))}
        <h3>{T.numbering}</h3>
        <NumberingFields key={item.id} readOnly={readOnly} format={(session.doc.getMap<Y.Map<unknown>>('locations').get(item.id)?.get('numberFormat') as string | undefined) ?? ''}
          start={(session.doc.getMap<Y.Map<unknown>>('locations').get(item.id)?.get('numberStart') as number | undefined) ?? null} fallback={T.projectSetting}
          onFormat={(v) => { if (!v || validFormat(v)) session.run(() => setPlain(session.doc, session.ctx, { kind: 'locations', id: item.id, field: 'numberFormat' }, v || null)); }}
          onStart={(v) => session.run(() => setPlain(session.doc, session.ctx, { kind: 'locations', id: item.id, field: 'numberStart' }, v))} />
        <a className="button" href={`/api/projects/${session.project.id}/pdf?location=${item.id}`} download>{T.pdfLocation}</a>
      </>}
    </div>
  );
}
