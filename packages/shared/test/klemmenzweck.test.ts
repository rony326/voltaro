import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import * as S from '../src';
import { A, plant } from './plant';

describe('Verwendungszweck je Klemme, Schemaversion 12', () => {
  it('liest Version 11 unverändert, Klemmen ohne eigenen Zweck', () => {
    const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v11.voltaro', import.meta.url))));
    const index = S.readIndex(docs.index);
    expect([index.invalid, index.schemaVersion]).toEqual([[], 12]);
    const terminals = [...docs.locations.values()].flatMap((d) => [...S.readTerminals(d).values()]);
    expect(terminals.length).toBeGreaterThan(0);
    for (const t of terminals) expect(t.purpose.value).toBe('');
  });

  it('speichert den eigenen Zweck flach und nimmt ihn mit Rückgängig zurück', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const k = page.place('klemme', 50, 50);
    const id = page.model().placements.get(k)!.terminalId!;
    const applied = S.setValue(p.s1.doc, A, { kind: 'terminals', id, field: 'purpose' }, 'Reserve');
    expect(S.readTerminals(p.s1.doc).get(id)!.purpose).toMatchObject({ value: 'Reserve', mode: 'manual' });
    expect(S.isLazyField('terminals', 'purpose')).toBe(true);
    S.undoCommand(A, applied);
    expect(S.readTerminals(p.s1.doc).get(id)!.purpose.value).toBe('');
  });
});
