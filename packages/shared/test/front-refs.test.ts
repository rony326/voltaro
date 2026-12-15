import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '../src';
import { A, plant } from './plant';

/**
 * Front-Seiten verändern die Auswertung nicht (Entwurf `2026-12-15-disposition-front-design.md`): Stückliste, Prüfungen,
 * Verweise und Kontaktspiegel zählen Betriebsmittel, die Ansicht auf der Front ist nie Hauptdarstellung.
 */
const view = (name: string) => S.FRONT22.find((s) => s.id === `front22-view:${name}`)!;

function project({ frontFirst = false, freeze = true } = {}) {
  const p = plant();
  const docs = p.docs();
  const frontPage = () => {
    const id = S.createPage(p.index, A, { locationId: p.s1.id, name: 'Tür', number: '20', type: 'front' }).id;
    const doc = new Y.Doc();
    docs.pages.set(id, doc);
    return { id, doc };
  };
  const early = frontFirst ? frontPage() : undefined;
  const plan = p.page(p.s1, '1');
  const s1 = plan.place('leuchttaster-s', 100, 100);
  const k1 = plan.place('schuetz-spule', 200, 100);
  const contact = plan.place('schliesser', 250, 100);
  // Der Schliesser gehört zum Schütz: Kontaktspiegel unter der Spule, Rückverweis am Kontakt.
  S.setPlain(plan.doc, A, { kind: 'placements', id: contact, field: 'deviceId' }, plan.model().placements.get(k1)!.deviceId!);
  const front = early ?? frontPage();
  const keyOf = (name: string) => (freeze ? S.freezeSymbol(p.index, view(name)) : S.symbolKey(view(name)));
  const device = (id: string) => plan.model().placements.get(id)!.deviceId!;
  const put = (name: string, deviceId: S.Id, x: number) => S.placeFrontDevice(front.doc, A, { symbol: keyOf(name), deviceId, locationId: p.s1.id, pos: [x, 10000] }).id;
  /** Seiteninhalt der Front, wie ihn Editor und PDF zeichnen. */
  const frontShapes = () => {
    const resolved = p.project();
    return S.pageShapes({
      model: S.readPage(front.doc), symbols: S.readSymbols(p.index), devices: new Map([...S.readDevices(p.s1.doc)]), format: 'A3L', paths: 0,
      title: { project: 'P', plant: '=A1', location: '+S1', pageNumber: '20', pageName: 'Tür' }, scale: 5, annotations: resolved.annotations,
    });
  };
  return { p, plan, front, s1, k1, contact, device, put, frontShapes, keyOf };
}
const texts = (shapes: S.Shape[]) => shapes.flatMap((s) => (s.t === 'text' ? [s.text] : []));
const context = (p: ReturnType<typeof plant>): S.DocContext => {
  const docs = p.docs();
  return { projectName: 'P', indexDoc: p.index, project: p.project(), symbols: S.readSymbols(p.index), pages: new Map([...docs.pages].map(([id, d]) => [id, S.readPage(d)])) };
};
/** Alles, was die Auswertung über den Stromlaufplan sagt: Hinweise, Beschriftungen und Hauptdarstellungen. */
const evaluation = (x: ReturnType<typeof project>) => {
  const resolved = x.p.project();
  const planIds = [...x.plan.model().placements.keys()];
  return {
    issues: resolved.issues.map((i) => [i.code, i.kind, i.id, i.values.join('|')]),
    annotations: planIds.map((id) => (resolved.annotations.get(id) ?? []).map((a) => [a.key, a.shape.text])),
    main: [...resolved.byDevice].map(([id, list]) => [id, list[0]!.placement.id]),
  };
};

describe('Front-Seiten und Auswertung', () => {
  it('-S1 auf Plan und Front: Stückliste zählt einmal, keine Meldung, Kontaktspiegel unverändert', () => {
    const x = project();
    const tag = x.plan.tag(x.s1);
    const before = evaluation(x);
    const parts = () => S.asLines(S.partsList(context(x.p), x.p.s1.id)).slice(1);
    const listBefore = parts();
    x.put('leuchttaster', x.device(x.s1), 10000);
    x.put('meldeleuchte', x.device(x.k1), 40000);
    const after = evaluation(x);
    expect(after).toEqual(before);
    expect(x.p.project().issues.filter((i) => i.pageId === x.front.id)).toEqual([]);
    expect(parts()).toEqual(listBefore);
    expect(parts().filter((r) => r[0] === tag)).toHaveLength(1);
    expect(parts().find((r) => r[0] === tag)![1]).toBe('Leuchttaster Schliesser');
    // Der Kontaktspiegel steht unter der Spule und führt nur den Schliesser.
    expect(after.annotations[1]!.filter(([key]) => String(key).startsWith('mirror:'))).toHaveLength(1);
  });

  it('die Front ist nie Hauptdarstellung, auch vor dem Plan und ohne eingefrorenes Symbol', () => {
    for (const options of [{ frontFirst: true }, { frontFirst: true, freeze: false }, {}]) {
      const x = project(options);
      const before = evaluation(x);
      const fs1 = x.put('leuchttaster', x.device(x.s1), 10000);
      const fk1 = x.put('meldeleuchte', x.device(x.k1), 40000);
      const resolved = x.p.project();
      expect(resolved.byDevice.get(x.device(x.s1))!.map((l) => l.placement.id), JSON.stringify(options)).toEqual([x.s1, fs1]);
      expect(resolved.byDevice.get(x.device(x.k1))!.map((l) => l.placement.id), JSON.stringify(options)).toEqual([x.k1, x.contact, fk1]);
      expect(resolved.issues.filter((i) => i.pageId === x.front.id && i.code !== 'no-symbol'), JSON.stringify(options)).toEqual([]);
      expect(resolved.issues.filter((i) => i.pageId !== x.front.id).map((i) => [i.code, i.id]), JSON.stringify(options)).toEqual(before.issues.map((i) => [i[0], i[2]]));
    }
  });

  it('zeichnet keine Verweise an Front-Darstellungen', () => {
    const x = project({ frontFirst: true });
    const ids = [x.put('leuchttaster', x.device(x.s1), 10000), x.put('meldeleuchte', x.device(x.k1), 40000)];
    const resolved = x.p.project();
    for (const id of ids) expect(resolved.annotations.get(id)).toBeUndefined();
    // Auf der Front stehen nur Schriftfeld, Kennzeichen und Bezeichnungen, kein Seitenverweis.
    const shown = texts(x.frontShapes());
    expect(shown.filter((t) => /→|\(.*\d.*\)|\d+\.\d/.test(t))).toEqual([]);
  });

  it('Umbenennen im Plan ändert den Text auf der Front', () => {
    const x = project();
    const tag = x.plan.tag(x.s1);
    S.setValue(x.p.s1.doc, A, { kind: 'devices', id: x.device(x.s1), field: 'label' }, 'Start');
    x.put('leuchttaster', x.device(x.s1), 10000);
    expect(texts(x.frontShapes())).toContain(tag);
    S.setValue(x.p.s1.doc, A, { kind: 'devices', id: x.device(x.s1), field: 'tag' }, '-S9');
    expect(texts(x.frontShapes())).toEqual(expect.arrayContaining(['-S9', 'Start']));
    expect(texts(x.frontShapes())).not.toContain(tag);
  });

  it('das PDF-Blatt der Front trägt Kennzeichen und Bezeichnung', () => {
    const x = project();
    const tag = x.plan.tag(x.s1);
    S.setValue(x.p.s1.doc, A, { kind: 'devices', id: x.device(x.s1), field: 'label' }, 'Start');
    x.put('leuchttaster', x.device(x.s1), 10000);
    const sheet = S.buildDocumentation(context(x.p), { locations: [x.p.s1.id] }).find((s) => s.part === 'fronts')!;
    expect(sheet.pageId).toBe(x.front.id);
    const shown = sheet.draw().shapes.flatMap((s) => (s.t === 'text' ? [s.text] : []));
    expect(shown).toEqual(expect.arrayContaining([tag, 'Start']));
  });

  it('das Symbolverzeichnis führt keine Ansichten, die nur auf Fronten stehen', () => {
    const x = project();
    const names = () => S.asLines(S.symbolLegend(context(x.p), x.p.s1.id)).slice(1).map((r) => r[1]);
    const before = names();
    x.put('leuchttaster', x.device(x.s1), 10000);
    const only = S.createDevice(x.p.s1.doc, A, '-S5').id;
    x.put('notaus', only, 40000);
    expect(names()).toEqual(before);
    expect(names()).not.toContain('Leuchttaster');
  });

  it('Betriebsmittel nur auf der Front: keine Meldung, Stückliste, Suche und Neunummerieren', () => {
    const x = project();
    const before = evaluation(x);
    const only = S.createDevice(x.p.s1.doc, A, '-S5').id;
    const fid = x.put('notaus', only, 40000);
    const resolved = x.p.project();
    expect(evaluation(x).issues).toEqual(before.issues);
    expect(evaluation(x).annotations).toEqual(before.annotations);
    // Stückliste: einmal, mit dem Namen der Ansicht.
    const rows = S.asLines(S.partsList(context(x.p), x.p.s1.id)).slice(1);
    expect(rows.filter((r) => r[0] === '-S5').map((r) => [r[1], r[2]])).toEqual([['Not-Halt', '1']]);
    // Die Suche springt auf die Front.
    const [hit] = S.searchProject(resolved, '-S5');
    expect(hit!.target).toEqual({ type: 'element', pageId: x.front.id, elementId: fid });
    expect(hit!.where.startsWith('+S1 / 20')).toBe(true);
    // Neunummerieren bricht nicht; die Geräte im Plan behalten ihre Vorschläge.
    const plan = S.planRenumber(resolved, x.p.index, S.readSymbols(x.p.index));
    expect(plan.filter((r) => r.deviceId !== only)).toEqual([]);
    expect(() => S.planRenumber(resolved, x.p.index, S.readSymbols(x.p.index), { pageId: x.front.id })).not.toThrow();
    expect(S.deviceChoices(resolved, x.device(x.s1), '-S5', 10).list.map((d) => d.id)).toContain(only);
  });

  it('Neunummerieren und Suche richten sich nach dem Plan, nicht nach der Front', () => {
    const x = project({ frontFirst: true });
    const symbols = S.readSymbols(x.p.index);
    const renumber = () => S.planRenumber(x.p.project(), x.p.index, symbols).map((r) => [r.deviceId, r.to]);
    // Die Kennzeichen entsprechen dem Plan: Wäre die Front vorne Hauptdarstellung, schlüge es Seite 20 vor.
    const before = renumber();
    expect(before).toEqual([]);
    x.put('leuchttaster', x.device(x.s1), 10000);
    expect(renumber()).toEqual(before);
    const [hit] = S.searchProject(x.p.project(), 'Leuchttaster');
    expect(hit!.target).toEqual({ type: 'element', pageId: x.plan.id, elementId: x.s1 });
  });

  it('gelöschtes Betriebsmittel unter einer Front-Darstellung: Zeichnen und Auswertung werfen nicht', () => {
    const x = project();
    const tag = x.plan.tag(x.s1);
    const fid = x.put('leuchttaster', x.device(x.s1), 10000);
    S.setPlain(x.p.s1.doc, A, { kind: 'devices', id: x.device(x.s1), field: 'deletedAt' }, 5);
    expect(() => x.frontShapes()).not.toThrow();
    expect(texts(x.frontShapes())).not.toContain(tag);
    const resolved = x.p.project();
    expect(() => resolved.issues).not.toThrow();
    expect(resolved.annotations.get(fid)).toBeUndefined();
    expect(() => S.buildDocumentation(context(x.p), { locations: [x.p.s1.id] }).map((s) => s.draw())).not.toThrow();
  });

  it('der Pfad einer Front-Darstellung folgt den Spalten im Massstab der Seite', () => {
    const x = project();
    const only = S.createDevice(x.p.s1.doc, A, '-S5').id;
    // 400 mm auf einer Front 1:5 (A3 quer, 10 Pfade): auf dem Blatt 80 mm, also in der Spalte, die bei 1:1 bei 80 mm läge.
    const fid = x.put('notaus', only, 40000);
    const paths = S.pathCount(x.p.index, S.readIndex(x.p.index).locations.get(x.p.s1.id), 'A3L');
    const edges = S.pathEdges('A3L', paths).map((e) => e * 5);
    const expected = edges.findIndex((e, i) => 40000 >= e && 40000 < edges[i + 1]!) + 1;
    expect([expected, S.pathAt(40000, 'A3L', paths)]).toEqual([2, 10]);
    const resolver = new S.ProjectResolver();
    const input = () => {
      const docs = x.p.docs();
      return {
        indexDoc: x.p.index, index: S.readIndex(x.p.index), symbols: S.readSymbols(x.p.index),
        devices: new Map([...S.readDevices(x.p.s1.doc)].map(([id, d]) => [id, { ...d, locationId: x.p.s1.id }] as const)),
        extracts: new Map([...docs.pages].map(([id, d]) => [id, S.extractPage(S.readPage(d))])),
      };
    };
    let resolved = resolver.resolve(input());
    expect(resolved.placements.get(fid)!.path).toBe(expected);
    expect(S.searchProject(resolved, '-S5')[0]!.where).toBe(`+S1 / 20.${expected}`);
    expect(S.planRenumber(resolved, x.p.index, S.readSymbols(x.p.index)).map((r) => r.to)).toEqual([`-20S${expected}`]);
    // Ein anderer Massstab baut die Seite neu auf: Bei 1:10 sind es 40 mm.
    S.setPlain(x.p.index, A, { kind: 'pages', id: x.front.id, field: 'scale' }, 10);
    resolved = resolver.resolve(input());
    expect(resolved.placements.get(fid)!.path).toBe(1);
    // Der Stromlaufplan bleibt bei 1:1.
    expect(resolved.placements.get(x.s1)!.path).toBe(S.pathAt(10000, 'A3L', paths));
  });
});
