import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '../src';
import { A, B, plant, sync } from './plant';

type Text = Extract<S.Shape, { t: 'text' }>;
const texts = (shapes: S.Shape[]) => shapes.filter((s): s is Text => s.t === 'text');
const labelled = (shapes: S.Shape[], key: string) => texts(shapes).find((s) => s.label === key);

/** Formen einer Darstellung, wie Bildschirm und PDF sie zeichnen. */
function drawn(p: ReturnType<typeof plant>, page: ReturnType<ReturnType<typeof plant>['page']>, id: string) {
  const model = page.model();
  const devices = new Map([...S.readDevices(p.s1.doc), ...S.readDevices(p.s2.doc)]);
  return S.placementShapes(model.placements.get(id)!, S.readSymbols(p.index).get(model.placements.get(id)!.symbol), S.placementTag(model.placements.get(id)!, devices), S.placementRating(model.placements.get(id)!, devices));
}

/** Seite mit Querverweisen, wie sie gedruckt wird. */
function sheet(p: ReturnType<typeof plant>, page: ReturnType<ReturnType<typeof plant>['page']>) {
  const project = p.project();
  return S.pageShapes({ model: page.model(), symbols: S.readSymbols(p.index), devices: project.devices, format: 'A3L', paths: 10, title: { project: '', plant: '', location: '', pageNumber: '', pageName: '' }, annotations: project.annotations });
}

describe('Verschiebbare Beschriftungen', () => {
  it('Kennzeichen und Anschlussname wandern mit dem Symbol', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const s = page.place('schalter', 90, 60);
    const before = drawn(p, page, s);
    const tag = labelled(before, 'tag')!, pin = labelled(before, 'pin:13');
    expect(tag.text).toBe(page.tag(s));
    expect(pin).toBeDefined();
    S.moveLabel(page.doc, A, s, 'tag', [1000, -520]);
    S.moveLabel(page.doc, A, s, 'pin:13', [-250, 0]);
    expect(page.model().placements.get(s)!.labels).toEqual({ tag: [1000, -500], 'pin:13': [-250, 0] });
    S.moveElements(page.doc, A, [s], [2500, 5000]);
    const after = drawn(p, page, s);
    expect(labelled(after, 'tag')!.at).toEqual([tag.at[0] + 2500 + 1000, tag.at[1] + 5000 - 500]);
    expect(labelled(after, 'pin:13')!.at).toEqual([pin!.at[0] + 2500 - 250, pin!.at[1] + 5000]);
  });

  it('gedrehtes Symbol: die Verschiebung gilt in Blattrichtung', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const s = page.place('schalter', 90, 60);
    S.orientElements(page.doc, A, [s], 'rotate');
    const plain = labelled(drawn(p, page, s), 'tag')!;
    S.moveLabel(page.doc, A, s, 'tag', [500, 0]);
    expect(labelled(drawn(p, page, s), 'tag')!.at).toEqual([plain.at[0] + 500, plain.at[1]]);
    S.orientElements(page.doc, A, [s], 'rotate');
    S.orientElements(page.doc, A, [s], 'rotate');
    S.orientElements(page.doc, A, [s], 'rotate');
    const turned = labelled(drawn(p, page, s), 'tag')!;
    S.moveLabel(page.doc, A, s, 'tag', null);
    expect(labelled(drawn(p, page, s), 'tag')!.at).toEqual([turned.at[0] - 500, turned.at[1]]);
  });

  it('zwei Kopien verschieben gleichzeitig verschiedene Texte: beide bleiben', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const s = page.place('schalter', 90, 60);
    const other = new Y.Doc();
    sync(page.doc, other);
    S.moveLabel(page.doc, A, s, 'tag', [500, 500]);
    S.moveLabel(other, B, s, 'pin:14', [-500, 0]);
    sync(page.doc, other);
    for (const doc of [page.doc, other]) expect(S.readPage(doc).placements.get(s)!.labels).toEqual({ tag: [500, 500], 'pin:14': [-500, 0] });
  });

  it('Querverweis, Potenzialname und Kontaktspiegelzeile stehen in pageShapes an der neuen Lage', () => {
    const p = plant(), a = p.page(p.s1, '1');
    const coil = a.place('schuetz-spule', 90, 60), contact = a.place('schliesser', 130, 60);
    S.assignToDevice(a.doc, A, p.project(), contact, a.model().placements.get(coil)!.deviceId!, p.s1.id);
    const x = a.place('abbruch', 200, 60), y = a.place('abbruch', 250, 60);
    a.link(x, S.linkValue(a.id, y));
    S.setPlain(a.doc, A, { kind: 'placements', id: x, field: 'potentialId' }, p.potential('L1'));
    const keys = (id: string) => (p.project().annotations.get(id) ?? []).map((n) => n.key);
    expect(keys(coil)).toEqual([`mirror:${contact}`]);
    expect(keys(contact)).toEqual(['coil']);
    expect(keys(x)).toEqual(['potential', `ref:${y}`]);
    const before = sheet(p, a);
    const at = (shapes: S.Shape[], key: string, text: string) => texts(shapes).find((s) => s.label === key && s.text.includes(text))!.at;
    const mirror = at(before, `mirror:${contact}`, '13/14'), back = at(before, 'coil', '('), ref = at(before, `ref:${y}`, '→'), name = at(before, 'potential', 'L1');
    S.moveLabel(a.doc, A, coil, `mirror:${contact}`, [0, 1000]);
    S.moveLabel(a.doc, A, contact, 'coil', [-1000, 0]);
    S.moveLabel(a.doc, A, x, `ref:${y}`, [500, 500]);
    S.moveLabel(a.doc, A, x, 'potential', [-500, 0]);
    const after = sheet(p, a);
    expect(at(after, `mirror:${contact}`, '13/14')).toEqual([mirror[0], mirror[1] + 1000]);
    expect(at(after, 'coil', '(')).toEqual([back[0] - 1000, back[1]]);
    expect(at(after, `ref:${y}`, '→')).toEqual([ref[0] + 500, ref[1] + 500]);
    expect(at(after, 'potential', 'L1')).toEqual([name[0] - 500, name[1]]);
  });

  it('Seitenauszug bleibt unberührt', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const s = page.place('schalter', 90, 60);
    const before = S.extractPage(page.model());
    S.moveLabel(page.doc, A, s, 'tag', [500, 500]);
    expect(S.extractPage(page.model())).toEqual(before);
  });

  it('Fragment und Makro nehmen Verschiebungen mit; Verweise auf Kopiertes zeigen auf die Kopie', () => {
    const p = plant(), a = p.page(p.s1, '1'), b = p.page(p.s1, '2');
    const coil = a.place('schuetz-spule', 90, 60), contact = a.place('schliesser', 130, 60);
    S.assignToDevice(a.doc, A, p.project(), contact, a.model().placements.get(coil)!.deviceId!, p.s1.id);
    S.moveLabel(a.doc, A, coil, 'tag', [500, 0]);
    S.moveLabel(a.doc, A, coil, `mirror:${contact}`, [0, 500]);
    S.moveLabel(a.doc, A, contact, 'pin:13', [-500, 0]);
    const fragment = S.extractFragment(a.model(), S.readSymbols(p.index), [coil, contact]);
    S.saveMacro(p.index, 'Schütz', fragment);
    const macro = S.readMacros(p.index)[0]!.fragment;
    const { ids } = S.insertFragment(b.target, A, macro, [10000, 10000]);
    const model = b.model();
    const [newCoil, newContact] = ids.map((id) => model.placements.get(id)!);
    expect(newCoil!.labels).toEqual({ tag: [500, 0], [`mirror:${newContact!.id}`]: [0, 500] });
    // Die Kopie hat eigene Anschlussnummern; die Verschiebung haftet am Anschluss.
    expect(newContact!.labels).toEqual({ 'pin:13': [-500, 0] });
    // Ohne den Kontakt entfällt die Verschiebung seiner Spiegelzeile.
    const alone = S.insertFragment(b.target, A, S.extractFragment(a.model(), S.readSymbols(p.index), [coil]), [20000, 10000]);
    expect(b.model().placements.get(alone.ids[0]!)!.labels).toEqual({ tag: [500, 0] });
  });

  it('moveLabel(null) stellt die Vorgabe her; Undo kehrt jeden Schritt um', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const s = page.place('schalter', 90, 60);
    const first = S.moveLabel(page.doc, A, s, 'tag', [500, 0]);
    const second = S.moveLabel(page.doc, A, s, 'tag', [1000, 0]);
    expect(page.model().placements.get(s)!.labels).toEqual({ tag: [1000, 0] });
    S.undoCommand(A, second);
    expect(page.model().placements.get(s)!.labels).toEqual({ tag: [500, 0] });
    S.undoCommand(A, first);
    expect(page.model().placements.get(s)!.labels).toBeUndefined();
    S.moveLabel(page.doc, A, s, 'tag', [500, 0]);
    const cleared = S.moveLabel(page.doc, A, s, 'tag', null);
    expect(page.model().placements.get(s)!.labels).toBeUndefined();
    S.undoCommand(A, cleared);
    expect(page.model().placements.get(s)!.labels).toEqual({ tag: [500, 0] });
  });

  it('Beschriftungen zurücksetzen: alle Texte mehrerer Symbole, ein Undo-Schritt', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const s = page.place('schalter', 90, 60), t = page.place('schalter', 130, 60);
    S.moveLabel(page.doc, A, s, 'tag', [500, 0]);
    S.moveLabel(page.doc, A, s, 'pin:13', [0, 500]);
    S.moveLabel(page.doc, A, t, 'tag', [-500, 0]);
    const reset = S.resetLabels(page.doc, A, [s, t]);
    expect([s, t].map((id) => page.model().placements.get(id)!.labels)).toEqual([undefined, undefined]);
    S.undoCommand(A, reset);
    expect(page.model().placements.get(s)!.labels).toEqual({ tag: [500, 0], 'pin:13': [0, 500] });
    expect(page.model().placements.get(t)!.labels).toEqual({ tag: [-500, 0] });
  });

  it('ungültige Schlüssel und Werte werden beim Lesen übergangen, beim Setzen abgewiesen', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const s = page.place('schalter', 90, 60);
    const raw = S.entityMap(page.doc, 'placements').get(s) as Y.Map<unknown>;
    raw.set('label:tag', [1.5, 0]);
    raw.set('label:pin:13', 'weit weg');
    raw.set('label:unbekannt', [500, 0]);
    raw.set('label:pin:14', [500, 500, 1]);
    expect(page.model().placements.get(s)!.labels).toBeUndefined();
    expect(() => S.moveLabel(page.doc, A, s, 'unbekannt', [500, 0])).toThrow();
    expect(() => S.moveLabel(page.doc, A, s, 'pin:a#b', [500, 0])).toThrow();
  });

  it('Vergleich zeigt die Verschiebung lesbar; Projektdatei und Wiederherstellen behalten sie', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const s = page.place('schalter', 90, 60);
    const before = p.docs();
    const copy = (docs: S.ProjectDocs): S.ProjectDocs => {
      const clone = (d: Y.Doc) => { const n = new Y.Doc(); Y.applyUpdate(n, Y.encodeStateAsUpdate(d)); return n; };
      return { index: clone(docs.index), locations: new Map([...docs.locations].map(([id, d]) => [id, clone(d)])), pages: new Map([...docs.pages].map(([id, d]) => [id, clone(d)])) };
    };
    const old = copy(before);
    S.moveLabel(page.doc, A, s, 'tag', [150, -50]);
    const diff = S.compareStates(old, p.docs());
    expect(diff.changes.find((c) => c.id === s)!.fields).toEqual([{ field: 'labels', before: '', after: 'Kennzeichen 1,5/-0,5 mm' }]);
    expect(diff.pages).toHaveLength(1);
    const file = S.readProjectFile(S.writeProjectFile(p.docs(), 'Test', new Date())).docs;
    expect(S.readPage(file.pages.get(page.id)!).placements.get(s)!.labels).toEqual({ tag: [150, -50] });
  });

  describe('Kenndaten', () => {
    const rate = (p: ReturnType<typeof plant>, page: ReturnType<ReturnType<typeof plant>['page']>, id: string, value: string) =>
      S.setValue(p.s1.doc, A, { kind: 'devices', id: page.model().placements.get(id)!.deviceId!, field: 'rating' }, value);

    it('stehen unter dem Kennzeichen in dessen Schriftgrösse; ohne Wert nichts', () => {
      const p = plant(), page = p.page(p.s1, '1');
      const s = page.place('schalter', 90, 60);
      expect(labelled(drawn(p, page, s), 'rating')).toBeUndefined();
      rate(p, page, s, 'C13');
      const shapes = drawn(p, page, s), tag = labelled(shapes, 'tag')!, rating = labelled(shapes, 'rating')!;
      expect(rating).toMatchObject({ text: 'C13', size: tag.size, anchor: tag.anchor });
      expect(rating.at).toEqual([tag.at[0], tag.at[1] + S.RATING_GAP]);
      rate(p, page, s, '  ');
      expect(labelled(drawn(p, page, s), 'rating')).toBeUndefined();
    });

    it('bricht bei « / » in Zeilen untereinander, sonst nach Wörtern (höchstens 12 Zeichen)', () => {
      const p = plant(), page = p.page(p.s1, '1');
      const s = page.place('schalter', 90, 60);
      const lines = () => texts(drawn(p, page, s)).filter((t) => t.label === 'rating');
      rate(p, page, s, '40 A / 30 mA / Typ A');
      const a = lines(), tag = labelled(drawn(p, page, s), 'tag')!;
      expect(a.map((t) => t.text)).toEqual(['40 A', '30 mA', 'Typ A']);
      expect(a.map((t) => t.at[1])).toEqual([1, 2, 3].map((i) => tag.at[1] + i * S.RATING_GAP));
      expect(new Set(a.map((t) => t.at[0]))).toEqual(new Set([tag.at[0]]));
      rate(p, page, s, 'Diazed DI gG 10 A');
      const b = lines().map((t) => t.text);
      expect(b).toEqual(['Diazed DI gG', '10 A']);
      expect(b.every((t) => t.length <= 12)).toBe(true);
      // Verschieben gilt für alle Zeilen gemeinsam.
      const before = lines();
      S.moveLabel(page.doc, A, s, 'rating', [200, 300]);
      expect(lines().map((t) => t.at)).toEqual(before.map((t) => [t.at[0] + 200, t.at[1] + 300]));
    });

    it('trennt nur an « / », nicht an einem Schrägstrich ohne Leerzeichen', () => {
      expect(S.ratingLines('1/2 A')).toEqual(['1/2 A']);
      expect(S.ratingLines('230V/50Hz')).toEqual(['230V/50Hz']);
      expect(S.ratingLines('40 A / 30 mA / Typ A')).toEqual(['40 A', '30 mA', 'Typ A']);
    });

    it('verschieben und zurücksetzen unabhängig vom Kennzeichen; Undo; Vergleich', () => {
      const p = plant(), page = p.page(p.s1, '1');
      const s = page.place('schalter', 90, 60);
      rate(p, page, s, 'C13');
      const plain = drawn(p, page, s);
      const clone = (d: Y.Doc) => { const n = new Y.Doc(); Y.applyUpdate(n, Y.encodeStateAsUpdate(d)); return n; };
      const docs = p.docs();
      const old: S.ProjectDocs = { index: clone(docs.index), locations: new Map([...docs.locations].map(([id, d]) => [id, clone(d)])), pages: new Map([...docs.pages].map(([id, d]) => [id, clone(d)])) };
      const moved = S.moveLabel(page.doc, A, s, 'rating', [500, 1000]);
      const after = drawn(p, page, s);
      expect(labelled(after, 'rating')!.at).toEqual([labelled(plain, 'rating')!.at[0] + 500, labelled(plain, 'rating')!.at[1] + 1000]);
      expect(labelled(after, 'tag')!.at).toEqual(labelled(plain, 'tag')!.at);
      expect(S.compareStates(old, p.docs()).changes.find((c) => c.id === s)!.fields).toEqual([{ field: 'labels', before: '', after: 'Kenndaten 5/10 mm' }]);
      S.undoCommand(A, moved);
      expect(labelled(drawn(p, page, s), 'rating')!.at).toEqual(labelled(plain, 'rating')!.at);
      S.moveLabel(page.doc, A, s, 'rating', [500, 0]);
      S.resetLabels(page.doc, A, [s]);
      expect(page.model().placements.get(s)!.labels).toBeUndefined();
    });

    it('stehen in der Seitenzeichnung (Bildschirm = PDF) an der verschobenen Lage', () => {
      const p = plant(), page = p.page(p.s1, '1');
      const s = page.place('schalter', 90, 60);
      rate(p, page, s, 'C13');
      const before = labelled(sheet(p, page), 'rating')!.at;
      S.moveLabel(page.doc, A, s, 'rating', [0, 700]);
      expect(labelled(sheet(p, page), 'rating')!.at).toEqual([before[0], before[1] + 700]);
    });

    it('zwei Darstellungen zeigen den Wert je mit eigener Verschiebung', () => {
      const p = plant(), page = p.page(p.s1, '1');
      const coil = page.place('schuetz-spule', 90, 60), contact = page.place('schliesser', 130, 60);
      S.assignToDevice(page.doc, A, p.project(), contact, page.model().placements.get(coil)!.deviceId!, p.s1.id);
      rate(p, page, coil, 'AC 230 V');
      S.moveLabel(page.doc, A, contact, 'rating', [0, 500]);
      const ratings = texts(sheet(p, page)).filter((t) => t.label === 'rating');
      expect(ratings.map((t) => t.text)).toEqual(['AC 230 V', 'AC 230 V']);
      expect(ratings[0]!.at[1] - ratings[1]!.at[1]).not.toBe(0);
    });

    it('am Kontakt mit Rückverweis steht der Wert unter dem Rückverweis, ohne Überlappung', () => {
      const p = plant(), a = p.page(p.s1, '1');
      const coil = a.place('schuetz-spule', 90, 60), contact = a.place('schliesser', 130, 60);
      S.assignToDevice(a.doc, A, p.project(), contact, a.model().placements.get(coil)!.deviceId!, p.s1.id);
      rate(p, a, coil, 'AC 230 V');
      const shapes = texts(sheet(p, a));
      const back = shapes.find((t) => t.label === 'coil')!;
      // Am Kontakt (Rückverweis rechtsbündig am gleichen Rand) liegt der Wert mindestens eine Schrifthöhe tiefer.
      const atContact = shapes.filter((t) => t.label === 'rating' && t.at[0] === back.at[0]);
      expect(atContact).toHaveLength(1);
      expect(atContact[0]!.at[1] - back.at[1]).toBeGreaterThanOrEqual(atContact[0]!.size);
    });

    it('gespiegelt und gedreht: unter dem Kennzeichen in Blattrichtung', () => {
      const p = plant(), page = p.page(p.s1, '1');
      const s = page.place('schalter', 90, 60);
      rate(p, page, s, 'C13');
      for (const op of ['mirror', 'rotate', 'rotate'] as const) {
        S.orientElements(page.doc, A, [s], op);
        const shapes = drawn(p, page, s), tag = labelled(shapes, 'tag')!, rating = labelled(shapes, 'rating')!;
        expect(rating.at).toEqual([tag.at[0], tag.at[1] + S.RATING_GAP]);
        expect(rating.anchor).toBe(tag.anchor);
      }
    });

    it('Klemmen und Symbole ohne Betriebsmittel zeigen nichts; Fragment nimmt die Verschiebung mit', () => {
      const none = S.placementShapes({ id: 'x', pos: [0, 0], rot: 0, mirror: false, symbol: 'basis:schalter@1', deviceId: null, locationId: null }, undefined, '', 'C13');
      expect(labelled(none, 'rating')).toBeUndefined();
      const p = plant(), a = p.page(p.s1, '1'), b = p.page(p.s1, '2');
      const s = a.place('schalter', 90, 60);
      S.moveLabel(a.doc, A, s, 'rating', [0, 500]);
      const { ids } = S.insertFragment(b.target, A, S.extractFragment(a.model(), S.readSymbols(p.index), [s]), [10000, 10000]);
      expect(b.model().placements.get(ids[0]!)!.labels).toEqual({ rating: [0, 500] });
    });
  });
});

describe('Funktion (Verwendungszweck) am Blatt', () => {
  const set = (p: ReturnType<typeof plant>, page: ReturnType<ReturnType<typeof plant>['page']>, id: string, field: 'rating' | 'purpose', value: string) =>
    S.setValue(p.s1.doc, A, { kind: 'devices', id: page.model().placements.get(id)!.deviceId!, field }, value);
  const draw = (p: ReturnType<typeof plant>, page: ReturnType<ReturnType<typeof plant>['page']>, id: string) => {
    const pl = page.model().placements.get(id)!;
    const devices = new Map([...S.readDevices(p.s1.doc), ...S.readDevices(p.s2.doc)]);
    return S.placementShapes(pl, S.readSymbols(p.index).get(pl.symbol), S.placementTag(pl, devices), S.placementRating(pl, devices), undefined, S.placementPurpose(pl, devices));
  };
  const fresh = () => { const p = plant(), page = p.page(p.s1, '1'); return { p, page, s: page.place('schalter', 90, 60) }; };

  it('steht genau RATING_GAP unter der Kenndaten-Zeile, gleiche Lage und Schrift', () => {
    const { p, page, s } = fresh();
    set(p, page, s, 'rating', 'C13');
    set(p, page, s, 'purpose', '  Steckdosen Küche ');
    const shapes = draw(p, page, s), rating = labelled(shapes, 'rating')!, purpose = labelled(shapes, 'purpose')!;
    expect(purpose).toMatchObject({ text: 'Steckdosen', size: rating.size, anchor: rating.anchor });
    expect(purpose.at).toEqual([rating.at[0], rating.at[1] + S.RATING_GAP]);
  });
  const purposeLines = (shapes: S.Shape[]) => texts(shapes).filter((t) => t.label === 'purpose');
  it('lange Funktion bricht wie die Kenndaten nach Wörtern um, Zeilen RATING_GAP auseinander', () => {
    const { p, page, s } = fresh();
    set(p, page, s, 'rating', 'C13');
    set(p, page, s, 'purpose', 'Steckdosen Küche Ost');
    const shapes = draw(p, page, s), lines = purposeLines(shapes), rating = labelled(shapes, 'rating')!;
    expect(lines.map((l) => l.text)).toEqual(['Steckdosen', 'Küche Ost']);
    expect(lines[0]!.at[1]).toBe(rating.at[1] + S.RATING_GAP);
    expect(lines[1]!.at[1]).toBe(lines[0]!.at[1] + S.RATING_GAP);
  });
  it('mehr als drei Zeilen: die dritte endet mit «…»', () => {
    const { p, page, s } = fresh();
    set(p, page, s, 'purpose', 'Steckdosen Küche Ost Wohnzimmer Nord Flur Keller');
    const lines = purposeLines(draw(p, page, s));
    expect(lines).toHaveLength(3);
    expect(lines.map((l) => l.text)).toEqual(['Steckdosen', 'Küche Ost', 'Wohnzimmer…']);
  });
  it('alle Zeilen der Funktion wandern gemeinsam', () => {
    const { p, page, s } = fresh();
    set(p, page, s, 'purpose', 'Steckdosen Küche Ost');
    const before = purposeLines(draw(p, page, s));
    S.moveLabel(page.doc, A, s, 'purpose', [300, 200]);
    const after = purposeLines(draw(p, page, s));
    after.forEach((l, i) => expect(l.at).toEqual([before[i]!.at[0] + 300, before[i]!.at[1] + 200]));
  });
  it('ohne Kenndaten direkt unter dem Kennzeichen; ohne Wert nichts', () => {
    const { p, page, s } = fresh();
    expect(labelled(draw(p, page, s), 'purpose')).toBeUndefined();
    set(p, page, s, 'purpose', 'Licht');
    const shapes = draw(p, page, s), tag = labelled(shapes, 'tag')!;
    expect(labelled(shapes, 'purpose')!.at).toEqual([tag.at[0], tag.at[1] + S.RATING_GAP]);
  });
  it('steht unter der letzten Zeile mehrzeiliger Kenndaten', () => {
    const { p, page, s } = fresh();
    set(p, page, s, 'rating', '40 A / 30 mA / Typ A');
    set(p, page, s, 'purpose', 'Bad');
    const shapes = draw(p, page, s), last = texts(shapes).filter((t) => t.label === 'rating').at(-1)!;
    expect(labelled(shapes, 'purpose')!.at).toEqual([last.at[0], last.at[1] + S.RATING_GAP]);
  });
  it('Klemmen zeigen keine Funktion', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const t = page.place('klemme', 90, 60);
    const pl = page.model().placements.get(t)!;
    expect(pl.terminalId).toBeTruthy();
    expect(labelled(S.placementShapes(pl, S.readSymbols(p.index).get(pl.symbol), '-X1:1', '', undefined, 'Bad'), 'purpose')).toBeUndefined();
  });
  it('Verschieben des Schlüssels purpose wirkt nur auf diese Zeile', () => {
    const { p, page, s } = fresh();
    set(p, page, s, 'rating', 'C13');
    set(p, page, s, 'purpose', 'Bad');
    const before = draw(p, page, s);
    S.moveLabel(page.doc, A, s, 'purpose', [300, 400]);
    const after = draw(p, page, s);
    expect(labelled(after, 'purpose')!.at).toEqual([labelled(before, 'purpose')!.at[0] + 300, labelled(before, 'purpose')!.at[1] + 400]);
    expect(labelled(after, 'rating')!.at).toEqual(labelled(before, 'rating')!.at);
    expect(labelled(after, 'tag')!.at).toEqual(labelled(before, 'tag')!.at);
  });
  it('steht in der Seitenzeichnung (Bildschirm = PDF)', () => {
    const { p, page, s } = fresh();
    set(p, page, s, 'purpose', 'Bad');
    expect(labelled(sheet(p, page), 'purpose')?.text).toBe('Bad');
  });
});
