import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Pt } from '@voltaro/shared';
import { fitScale, minScale, wheelScale, type View } from './pinch';

/**
 * Ausschnitt der Zeichenfläche: Grösse, Zoom, Verschieben und Einpassen. Während einer Geste gilt `live`; die viewBox
 * wird erst danach gesetzt (CSS-Transform ist flüssiger). Solange nicht selbst verschoben oder gezoomt wurde
 * (`adjusted`), bleibt das ganze Blatt eingepasst.
 */
/** `sheet`: Grösse des Blatts in Zeichnungseinheiten (`sheetSize`, auf einer Front im Massstab vergrössert). */
export function useViewport(host: RefObject<HTMLDivElement | null>, svg: RefObject<SVGSVGElement | null>, sheet: { width: number; height: number }) {
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 0.02 });
  const live = useRef(view);
  const commitTimer = useRef(0);
  const adjusted = useRef(false);

  const apply = useCallback((next: View) => {
    live.current = next;
    clearTimeout(commitTimer.current);
    setView(next);
    if (svg.current) svg.current.style.transform = '';
  }, [svg]);
  const preview = useCallback((next: View, committed: View) => {
    live.current = next;
    const f = next.scale / committed.scale;
    if (svg.current) svg.current.style.transform = `translate(${(committed.x - next.x) * next.scale}px, ${(committed.y - next.y) * next.scale}px) scale(${f})`;
    clearTimeout(commitTimer.current);
    commitTimer.current = window.setTimeout(() => apply(live.current), 150);
  }, [apply, svg]);
  useLayoutEffect(() => { if (svg.current) svg.current.style.transform = ''; }, [view, svg]);

  const { width, height } = sheet;
  const fit = useCallback((w: number, h: number) => {
    const scale = fitScale({ w, h }, { width, height });
    apply({ scale, x: (width - w / scale) / 2, y: (height - h / scale) / 2 });
  }, [width, height, apply]);

  useLayoutEffect(() => {
    const el = host.current!;
    adjusted.current = false;
    const measure = () => { setSize({ w: el.clientWidth, h: el.clientHeight }); if (!adjusted.current) fit(el.clientWidth, el.clientHeight); };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, [fit, host]);

  /** Kleinste Vergrösserung dieser Fläche und dieses Blatts; auf gewöhnlichen Blättern die feste Grenze. */
  const min = minScale(fitScale(size, sheet));
  useEffect(() => {
    const el = host.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      adjusted.current = true;
      const box = el.getBoundingClientRect();
      const [sx, sy] = [e.clientX - box.left, e.clientY - box.top];
      const v = live.current;
      // Das Spreizen auf dem Trackpad kommt als Strg + Rad in kleinen Schritten.
      const scale = wheelScale(v.scale, e.deltaY, e.ctrlKey, min);
      preview({ scale, x: v.x + sx / v.scale - sx / scale, y: v.y + sy / v.scale - sy / scale }, view);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [view, preview, host, min]);

  /** Blattpunkt unter einem Bildschirmpunkt. */
  const world = (e: { clientX: number; clientY: number }): Pt => {
    const box = host.current!.getBoundingClientRect();
    const v = live.current;
    return [Math.round(v.x + (e.clientX - box.left) / v.scale), Math.round(v.y + (e.clientY - box.top) / v.scale)];
  };

  return { size, view, live, adjusted, apply, preview, fit, world, min };
}
