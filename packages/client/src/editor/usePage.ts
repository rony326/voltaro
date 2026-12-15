import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { checkPage, pathCount, readPage, rowCount, readSymbols, type CheckIssue, type Fragment, type Id, type Page, type PageModel, type PageScale, type ProjectDevice, type RailEntry, type SymbolDef } from '@voltaro/shared';
import type { DocHandle, Peer, ProjectSession, Snapshot } from '../session';

/** `poles: null` = Polzahl der angeklickten Geräte. `entries`: Schienen des gewählten Satzes, Namen schon geändert. */
export type Tool = { name: 'select' } | { name: 'wire'; poles: number | null } | { name: 'text' } | { name: 'place'; fragment: Fragment; label: string; symbolId?: string | undefined } | { name: 'rail'; entries: RailEntry[] }
  /** Front: Gehäuse oder Ausschnitt aufziehen, ein Betriebsmittel des Schranks mit der gewählten Ansicht setzen. */
  | { name: 'panel' } | { name: 'cutout' } | { name: 'front'; deviceId: Id; locationId: Id; symbol: SymbolDef; label: string };

export interface PageState {
  page: Page; handle: DocHandle; location: DocHandle; ready: boolean; model: PageModel; symbols: Map<string, SymbolDef>;
  /** Betriebsmittel des ganzen Projekts. */
  devices: Map<Id, ProjectDevice>; deviceHandle: (deviceId: Id) => DocHandle; paths: number;
  /** Zeilen A.. im Heftrand, 0 = keine. */
  rows: number;
  /** Massstabsnenner der Seite (1 ausser auf einer Front) und ob sie eine Front ist. */
  scale: PageScale; front: boolean; peers: Peer[]; issues: CheckIssue[];
  selection: ReadonlySet<Id>; select: (ids: Iterable<Id>) => void; tool: Tool; setTool: (tool: Tool) => void;
  /** Polzahl, die das Leitungswerkzeug ohne gewählte Ziffer an der aktuellen Stelle verwendet. */
  autoPoles: number | null; setAutoPoles: (n: number | null) => void;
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
  const watched = useMemo(() => [handle, location], [handle, location]);
  const version = useVersions(watched);
  const devices = snap.project.devices;
  const mainRevision = session.main.revision;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const symbols = useMemo(() => readSymbols(session.doc), [session, mainRevision]);
  const ready = handle.ready && location.ready;
  // Fehlende Betriebsmittel erst melden, wenn die verwendeten Schränke geladen sind.
  const loaded = [...model.placements.values()].every((p) => !p.locationId || session.open('loc', p.locationId).ready);
  const issues = useMemo(() => (ready ? checkPage(model, symbols, loaded ? devices : new Map<Id, ProjectDevice>(), snap.index.wireColors) : []), [ready, loaded, model, symbols, devices, snap.index.wireColors]);

  const [selected, setSelected] = useState<ReadonlySet<Id>>(new Set());
  const [tool, setTool] = useState<Tool>({ name: 'select' });
  const [autoPoles, setAutoPoles] = useState<number | null>(null);
  // Wird die Seite schreibgeschützt, endet das Werkzeug; es kehrt nicht zurück, wenn sie wieder frei wird.
  useEffect(() => { if (snap.readOnly) setTool({ name: 'select' }); }, [snap.readOnly]);
  // Gelöschtes fällt aus der Auswahl.
  const selection = useMemo(() => new Set([...selected].filter((id) => model.placements.has(id) || model.connections.has(id) || model.junctions.has(id) || model.texts.has(id) || model.rails.has(id) || model.panels.has(id) || model.cutouts.has(id))), [selected, model]);
  const select = useCallback((ids: Iterable<Id>) => setSelected(new Set(ids)), []);
  const key = [...selection].join();
  useEffect(() => { handle.present('selected', key ? key.split(',') : []); }, [handle, key]);
  useEffect(() => () => { handle.present('selected', []); handle.present('cursor', null); handle.present('drag', null); }, [handle]);
  void version;

  return {
    page, handle, location, ready, model, symbols, devices, deviceHandle: (id) => { const d = devices.get(id); return d ? session.open('loc', d.locationId) : location; },
    paths: pathCount(session.doc, snap.index.locations.get(page.locationId), page.format),
    rows: rowCount(session.doc, snap.index.locations.get(page.locationId), page.format), scale: page.scale, front: page.type === 'front', peers: handle.peers, issues,
    selection, select, tool: snap.readOnly ? { name: 'select' } : tool, setTool, autoPoles, setAutoPoles,
  };
}
