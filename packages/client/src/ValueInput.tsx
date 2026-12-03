import { useState } from 'react';

/** Eingabe, die erst beim Verlassen oder mit der Eingabetaste speichert. */
export function ValueInput({ label, value, readOnly, onSave, conflict, placeholder, maxLength = 200 }: { label: string; value: string; readOnly: boolean; onSave: (value: string) => void; conflict?: boolean; placeholder?: string | undefined; maxLength?: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <input aria-label={label} className={conflict ? 'conflict' : ''} value={draft ?? value} readOnly={readOnly} maxLength={maxLength} placeholder={placeholder}
    onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    onBlur={() => { if (draft !== null && draft !== value) onSave(draft.trim()); setDraft(null); }} />;
}
