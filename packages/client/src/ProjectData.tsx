import { useRef, useState, useSyncExternalStore } from 'react';
import {
  DEFAULT_TITLE, FIELD_LABELS, FIELDS, fieldSettingKey, LOGO_MAX_CHARS, newEntryKey, parseLogo, parseQrUrl, QR_URL_MAX, qrUrlKey, readCustomFields, readField, readLogo, readRevisions, setSetting, T, titleSchema, titleTemplate,
  type Id, type Logo, type TitleCell,
} from '@voltaro/shared';
import type { ProjectSession } from './session';
import { ValueInput } from './ValueInput';
import { WireColors } from './WireColors';

/** Verkleinert das Bild und erzeugt zusätzlich eine Graustufenfassung für den Schwarzweiss-Druck. */
async function prepareLogo(file: File): Promise<Logo | null> {
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 10_000_000) return null;
  const bitmap = await createImageBitmap(file);
  for (let limit = 900; limit >= 100; limit = Math.floor(limit * 0.7)) {
    const scale = Math.min(1, limit / bitmap.width, limit / 2 / bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/png');
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const grey = Math.round(0.299 * pixels.data[i]! + 0.587 * pixels.data[i + 1]! + 0.114 * pixels.data[i + 2]!);
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = grey;
    }
    ctx.putImageData(pixels, 0, 0);
    const gray = canvas.toDataURL('image/png');
    if (data.length <= LOGO_MAX_CHARS && gray.length <= LOGO_MAX_CHARS) return parseLogo({ data, gray, width: canvas.width, height: canvas.height });
  }
  return null;
}

export function ProjectData({ session, colorFocus }: { session: ProjectSession; colorFocus?: Id | null }) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  useSyncExternalStore(session.main.subscribe, session.main.getRevision);
  const { readOnly } = snap;
  const doc = session.doc;
  const set = (key: string, value: unknown) => session.run(() => setSetting(doc, session.ctx, key, value));
  const [scope, setScope] = useState<Id>('');
  const [custom, setCustom] = useState('');
  const [revision, setRevision] = useState({ index: '', date: new Date().toLocaleDateString('de-CH'), text: '', by: '' });
  const [error, setError] = useState<string | null>(null);
  const [qrError, setQrError] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const cabinets = snap.tree.plants.flatMap((p) => p.locations.map((l) => ({ id: l.id, name: `${p.tag.value}${l.tag.value} ${l.name.value}` })));
  const customs = readCustomFields(doc);
  const fields: [string, string][] = [...FIELDS.map((f): [string, string] => [f, FIELD_LABELS[f]]), ...customs.map((c): [string, string] => [`custom-${c.id}`, c.label])];
  const logo = readLogo(doc);
  const template = titleTemplate(doc);
  const revisions = readRevisions(doc, scope || null);
  const saveTemplate = (next: TitleCell[]) => { if (titleSchema.safeParse(next).success) { setError(null); set('titleBlock', next); } else setError(T.templateInvalid); };
  const cellInput = (i: number, key: keyof TitleCell, label: string, factor = 1) => (
    <ValueInput label={`${label} ${i + 1}`} value={String(typeof template[i]![key] === 'number' ? (template[i]![key]) / factor : template[i]![key])} readOnly={readOnly}
      onSave={(v) => saveTemplate(template.map((c, k) => (k === i ? { ...c, [key]: typeof c[key] === 'number' ? Math.round(Number(v) * factor) : v } : c)))} />
  );

  return (
    <>
      <label className="plain">{T.scope}<select aria-label={T.scope} value={scope} onChange={(e) => { setScope(e.target.value); setQrError(false); }}><option value="">{T.wholeProject}</option>{cabinets.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <section aria-label={T.projectFields}><h3>{scope ? T.cabinetFields : T.projectFields}</h3>
        <div className="fields">{fields.map(([key, label]) => (
          <label className="plain" key={`${scope}${key}`}>{label}
            <ValueInput label={label} value={readField(doc, key, scope || null)} readOnly={readOnly} onSave={(v) => set(fieldSettingKey(key, scope || null), v || null)} />
            {scope && !readField(doc, key, scope) && readField(doc, key) && <span className="muted">{T.likeProject}: {readField(doc, key)}</span>}
          </label>))}
        </div>
        {scope && <label className="plain" key={`${scope}qr`}>{T.qrUrl}
          <ValueInput label={T.qrUrl} value={(() => { const raw: unknown = doc.getMap('settings').get(qrUrlKey(scope)); return typeof raw === 'string' ? raw : ''; })()} readOnly={readOnly} maxLength={QR_URL_MAX} placeholder="https://"
            onSave={(v) => { const url = parseQrUrl(v); setQrError(Boolean(v) && !url); if (!v || url) set(qrUrlKey(scope), url); }} />
          <span className="muted">{T.qrUrlHint}</span>
          {qrError && <span className="alert" role="alert">{T.qrUrlInvalid}</span>}
        </label>}
        {!scope && !readOnly && <>
          <form className="row" onSubmit={(e) => { e.preventDefault(); set(newEntryKey('custom'), { label: custom.trim() }); setCustom(''); }}><input aria-label={T.newField} placeholder={T.newField} required maxLength={60} value={custom} onChange={(e) => setCustom(e.target.value)} /><button>{T.add}</button></form>
          {customs.map((c) => <button key={c.id} onClick={() => set(`custom:${c.id}`, { label: c.label, deletedAt: Date.now() })}>{T.remove}: {c.label}</button>)}
        </>}
      </section>

      <section aria-label={T.revisions}><h3>{T.revisions}</h3>
        <table className="grid"><thead><tr><th>{T.revisionIndex}</th><th>{T.revisionDate}</th><th>{T.revisionText}</th><th>{T.revisionBy}</th><th /></tr></thead>
          <tbody>{revisions.map((r) => <tr key={r.id}><td>{r.index}</td><td>{r.date}</td><td>{r.text}{scope && r.location === null && <span className="muted"> ({T.wholeProject})</span>}</td><td>{r.by}</td>
            <td>{!readOnly && <button aria-label={`${T.delete} ${r.index}`} onClick={() => { const { id, ...value } = r; set(`rev:${id}`, { ...value, deletedAt: Date.now() }); }}>×</button>}</td></tr>)}</tbody></table>
        {!readOnly && <form className="row" onSubmit={(e) => { e.preventDefault(); set(newEntryKey('rev'), { ...revision, location: scope || null }); setRevision((r) => ({ ...r, index: '', text: '' })); }}>
          {(['index', 'date', 'text', 'by'] as const).map((k) => { const label = { index: T.revisionIndex, date: T.revisionDate, text: T.revisionText, by: T.revisionBy }[k]; return <input key={k} aria-label={label} placeholder={label} required={k === 'index' || k === 'text'} maxLength={{ index: 20, date: 30, text: 500, by: 100 }[k]} value={revision[k]} onChange={(e) => setRevision((r) => ({ ...r, [k]: e.target.value }))} />; })}
          <button>{T.addRevision}</button></form>}
      </section>

      {!scope && <>
        <WireColors session={session} focus={colorFocus ?? null} />
        <section aria-label={T.logo}><h3>{T.logo}</h3>
          {logo && <img className="logo-preview" src={logo.data} alt={T.logo} />}
          {!readOnly && <div className="actions">
            <button onClick={() => file.current?.click()}>{T.uploadLogo}</button>
            {logo && <button onClick={() => set('logo', null)}>{T.removeLogo}</button>}
            <input ref={file} type="file" hidden accept="image/png,image/jpeg" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void prepareLogo(f).then((l) => { if (l) { setError(null); set('logo', l); } else setError(T.logoInvalid); }).catch(() => setError(T.logoInvalid)); }} />
          </div>}
          <p className="muted">{T.logoHint}</p>
        </section>
        {error && <p className="alert" role="alert">{error}</p>}
        <details><summary>{T.titleBlock}</summary>
          <p className="muted">{T.templateHint}</p>
          <table className="grid title-cells"><thead><tr><th>{T.cellLabel}</th><th>{T.cellContent}</th><th>{T.column}</th><th>{T.columnWidth}</th><th>{T.rowTop}</th><th>{T.rowHeight}</th><th /></tr></thead>
            <tbody>{template.map((_c, i) => <tr key={`${i}-${template.length}`}><td>{cellInput(i, 'label', T.cellLabel)}</td><td>{cellInput(i, 'value', T.cellContent)}</td><td>{cellInput(i, 'x', T.column)}</td><td>{cellInput(i, 'w', T.columnWidth)}</td><td>{cellInput(i, 'y', T.rowTop, 100)}</td><td>{cellInput(i, 'h', T.rowHeight, 100)}</td>
              <td>{!readOnly && template.length > 1 && <button aria-label={`${T.delete} ${i + 1}`} onClick={() => saveTemplate(template.filter((_x, k) => k !== i))}>×</button>}</td></tr>)}</tbody></table>
          {!readOnly && <div className="actions">
            <button onClick={() => saveTemplate([...template, { x: 0, w: 100, y: 0, h: 700, label: T.newField, value: '', size: 250 }])}>{T.addCell}</button>
            <button onClick={() => set('titleBlock', DEFAULT_TITLE)}>{T.resetTemplate}</button>
          </div>}
        </details>
      </>}
    </>
  );
}
