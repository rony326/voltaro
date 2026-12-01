import { useState } from 'react';
import {
  deviceBox, hash, importSvg, LIBRARY, newId, snap, symbolFunction, symbolSchema, T, type Dir, type Pin, type Pt, type SymbolShape as Shape, type SymbolDef, type SymbolFunction,
} from '@voltaro/shared';
import { api, errorText } from './api';
import { Shapes } from './editor/elements';
import { viewBox } from './editor/Palette';
import type { LibraryInfo } from './Libraries';
import type { ProjectSession } from './session';

type Draw = 'line' | 'rect' | 'circle' | 'text' | 'pin';
const AREA = 6000, FINE = 50;
const ROLES: SymbolFunction[] = ['other', 'coil', 'contact', 'terminal', 'link', 'view'];

interface Draft { key: string; name: string; category: string; letter: string; role: SymbolFunction; geometry: Shape[]; pins: Pin[]; labels: boolean; source: string; license: string; author: string }
const empty = (): Draft => ({ key: hash(newId()), name: '', category: 'Eigene Symbole', letter: 'K', role: 'other', geometry: [], pins: [], labels: false, source: 'Eigene Zeichnung', license: 'proprietär', author: '' });

/** Die Funktion steckt im Bibliotheksteil der Kennung, damit die Auswertung sie kennt. */
const symbolId = (d: Draft) => `eigen${d.role === 'other' ? '' : `-${d.role}`}:${d.key}`;
const build = (d: Draft): SymbolDef => ({
  format: 1, id: symbolId(d), version: 1, name: d.name.trim(), category: d.category.trim(), letter: d.letter.trim(), geometry: d.geometry, pins: d.pins, ...(d.labels ? { pinLabels: 'none' as const } : {}),
  tagAt: { at: [Math.min(0, ...d.geometry.flatMap((s) => (s.t === 'line' ? s.pts.map((p) => p[0]) : s.t === 'circle' ? [s.c[0] - s.r] : []))) - 100, 0], anchor: 'end' },
  source: d.source, license: d.license, author: d.author, review: 'unverified',
});

export function SymbolEditor({ libraries, onSaved, session }: { libraries: LibraryInfo[]; onSaved: () => Promise<void>; session: ProjectSession }) {
  const [draft, setDraft] = useState<Draft>(empty);
  const [library, setLibrary] = useState('');
  const [tool, setTool] = useState<Draw>('line');
  const [points, setPoints] = useState<Pt[]>([]);
  const [text, setText] = useState('Text');
  const [pinName, setPinName] = useState('');
  const [direction, setDirection] = useState<Dir>('up');
  const [required, setRequired] = useState(false);
  const [scale, setScale] = useState('1');
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [box, setBox] = useState({ top: '', bottom: '', left: '', right: '' });
  const [search, setSearch] = useState('');
  const target = libraries.find((l) => l.id === library) ?? libraries[0];
  const update = (patch: Partial<Draft>) => { setDraft((d) => ({ ...d, ...patch })); setMessage(null); };

  const symbol = build({ ...draft, name: draft.name || 'x', category: draft.category || 'x' });
  const view = draft.geometry.length || draft.pins.length ? viewBox(symbol).split(' ').map(Number) : null;
  // Mindestens 60 × 60 mm, grössere Symbole ganz sichtbar.
  const extent = view ? Math.max(AREA, 2 * Math.max(Math.abs(view[0]!), Math.abs(view[1]!), Math.abs(view[0]! + view[2]!), Math.abs(view[1]! + view[3]!))) : AREA;

  const click = (e: React.MouseEvent<SVGSVGElement>) => {
    const matrix = e.currentTarget.getScreenCTM()!.inverse();
    const raw = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix);
    const grid = tool === 'pin' ? 250 : FINE;
    const at: Pt = [snap(raw.x, grid), snap(raw.y, grid)];
    if (tool === 'pin') {
      const name = pinName.trim() || String(draft.pins.length + 1);
      let id = draft.role === 'terminal' || draft.role === 'link' ? String(draft.pins.length + 1) : name.slice(0, 40);
      while (draft.pins.some((p) => p.id === id)) id = `${id}-`;
      update({ pins: [...draft.pins, { id, name, x: at[0], y: at[1], dir: direction, required }] });
      setPinName('');
    } else if (tool === 'text') { if (text.trim()) update({ geometry: [...draft.geometry, { t: 'text', at, text: text.trim(), size: 250, anchor: 'middle' }] }); }
    else if (tool === 'line') {
      if (e.detail === 2) { if (points.length > 1) update({ geometry: [...draft.geometry, { t: 'line', pts: points }] }); setPoints([]); }
      else setPoints([...points, at]);
    } else if (!points.length) setPoints([at]);
    else {
      const a = points[0]!;
      if (tool === 'rect') update({ geometry: [...draft.geometry, { t: 'line', closed: true, pts: [a, [at[0], a[1]], at, [a[0], at[1]]] }] });
      else { const r = Math.round(Math.hypot(at[0] - a[0], at[1] - a[1])); if (r > 0) update({ geometry: [...draft.geometry, { t: 'circle', c: a, r }] }); }
      setPoints([]);
    }
  };

  const svg = async (file: File) => {
    try {
      if (file.size > 500_000) throw new Error('Datei zu gross');
      const result = importSvg(await file.text(), Number(scale) || 1);
      update({ geometry: [...draft.geometry, ...result.shapes].slice(0, 500), source: `SVG-Import: ${file.name}`.slice(0, 200) });
      if (result.skipped.length) setMessage({ text: `${T.skipped}: ${result.skipped.join(', ')}`, error: false });
    } catch (e) { setMessage({ text: errorText(e), error: true }); }
  };
  const generate = () => {
    const names = (v: string) => v.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 100);
    const made = deviceBox({ id: symbolId(draft), name: draft.name.trim() || T.deviceBoxTool, category: draft.category, letter: draft.letter, top: names(box.top), bottom: names(box.bottom), left: names(box.left), right: names(box.right) });
    update({ geometry: made.geometry, pins: made.pins, labels: true, name: made.name });
  };
  const save = async () => {
    const parsed = symbolSchema.safeParse(build(draft));
    if (!parsed.success) { setMessage({ text: `${T.invalidSymbol} (${parsed.error.issues[0]!.path.join('.')})`, error: true }); return; }
    try {
      const { version } = await api<{ version: number }>('PUT', `/libraries/${target!.id}/symbols`, parsed.data);
      setMessage({ text: T.savedVersion(version), error: false });
      await onSaved();
    } catch (e) { setMessage({ text: errorText(e), error: true }); }
  };
  /** Vorhandene Symbole als Ausgangspunkt: aus dem Projekt oder der Grundbibliothek, bei eigenen unter gleicher Kennung. */
  const open = (s: SymbolDef) => {
    const own = /^eigen(-\w+)?:/.test(s.id);
    update({ key: own ? s.id.split(':')[1]! : hash(newId()), name: s.name, category: s.category, letter: s.letter, role: symbolFunction(s), geometry: s.geometry, pins: s.pins, labels: s.pinLabels === 'none', source: s.source, license: s.license, author: s.author });
    setSearch('');
  };
  const sources = search ? LIBRARY.filter((s) => s.name.toLowerCase().includes(search.toLowerCase())).slice(0, 8) : [];
  const fromLibrary = async () => {
    if (!target) return;
    const found = await api<{ symbols: SymbolDef[] }>('GET', `/libraries/${target.id}/symbols?q=${encodeURIComponent(search)}`);
    if (found.symbols[0]) open(found.symbols[0]);
  };

  return (
    <details className="editor-box"><summary>{T.symbolEditor}</summary>
      {!target ? <p className="muted">{T.chooseLibrary}</p> : <>
        <div className="row">
          <label className="plain">{T.library}<select aria-label={`${T.symbolEditor}: ${T.library}`} value={target.id} onChange={(e) => setLibrary(e.target.value)}>{libraries.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
          <button onClick={() => { update(empty()); setPoints([]); }}>{T.newSymbol}</button>
          <input aria-label={T.editSymbol} placeholder={T.editSymbol} value={search} onChange={(e) => setSearch(e.target.value)} />
          <button disabled={!search} onClick={() => void fromLibrary()}>{T.editSymbol}</button>
          {sources.map((s) => <button key={s.id} onClick={() => open(s)}>{s.name}</button>)}
        </div>
        <div className="fields">
          <label className="plain">{T.symbolName}<input value={draft.name} maxLength={100} onChange={(e) => update({ name: e.target.value })} /></label>
          <label className="plain">{T.category}<input value={draft.category} maxLength={200} onChange={(e) => update({ category: e.target.value })} /></label>
          <label className="plain">{T.letters}<input value={draft.letter} maxLength={3} onChange={(e) => update({ letter: e.target.value.toUpperCase() })} /></label>
          <label className="plain">{T.symbolRole}<select value={draft.role} onChange={(e) => update({ role: e.target.value as SymbolFunction })}>{ROLES.map((r) => <option key={r} value={r}>{T.roleNames[r]}</option>)}</select></label>
        </div>
        <div className="toolbar" role="toolbar">{(['line', 'rect', 'circle', 'text', 'pin'] as const).map((t) => <button key={t} aria-pressed={tool === t} onClick={() => { setTool(t); setPoints([]); }}>{{ line: T.toolLine, rect: T.toolRect, circle: T.toolCircle, text: T.toolLabel, pin: T.toolPin }[t]}</button>)}
          <button disabled={!draft.geometry.length && !draft.pins.length} onClick={() => update(tool === 'pin' ? { pins: draft.pins.slice(0, -1) } : { geometry: draft.geometry.slice(0, -1) })}>{T.undoLast}</button></div>
        <p className="muted">{T.toolHint}</p>
        <div className="symbol-editor">
          <svg className="drawing-area" data-testid="symbol-canvas" viewBox={`${-extent / 2} ${-extent / 2} ${extent} ${extent}`} stroke="currentColor" fill="none" onClick={click}>
            <defs><pattern id="symbol-grid" x={-125} y={-125} width={250} height={250} patternUnits="userSpaceOnUse"><circle cx={125} cy={125} r={extent / 500} fill="#b8c0b9" stroke="none" /></pattern></defs>
            <rect x={-extent / 2} y={-extent / 2} width={extent} height={extent} fill="url(#symbol-grid)" stroke="none" />
            <path d={`M -200 0 H 200 M 0 -200 V 200`} stroke="#c0392b" strokeWidth={15} />
            <Shapes shapes={draft.geometry} />
            {draft.pins.map((p) => <g key={p.id} data-testid="symbol-pin"><circle cx={p.x} cy={p.y} r={90} stroke="#0b6bcb" strokeWidth={30} /><text x={p.x + 130} y={p.y - 60} fontSize={220} fill="#0b6bcb" stroke="none">{p.name}</text></g>)}
            {points.length > 0 && <polyline points={points.map((p) => p.join(',')).join(' ')} stroke="#0b6bcb" strokeWidth={30} strokeDasharray="100 60" />}
            {points.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={50} fill="#0b6bcb" stroke="none" />)}
          </svg>
          <div className="side-panel">
            {tool === 'text' && <label className="plain">{T.textContent}<input value={text} maxLength={200} onChange={(e) => setText(e.target.value)} /></label>}
            {tool === 'pin' && <>
              <label className="plain">{T.pinNameLabel}<input value={pinName} maxLength={40} onChange={(e) => setPinName(e.target.value)} /></label>
              <label className="plain">{T.pinDirection}<select value={direction} onChange={(e) => setDirection(e.target.value as Dir)}>{(['up', 'down', 'left', 'right'] as const).map((d) => <option key={d} value={d}>{T.dirNames[d]}</option>)}</select></label>
              <label className="check"><input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} /> {T.required}</label>
            </>}
            <h3>{T.drawnParts}</h3>
            <ul className="list parts">
              {draft.pins.map((p) => <li key={p.id}><span>{T.toolPin} {p.name} <span className="muted">{T.dirNames[p.dir]}</span></span><button aria-label={`${T.remove} ${T.toolPin} ${p.name}`} onClick={() => update({ pins: draft.pins.filter((x) => x !== p) })}>×</button></li>)}
              {draft.geometry.map((s, i) => <li key={i}><span>{s.t === 'line' ? (s.closed ? T.toolRect : T.toolLine) : s.t === 'text' ? `${T.toolLabel} ${s.text}` : T.toolCircle}</span><button aria-label={`${T.remove} ${i + 1}`} onClick={() => update({ geometry: draft.geometry.filter((_x, k) => k !== i) })}>×</button></li>)}
            </ul>
            <label className="plain">{T.svgScale}<input value={scale} onChange={(e) => setScale(e.target.value)} /></label>
            <label className="plain">{T.importSvgFile}<input type="file" accept=".svg,image/svg+xml" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void svg(f); }} /></label>
          </div>
        </div>
        <details><summary>{T.deviceBoxTool}</summary>
          <div className="fields">{(['top', 'bottom', 'left', 'right'] as const).map((k) => { const label = { top: T.pinsTop, bottom: T.pinsBottom, left: T.pinsLeft, right: T.pinsRight }[k]; return <label className="plain" key={k}>{label} <span className="muted">{T.onePerLine}</span><textarea aria-label={label} rows={4} value={box[k]} onChange={(e) => setBox((b) => ({ ...b, [k]: e.target.value }))} /></label>; })}</div>
          <button onClick={generate}>{T.deviceBoxTool}</button>
        </details>
        {message && <p className={message.error ? 'alert' : 'hint'} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
        <button className="primary" disabled={!draft.name.trim() || session.getSnapshot().status !== 'connected'} onClick={() => void save()}>{T.saveSymbol}</button>
      </>}
    </details>
  );
}
