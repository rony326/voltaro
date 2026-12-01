import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EMPTY_MV, setValue, T, type Id } from '@voltaro/shared';
import { MvField } from '../MvField';
import type { ProjectSession, Snapshot } from '../session';
import { RatingSteps, useRatingChoices } from './RatingSteps';
import type { PageState } from './usePage';

/** Angaben, die das Fenster neben den Kenndaten anbietet (Betriebsmittelangaben). */
const FIELDS = ['label', 'purpose', 'type', 'manufacturer', 'article'] as const;

/** Rechtsklick-Fenster eines Betriebsmittels der Schutzorgane. Schliesst mit Escape, Klick daneben oder Wechsel der Auswahl. */
export function RatingMenu({ session, snap, state, placementId, at, onClose }: { session: ProjectSession; snap: Snapshot; state: PageState; placementId: Id; at: [number, number]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<[number, number]>(at);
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
      setPos([Math.max(4, Math.min(at[0], window.innerWidth - width - 4)), Math.max(4, Math.min(at[1], window.innerHeight - height - 4))]);
    };
    clamp();
    const observer = new ResizeObserver(clamp);
    observer.observe(el);
    window.addEventListener('resize', clamp);
    return () => { observer.disconnect(); window.removeEventListener('resize', clamp); };
  }, [at, hasDevice]);
  // Fokus ins Fenster, beim Schliessen zurück auf das Blatt.
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    const canvas = document.querySelector<HTMLElement>('[data-testid="canvas"]');
    box.current?.focus();
    return () => { (canvas ?? back)?.focus(); };
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close.current(); } };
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
  const field = (f: string) => <MvField key={`${device.id}${f}`} session={session} handle={handle} peers={handle.peers} issues={state.issues} readOnly={readOnly} kind="devices" id={device.id} field={f}
    {...(f === 'rating' && options ? { suggestions: options } : {})} value={device.data?.[f as (typeof FIELDS)[number]] ?? EMPTY_MV} />;
  return (
    <div ref={box} className="rating-menu" role="dialog" tabIndex={-1} aria-label={T.ratingMenu} style={{ left: pos[0], top: pos[1] }} onContextMenu={(e) => e.preventDefault()}>
      <h3>{T.ratingMenuTitle(snap.project.designation(device.id))}</h3>
      <RatingSteps symbolKey={symbolKey} value={device.data?.rating?.value ?? ''} used={used} readOnly={readOnly} onSet={(v) => session.run(() => setValue(handle.doc, session.ctx, { kind: 'devices', id: device.id, field: 'rating' }, v))} />
      {field('rating')}
      {FIELDS.map(field)}
    </div>
  );
}
