import { useRef } from 'react';
import { T } from '@voltaro/shared';
import { clampSplit } from './second-state';

const STEP = 0.05;

/** Trennlinie zwischen den beiden Seiten: ziehen oder mit den Pfeiltasten verschieben. */
export function SplitDivider({ ratio, onRatio }: { ratio: number; onRatio: (ratio: number) => void }) {
  const drag = useRef<{ left: number; width: number } | null>(null);
  return (
    <div className="split-divider" role="separator" aria-orientation="vertical" aria-label={T.splitHandle} aria-valuemin={20} aria-valuemax={80} aria-valuenow={Math.round(ratio * 100)}
      tabIndex={0} data-testid="split-divider"
      onPointerDown={(e) => {
        const box = e.currentTarget.parentElement!.getBoundingClientRect();
        drag.current = { left: box.left, width: box.width };
        e.currentTarget.setPointerCapture(e.pointerId);
        e.preventDefault();
      }}
      onPointerMove={(e) => { const d = drag.current; if (d && d.width > 0) onRatio(clampSplit((e.clientX - d.left) / d.width)); }}
      onPointerUp={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); onRatio(clampSplit(ratio - STEP)); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); onRatio(clampSplit(ratio + STEP)); }
      }} />
  );
}
