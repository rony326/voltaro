import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as S from '../src';
import { A, plant } from './plant';

/** Verwendungszweck des ganzen Klemmenblocks wahlweise über dem Block (Auftraggeber, 14.12.2026), Schemaversion 14. */
const setup = () => {
  const p = plant(), page = p.page(p.s1, '1');
  const ids = S.insertFragment(page.target, A, S.blockFragment(['L', 'N', 'PE'], 'Einspeisung', false), [10000, 10000]).ids;
  const notes = (i: number) => (p.project().annotations.get(ids[i]!) ?? []).map((a) => ({ key: a.key, ...a.shape }));
  const block = () => notes(0).find((n) => n.key === 'purpose')!;
  const own = (i: number, text: string) => S.setValue(p.s1.doc, A, { kind: 'terminals', id: page.model().placements.get(ids[i]!)!.terminalId!, field: 'purpose' }, text);
  const y = page.model().placements.get(ids[0]!)!.pos[1];
  return { p, page, ids, notes, block, own, y };
};

describe('Verwendungszweck des Blocks oben oder unten', () => {
  it('liest Version 13 unverändert: Der Text bleibt unten samt Verschiebung', () => {
    const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v13.voltaro', import.meta.url))));
    expect([S.SCHEMA_VERSION, S.MIN_CLIENT_SCHEMA, S.readIndex(docs.index).schemaVersion]).toEqual([15, 6, 15]);
    const boxes = [...docs.pages.values()].flatMap((d) => [...S.readPage(d).placements.values()]);
    expect(boxes.map((b) => b.blockPurposeAt)).toEqual([undefined, undefined]);
    expect(boxes.flatMap((b) => (b.labels?.purpose ? [b.labels.purpose] : []))).toEqual([[100, 200]]);
  });

  it('steht ohne Angabe unter dem Block, mit «oben» darüber und wieder zurück', () => {
    const t = setup();
    expect(t.block().at[1]).toBeGreaterThan(t.y);
    S.setBlockPurposeSide(t.page.doc, A, t.ids, 'top');
    expect(t.page.model().placements.get(t.ids[2]!)!.blockPurposeAt).toBe('top');
    expect(t.block()).toMatchObject({ text: 'Einspeisung', anchor: 'middle' });
    expect(t.block().at[1]).toBeLessThan(t.y - 250);
    S.setBlockPurposeSide(t.page.doc, A, t.ids, null);
    expect(t.page.model().placements.get(t.ids[0]!)!.blockPurposeAt).toBeUndefined();
    expect(t.block().at[1]).toBeGreaterThan(t.y);
  });

  it('steht oben über den Kästchentexten; diese haben einen eigenen Schlüssel zum Verschieben', () => {
    const t = setup();
    t.own(1, 'Ab UV 1.1 1F13');
    S.setBlockPurposeSide(t.page.doc, A, t.ids, 'top');
    const box = t.notes(1).find((n) => n.key === 'boxPurpose')!;
    expect(t.block().at[1] + 50).toBeLessThan(box.at[1] - S.textWidth(box.text, box.size));
    t.own(0, 'Auf');
    expect(t.notes(0).map((n) => n.key).filter((k) => /purpose/i.test(k)).sort()).toEqual(['boxPurpose', 'purpose']);
    S.moveLabel(t.page.doc, A, t.ids[0]!, 'boxPurpose', [50, 0]);
    expect(t.page.model().placements.get(t.ids[0]!)!.labels).toEqual({ boxPurpose: [50, 0] });
  });

  it('nimmt beim Wechsel eine Verschiebung zurück, gilt für eingefügte Kästchen und Kopien', () => {
    const t = setup();
    S.moveLabel(t.page.doc, A, t.ids[0]!, 'purpose', [100, 200]);
    const applied = S.setBlockPurposeSide(t.page.doc, A, t.ids, 'top');
    expect(t.page.model().placements.get(t.ids[0]!)!.labels).toBeUndefined();
    S.undoCommand(A, applied);
    expect(t.page.model().placements.get(t.ids[0]!)!.labels).toEqual({ purpose: [100, 200] });
    S.setBlockPurposeSide(t.page.doc, A, t.ids, 'top');
    const made = S.insertBlockTerminal({ pageDoc: t.page.doc, locationDoc: t.p.s1.doc, locationId: t.p.s1.id }, A, t.ids[0]!, 'before', 'X1')!;
    expect(t.page.model().placements.get(made.id)!.blockPurposeAt).toBe('top');
    expect(S.EXTRACT_VERSION).toBe(9);
    const extract = S.extractPage(t.page.model());
    expect(S.extractSchema.parse(JSON.parse(JSON.stringify(extract)))).toEqual(extract);
    const fragment = S.extractFragment(t.page.model(), S.readSymbols(t.p.index), t.ids, S.readDevices(t.p.s1.doc), S.readTerminals(t.p.s1.doc));
    const copy = S.insertFragment(t.page.target, A, fragment, [20000, 10000]).ids[0]!;
    expect(t.page.model().placements.get(copy)!.blockPurposeAt).toBe('top');
  });
});
