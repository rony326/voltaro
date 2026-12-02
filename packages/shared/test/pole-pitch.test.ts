import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import * as S from '../src';
import { lookVersion } from './redrawn';

const before: Record<string, { version: number }> = JSON.parse(fs.readFileSync(new URL('./fixtures/symbols-before-look.json', import.meta.url), 'utf8'));

/**
 * Abstände benachbarter Anschlüsse in derselben Reihe (gleiche Höhe und Richtung). Ein PE auf seinem festen Platz (15 mm,
 * beim Frequenzumrichter neben L3 bzw. W) zählt nicht mit.
 */
function gaps(s: S.SymbolDef): number[] {
  const rows = new Map<string, number[]>();
  for (const p of s.pins) {
    if (p.name === 'PE' && p.x === S.SLOT_3PH.PE) continue;
    const k = `${p.y}:${p.dir}`; rows.set(k, [...(rows.get(k) ?? []), p.x]);
  }
  return [...rows.values()].flatMap((xs) => xs.sort((a, b) => a - b).slice(1).map((x, i) => x - xs[i]!));
}

const MULTIPOLE = [
  'ls-3p', 'ls-1p-nt', 'ls-3p-nt', 'fi-4p', 'fi-2p', 'fils-2p', 'fils-4p', 'sicherung-3p', 'ls-3x1p', 'motorschutz-3p', 'ueberlastrelais-3p',
  'hauptkontakte-3p', 'hauptschalter-3p', 'ueberspannung-4p', 'ueberspannung-4p-melde', 'ueberspannung-3p', 'ueberspannung-3p-melde',
  'ueberspannung-2p', 'ueberspannung-2p-melde', 'motor-3ph', 'motor-3ph-6', 'frequenzumrichter', 'trafo',
];

describe('Polabstand 5 mm', () => {
  it('Schienensätze und Klemmenblöcke haben denselben Abstand', () => {
    expect(S.BLOCK_PITCH).toBe(500);
    expect(S.RAIL_PITCH).toBe(S.BLOCK_PITCH);
  });

  it.each(MULTIPOLE)('%s: Pole im Abstand eines Klemmenkästchens, neue Version', (id) => {
    const s = S.LIBRARY.find((x) => x.id === `basis:${id}`)!;
    expect(s).toBeDefined();
    expect(s.version).toBe(lookVersion(s.id, before[s.id]!.version));
    expect(gaps(s).length).toBeGreaterThan(0);
    expect(gaps(s).every((g) => g === S.BLOCK_PITCH), gaps(s).join()).toBe(true);
  });

  it('kein Grundsymbol hat noch Anschlüsse im Abstand von 7,5 mm', () => {
    expect(S.LIBRARY.filter((s) => gaps(s).includes(750)).map((s) => s.id)).toEqual([]);
  });
});
