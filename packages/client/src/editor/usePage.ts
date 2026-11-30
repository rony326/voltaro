import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { checkPage, pathCount, readDevices, readPage, readSymbols, type CheckIssue, type Device, type Fragment, type Id, type Page, type PageModel, type SymbolDef } from '@voltaro/shared';
import type { DocHandle, Peer, ProjectSession, Snapshot } from '../session';

export type Tool = { name: 'select' } | { name: 'wire' } | { name: 'text' } | { name: 'place'; fragment: Fragment; label: string };

export interface PageState {
  page: Page; handle: DocHandle; location: DocHandle; ready: boolean; model: PageModel; symbols: Map<string, SymbolDef>;
  /** Betriebsmittel des Schranks der Seite und aller auf der Seite verwendeten Schränke. */
  devices: Map<Id, Device>; deviceHandle: (deviceId: Id) => DocHandle; paths: number; peers: Peer[]; issues: CheckIssue[];
  selection: ReadonlySet<Id>; select: (ids: Iterable<Id>) => void; tool: Tool; setTool: (tool: Tool) => void;
}

/** Abonniert mehrere Dokumente; liefert eine Kennung, die sich bei jeder Änderung ändert. */
function useVersions(handles: DocHandle[]): string {
  const subscribe = useMemo(() => (listener: () => void) => { const offs = handles.map((h) => h.subscribe(listener)); return () => offs.forEach((off) => off()); }, [handles]);
  return useSyncExternalStore(subscribe, () => handles.map((h) => h.getVersion()).join());
}

export function usePage(session: ProjectSession, snap: Snapshot, page: Page): PageState {
  const handle = session.open('page', page.id);
  const location = session.open('loc', page.locationId);
  const contentRevision = useSyncExternalStore(handle.subscribe, handle.getRevision);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const model = useMemo(() => readPage(handle.doc), [handle, contentRevision]);
  const used = [...new Set([page.locationId, ...[...model.placements.values()].flatMap((p) => p.locationId ?? [])])].sort().join();
   
  const locations = useMemo(() => used.split(',').map((id) => ({ id, handle: session.open('loc', id) })), [session, used]);
  const watched = useMemo(() => [handle, ...locations.map((l) => l.handle)], [handle, locations]);
  const version = useVersions(watched);
  const deviceRevision = locations.map((l) => l.handle.revision).join();
  const { devices, owner } = useMemo(() => {
    const devices = new Map<Id, Device>(), owner = new Map<Id, DocHandle>();
    for (const l of locations) for (const [id, d] of readDevices(l.handle.doc)) { devices.set(id, d); owner.set(id, l.handle); }
    return { devices, owner };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locations, deviceRevision]);
  const mainRevision = session.main.revision;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const symbols = useMemo(() => readSymbols(session.doc), [session, mainRevision]);
  const ready = handle.ready && location.ready;
  const issues = useMemo(() => (ready ? checkPage(model, symbols, devices) : []), [ready, model, symbols, devices]);

  const [selected, setSelected] = useState<ReadonlySet<Id>>(new Set());
  const [tool, setTool] = useState<Tool>({ name: 'select' });
  // Gelöschtes fällt aus der Auswahl.
  const selection = useMemo(() => new Set([...selected].filter((id) => model.placements.has(id) || model.connections.has(id) || model.junctions.has(id) || model.texts.has(id))), [selected, model]);
  const key = [...selection].join();
  useEffect(() => { handle.present('selected', key ? key.split(',') : []); }, [handle, key]);
  useEffect(() => () => { handle.present('selected', []); handle.present('cursor', null); handle.present('drag', null); }, [handle]);
  void version;

  return {
    page, handle, location, ready, model, symbols, devices, deviceHandle: (id) => owner.get(id) ?? location,
    paths: pathCount(session.doc, snap.index.locations.get(page.locationId), page.format), peers: handle.peers, issues,
    selection, select: (ids) => setSelected(new Set(ids)), tool: snap.readOnly ? { name: 'select' } : tool, setTool,
  };
}
