import { useState } from 'react';
import { T, validFormat } from '@voltaro/shared';

interface Props { readOnly: boolean; format: string; start: number | null; fallback: string; onFormat: (value: string) => void; onStart: (value: number | null) => void }

export function NumberingFields({ readOnly, format, start, fallback, onFormat, onStart }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const [from, setFrom] = useState<string | null>(null);
  const invalid = draft !== null && draft !== '' && !validFormat(draft);
  return (
    <>
      <label className="plain">{T.numberFormat}<input value={draft ?? format} placeholder={fallback} readOnly={readOnly} maxLength={60}
        onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        onBlur={() => { if (draft !== null && !invalid && draft !== format) { onFormat(draft.trim()); setDraft(null); } }} /></label>
      {invalid && <p className="hint">{T.invalidFormat}</p>}
      <label className="plain">{T.numberStart}<input type="number" min={0} value={from ?? start ?? ''} placeholder="1" readOnly={readOnly}
        onChange={(e) => setFrom(e.target.value)} onBlur={() => { if (from !== null) onStart(from === '' ? null : Math.max(0, Math.trunc(Number(from)))); setFrom(null); }} /></label>
      <p className="muted">{T.numberHint}</p>
    </>
  );
}
