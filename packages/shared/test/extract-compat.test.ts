import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { z } from 'zod';
import * as S from '../src';
import { plant } from './plant';

/**
 * Schema der Seitenauszüge, wie es der Stand auf `main` (Schema 6, Aufbau 3) liest. Wortgleich übernommen und nie
 * nachführen: Clients dieses Stands bleiben zugelassen (`MIN_CLIENT_SCHEMA` 6) und verwerfen jede Seite, die nicht passt.
 */
const str = z.string().max(200);
const int = z.number().int();
const extra = z.object({ p: str.optional(), r: str.optional(), rc: z.array(str).optional(), pn: z.record(z.string(), str).optional(), t: str.optional() });
const oldSchema = z.object({
  p: z.array(z.union([z.tuple([str, str, str, int, int, int, int]), z.tuple([str, str, str, int, int, int, int, extra])])),
  w: z.array(z.tuple([int, str, int, str, str, str])),
  m: z.array(z.tuple([int, str])),
  n: z.array(z.tuple([z.array(int), z.array(z.tuple([str, str, int]))])),
  c: z.array(z.tuple([str, str])),
});

/** Seite mit allem, was seit Aufbau 3 neu ist: zwei und drei Leiter je Anschluss, Schiene, Abgriff, fixierter Anschlussname. */
function drawn() {
  const p = plant(), page = p.page(p.s1, '1');
  const rail = p.rail(page, 'L1', 3000);
  const a = page.place('sicherung', 90, 60), b = page.place('sicherung', 130, 60), c = page.place('sicherung', 170, 60), d = page.place('oeffner', 210, 60);
  page.tap(rail, 9000, a);
  page.wire(a, '2', b, '2');
  page.wire(a, '2', c, '2');
  S.setValue(page.doc, { userId: 'anna', now: () => 1 }, { kind: 'placements', id: d, field: 'pin:21' }, '51');
  const extract = S.extractPage(page.model());
  return { p, page, rail, a, extract };
}
/** Wie ein Auszug im abgeleiteten Dokument ankommt. */
const stored = (value: unknown) => {
  const doc = new Y.Doc();
  doc.getMap('pages').set('seite', JSON.parse(JSON.stringify(value)));
  return S.readExtracts(doc).get('seite');
};

describe('Seitenauszüge zwischen altem und neuem Stand', () => {
  it('ein Client auf Stand main liest die neuen Auszüge', () => {
    const { page, rail, a, extract } = drawn();
    expect(extract.m.length).toBeGreaterThan(0);
    const old = oldSchema.safeParse(JSON.parse(JSON.stringify(extract)));
    expect(old.error).toBeUndefined();
    const at = extract.p.findIndex((e) => e[0] === a);
    expect(old.data!.m).toContainEqual([at, '2']);
    // Der alte Leser schlägt Gegenstellen als `p[nach]` nach: Eine Schiene (-2) ist für ihn wie ein offenes Ende (-1).
    const toRail = old.data!.w.filter((w) => w[2] < 0);
    expect(toRail).toContainEqual([at, '1', -2, rail, '', '']);
    expect(old.data!.p[-2]).toBeUndefined();
    // Netzeinträge einer Schiene (Quelle 2) behalten ihr Potenzial.
    expect(old.data!.n.flatMap((n) => n[1])).toContainEqual([page.model().rails.get(rail)!.potentialId, rail, 2]);
  });

  it('die Leiterzahl steht neben `m` und bleibt für den neuen Stand erhalten', () => {
    const { page, a, extract } = drawn();
    const at = extract.p.findIndex((e) => e[0] === a);
    expect(extract.mc[extract.m.findIndex((m) => m[0] === at && m[1] === '2')]).toBe(2);
    const b = page.place('sicherung', 250, 60);
    page.wire(a, '2', b, '2');
    // Das Zeichnen nimmt keine dritte Leitung an; sie entsteht durch gleichzeitiges Arbeiten.
    const model = page.model();
    const first = [...model.connections.values()].find((c) => 'placement' in c.a && c.a.placement === a && c.a.pin === '2')!;
    model.connections.set('dritte', { ...first, id: 'dritte' });
    const three = stored(S.extractPage(model))!;
    const index = three.m.findIndex((m) => three.p[m[0]]![0] === a && m[1] === '2');
    expect(three.mc[index]).toBeGreaterThan(2);
  });

  it('der neue Stand liest Auszüge von main', () => {
    const { p, page, a, extract } = drawn();
    const at = extract.p.findIndex((e) => e[0] === a);
    // Aufbau 3: ohne `r`, `a` und `mc`, ohne Schienen in `w` und `n`.
    const main = {
      p: extract.p, w: extract.w.filter((w) => w[2] !== -2), m: [[at, '2']], n: [], c: [],
    };
    expect(oldSchema.safeParse(main).error).toBeUndefined();
    const read = stored(main)!;
    expect(read).toMatchObject({ r: [], a: [], m: [[at, '2']] });
    const index = S.readIndex(p.index);
    const project = S.resolveProject({ indexDoc: p.index, index, symbols: S.readSymbols(p.index), devices: new Map(), extracts: new Map([[page.id, read]]) });
    // Ohne Zahl gelten zwei Leiter: keine Meldung «mehr als zwei».
    expect(project.issues.filter((i) => i.code === 'pin-full')).toEqual([]);
  });
});

describe('Kanalkontakt im Seitenauszug', () => {
  it('kommt ohne neue Felder aus: der alte Leser liest ihn, der neue findet Spiegel und Rückverweis', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const miniserver = S.LOXONE_LIBRARY.find((s) => s.id === 'loxone:miniserver')!;
    const box = S.insertFragment(page.target, { userId: 'anna', now: () => 1 }, S.symbolFragment(miniserver), [20000, 10000]).ids[0]!;
    const contact = page.place('kanalkontakt', 90, 60);
    const ctx = { userId: 'anna', now: () => 2 };
    const deviceId = page.model().placements.get(box)!.deviceId!;
    S.assignToDevice(page.doc, ctx, p.project(), contact, deviceId, p.s1.id);
    S.setChannel(page.doc, ctx, contact, S.channelsOf(miniserver)[0]!);
    const extract = S.extractPage(page.model());
    expect(oldSchema.safeParse(JSON.parse(JSON.stringify(extract))).error).toBeUndefined();
    const read = stored(extract)!;
    expect(read.p.find((e) => e[0] === contact)![7]).toMatchObject({ pn: { 1: 'Q1.1', 2: 'Q1.2' }, pf: ['1', '2'] });
    const devices = new Map([...S.readDevices(p.s1.doc)].map(([id, d]) => [id, { ...d, locationId: p.s1.id }] as const));
    const project = S.resolveProject({ indexDoc: p.index, index: S.readIndex(p.index), symbols: S.readSymbols(p.index), devices, extracts: new Map([[page.id, read]]) });
    expect(project.annotations.get(box)!.map((a) => a.shape.text)).toEqual([expect.stringMatching(/^Q1\.1\/Q1\.2 {2}1\.\d$/)]);
    expect(project.annotations.get(contact)!.map((a) => a.shape.text)).toEqual([expect.stringMatching(/^\(1\.\d\)$/)]);
  });
});
