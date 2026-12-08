import { useState, useSyncExternalStore } from 'react';
import {
  asLines, cableList, DEVICE_DATA, LEGEND_FIELD_NAMES, LEGEND_FIELDS, LEGEND_FORMATS, legendColumn, legendColumns, legendTable, LIBRARY, newEntryKey, PAGE_FORMAT_NAMES, partsList, projectFormat, readLegends, readSymbols, setSetting, setValue, sheetFormat, T, tableCsv,
  type DeviceData, type DocContext, type Legend, type LegendColumn, type LegendField, type ListTable,
} from '@voltaro/shared';
import type { ProjectSession } from './session';
import { ValueInput } from './ValueInput';

const SHOWN = 300;

function useCabinet(session: ProjectSession, selected: string | null) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  useSyncExternalStore(session.main.subscribe, session.main.getRevision);
  const cabinets = snap.tree.plants.flatMap((plant) => plant.locations.map((l) => ({ id: l.id, name: `${plant.tag.value}${l.tag.value} ${l.name.value}` })));
  const here = selected ? (snap.index.pages.get(selected)?.locationId ?? selected) : undefined;
  const [chosen, setChosen] = useState(here);
  const cabinet = cabinets.find((c) => c.id === chosen) ?? cabinets[0];
  const context: DocContext = { projectName: session.project.name, indexDoc: session.doc, project: snap.project, symbols: readSymbols(session.doc), pages: new Map() };
  const select = <select aria-label={T.location} value={cabinet?.id ?? ''} onChange={(e) => setChosen(e.target.value)}>{cabinets.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>;
  return { snap, cabinet, context, select };
}

function download(name: string, table: ListTable) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([tableCsv(asLines(table))], { type: 'text/csv' }));
  link.download = `${name}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function Lists({ session, selected }: { session: ProjectSession; selected: string | null }) {
  const { cabinet, context, select } = useCabinet(session, selected);
  const [kind, setKind] = useState<'parts' | 'cables'>('parts');
  if (!cabinet) return <p className="muted">{T.emptyTree}</p>;
  const table = kind === 'parts' ? partsList(context, cabinet.id) : cableList(context, cabinet.id);
  const title = kind === 'parts' ? T.partsList : T.cableList;
  return (
    <>
      <div className="row">{select}
        <select aria-label={T.table} value={kind} onChange={(e) => setKind(e.target.value as 'parts' | 'cables')}><option value="parts">{T.partsList}</option><option value="cables">{T.cableList}</option></select>
        <button onClick={() => download(`${session.project.name}-${title}-${cabinet.name}`, table)}>{T.csvExport}</button>
      </div>
      <table className="grid" aria-label={title}><thead><tr>{table.columns.map((c) => <th key={c.label}>{c.label}</th>)}</tr></thead>
        <tbody>{table.rows.slice(0, SHOWN).map((r, i) => <tr key={i}>{r.cells.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody></table>
      {table.rows.length > SHOWN && <p className="muted">{T.andMore(table.rows.length - SHOWN)}</p>}
    </>
  );
}

export function Legends({ session, selected }: { session: ProjectSession; selected: string | null }) {
  const { snap, cabinet, context, select } = useCabinet(session, selected);
  const legends = readLegends(session.doc);
  // Querformat-Legenden folgen einem festen Blattformat des Projekts; A4 hoch bleibt wählbar.
  const fixed = projectFormat(session.doc);
  const [chosen, setChosen] = useState<string | null>(null);
  const [name, setName] = useState('');
  const legend = legends.find((l) => l.id === chosen) ?? legends[0];
  const { readOnly } = snap;
  const save = (id: string, value: Omit<Legend, 'id'>) => session.run(() => setSetting(session.doc, session.ctx, `legend:${id}`, value));
  const change = (patch: Partial<Legend>) => {
    if (!legend) return;
    const { id, ...value } = { ...legend, ...patch };
    save(id, value);
  };
  const categories = [...new Set(LIBRARY.filter((s) => s.letter).map((s) => s.category))];
  const create = () => {
    const id = newEntryKey('legend').slice('legend:'.length);
    save(id, { name: name.trim(), categories: ['Schutzorgane'], format: 'A4P', pageRef: false });
    setChosen(id);
    setName('');
  };
  const table = cabinet && legend ? legendTable(context, cabinet.id, legend) : null;
  const columns = legend ? legendColumns(legend) : [];
  const setColumns = (next: LegendColumn[]) => change({ columns: next });
  const unused = LEGEND_FIELDS.filter((f) => !columns.some((c) => c.field === f));
  const edit = (deviceId: string, tag: string, field: DeviceData, label: string) => {
    const device = snap.project.devices.get(deviceId);
    if (!device || !cabinet) return null;
    const value = device.data?.[field];
    return <><ValueInput label={`${label} ${tag}`} value={value?.value ?? ''} readOnly={readOnly} conflict={value?.conflict ?? false}
      onSave={(v) => session.run(() => setValue(session.open('loc', cabinet.id).doc, session.ctx, { kind: 'devices', id: device.id, field }, v))} />
      {value?.conflict && value.candidates.map((c) => <button key={c.id} onClick={() => session.run(() => setValue(session.open('loc', cabinet.id).doc, session.ctx, { kind: 'devices', id: device.id, field }, c.v))}>{T.use}: {c.v}</button>)}</>;
  };

  return (
    <>
      <div className="row">{select}
        {legend && <select aria-label={T.legends} value={legend.id} onChange={(e) => setChosen(e.target.value)}>{legends.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>}
      </div>
      {!readOnly && <form className="row" onSubmit={(e) => { e.preventDefault(); create(); }}><input aria-label={T.legendName} placeholder={T.legendName} required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /><button>{T.newLegend}</button></form>}
      {legend && <fieldset disabled={readOnly}><legend>{T.categories}</legend>
        {categories.map((c) => <label key={c} className="check inline"><input type="checkbox" checked={legend.categories.includes(c)} onChange={(e) => change({ categories: e.target.checked ? [...legend.categories, c] : legend.categories.filter((x) => x !== c) })} /> {c}</label>)}
        <div className="row">
          <ValueInput key={legend.id} label={`${T.legendName} ändern`} value={legend.name} readOnly={readOnly} onSave={(v) => { if (v) change({ name: v.slice(0, 100) }); }} />
          <select aria-label={T.format} value={sheetFormat(legend.format, fixed)} onChange={(e) => change({ format: e.target.value as Legend['format'] })}>{(fixed ? (['A4P', fixed] as const) : LEGEND_FORMATS).map((f) => <option key={f} value={f}>{PAGE_FORMAT_NAMES[f]}</option>)}</select>
          <button type="button" onClick={() => {
            const { id, ...value } = legend;
            session.remove(T.deletedNamed(legend.name), () => setSetting(session.doc, session.ctx, `legend:${id}`, { ...value, deletedAt: Date.now() }));
            setChosen(null);
          }}>{T.delete}</button>
        </div>
        <table className="grid columns-editor" aria-label={T.columns}><thead><tr><th>{T.columnField}</th><th>{T.columnTitle}</th><th>{T.columnShare}</th><th /></tr></thead>
          <tbody>{columns.map((c, i) => {
            const patch = (value: Partial<LegendColumn>) => setColumns(columns.map((x, k) => (k === i ? { ...x, ...value } : x)));
            const swap = (j: number) => setColumns(columns.map((x, k) => (k === i ? columns[j]! : k === j ? c : x)));
            return <tr key={c.field}><td>{LEGEND_FIELD_NAMES[c.field]}</td>
              <td><ValueInput label={`${T.columnTitle} ${LEGEND_FIELD_NAMES[c.field]}`} value={c.label} readOnly={readOnly} onSave={(v) => patch({ label: v.slice(0, 60) })} /></td>
              <td><ValueInput label={`${T.columnShare} ${LEGEND_FIELD_NAMES[c.field]}`} value={String(c.width)} readOnly={readOnly} onSave={(v) => { const n = Math.round(Number(v)); if (n >= 1 && n <= 100) patch({ width: n }); }} /></td>
              <td>{!readOnly && <><button type="button" aria-label={`${T.up} ${LEGEND_FIELD_NAMES[c.field]}`} disabled={i === 0} onClick={() => swap(i - 1)}>↑</button>
                <button type="button" aria-label={`${T.down} ${LEGEND_FIELD_NAMES[c.field]}`} disabled={i === columns.length - 1} onClick={() => swap(i + 1)}>↓</button>
                <button type="button" aria-label={`${T.remove} ${LEGEND_FIELD_NAMES[c.field]}`} disabled={columns.length === 1} onClick={() => setColumns(columns.filter((_x, k) => k !== i))}>×</button></>}</td></tr>;
          })}</tbody></table>
        {!readOnly && unused.length > 0 && <label className="plain">{T.addColumn}<select aria-label={T.addColumn} value="" onChange={(e) => { if (e.target.value) setColumns([...columns, legendColumn(e.target.value as LegendField)]); }}>
          <option value="">–</option>{unused.map((f) => <option key={f} value={f}>{LEGEND_FIELD_NAMES[f]}</option>)}</select></label>}
      </fieldset>}
      {legend && cabinet && <div className="actions">
        <a className="button" href={`/api/projects/${session.project.id}/pdf?location=${cabinet.id}&legend=${legend.id}`} download>{T.legendPdf}</a>
        {table && <button onClick={() => download(`${session.project.name}-${legend.name}-${cabinet.name}`, table)}>{T.csvExport}</button>}
      </div>}
      {table && (table.rows.length === 0 ? <p className="muted">{T.noRows}</p> : <table className="grid" aria-label={legend!.name}><thead><tr>{table.columns.map((c) => <th key={c.label}>{c.label}</th>)}</tr></thead>
        <tbody>{table.rows.slice(0, SHOWN).map((r, row) => <tr key={table.devices[row]}>{r.cells.map((c, k) => {
          const field = columns[k]!.field;
          const editable = (DEVICE_DATA as readonly string[]).includes(field);
          const tag = snap.project.devices.get(table.devices[row]!)?.tag.value ?? '';
          return <td key={field}>{editable ? edit(table.devices[row]!, tag, field as DeviceData, LEGEND_FIELD_NAMES[field]) : c}</td>;
        })}</tr>)}</tbody></table>)}
    </>
  );
}
