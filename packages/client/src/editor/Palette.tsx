import { useState } from 'react';
import { deleteMacro, LIBRARY, readMacros, symbolFragment, T, type Fragment } from '@voltaro/shared';
import type { ProjectSession } from '../session';
import { Shapes } from './elements';
import type { Tool } from './usePage';

export function Palette({ session, tool, onPick }: { session: ProjectSession; tool: Tool; onPick: (fragment: Fragment, label: string) => void }) {
  const [query, setQuery] = useState('');
  const match = (text: string) => query.toLowerCase().split(/\s+/).every((w) => text.toLowerCase().includes(w));
  const symbols = LIBRARY.filter((s) => match(`${s.name} ${s.category} ${s.letter}`));
  const categories = [...new Set(symbols.map((s) => s.category))];
  const macros = readMacros(session.doc).filter((m) => match(m.name));
  const item = (key: string, label: string, fragment: Fragment, icon?: React.ReactNode) => (
    <button key={key} className={tool.name === 'place' && tool.label === label ? 'symbol active' : 'symbol'} onClick={() => onPick(fragment, label)}>{icon}<span>{label}</span></button>
  );
  return (
    <aside className="palette" aria-label={T.symbols}>
      <input type="search" aria-label={T.searchSymbols} placeholder={T.searchSymbols} value={query} onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && symbols[0]) { onPick(symbolFragment(symbols[0]), symbols[0].name); e.currentTarget.blur(); } }} />
      {macros.length > 0 && <><h3>{T.macros}</h3>{macros.map((m) => <div className="macro" key={m.id}>{item(m.id, m.name, m.fragment)}<button aria-label={`${T.delete} ${m.name}`} onClick={() => deleteMacro(session.doc, session.ctx, m.id)}>×</button></div>)}</>}
      {categories.map((c) => <div key={c}><h3>{c}</h3>{symbols.filter((s) => s.category === c).map((s) => item(s.id, s.name, symbolFragment(s),
        <svg viewBox="-1500 -1100 3000 2200" aria-hidden="true" stroke="currentColor" fill="none"><Shapes shapes={s.geometry} /></svg>))}</div>)}
      <p className="muted">{T.unverified}</p>
    </aside>
  );
}
