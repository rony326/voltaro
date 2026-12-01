import * as Y from 'yjs';
import * as S from '../src';

let clock = 1000;
export const ctx = (userId: string): S.CommandContext => ({ userId, now: () => ++clock });
export const A = ctx('anna'), B = ctx('beat');
export const sync = (a: Y.Doc, b: Y.Doc) => { Y.applyUpdate(b, Y.encodeStateAsUpdate(a)); Y.applyUpdate(a, Y.encodeStateAsUpdate(b)); };
export const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`)!;

/** Zwei Schränke mit je einer Seite. x in mm; bei A3 quer und 10 Pfaden ist jeder Pfad 39 mm breit. */
export function plant() {
  const index = new Y.Doc();
  S.initDoc(index);
  const plantId = S.createPlant(index, A, { tag: '=A1', name: '' }).id;
  const cabinet = (tag: string) => {
    const id = S.createLocation(index, A, { plantId, tag, name: '' }).id;
    return { id, doc: new Y.Doc() };
  };
  const s1 = cabinet('+S1'), s2 = cabinet('+S2');
  const pages = new Map<string, Y.Doc>();
  const page = (cab: typeof s1, number: string) => {
    const pageId = S.createPage(index, A, { locationId: cab.id, name: '', number }).id;
    const doc = new Y.Doc();
    pages.set(pageId, doc);
    const target = { indexDoc: index, locationDoc: cab.doc, pageDoc: doc, locationId: cab.id, pageId };
    const place = (symbol: string, x: number, y: number) => S.insertFragment(target, A, S.symbolFragment(lib(symbol)), [x * 100, y * 100]).ids[0]!;
    const wire = (a: string, ap: string, b: string, bp: string) => S.connect(doc, A, S.readSymbols(index), { type: 'pin', placement: a, pin: ap }, { type: 'pin', placement: b, pin: bp })!;
    const model = () => S.readPage(doc);
    const tag = (id: string) => S.readDevices(cab.doc).get(model().placements.get(id)!.deviceId!)!.tag.value;
    const link = (id: string, value: string, who = A, on = doc) => S.setValue(on, who, { kind: 'placements', id, field: 'ref' }, value);
    /** Abgriff an einer Schiene bei x (1/100 mm), mit dem Anschluss verbunden. */
    const tap = (railId: string, x: number, placement?: string, pin = '1') => {
      const id = S.createJunction(doc, A, [x, 0], railId).id;
      if (placement) S.connect(doc, A, S.readSymbols(index), { type: 'pin', placement, pin }, { type: 'junction', id });
      return id;
    };
    const join = (a: string, b: string) => S.connect(doc, A, S.readSymbols(index), { type: 'junction', id: a }, { type: 'junction', id: b })!;
    const checks = (code: S.CheckCode) => S.checkPage(model(), S.readSymbols(index), new Map(), S.readIndex(index).wireColors).filter((i) => i.code === code);
    const stripOf = (id: string) => S.readTerminals(cab.doc).get(model().placements.get(id)!.terminalId!)!.stripId;
    return { id: pageId, doc, place, wire, model, tag, link, target, tap, join, checks, stripOf };
  };
  const project = () => {
    const devices = new Map([s1, s2].flatMap((c) => [...S.readDevices(c.doc)].map(([id, d]) => [id, { ...d, locationId: c.id }] as const)));
    const terminals = new Map([s1, s2].flatMap((c) => [...S.readTerminals(c.doc)].map(([id, t]) => [id, { ...t, locationId: c.id }] as const)));
    return S.resolveProject({ indexDoc: index, index: S.readIndex(index), symbols: S.readSymbols(index), devices, terminals, extracts: new Map([...pages].map(([id, d]) => [id, S.extractPage(S.readPage(d))])) });
  };
  const texts = (id: string) => (project().annotations.get(id) ?? []).map((a) => a.shape.text);
  const codes = (code: S.CheckCode) => project().issues.filter((i) => i.code === code);
  /** Potenzial nach Name, bei Bedarf angelegt. */
  const potential = (name: string) =>
    [...S.readIndex(index).potentials.values()].find((p) => !p.deleted && p.name.value === name)?.id ?? S.createPotential(index, A, name).id;
  /** Schiene in 1/100 mm; ohne Enden über die ganze Zeichenfläche. */
  const rail = (page: { doc: Y.Doc }, potentialName: string, y: number, x1 = S.drawingArea('A3L').x, x2 = S.drawingArea('A3L').right) =>
    S.createRail(page.doc, A, { potentialId: potential(potentialName), y, x1, x2 }).id;
  /** Alle Dokumente für Vergleich und Export. */
  const docs = (): S.ProjectDocs => ({ index, locations: new Map([[s1.id, s1.doc], [s2.id, s2.doc]]), pages });
  return { index, plantId, s1, s2, page, project, texts, codes, potential, rail, docs };
}
