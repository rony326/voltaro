import { useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { extractFragment, frontFragment, type AppliedCommand, moveElements, orientElements, railSets, snapPoint, T, type Fragment, type Id, type Pt, type Rot, type Routing, type WireTarget } from '@voltaro/shared';
import type { ProjectSession, Snapshot } from '../session';
import type { Navigation } from './Canvas';
import type { PageState } from './usePage';
import type { WireStart } from './useWireTool';

/** Zwischenablage der Zeichenfläche, für alle Seiten dieselbe. */
let clipboard: Fragment | null = null;

interface Keys {
  /** Ohne Tastatur (zweites Fenster). */
  passive: boolean;
  session: ProjectSession; snap: Snapshot; state: PageState; nav: Navigation;
  host: RefObject<HTMLDivElement | null>;
  /** Leertaste gedrückt: Ziehen verschiebt das Blatt. */
  space: RefObject<boolean>;
  /** Solange `false`, bleibt das Blatt eingepasst. */
  adjusted: RefObject<boolean>;
  fit: (w: number, h: number) => void; size: { w: number; h: number };
  wire: WireStart | null; setWire: (wire: WireStart | null) => void; finishWire: (to: WireTarget, toAt: Pt) => void;
  cursor: Pt; routing: Routing;
  /** Schrittweite der Pfeiltasten. */
  step: number;
  setRotation: Dispatch<SetStateAction<Rot>>;
  removeWithBlocks: (ids: Id[]) => AppliedCommand;
  /** Senkrechte Verschiebung, begrenzt so, dass gewählte Schienen auf der Zeichenfläche bleiben. */
  railDy: (ids: Iterable<Id>, dy: number) => number;
}

/** Tastatur der Zeichenfläche; meldet sich bei jedem Zeichnen neu an, damit sie den aktuellen Stand sieht. */
export function useEditorKeys(k: Keys) {
  useEffect(() => {
    if (k.passive) return;
    const { session, snap, state, nav, host, space, adjusted, wire, setWire, finishWire, cursor, routing, setRotation, removeWithBlocks, railDy, step } = k;
    const { handle, model, symbols, devices, selection, select, tool, setTool } = state;
    const terminals = snap.project.terminals;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, dialog')) return;
      if (e.code === 'Space') { space.current = e.type === 'keydown'; if (e.target === host.current) e.preventDefault(); return; }
      if (e.type !== 'keydown') return;
      const key = e.key.toLowerCase();
      const command = e.ctrlKey || e.metaKey;
      const ids = [...selection];
      const done = () => e.preventDefault();
      if (key === 'escape') { done(); if (nav.picking) nav.cancelPick(); else if (wire) setWire(null); else if (tool.name !== 'select') setTool({ name: 'select' }); else select([]); }
      else if (command && key === 'c' && ids.length) { done(); clipboard = extractFragment(model, symbols, ids, devices, terminals); }
      else if (command && key === 'v' && clipboard && !snap.readOnly) {
        done();
        // Auf eine Front kommen nur Ansichten und Texte; bleibt nichts, ein Hinweis statt eines leeren Einfügens.
        const fragment = state.front ? frontFragment(clipboard) : clipboard;
        if (!fragment) { session.tell(T.frontOnlyViews); return; }
        setRotation(0);
        setTool({ name: 'place', fragment, label: T.paste });
      }
      else if (command && key === 'a') { done(); select([...model.placements.keys(), ...model.connections.keys(), ...model.junctions.keys(), ...model.texts.keys(), ...model.rails.keys(), ...model.panels.keys(), ...model.cutouts.keys()]); }
      else if (command || e.altKey) return;
      else if (key === 'f') { done(); adjusted.current = false; k.fit(k.size.w, k.size.h); }
      else if (snap.readOnly) return;
      // Auf einer Front gibt es keine Leitungen und Schienen.
      else if (state.front && (key === 'w' || key === 's')) return;
      else if (key === 'w') { done(); if (tool.name !== 'wire') setTool({ name: 'wire', poles: null }); }
      else if (key === 's') { done(); setWire(null); if (tool.name !== 'rail') setTool({ name: 'rail', entries: railSets(snap.index)[0]!.entries }); }
      else if (tool.name === 'wire' && /^[0-5]$/.test(key)) { done(); setTool({ name: 'wire', poles: Number(key) || null }); }
      else if (key === 't') { done(); setTool({ name: 'text' }); }
      else if (key === 'v') { done(); setWire(null); setTool({ name: 'select' }); }
      else if (key === 'r' || key === 'x') {
        done();
        if (tool.name === 'place') setRotation((r) => ((r + 90) % 360) as Rot);
        else if (ids.length) session.run(() => orientElements(handle.doc, session.ctx, ids, key === 'r' ? 'rotate' : 'mirror', routing));
      } else if ((key === 'delete' || key === 'backspace') && ids.length) { done(); session.run(() => removeWithBlocks(ids)); }
      else if (key === 'enter' && wire) { done(); finishWire({ type: 'free', point: snapPoint(cursor) }, snapPoint(cursor)); }
      else if (key.startsWith('arrow') && ids.length) {
        done();
        const d: Record<string, Pt> = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] };
        const delta: Pt = [d[key]![0], railDy(ids, d[key]![1])];
        if (delta[0] !== 0 || delta[1] !== 0) session.run(() => moveElements(handle.doc, session.ctx, ids, delta, routing));
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); };
  });
}
