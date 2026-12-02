import { useEffect, useMemo, useRef, useState } from 'react';
import { searchProject, T, type Id, type SearchHit } from '@voltaro/shared';
import type { Snapshot } from './session';

interface Props {
  snap: Snapshot;
  /** Schrank der offenen Seite: Seine Treffer stehen bei Gleichstand zuerst. */
  locationId: Id | undefined;
  onPick: (hit: SearchHit) => void;
  onClose: () => void;
}

/** Schnellsuche (Strg+K): tippen, mit ↑/↓ wählen, Enter springt, Esc schliesst. */
export function SearchDialog({ snap, locationId, onPick, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  useEffect(() => { ref.current?.showModal(); }, []);
  const hits = useMemo(() => searchProject(snap.project, query, locationId ? { locationId } : {}), [snap.project, query, locationId]);
  const pick = (hit: SearchHit | undefined) => { if (!hit) return; ref.current?.close(); onPick(hit); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(hits.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(hits[active]); }
    // Esc schliesst sofort, auch mit Text im Feld.
    else if (e.key === 'Escape') { e.preventDefault(); ref.current?.close(); }
  };
  const option = (i: number) => `search-hit-${i}`;
  return (
    <dialog ref={ref} className="search" onClose={onClose} aria-label={T.search}>
      <input autoFocus type="text" aria-label={T.search} placeholder={T.searchHint} value={query} onKeyDown={onKey}
        role="combobox" aria-expanded={hits.length > 0} aria-controls="search-hits" aria-activedescendant={hits.length ? option(active) : undefined}
        onChange={(e) => { setQuery(e.target.value); setActive(0); }} />
      {query.trim() && !hits.length && <p className="search-empty">{T.searchEmpty}</p>}
      <ul id="search-hits" role="listbox" aria-label={T.search}>
        {hits.map((hit, i) => (
          <li key={`${hit.kind}${i}`} id={option(i)} role="option" aria-selected={i === active} className={i === active ? 'active' : ''}
            onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); pick(hit); }}>
            <span className="search-kind">{T.searchKinds[hit.kind]}</span>
            <strong>{hit.text}</strong>
            {hit.detail && <span className="search-detail">{hit.detail}</span>}
            {hit.where && <span className="search-where">{hit.where}</span>}
          </li>))}
      </ul>
    </dialog>
  );
}
