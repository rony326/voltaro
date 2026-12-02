import { hash, newId, symbolFunction, type Pin, type SymbolShape as Shape, type SymbolDef, type SymbolFunction } from '@voltaro/shared';

/** Entwurf im Symboleditor. */
export interface Draft { key: string; name: string; category: string; letter: string; role: SymbolFunction; geometry: Shape[]; pins: Pin[]; labels: boolean; source: string; license: string; author: string;
  /** Pfadmitte des Ausgangssymbols; der Editor bietet kein eigenes Feld dafür. */
  pathX: number | undefined }
export const emptyDraft = (): Draft => ({ key: hash(newId()), name: '', category: 'Eigene Symbole', letter: 'K', role: 'other', geometry: [], pins: [], labels: false, source: 'Eigene Zeichnung', license: 'proprietär', author: '', pathX: undefined });

/** Die Funktion steckt im Bibliotheksteil der Kennung, damit die Auswertung sie kennt. */
export const symbolId = (d: Draft) => `eigen${d.role === 'other' ? '' : `-${d.role}`}:${d.key}`;

export const buildSymbol = (d: Draft): SymbolDef => ({
  format: 1, id: symbolId(d), version: 1, name: d.name.trim(), category: d.category.trim(), letter: d.letter.trim(), geometry: d.geometry, pins: d.pins, ...(d.labels ? { pinLabels: 'none' as const } : {}),
  tagAt: { at: [Math.min(0, ...d.geometry.flatMap((s) => (s.t === 'line' ? s.pts.map((p) => p[0]) : s.t === 'circle' ? [s.c[0] - s.r] : []))) - 100, 0], anchor: 'end' },
  source: d.source, license: d.license, author: d.author, review: 'unverified', ...(d.pathX !== undefined ? { pathX: d.pathX } : {}),
});

/** Vorhandenes Symbol als Ausgangspunkt unter der Kennung `key`. */
export const draftFromSymbol = (s: SymbolDef, key: string): Partial<Draft> => ({
  key, name: s.name, category: s.category, letter: s.letter, role: symbolFunction(s), geometry: s.geometry, pins: s.pins, labels: s.pinLabels === 'none', source: s.source, license: s.license, author: s.author, pathX: s.pathX,
});

/** Zeichnung und Anschlüsse aus dem Kastenassistenten. */
export const draftFromBox = (made: SymbolDef): Partial<Draft> => ({ geometry: made.geometry, pins: made.pins, labels: true, name: made.name, pathX: made.pathX });
