import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import * as S from '../src';

describe('Pfadmitte, Schemaversion 10', () => {
  it('liest Version 9 unverändert', () => {
    const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v9.voltaro', import.meta.url))));
    const index = S.readIndex(docs.index);
    expect([index.invalid, index.schemaVersion]).toEqual([[], 10]);
    for (const s of S.readSymbols(docs.index).values()) expect(s.pathX).toBeUndefined();
    for (const page of docs.pages.values()) expect(S.readPage(page).invalid).toEqual([]);
  });

  it('nimmt pathX an, nur ganzzahlig im Raster', () => {
    const base = S.LIBRARY[0]!;
    expect(S.symbolSchema.safeParse({ ...base, pathX: 500 }).success).toBe(true);
    expect(S.symbolSchema.safeParse({ ...base, pathX: 10.5 }).success).toBe(false);
    expect(S.symbolSchema.safeParse({ ...base, pathX: 100 }).success).toBe(false);
  });
});
