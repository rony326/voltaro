import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import * as S from '../src';
import { A, plant } from './plant';

describe('Merker «selbsttätig geführt», Schemaversion 11', () => {
  it('liest Version 10 unverändert, Leitungen ohne Merker', () => {
    const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v10.voltaro', import.meta.url))));
    const index = S.readIndex(docs.index);
    expect([index.invalid, index.schemaVersion]).toEqual([[], 11]);
    let wires = 0;
    for (const page of docs.pages.values()) {
      const model = S.readPage(page);
      expect(model.invalid).toEqual([]);
      for (const c of model.connections.values()) { expect(c.routed).toBeNull(); wires++; }
    }
    expect(wires).toBeGreaterThan(10);
  });

  it('speichert den Merker, behält ihn beim Teilen und im Ausschnitt', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const [k1, k2, k3] = [page.place('klemme', 50, 50), page.place('klemme', 50, 100), page.place('klemme', 100, 150)];
    const symbols = S.readSymbols(p.index);
    const pin = (placement: string, id = '1'): S.WireTarget => ({ type: 'pin', placement, pin: id });
    const made = S.connect(page.doc, A, symbols, pin(k1, '2'), pin(k2), [], undefined, { routed: true })!;
    const plainWire = S.connect(page.doc, A, symbols, pin(k2, '2'), pin(k3), [])!;
    const routed = () => [...page.model().connections.values()].map((c) => c.routed);
    expect(routed().sort()).toEqual(['auto', null]);
    expect(made && plainWire).toBeTruthy();
    // Teilen: Beide Hälften behalten den Merker der geteilten Leitung.
    const first = [...page.model().connections.values()].find((c) => c.routed === 'auto')!;
    const path = S.connectionRoute(page.model(), symbols, first)!;
    S.connect(page.doc, A, symbols, { type: 'wire', connection: first.id, point: [path[0]![0], path[0]![1] + 1000] }, { type: 'free', point: [20000, 7000] });
    expect(routed().filter((r) => r === 'auto')).toHaveLength(2);
    // Ausschnitt: Der Merker reist mit.
    const ids = [k1, k2, ...[...page.model().connections.values()].map((c) => c.id), ...page.model().junctions.keys()];
    const fragment = S.extractFragment(page.model(), symbols, new Set(ids), S.readDevices(p.s1.doc));
    expect(fragment.connections.some((c) => c.routed === 'auto')).toBe(true);
    const other = p.page(p.s1, '2');
    S.insertFragment(other.target, A, fragment, [10000, 10000]);
    expect([...other.model().connections.values()].some((c) => c.routed === 'auto')).toBe(true);
  });
});
