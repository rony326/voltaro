import { useEffect, useState, type ReactNode } from 'react';
import { deleteMacro, deviceBox, DMX4ALL_LIBRARY, FRONT22, KNX_LIBRARY, LIBRARY, LOXONE_LIBRARY, newId, POWER_LIBRARY, readMacros, SIEMENS_LIBRARY, symbolFragment, T, BLOCK_MAX, BLOCK_NAME_MAX, BLOCK_TEMPLATES, blockFragment, parseBlockNames, WAGO_LIBRARY, WAVESHARE_LIBRARY, type Fragment, type SymbolDef, type SymbolFamily } from '@voltaro/shared';
import { api, errorText } from '../api';
import type { LibraryInfo } from '../Libraries';
import type { ProjectSession } from '../session';
import { Shapes } from './elements';
import { frontLibraries, isView } from './front-state';
import { chosenVariant, entriesOf, groupOpen, matches, readGroups, readUsed, readVariants, readView, recentSymbols, searchLibraries, sectionsOf, variantSymbol, writeGroups, writeVariants, writeView, type Library, type PaletteView } from './palette-state';
import type { Tool } from './usePage';
import { ask } from '../ask-state';

const BUILT_IN: Library[] = [
  { id: 'basis', name: T.basicLibrary, symbols: LIBRARY }, { id: 'knx', name: T.knxLibrary, symbols: KNX_LIBRARY }, { id: 'loxone', name: T.loxoneLibrary, symbols: LOXONE_LIBRARY },
  { id: 'power', name: T.powerLibrary, symbols: POWER_LIBRARY }, { id: 'dmx4all', name: T.dmx4allLibrary, symbols: DMX4ALL_LIBRARY }, { id: 'waveshare', name: T.waveshareLibrary, symbols: WAVESHARE_LIBRARY }, { id: 'siemens', name: T.siemensLibrary, symbols: SIEMENS_LIBRARY },
  { id: 'wago', name: T.wagoLibrary, symbols: WAGO_LIBRARY }, { id: 'front22', name: T.front22Library, symbols: FRONT22 },
];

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

interface Props {
  session: ProjectSession; tool: Tool;
  /** Symbole des Projekts, für die zuletzt verwendeten. */
  symbols: ReadonlyMap<string, SymbolDef>;
  /** `symbolId` fehlt bei Makros und Klemmenblöcken. */
  onPick: (fragment: Fragment, label: string, symbolId?: string) => void;
  /** Auf einer Front: nur Ansichtssymbole, ohne Gerätekasten, Klemmenblock und Makros; davor die Geräte aus dem Schrank. */
  front?: ReactNode;
}

/** Auf einer Front zuerst die Bibliothek der Frontgeräte. */
const FRONT_BUILT_IN = frontLibraries(BUILT_IN).sort((a, b) => Number(b.id === 'front22') - Number(a.id === 'front22'));

export function Palette({ session, tool, symbols: projectSymbols, onPick, front }: Props) {
  const onFront = front !== undefined;
  const builtIn = onFront ? FRONT_BUILT_IN : BUILT_IN;
  const [query, setQuery] = useState('');
  const [library, setLibrary] = useState(onFront ? FRONT_BUILT_IN[0]!.id : 'basis');
  const [libraries, setLibraries] = useState<LibraryInfo[]>([]);
  const [groups, setGroups] = useState(readGroups);
  const [view, setView] = useState(readView);
  const [variants, setVariants] = useState(readVariants);
  const [block, setBlock] = useState<{ names: string; purpose: string; up: boolean } | null>(null);
  const load = () => { api<LibraryInfo[]>('GET', `/libraries?project=${session.project.id}`).then(setLibraries).catch(() => setLibraries([])); };
  useEffect(load, [session.project.id]);
  const local = BUILT_IN.some((l) => l.id === library);
  const remote = useRemote(local ? null : library, query);
  const searching = query.trim() !== '';
  const found = searchLibraries(builtIn, library, query);
  const remoteSymbols = onFront ? remote.symbols.filter(isView) : remote.symbols;
  // Eine Serverbibliothek steht vor den Treffern der eingebauten.
  const shown = local ? found : [{ id: library, name: libraries.find((l) => l.id === library)?.name ?? T.library, symbols: remoteSymbols }, ...found];
  const truncated = !local && remote.total > remote.symbols.length;
  const first = found[0]?.symbols[0];
  const recent = searching ? [] : recentSymbols(readUsed(), builtIn, projectSymbols).filter((s) => !onFront || isView(s));
  const macros = onFront ? [] : readMacros(session.doc).filter((m) => matches(query, m.name));

  const toggle = (key: string, open: boolean) => { const next = { ...readGroups(), [key]: open }; writeGroups(next); setGroups(next); };
  const show = (next: PaletteView) => { writeView(next); setView(next); };
  const pick = (s: SymbolDef) => onPick(symbolFragment(s), s.name, s.id);
  const item = (key: string, label: string, choose: () => void, icon?: ReactNode) => (
    <button key={key} title={icon ? label : undefined} className={tool.name === 'place' && tool.label === label ? 'symbol active' : 'symbol'} onClick={choose}>{icon}<span>{label}</span></button>
  );
  const picture = (s: SymbolDef) => <svg viewBox={viewBox(s)} aria-hidden="true" stroke="currentColor" fill="none"><Shapes shapes={s.geometry.filter((g) => s.pinLabels !== 'none' || g.t !== 'text')} /></svg>;
  const symbolItem = (s: SymbolDef) => item(s.id, s.name, () => pick(s), picture(s));
  const familyItem = (f: SymbolFamily, list: SymbolDef[]) => {
    const { variant, option, symbolId } = chosenVariant(f, variants);
    const byId = (id: string) => list.find((s) => s.id === id)!;
    const choose = (id: string) => { const next = { ...readVariants(), [f.id]: id }; writeVariants(next); setVariants(next); };
    const current = byId(symbolId), placing = tool.name === 'place' && tool.symbolId === symbolId;
    return (
      <div key={f.id} className="family">
        <button className={placing ? 'symbol active' : 'symbol'} title={current.name} onClick={() => pick(current)}>{picture(current)}<span>{f.name}</span></button>
        <div className="variants" role="group" aria-label={f.name}>
          {f.variants.map((v) => { const s = byId(variantSymbol(v, option)); return <button key={v.symbol} title={s.name} aria-label={`${v.label}: ${s.name}`} aria-pressed={v === variant} onClick={() => { choose(s.id); pick(s); }}>{v.label}</button>; })}
          {f.option && <label><input type="checkbox" checked={option} onChange={(e) => { const s = byId(variantSymbol(variant, e.target.checked)); choose(s.id); if (placing) pick(s); }} />{f.option}</label>}
        </div>
      </div>
    );
  };
  const items = (list: SymbolDef[]) => <div className={`symbols ${view}`}>{list.map(symbolItem)}</div>;
  /** Ausserhalb der Suche mit einem Eintrag je Bauteil. */
  const entries = (list: SymbolDef[]) => <div className={`symbols ${view}`}>{entriesOf(list).map((e) => ('variants' in e ? familyItem(e, list) : symbolItem(e)))}</div>;
  /** Beim Suchen sind alle Gruppen offen; der gemerkte Zustand bleibt. */
  const group = (key: string, title: string, count: number | null, initial: boolean, content: () => ReactNode) => {
    const open = searching || groupOpen(groups, key, initial);
    return (
      <div key={key}>
        <h3>{searching ? title : <button className="group" aria-expanded={open} onClick={() => toggle(key, !open)}><span>{title}</span>{count !== null && <small>{count}</small>}</button>}</h3>
        {open && content()}
      </div>
    );
  };
  const box = async () => {
    const answer = await ask.form(T.deviceBoxTool, [{ label: T.symbolName, value: '' }, { label: T.pinsByComma(T.pinsTop), value: '' }, { label: T.pinsByComma(T.pinsBottom), value: '' }], T.create);
    const name = answer?.[0]?.trim();
    if (!answer || !name) return;
    const names = (text: string | undefined) => (text ?? '').split(',').map((v) => v.trim()).filter(Boolean).slice(0, 100);
    pick(deviceBox({ id: `kasten:${newId()}`, name: name.slice(0, 100), category: T.deviceBoxTool, letter: 'K', top: names(answer[1]), bottom: names(answer[2]) }));
  };
  const blockForm = () => {
    if (!block) return null;
    const parsed = parseBlockNames(block.names);
    const problem = parsed.problem && parsed.problem !== 'empty' ? (parsed.problem === 'many' ? T.blockProblem.many(BLOCK_MAX) : parsed.problem === 'long' ? T.blockProblem.long(BLOCK_NAME_MAX) : T.blockProblem.duplicate(parsed.duplicates)) : null;
    const set = (next: Partial<typeof block>) => setBlock({ ...block, ...next });
    return (
      <form className="block-form" aria-label={T.terminalBlockTool} onSubmit={(e) => { e.preventDefault(); if (!parsed.problem) { onPick(blockFragment(parsed.names, block.purpose, block.up), T.blockLabel(parsed.names)); setBlock(null); } }}>
        <div className="block-templates" role="group" aria-label={T.blockTemplates}>{BLOCK_TEMPLATES.map((t) => <button type="button" key={t.id} onClick={() => set({ names: t.names.join(' ') })}>{t.name}</button>)}</div>
        <label>{T.blockTerminals}<input value={block.names} placeholder={T.blockTerminalsHint} onChange={(e) => set({ names: e.target.value })} /></label>
        <label>{T.blockPurpose}<input value={block.purpose} maxLength={200} onChange={(e) => set({ purpose: e.target.value })} /></label>
        <label className="check inline"><input type="checkbox" checked={block.up} onChange={(e) => set({ up: e.target.checked })} />{T.blockExternalUp}</label>
        <div className="block-preview" aria-hidden="true">{parsed.names.slice(0, BLOCK_MAX).map((n, i) => <span key={i}>{n}</span>)}</div>
        {(problem ?? (parsed.problem === 'empty' && block.names ? T.blockProblem.empty : null)) && <p className="hint" role="alert">{problem ?? T.blockProblem.empty}</p>}
        <button type="submit" className="primary" disabled={parsed.problem !== null}>{T.blockPlace}</button>
      </form>
    );
  };
  return (
    <aside className="palette" aria-label={T.symbols}>
      <div className="palette-head">
        <select aria-label={T.library} value={library} onFocus={load} onChange={(e) => setLibrary(e.target.value)}>
          {builtIn.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          {libraries.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.symbols})</option>)}
        </select>
        <div className="view-switch" role="group" aria-label={T.paletteView}>
          {(['tiles', 'list'] as const).map((v) => <button key={v} aria-pressed={view === v} onClick={() => show(v)}>{T.paletteViews[v]}</button>)}
        </div>
        <input type="search" aria-label={T.searchSymbols} placeholder={T.searchSymbols} value={query} onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && local && first) { pick(first); e.currentTarget.blur(); } }} />
      </div>
      <div className="palette-list">
        {onFront && group('#cabinet', T.cabinetDevices, null, true, () => front)}
        {!onFront && <>
          <button className="symbol" onClick={() => { void box(); }}><span>+ {T.deviceBoxTool}</span></button>
          <button className="symbol" aria-expanded={block !== null} onClick={() => setBlock(block ? null : { names: '', purpose: '', up: false })}><span>+ {T.terminalBlockTool}</span></button>
          {block && blockForm()}
        </>}
        {recent.length > 0 && group('#recent', T.recentSymbols, recent.length, true, () => items(recent))}
        {macros.length > 0 && group('#macros', T.macros, macros.length, true, () => macros.map((m) => (
          <div className="macro" key={m.id}>{item(m.id, m.name, () => onPick(m.fragment, m.name))}<button aria-label={`${T.delete} ${m.name}`} onClick={() => deleteMacro(session.doc, session.ctx, m.id)}>×</button></div>)))}
        {!local && remote.error && <p className="hint">{T.libraryOffline}</p>}
        {shown.map((l) => (
          <div key={l.id}>
            {l.id !== library && <p className="from-library">{l.name}</p>}
            {sectionsOf(l).map((s, i) => group(s.key, s.category, truncated && l.id === library ? null : searching ? s.symbols.length : entriesOf(s.symbols).length, i === 0, () => (searching ? items(s.symbols) : entries(s.symbols))))}
            {!local && l.id === library && truncated && <p className="muted">{T.moreResults(remote.symbols.length, remote.total)}</p>}
          </div>
        ))}
        {!(remote.error && !local) && shown.every((l) => l.symbols.length === 0) && <p className="muted">{T.noSymbols}</p>}
        <p className="muted">{T.unverified}</p>
      </div>
    </aside>
  );
}
