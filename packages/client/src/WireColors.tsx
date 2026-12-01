import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  applyColorTemplate, COLOR_PATTERN, combine, createWireColor, deleteWireColor, MAX_COLOR_CODE, moveWireColor, readWireCodes, setPlain, setWireCodes, sortedWireColors, T,
  updateWireColor, WireColorError, type Id,
} from '@voltaro/shared';
import type * as Y from 'yjs';
import { MvField } from './MvField';
import type { ProjectSession, Snapshot } from './session';
import { ValueInput } from './ValueInput';

/**
 * Farbe als `#rrggbb` in Kleinbuchstaben. Geschrieben wird erst, wenn die Auswahl abgeschlossen ist. `onClear`: Die Farbe
 * ist wahlfrei. Ungesetzt zeigt die Auswahl Schwarz und meldet dessen Bestätigung nicht, darum setzt ein Knopf Schwarz.
 */
function ColorField({ label, value, readOnly, onChange, onClear }: { label: string; value: string | null; readOnly: boolean; onChange: (color: string) => void; onClear?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(onChange);
  latest.current = onChange;
  // Dasselbe Element bleibt bestehen, damit der Zuhörer auch für jede weitere Wahl gilt; der Wert folgt dem Dokument.
  useEffect(() => {
    const el = input.current!;
    const changed = () => { const v = el.value.toLowerCase(); if (COLOR_PATTERN.test(v)) latest.current(v); };
    el.addEventListener('change', changed);
    return () => el.removeEventListener('change', changed);
  }, []);
  useEffect(() => { input.current!.value = value ?? '#000000'; }, [value]);
  return (
    <div className="color-field">
      <input ref={input} type="color" aria-label={label} defaultValue={value ?? '#000000'} disabled={readOnly} className={value ? '' : 'unset'} />
      {onClear && (value
        ? <button type="button" disabled={readOnly} onClick={onClear}>{T.noColor}</button>
        : <button type="button" disabled={readOnly} onClick={() => onChange('#000000')}>{T.setBlack}</button>)}
    </div>
  );
}

interface SelectProps {
  session: ProjectSession; snap: Snapshot; doc: Y.Doc; label: string;
  target: { kind: 'potentials'; id: Id; freeField: 'color' } | { kind: 'connections'; id: Id; freeField: 'lineColor' };
  colorId: Id | null; free: string | null;
}

/**
 * Wahl aus der Farbtabelle für ein Potenzial oder eine Leitung. Ein freier Altwert erscheint als «eigene Farbe»;
 * neu setzen lässt er sich nicht. «keine» leert Verweis und Altwert in einem Rückgängig-Schritt.
 */
export function ColorSelect({ session, snap, doc, label, target: { kind, id, freeField }, colorId, free }: SelectProps) {
  const entries = sortedWireColors(snap.index);
  const missing = colorId !== null && !entries.some((c) => c.id === colorId);
  const own = !colorId && Boolean(free);
  const set = (field: string, value: Id | null) => setPlain(doc, session.ctx, { kind, id, field }, value);
  const choose = (value: string) => session.run(() => (value ? set('colorId', value) : combine(T.chooseColor, set('colorId', null), set(freeField, null))));
  return (
    <label className="plain">{label}
      <select aria-label={label} value={colorId ?? (own ? 'own' : '')} disabled={snap.readOnly} onChange={(e) => choose(e.target.value)}>
        <option value="">{T.noColorChoice}</option>
        {own && <option value="own" disabled>{T.ownColor}</option>}
        {missing && <option value={colorId} disabled>{T.deletedColor}</option>}
        {entries.map((c) => <option key={c.id} value={c.id}>{T.colorOption(c.code.value, c.usage)}</option>)}
      </select>
    </label>
  );
}

/** Farbtabelle des Projekts. `focus`: Eintrag, zu dem ein Prüfhinweis geführt hat. */
export function WireColors({ session, focus }: { session: ProjectSession; focus: Id | null }) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  useSyncExternalStore(session.main.subscribe, session.main.getRevision);
  const [draft, setDraft] = useState({ code: '', color: '#000000', usage: '' });
  const [error, setError] = useState<string | null>(null);
  const marked = useRef<HTMLTableRowElement>(null);
  // Erst im nächsten Bild: Der Dialog wird nach seinem Inhalt geöffnet.
  useEffect(() => {
    if (!focus) return;
    const frame = requestAnimationFrame(() => marked.current?.scrollIntoView({ block: 'center' }));
    return () => cancelAnimationFrame(frame);
  }, [focus]);
  const { readOnly } = snap;
  const doc = session.doc;
  const colors = sortedWireColors(snap.index);
  /** Abgelehnte Eingaben werden gezeigt; alles andere ist ein Fehler im Programm. */
  const attempt = (change: () => void) => {
    try { change(); setError(null); } catch (e) { if (!(e instanceof WireColorError)) throw e; setError(e.message); }
  };
  const update = (id: Id, patch: Parameters<typeof updateWireColor>[3]) => attempt(() => session.run(() => updateWireColor(doc, session.ctx, id, patch)));
  const move = (id: Id, before: Id | null) => session.run(() => moveWireColor(doc, session.ctx, id, before));

  return (
    <section aria-label={T.colorTable}><h3>{T.colorTable}</h3>
      <p className="muted">{T.colorUsageHint}</p>
      <label className="check"><input type="checkbox" checked={readWireCodes(doc)} disabled={readOnly} onChange={(e) => session.run(() => setWireCodes(doc, session.ctx, e.target.checked))} /> {T.wireCodes}</label>
      {colors.length > 0 && <div className="table-scroll"><table className="grid wire-colors">
        <thead><tr><th>{T.colorCode}</th><th>{T.color}</th><th>{T.secondColor}</th><th>{T.colorUsage}</th><th /></tr></thead>
        <tbody>{colors.map((c, i) => (
          <tr key={c.id} ref={c.id === focus ? marked : undefined} aria-label={c.code.value} aria-current={c.id === focus || undefined}>
            <td><MvField session={session} handle={session.main} peers={snap.peers} issues={snap.issues} readOnly={readOnly} kind="wireColors" id={c.id} field="code" value={c.code} bare required maxLength={MAX_COLOR_CODE} /></td>
            <td><ColorField label={T.color} value={c.color || null} readOnly={readOnly} onChange={(color) => update(c.id, { color })} /></td>
            <td><ColorField label={T.secondColor} value={c.color2} readOnly={readOnly} onChange={(color2) => update(c.id, { color2 })} onClear={() => update(c.id, { color2: null })} /></td>
            <td><ValueInput label={T.colorUsage} value={c.usage} readOnly={readOnly} onSave={(usage) => update(c.id, { usage })} /></td>
            <td className="actions-cell">
              <button aria-label={T.up} title={T.up} disabled={readOnly || i === 0} onClick={() => move(c.id, colors[i - 1]!.id)}>↑</button>
              <button aria-label={T.down} title={T.down} disabled={readOnly || i === colors.length - 1} onClick={() => move(c.id, colors[i + 2]?.id ?? null)}>↓</button>
              <button aria-label={T.delete} title={T.delete} disabled={readOnly} onClick={() => session.remove(T.deletedNamed(c.code.value), () => deleteWireColor(doc, session.ctx, c.id))}>×</button>
            </td>
          </tr>))}
        </tbody>
      </table></div>}
      {!readOnly && <form className="row" onSubmit={(e) => {
        e.preventDefault();
        attempt(() => { if (session.insert(() => createWireColor(doc, session.ctx, draft))) setDraft({ code: '', color: '#000000', usage: '' }); });
      }}>
        <input aria-label={T.newColorCode} placeholder={T.newColorCode} required maxLength={MAX_COLOR_CODE} value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} />
        <input type="color" aria-label={T.newColorValue} value={draft.color} onChange={(e) => setDraft({ ...draft, color: e.target.value })} />
        <input aria-label={T.newColorUsage} placeholder={T.newColorUsage} maxLength={200} value={draft.usage} onChange={(e) => setDraft({ ...draft, usage: e.target.value })} />
        <button>{T.addColor}</button>
      </form>}
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="actions"><button disabled={readOnly} onClick={() => session.run(() => applyColorTemplate(doc, session.ctx))}>{T.applyColorTemplate}</button></div>
    </section>
  );
}
