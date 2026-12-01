import { useEffect, useState } from 'react';
import { deleteMacro, deviceBox, DMX4ALL_LIBRARY, KNX_LIBRARY, LIBRARY, LOXONE_LIBRARY, newId, POWER_LIBRARY, readMacros, symbolFragment, T, SIEMENS_LIBRARY, TERMINAL_BLOCKS, WAGO_LIBRARY, WAVESHARE_LIBRARY, type Fragment, type SymbolDef } from '@voltaro/shared';
import { api, errorText } from '../api';
import type { LibraryInfo } from '../Libraries';
import type { ProjectSession } from '../session';
import { Shapes } from './elements';
import type { Tool } from './usePage';

const BUILT_IN: Record<string, { name: string; symbols: SymbolDef[] }> = {
  basis: { name: T.basicLibrary, symbols: LIBRARY }, knx: { name: T.knxLibrary, symbols: KNX_LIBRARY }, loxone: { name: T.loxoneLibrary, symbols: LOXONE_LIBRARY },
  power: { name: T.powerLibrary, symbols: POWER_LIBRARY }, dmx4all: { name: T.dmx4allLibrary, symbols: DMX4ALL_LIBRARY }, waveshare: { name: T.waveshareLibrary, symbols: WAVESHARE_LIBRARY }, siemens: { name: T.siemensLibrary, symbols: SIEMENS_LIBRARY },
  wago: { name: T.wagoLibrary, symbols: WAGO_LIBRARY },
};

/** Ausschnitt, der das ganze Symbol zeigt. */
export function viewBox(symbol: SymbolDef): string {
  const points = [...symbol.geometry.flatMap((s) => (s.t === 'line' ? s.pts : s.t === 'text' ? [s.at] : [[s.c[0] - s.r, s.c[1] - s.r], [s.c[0] + s.r, s.c[1] + s.r]])), ...symbol.pins.map((p) => [p.x, p.y])];
  if (!points.length) return '-1000 -1000 2000 2000';
  const xs = points.map((p) => p[0]!), ys = points.map((p) => p[1]!);
  const x = Math.min(...xs) - 200, y = Math.min(...ys) - 200;
  return `${x} ${y} ${Math.max(...xs) - x + 200} ${Math.max(...ys) - y + 200}`;
}

/** Symbole einer Serverbibliothek, nach Suchbegriff. */
function useRemote(libraryId: string | null, query: string) {
  const [state, setState] = useState<{ symbols: SymbolDef[]; total: number; error: string | null }>({ symbols: [], total: 0, error: null });
  useEffect(() => {
    if (!libraryId) return;
    let current = true;
    const timer = setTimeout(() => {
      api<{ symbols: SymbolDef[]; total: number }>('GET', `/libraries/${libraryId}/symbols?q=${encodeURIComponent(query)}`)
        .then((r) => { if (current) setState({ ...r, error: null }); })
        .catch((e: unknown) => { if (current) setState({ symbols: [], total: 0, error: errorText(e) }); });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [libraryId, query]);
  return state;
}

export function Palette({ session, tool, onPick }: { session: ProjectSession; tool: Tool; onPick: (fragment: Fragment, label: string) => void }) {
  const [query, setQuery] = useState('');
  const [library, setLibrary] = useState('basis');
  const [libraries, setLibraries] = useState<LibraryInfo[]>([]);
  const load = () => { api<LibraryInfo[]>('GET', `/libraries?project=${session.project.id}`).then(setLibraries).catch(() => setLibraries([])); };
  useEffect(load, [session.project.id]);
  const local = BUILT_IN[library];
  const remote = useRemote(local ? null : library, query);
  const match = (text: string) => query.toLowerCase().split(/\s+/).every((w) => text.toLowerCase().includes(w));
  const symbols = local ? local.symbols.filter((s) => match(`${s.name} ${s.category} ${s.letter}`)) : remote.symbols;
  const categories = [...new Set(symbols.map((s) => s.category))];
  const blocks = library === 'basis' ? TERMINAL_BLOCKS.filter((b) => match(`${b.name} ${T.terminalBlocks}`)) : [];
  const macros = readMacros(session.doc).filter((m) => match(m.name));
  const item = (key: string, label: string, fragment: Fragment, icon?: React.ReactNode) => (
    <button key={key} className={tool.name === 'place' && tool.label === label ? 'symbol active' : 'symbol'} onClick={() => onPick(fragment, label)}>{icon}<span>{label}</span></button>
  );
  const box = () => {
    const name = prompt(T.symbolName)?.trim();
    if (!name) return;
    const names = (label: string) => (prompt(`${label} (durch Komma getrennt)`) ?? '').split(',').map((v) => v.trim()).filter(Boolean).slice(0, 100);
    const symbol = deviceBox({ id: `kasten:${newId()}`, name: name.slice(0, 100), category: T.deviceBoxTool, letter: 'K', top: names(T.pinsTop), bottom: names(T.pinsBottom) });
    onPick(symbolFragment(symbol), symbol.name);
  };
  return (
    <aside className="palette" aria-label={T.symbols}>
      <select aria-label={T.library} value={library} onFocus={load} onChange={(e) => setLibrary(e.target.value)}>
        {Object.entries(BUILT_IN).map(([id, l]) => <option key={id} value={id}>{l.name}</option>)}
        {libraries.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.symbols})</option>)}
      </select>
      <input type="search" aria-label={T.searchSymbols} placeholder={T.searchSymbols} value={query} onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && local && symbols[0]) { onPick(symbolFragment(symbols[0]), symbols[0].name); e.currentTarget.blur(); } }} />
      <button className="symbol" onClick={box}><span>+ {T.deviceBoxTool}</span></button>
      {macros.length > 0 && <><h3>{T.macros}</h3>{macros.map((m) => <div className="macro" key={m.id}>{item(m.id, m.name, m.fragment)}<button aria-label={`${T.delete} ${m.name}`} onClick={() => deleteMacro(session.doc, session.ctx, m.id)}>×</button></div>)}</>}
      {!local && remote.error && <p className="hint">{T.libraryOffline}</p>}
      {categories.map((c) => <div key={c}><h3>{c}</h3>{symbols.filter((s) => s.category === c).map((s) => item(s.id, s.name, symbolFragment(s),
        <svg viewBox={viewBox(s)} aria-hidden="true" stroke="currentColor" fill="none"><Shapes shapes={s.geometry.filter((g) => s.pinLabels !== 'none' || g.t !== 'text')} /></svg>))}</div>)}
      {blocks.length > 0 && <div><h3>{T.terminalBlocks}</h3>{blocks.map((b) => item(b.id, b.name, b.fragment))}</div>}
      {!local && !remote.error && symbols.length === 0 && <p className="muted">{T.noSymbols}</p>}
      {!local && remote.total > symbols.length && <p className="muted">{T.moreResults(symbols.length, remote.total)}</p>}
      <p className="muted">{T.unverified}</p>
    </aside>
  );
}
