import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import * as S from '../src';
import { A, plant } from './plant';

/**
 * Lage des Verwendungszwecks an der einzelnen Klemme (Auftraggeber, 13.12.2026): rechts wie bisher oder senkrecht über
 * bzw. unter der Klemme, je Darstellung wählbar (`placements.purposeAt`, Schemaversion 13).
 */
const setup = () => {
  const p = plant(), page = p.page(p.s1, '1');
  const k = page.place('klemme', 100, 100), jack = page.place('rj45', 150, 100);
  for (const id of [k, jack]) S.setValue(p.s1.doc, A, { kind: 'terminals', id: page.model().placements.get(id)!.terminalId!, field: 'purpose' }, 'Licht Büro');
  const note = (id: string) => p.project().annotations.get(id)?.find((a) => a.key === 'purpose')?.shape;
  return { p, page, k, jack, note };
};

describe('Lage des Verwendungszwecks an der Klemme, Schemaversion 13', () => {
  it('liest Version 12 unverändert: Der Zweck bleibt rechts, verschobene Texte bleiben verschoben', () => {
    const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v12.voltaro', import.meta.url))));
    const index = S.readIndex(docs.index);
    expect([index.invalid, index.schemaVersion]).toEqual([[], 13]);
    expect([S.SCHEMA_VERSION, S.MIN_CLIENT_SCHEMA]).toEqual([13, 6]);
    const placements = [...docs.pages.values()].flatMap((d) => [...S.readPage(d).placements.values()]);
    expect(placements.filter((x) => x.terminalId)).toHaveLength(3);
    expect(placements.every((x) => x.purposeAt === undefined)).toBe(true);
    expect(placements.filter((x) => x.labels?.purpose).map((x) => x.labels!.purpose)).toEqual([[100, -200]]);
  });

  it('steht ohne Angabe rechts, waagrecht', () => {
    const t = setup();
    expect(t.note(t.k)).toMatchObject({ text: 'Licht Büro', at: [10300, 10080], anchor: 'start' });
    expect(t.note(t.k)!.vertical).toBeUndefined();
    expect(t.note(t.jack)).toMatchObject({ at: [15450, 10080], anchor: 'start' });
  });

  it('steht oben senkrecht rechts der Leitung und beginnt über der Zeile der Kennzeichen', () => {
    const t = setup();
    S.setPurposeSide(t.page.doc, A, [t.k, t.jack], 'top');
    expect(t.page.model().placements.get(t.k)!.purposeAt).toBe('top');
    // Von unten nach oben zu lesen: Der Text beginnt 3,5 mm über der Mitte und läuft nach oben. Das Kennzeichen einer
    // Nachbarklemme (3 mm hoch, Grundlinie 1 mm über der Mitte, Oberkante bei 3,25 mm) reicht so nicht in den Text.
    expect(t.note(t.k)).toMatchObject({ text: 'Licht Büro', at: [10220, 9650], anchor: 'start', vertical: true, size: 220 });
    const tag = S.LIBRARY.find((s) => s.id === 'basis:klemme')!.tagAt!.at;
    expect(10000 + tag[1] - 300 * 0.75).toBeGreaterThan(9650);
    // Buchse: ebenso, 1 mm über dem Kästchen (halbe Höhe 2,5 mm).
    expect(t.note(t.jack)).toMatchObject({ at: [15220, 9650], anchor: 'start', vertical: true });
    // Die Schrift liegt rechts der Leitung (x der Klemme) und links der nächsten Klemme im Abstand von 5 mm.
    const { at, size } = t.note(t.k)!;
    expect(at[0] - size * 0.75).toBeGreaterThan(10000);
    expect(at[0] + size * 0.2).toBeLessThan(10500 - 100);
  });

  it('steht unten senkrecht und endet unter dem Klemmenkreis', () => {
    const t = setup();
    S.setPurposeSide(t.page.doc, A, [t.k, t.jack], 'bottom');
    expect(t.note(t.k)).toMatchObject({ at: [10220, 10150], anchor: 'end', vertical: true });
    expect(t.note(t.jack)).toMatchObject({ at: [15220, 10300], anchor: 'end', vertical: true });
  });

  it('steht bei liegender Klemme waagrecht mittig über oder unter ihr', () => {
    const t = setup();
    S.orientElements(t.page.doc, A, [t.k], 'rotate');
    expect(t.page.model().placements.get(t.k)!.rot).toBe(90);
    S.setPurposeSide(t.page.doc, A, [t.k], 'top');
    expect(t.note(t.k)).toMatchObject({ at: [10000, 9850], anchor: 'middle' });
    expect(t.note(t.k)!.vertical).toBeUndefined();
    S.setPurposeSide(t.page.doc, A, [t.k], 'bottom');
    expect(t.note(t.k)).toMatchObject({ at: [10000, 10320], anchor: 'middle' });
  });

  it('gilt je Darstellung, nimmt eine Verschiebung von Hand zurück und lässt sich rückgängig machen', () => {
    const t = setup();
    S.moveLabel(t.page.doc, A, t.k, 'purpose', [100, -200]);
    const applied = S.setPurposeSide(t.page.doc, A, [t.k], 'bottom');
    const now = t.page.model().placements;
    expect([now.get(t.k)!.purposeAt, now.get(t.k)!.labels, now.get(t.jack)!.purposeAt]).toEqual(['bottom', undefined, undefined]);
    S.undoCommand(A, applied);
    const back = t.page.model().placements.get(t.k)!;
    expect([back.purposeAt, back.labels]).toEqual([undefined, { purpose: [100, -200] }]);
    // Zurück nach rechts: Das Feld entfällt.
    S.setPurposeSide(t.page.doc, A, [t.k], 'top');
    S.setPurposeSide(t.page.doc, A, [t.k], null);
    expect(t.page.model().placements.get(t.k)!.purposeAt).toBeUndefined();
    expect(t.note(t.k)).toMatchObject({ at: [10300, 10080], anchor: 'start' });
  });

  it('gilt nur für lose Klemmen: Andere Symbole und unbekannte Werte bleiben ohne Lage', () => {
    const t = setup();
    const ls = t.page.place('ls-1p', 50, 50);
    S.setPurposeSide(t.page.doc, A, [ls, t.k], 'top');
    expect(t.page.model().placements.get(ls)!.purposeAt).toBeUndefined();
    // Ein fremder Wert im Dokument wird beim Lesen übergangen.
    S.entityMap(t.page.doc, 'placements').get(t.k)!.set('purposeAt', 'left');
    expect(t.page.model().placements.get(t.k)!.purposeAt).toBeUndefined();
  });

  it('steht im Seitenauszug (Aufbau 8) und kommt beim Kopieren mit', () => {
    const t = setup();
    S.setPurposeSide(t.page.doc, A, [t.k], 'top');
    expect(S.EXTRACT_VERSION).toBe(8);
    const extract = S.extractPage(t.page.model());
    expect(extract.p.map((e) => e[7]?.pa)).toEqual(['top', undefined]);
    expect(S.extractSchema.parse(JSON.parse(JSON.stringify(extract)))).toEqual(extract);
    const fragment = S.extractFragment(t.page.model(), S.readSymbols(t.p.index), [t.k], S.readDevices(t.p.s1.doc), S.readTerminals(t.p.s1.doc));
    expect(fragment.placements[0]!.purposeAt).toBe('top');
    const copy = S.insertFragment(t.page.target, A, fragment, [20000, 10000]).ids[0]!;
    expect(t.page.model().placements.get(copy)!.purposeAt).toBe('top');
  });
});
