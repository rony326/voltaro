import { memo } from 'react';
import { arcPath, FONT_FAMILY, LINE_WIDTH, lineStrokes, type Shape } from '@voltaro/shared';

/** Farbige Formen setzen `color`; eine Auswahl färbt sie trotzdem in der Auswahlfarbe (Stilvorlage). */
const tint = (color: string | undefined) => (color ? { className: 'colored', stroke: 'currentColor', style: { color } } : {});

export function Shapes({ shapes }: { shapes: Shape[] }) {
  return <>{shapes.map((s, i) => {
    if (s.t === 'text') return <text key={i} {...tint(s.color)} {...(s.label ? { 'data-label': s.label } : {})} x={s.at[0]} y={s.at[1]} fontSize={s.size} textAnchor={s.anchor} {...(s.vertical ? { transform: `rotate(-90 ${s.at[0]} ${s.at[1]})` } : {})} fontFamily={FONT_FAMILY} fill="currentColor" stroke="none">{s.text}</text>;
    if (s.t === 'circle') return <circle key={i} {...tint(s.color)} cx={s.c[0]} cy={s.c[1]} r={s.r} strokeWidth={s.w ?? LINE_WIDTH} fill={s.fill ? 'currentColor' : 'none'} />;
    if (s.t === 'arc') return <path key={i} d={arcPath(s)} strokeWidth={s.w ?? LINE_WIDTH} fill="none" />;
    const points = s.pts.map((p) => p.join(',')).join(' ');
    // Zweifarbige Linien aus mehreren Strichen, wie im PDF.
    const strokes = lineStrokes(s).map((stroke, j) => {
      const props = {
        ...tint(stroke.color), points, strokeWidth: s.w ?? LINE_WIDTH, fill: s.fill && j === 0 ? 'currentColor' : 'none',
        ...(stroke.dash ? { strokeDasharray: stroke.dash.join(' ') } : {}), ...(stroke.offset ? { strokeDashoffset: stroke.offset } : {}),
      };
      return s.closed ? <polygon key={`${i}.${j}`} {...props} /> : <polyline key={`${i}.${j}`} {...props} />;
    });
    return strokes.length === 1 ? strokes[0] : <g key={i}>{strokes}</g>;
  })}</>;
}

interface ElementProps { id: string; kind: string; shapes: Shape[]; selected: boolean; peer: string | undefined; hit: [number, number][] | null; box: [number, number, number, number] | null }

/**
 * Ein Element der Seite. Neu gezeichnet wird nur, wenn sich seine Darstellung ändert: Beim Ziehen
 * eines Symbols bleiben alle anderen unberührt.
 */
export const Element = memo(function Element({ id, kind, shapes, selected, peer, hit, box }: ElementProps) {
  return (
    <g data-id={id} data-kind={kind} className={selected ? 'element selected' : 'element'}>
      {hit && <polyline className="hit" points={hit.map((p) => p.join(',')).join(' ')} />}
      {box && <rect className="hit" x={box[0]} y={box[1]} width={box[2]} height={box[3]} />}
      <Shapes shapes={shapes} />
      {peer && box && <rect className="peer-mark" x={box[0]} y={box[1]} width={box[2]} height={box[3]} style={{ stroke: peer }} />}
      {peer && hit && <polyline className="peer-mark" points={hit.map((p) => p.join(',')).join(' ')} style={{ stroke: peer }} />}
    </g>
  );
}, (a, b) => a.selected === b.selected && a.peer === b.peer && a.id === b.id && JSON.stringify(a.shapes) === JSON.stringify(b.shapes) && JSON.stringify(a.box) === JSON.stringify(b.box));
