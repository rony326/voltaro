import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '../src';
import { A, plant } from './plant';

/** Kontakte an WAGO-Modulen (Auftraggeber, 16.12.2026): Ausgänge mit einer Klemme, und Module, die nur als Front gezeichnet sind. */
const wago = (id: string) => S.WAGO_LIBRARY.find((s) => s.id === id)!;
const channel = (label: string) => S.channelsOf(wago('wago:750-530')).find((c) => c.label === label)!;

/** Schliesser auf Seite 1, Front des 750-530 auf Seite 20, beide am selben Betriebsmittel. */
function frontOnly({ scale = 1 }: { scale?: S.PageScale } = {}) {
  const p = plant();
  const docs = p.docs();
  const plan = p.page(p.s1, '1');
  const front = { id: S.createPage(p.index, A, { locationId: p.s1.id, name: 'Aufbau', number: '20', type: 'front' }).id, doc: new Y.Doc() };
  docs.pages.set(front.id, front.doc);
  S.setPlain(p.index, A, { kind: 'pages', id: front.id, field: 'scale' }, scale);
  const device = S.createDevice(p.s1.doc, A, '-1K6').id;
  const module = S.placeFrontDevice(front.doc, A, { symbol: S.freezeSymbol(p.index, wago('wago-view:750-530')), deviceId: device, locationId: p.s1.id, pos: [10000, 5000] }).id;
  const contact = plan.place('schliesser', 130, 60);
  S.assignToDevice(plan.doc, A, p.project(), contact, device, p.s1.id);
  return { p, plan, front, device, module, contact };
}
const pinNames = (plan: ReturnType<ReturnType<typeof plant>['page']>, id: string) => {
  const names = plan.model().placements.get(id)!.pinNames!;
  return [names['13']?.value, names['14']?.value];
};

describe('Ausgang mit einer Klemme', () => {
  it('ein Schliesser wählt ihn: Klemme oben, unten leer', () => {
    expect(S.channelNames(channel('DO 1'), 'basis:schliesser')).toEqual({ 13: '1 DO 1', 14: '' });
    expect(S.channelsFor(S.channelsOf(wago('wago:750-530')), 'basis:schliesser')).toHaveLength(8);
    // Öffner und Wechsler brauchen weiter einen Wechslerkanal.
    expect(S.channelNames(channel('DO 1'), 'basis:oeffner')).toBeNull();
  });
});

describe('Modul nur als Frontansicht', () => {
  it('die Front liefert die Kanäle des Moduls', () => {
    expect(S.channelsOf(wago('wago-view:750-530'))).toEqual(S.channelsOf(wago('wago:750-530')));
    const x = frontOnly();
    expect(S.channelSource(x.p.project(), x.device)!.placement.id).toBe(x.module);
  });

  it('Spiegel unter der Front, Rückverweis am Kontakt', () => {
    const x = frontOnly();
    S.setChannel(x.plan.doc, A, x.contact, channel('DO 1'));
    expect(pinNames(x.plan, x.contact)).toEqual(['1 DO 1', '']);
    expect(x.p.texts(x.module)).toEqual(['1 DO 1', expect.stringMatching(/^1\.\d+$/)]);
    expect(x.p.texts(x.contact)).toEqual([expect.stringMatching(/^\(20\.\d+\)$/)]);
    const resolved = x.p.project();
    expect(resolved.annotations.get(x.module)![0]!.jump).toEqual({ pageId: x.plan.id, placementId: x.contact });
    expect(resolved.annotations.get(x.contact)![0]!.jump).toEqual({ pageId: x.front.id, placementId: x.module });
    // Unter der Front (100 mm hoch), mittig.
    const [first] = resolved.annotations.get(x.module)!;
    expect(first!.shape.at[0]).toBe(10625);
    expect(first!.shape.at[1]).toBeGreaterThanOrEqual(15600);
  });

  it('bei verkleinertem Massstab senkrecht und in Papiergrösse', () => {
    const x = frontOnly({ scale: 5 });
    S.setChannel(x.plan.doc, A, x.contact, channel('DO 1'));
    const [only, ...rest] = x.p.project().annotations.get(x.module)!;
    expect(rest).toEqual([]);
    expect(only!.shape).toMatchObject({ vertical: true, size: 1100 });
  });

  it('mit Modulsymbol im Plan steht der Spiegel dort und nicht an der Front', () => {
    const x = frontOnly();
    const other = x.p.page(x.p.s1, '2');
    const box = other.place('schuetz-spule', 100, 100);
    S.setPlain(other.doc, A, { kind: 'placements', id: box, field: 'deviceId' }, x.device);
    expect(x.p.project().annotations.get(x.module)).toBeUndefined();
  });
});
