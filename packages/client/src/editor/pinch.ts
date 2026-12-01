/** Ausschnitt der Zeichenfläche: linke obere Ecke in Blattkoordinaten (1/100 mm) und Bildpunkte je Einheit. */
export interface View { x: number; y: number; scale: number }
type Point = readonly [number, number];
export type Fingers = readonly [Point, Point];

export const SCALE_LIMITS = { min: 0.005, max: 0.5 };
/** Zoom je Rad-Einheit: Mausrad (ganze Rasten) und Trackpad-Spreizen (Strg + Rad, kleine Schritte). */
export const WHEEL_ZOOM = { wheel: 0.0015, pinch: 0.01 };

const clamp = (scale: number) => Math.min(SCALE_LIMITS.max, Math.max(SCALE_LIMITS.min, scale));

/** Neuer Massstab nach einem Radschritt; `pinch`: Trackpad-Spreizen, das der Browser als Strg + Rad meldet. */
export const wheelScale = (scale: number, deltaY: number, pinch: boolean) => clamp(scale * Math.exp(-deltaY * (pinch ? WHEEL_ZOOM.pinch : WHEEL_ZOOM.wheel)));

/**
 * Zwei Finger bewegen das Blatt: Der Blattpunkt unter der Mitte der Finger bleibt unter ihr, der Abstand der Finger
 * bestimmt den Massstab. Alle Punkte in Bildpunkten der Zeichenfläche, `start` ist der Ausschnitt beim Auflegen.
 */
export function pinch(start: View, from: Fingers, to: Fingers): View {
  const gap = ([a, b]: Fingers) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const middle = ([a, b]: Fingers): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  // Liegen die Finger beim Auflegen aufeinander, gibt es keinen Abstand, aus dem sich ein Massstab ergäbe.
  if (gap(from) === 0) return start;
  const ratio = gap(to) / gap(from);
  const scale = clamp(start.scale * (ratio > 0 ? ratio : 1));
  const [fx, fy] = middle(from), [tx, ty] = middle(to);
  return { scale, x: start.x + fx / start.scale - tx / scale, y: start.y + fy / start.scale - ty / scale };
}
