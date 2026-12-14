import { describe, expect, it } from 'vitest';
import * as S from '../src';
import { A, plant } from './plant';

/**
 * Eigener Verwendungszweck je Kästchen eines Klemmenblocks, senkrecht über oder unter dem Kästchen (Auftraggeber,
 * 14.12.2026: «Ab UV 1.1 1F13» an der Einspeiseklemme, «Auf», «Ab», «Licht» an I/O-Klemmen).
 */
const setup = () => {
  const p = plant(), page = p.page(p.s1, '1');
  const ids = S.insertFragment(page.target, A, S.blockFragment(['L', 'N', 'PE'], '', false), [10000, 10000]).ids;
  const terminal = (i: number) => page.model().placements.get(ids[i]!)!.terminalId!;
  const own = (i: number, text: string) => S.setValue(p.s1.doc, A, { kind: 'terminals', id: terminal(i), field: 'purpose' }, text);
  const notes = (i: number) => (p.project().annotations.get(ids[i]!) ?? []).filter((a) => a.key === 'purpose' || a.key === 'boxPurpose').map((a) => a.shape);
  const x = (i: number) => page.model().placements.get(ids[i]!)!.pos[0];
  const y = page.model().placements.get(ids[0]!)!.pos[1];
  return { p, page, ids, terminal, own, notes, x, y };
};

describe('Verwendungszweck je Kästchen im Klemmenblock', () => {
  it('steht ohne Angabe senkrecht über dem Kästchen', () => {
    const t = setup();
    t.own(1, 'Ab UV 1.1 1F13');
    expect(t.notes(1)).toEqual([expect.objectContaining({ text: 'Ab UV 1.1 1F13', at: [t.x(1) + 220, t.y - 350], anchor: 'start', vertical: true })]);
    expect(t.notes(2)).toEqual([]);
  });

  it('steht wahlweise unten; der Text des Blocks rückt darunter', () => {
    const t = setup();
    t.own(2, 'Licht');
    S.setValue(t.p.s1.doc, A, { kind: 'devices', id: t.page.model().placements.get(t.ids[0]!)!.deviceId!, field: 'purpose' }, 'Einspeisung');
    S.setPurposeSide(t.page.doc, A, t.ids, 'bottom');
    expect(t.ids.map((id) => t.page.model().placements.get(id)!.purposeAt)).toEqual(['bottom', 'bottom', 'bottom']);
    const [own] = t.notes(2);
    expect(own).toMatchObject({ text: 'Licht', at: [t.x(2) + 220, t.y + 350], anchor: 'end', vertical: true });
    const block = t.notes(0).find((s) => s.text === 'Einspeisung')!;
    expect(block.at[1] - block.size * 0.75).toBeGreaterThan(own!.at[1] + S.textWidth('Licht', own!.size));
  });

  it('wiederholt einen eigenen Text nicht unter dem Block; abgeleitete stehen dort weiter', () => {
    const t = setup();
    t.own(0, 'Auf');
    expect(t.notes(0).map((s) => s.text)).toEqual(['Auf']);
  });

  it('ein eingefügtes Kästchen übernimmt die Lage der Reihe', () => {
    const t = setup();
    S.setPurposeSide(t.page.doc, A, t.ids, 'bottom');
    const made = S.insertBlockTerminal({ pageDoc: t.page.doc, locationDoc: t.p.s1.doc, locationId: t.p.s1.id }, A, t.ids[1]!, 'after', 'X1')!;
    expect(t.page.model().placements.get(made.id)!.purposeAt).toBe('bottom');
  });
});
