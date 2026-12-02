import { T, type PageModel, type Pole, type Pt } from '@voltaro/shared';
import type { Peer } from '../session';

const points = (path: Pt[]) => path.map((p) => p.join(',')).join(' ');

interface WireProps {
  previewPath: Pt[] | null; polePaths: Pt[][]; missing: Pt[]; skipped: Pole[]; fullAt: Pt[];
  /** Ziel unter dem Zeiger, ohne freie Fläche und volle Anschlüsse. */
  snapAt: Pt | null;
  scale: number;
}

/** Vorschau beim Verbinden: Weg, Pole, fehlende (rot) und übersprungene Pole, volle Anschlüsse, Fangpunkt. */
export function WireOverlay({ previewPath, polePaths, missing, skipped, fullAt, snapAt, scale }: WireProps) {
  return <>
    {previewPath && <polyline className="preview" data-testid="wire-preview" points={points(previewPath)} />}
    {polePaths.map((path, i) => <polyline key={i} className="preview" data-testid="pole-preview" points={points(path)} />)}
    {missing.map((at, i) => <circle key={i} className="pole-missing" data-testid="pole-missing" cx={at[0]} cy={at[1]} r={180} />)}
    {skipped.map((pole, i) => <circle key={i} className="pole-skipped" data-testid="pole-skipped" cx={pole.at[0]} cy={pole.at[1]} r={180} />)}
    {fullAt.map(([x, y], i) => (
      <g key={i} className="pin-full" data-testid="pin-full">
        <circle cx={x} cy={y} r={180} />
        {i === 0 && <text x={x + 300} y={y - 250} fontSize={13 / scale}>{T.pinFull}</text>}
      </g>))}
    {snapAt && <circle className="snap" cx={snapAt[0]} cy={snapAt[1]} r={150} />}
  </>;
}

/** Hinweis zu den roten Marken, sichtbar auf der Zeichnung und nicht nur als Tooltip. */
export function PoleHints({ missing, skipped }: { missing: number; skipped: number }) {
  if (!missing && !skipped) return null;
  return <div className="pole-hints" data-testid="pole-hints" role="status">
    {missing > 0 && <p>{T.polesMissing(missing)}</p>}
    {skipped > 0 && <p>{T.polesSkipped}</p>}
  </div>;
}

/** Was andere gerade tun: Verschieben ihrer Auswahl und ihr Zeiger. */
export function PeerOverlay({ peers, model, scale }: { peers: Peer[]; model: PageModel; scale: number }) {
  return <>
    {peers.map((peer) => peer.drag && peer.selected?.map((id) => {
      const el = model.placements.get(id) ?? model.texts.get(id);
      return el && <rect key={`${peer.clientId}${id}`} className="peer-mark" x={el.pos[0] + peer.drag![0] - 500} y={el.pos[1] + peer.drag![1] - 750} width={1000} height={1500} style={{ stroke: peer.color }} />;
    }))}
    {peers.map((peer) => peer.cursor && (
      <g key={peer.clientId} className="cursor" data-testid={`cursor-${peer.name}`} transform={`translate(${peer.cursor[0]} ${peer.cursor[1]}) scale(${1 / scale})`} style={{ color: peer.color }}>
        <path d="M0 0L0 15L4 11L10 11Z" fill="currentColor" stroke="white" strokeWidth="1" />
        <text x="10" y="24" fontSize="12" fill="currentColor" stroke="none">{peer.name}</text>
      </g>))}
  </>;
}
