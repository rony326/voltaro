import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EMPTY_MV, FIELD_NAMES, quickRatings, setValue, T, type Id } from '@voltaro/shared';
import { MvField } from '../MvField';
import type { ProjectSession, Snapshot } from '../session';
import { chipRow, quickMenuPos } from './quick-menu';
import { RatingSteps, useRatingChoices } from './RatingSteps';
import type { PageState } from './usePage';

/** Schnellfenster eines Betriebsmittels: Kennzeichen, Kenndaten, Funktion. Schliesst mit Escape, Klick daneben oder Wechsel der Auswahl. */
export function QuickMenu({ session, snap, state, placementId, at, focusPurpose, onClose, onAll }: { session: ProjectSession; snap: Snapshot; state: PageState; placementId: Id; at: [number, number]; focusPurpose: boolean; onClose: () => void; onAll: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<[number, number]>(at);
  const [more, setMore] = useState(false);
  const placement = state.model.placements.get(placementId);
  const device = placement?.deviceId ? state.devices.get(placement.deviceId) : undefined;
  const symbolKey = (device && snap.project.byDevice.get(device.id)?.[0]?.placement.s) || placement?.symbol || '';
  const { options, used } = useRatingChoices(snap, symbolKey);
  const hasDevice = !!device;
  const close = useRef(onClose);
  close.current = onClose;
  // In den sichtbaren Bereich klemmen, sobald die Grösse bekannt ist.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const clamp = () => {
      const { width, height } = el.getBoundingClientRect();
      // Unter dem gezeichneten Symbol; ohne Element (noch nicht gezeichnet) an der Ausweichstelle `at`.
      const symbol = document.querySelector(`[data-kind="placement"][data-id="${CSS.escape(placementId)}"]`)?.getBoundingClientRect() ?? { left: at[0], top: at[1], right: at[0], bottom: at[1] };
      setPos(quickMenuPos(symbol, { width, height }, document.querySelector('[data-testid="canvas"]')?.getBoundingClientRect() ?? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }));
    };
    clamp();
    const observer = new ResizeObserver(clamp);
    observer.observe(el);
    window.addEventListener('resize', clamp);
    return () => { observer.disconnect(); window.removeEventListener('resize', clamp); };
  }, [at, hasDevice, placementId]);
  // Fokus ins Fenster, beim Schliessen zurück auf das Blatt.
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    const canvas = document.querySelector<HTMLElement>('[data-testid="canvas"]');
    if (focusPurpose) box.current?.querySelector<HTMLInputElement>('[data-quick="purpose"] input')?.focus();
    else box.current?.focus();
    return () => { (canvas ?? back)?.focus(); };
    // Nur beim Öffnen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement && box.current?.contains(e.target))) { e.stopPropagation(); close.current(); } };
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) close.current(); };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', away, true);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', away, true); };
  }, []);
  // Wechselt die Auswahl (oder verschwindet das Betriebsmittel), schliesst das Fenster.
  const selected = state.selection.size === 1 && state.selection.has(placementId);
  useEffect(() => { if (!selected || !device) close.current(); }, [selected, device]);
  if (!device) return null;
  const handle = state.deviceHandle(device.id);
  const readOnly = snap.readOnly;
  const field = (f: string) => <MvField key={`${device.id}${f}`} session={session} handle={handle} peers={handle.peers} issues={state.issues} readOnly={readOnly} kind="devices" id={device.id} field={f} compact
    {...(f === 'rating' && options ? { suggestions: options } : {})} {...(f === 'purpose' ? { label: T.quickPurpose } : {})} value={(f === 'tag' ? device.tag : device.data?.[f as 'rating' | 'purpose']) ?? EMPTY_MV} />;
  const setRating = (v: string) => session.run(() => setValue(handle.doc, session.ctx, { kind: 'devices', id: device.id, field: 'rating' }, v));
  const rating = device.data?.rating?.value ?? '';
  const { chips } = chipRow(quickRatings(symbolKey, used), rating);
  const hasMore = !!options && options.some((o) => !chips.includes(o));
  const symbolName = state.symbols.get(placement?.symbol ?? '')?.name;
  return (
    <div ref={box} className="quick-menu" role="dialog" tabIndex={-1} aria-label={T.quickMenu} style={{ left: pos[0], top: pos[1] }} onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close.current(); } }}>
      <h3><strong>{snap.project.designation(device.id)}</strong> {symbolName && <span className="muted">{symbolName}</span>}</h3>
      {field('tag')}
      {options && chips.length > 0 && <div className="quick-chips" role="group" aria-label={FIELD_NAMES.rating}>
        {chips.map((c) => <button key={c} type="button" disabled={readOnly} aria-pressed={c === rating} onClick={() => setRating(c)}>{c}</button>)}
        {hasMore && <button type="button" aria-label={T.quickMore} aria-expanded={more} onClick={() => setMore(!more)}>…</button>}
      </div>}
      {options && more && <><RatingSteps symbolKey={symbolKey} value={rating} used={used} readOnly={readOnly} onSet={setRating} />{field('rating')}</>}
      <div data-quick="purpose">{field('purpose')}</div>
      <div className="quick-foot"><span className="muted">{T.quickHint}</span><button type="button" onClick={() => { onAll(); onClose(); }}>{T.quickAll}</button></div>
    </div>
  );
}
