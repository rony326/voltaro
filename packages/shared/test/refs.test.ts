import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import fc from 'fast-check';
import * as Y from 'yjs';
import * as S from '../src';

let clock = 1000;
const ctx = (userId: string): S.CommandContext => ({ userId, now: () => ++clock });
const A = ctx('anna'), B = ctx('beat');
const sync = (a: Y.Doc, b: Y.Doc) => { Y.applyUpdate(b, Y.encodeStateAsUpdate(a)); Y.applyUpdate(a, Y.encodeStateAsUpdate(b)); };
const lib = (id: string) => S.LIBRARY.find((s) => s.id === `basis:${id}`)!;

/** Zwei Schränke mit je einer Seite. x in mm; bei A3 quer und 10 Pfaden ist jeder Pfad 39 mm breit. */
function plant() {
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
    return { id: pageId, doc, place, wire, model, tag, link, target };
  };
  const project = () => {
    const devices = new Map([s1, s2].flatMap((c) => [...S.readDevices(c.doc)].map(([id, d]) => [id, { ...d, locationId: c.id }] as const)));
    return S.resolveProject({ indexDoc: index, index: S.readIndex(index), symbols: S.readSymbols(index), devices, extracts: new Map([...pages].map(([id, d]) => [id, S.extractPage(S.readPage(d))])) });
  };
  const texts = (id: string) => (project().annotations.get(id) ?? []).map((a) => a.shape.text);
  const codes = (code: S.CheckCode) => project().issues.filter((i) => i.code === code);
  return { index, plantId, s1, s2, page, project, texts, codes };
}

describe('Nummerierung', () => {
  it('schlägt Seite und Pfad vor und zählt bei gleichem Ort mit Zusatz', () => {
    const p = plant();
    const page = p.page(p.s1, '12');
    const a = page.place('schalter', 90, 60), b = page.place('schalter', 90, 100), c = page.place('schalter', 95, 140), k = page.place('relais-spule', 90, 180);
    expect([a, b, c, k].map(page.tag)).toEqual(['-12S2', '-12S2.1', '-12S2.2', '-12K2']);
  });
  it('nimmt laufende Nummern und Startwert je Projekt, übersteuert je Schrank', () => {
    const p = plant();
    S.setSetting(p.index, A, 'numberFormat', '-{letter}{n}');
    S.setSetting(p.index, A, 'numberStart', 100);
    S.setPlain(p.index, A, { kind: 'locations', id: p.s2.id, field: 'numberFormat' }, '-{letter}{page}.{n}');
    const a = p.page(p.s1, '1'), b = p.page(p.s2, '3');
    expect([a.tag(a.place('schalter', 50, 50)), a.tag(a.place('schalter', 90, 50)), b.tag(b.place('schalter', 50, 50))]).toEqual(['-S100', '-S101', '-S3.100']);
    S.setSetting(p.index, A, 'numberFormat', 'ohne Platzhalter');
    expect(S.schemeFor(p.index, p.s1.id).format).toBe('-{page}{letter}{path}');
  });
  it('nummeriert nur automatische Werte neu, in Blattreihenfolge, mit Vorschau', () => {
    const p = plant();
    const page = p.page(p.s1, '1');
    const low = page.place('schalter', 90, 150), high = page.place('schalter', 90, 60), fixed = page.place('schalter', 200, 60);
    const device = (id: string) => page.model().placements.get(id)!.deviceId!;
    S.setValue(p.s1.doc, A, { kind: 'devices', id: device(fixed), field: 'tag' }, '-1S2');
    S.moveElements(page.doc, A, [fixed], [-11000, 6000]);
    const preview = S.planRenumber(p.project(), p.index, S.readSymbols(p.index));
    expect(preview.map((r) => [r.deviceId, r.to])).toEqual([[device(low), '-1S2.2']]); // `high` hat den passenden Wert schon
    for (const r of preview) S.suggestValue(p.s1.doc, A, { kind: 'devices', id: r.deviceId, field: 'tag' }, r.to);
    expect([high, low, fixed].map(page.tag)).toEqual(['-1S2.1', '-1S2.2', '-1S2']);
    S.suggestValue(p.s1.doc, A, { kind: 'devices', id: device(fixed), field: 'tag' }, '-X');
    expect(page.tag(fixed)).toBe('-1S2');
    expect(S.planRenumber(p.project(), p.index, S.readSymbols(p.index))).toEqual([]);
  });
});

describe('Querverweise', () => {
  it('verweist im Schrank kurz und schrankübergreifend mit Kennzeichen, Klemme und Ader', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), b = p.page(p.s1, '2'), c = p.page(p.s2, '4');
    const out = a.place('abbruch', 90, 60), local = b.place('abbruch', 130, 60), far = c.place('abbruch', 90, 60);
    const term = c.place('klemme', 90, 100);
    c.wire(far, '1', term, '1');
    S.setValue(c.doc, A, { kind: 'connections', id: [...c.model().connections.keys()][0]!, field: 'number' }, '7');
    a.link(out, S.linkValue(b.id, local));
    expect(p.texts(out)).toEqual(['→ 2.3']);
    expect(p.texts(local)).toEqual(['→ 1.2']);
    a.link(out, S.linkValue(c.id, far));
    expect(p.texts(out)).toEqual([`→ +S2/4.2 ${c.tag(term)}:1 Ader 7`]);
    expect(p.texts(far)[0]).toBe('→ +S1/1.2');
    expect(p.codes('ref-open').map((i) => i.id)).toEqual([local]);
  });
  it('aktualisiert alle Verweise beim Umbenennen von Schrank, Seite und Betriebsmittel', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), c = p.page(p.s2, '4');
    const out = a.place('abbruch', 90, 60), far = c.place('abbruch', 90, 60), term = c.place('klemme', 90, 100);
    c.wire(far, '1', term, '1');
    a.link(out, S.linkValue(c.id, far));
    S.setValue(p.index, A, { kind: 'locations', id: p.s2.id, field: 'tag' }, '+FELD');
    S.setValue(p.index, A, { kind: 'pages', id: c.id, field: 'number' }, '40a');
    S.setValue(p.s2.doc, A, { kind: 'devices', id: c.model().placements.get(term)!.deviceId!, field: 'tag' }, '-X9');
    S.setValue(c.doc, A, { kind: 'placements', id: term, field: 'pin:1' }, 'L1');
    expect(p.texts(out)).toEqual(['→ +FELD/40a.2 -X9:L1']);
    const other = S.createPlant(p.index, A, { tag: '=B2', name: '' }).id;
    S.moveEntity(p.index, A, 'locations', p.s2.id, { parentId: other });
    expect(p.texts(out)[0]).toContain('=B2+FELD/40a.2');
  });
  it('zeigt den Kontaktspiegel unter der Spule und den Rückverweis am Kontakt, auch schrankübergreifend', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), c = p.page(p.s2, '4');
    const coil = a.place('schuetz-spule', 90, 60), contact = c.place('schliesser', 130, 60);
    const deviceId = a.model().placements.get(coil)!.deviceId!;
    S.setPlain(c.doc, A, { kind: 'placements', id: contact, field: 'deviceId' }, deviceId);
    S.setPlain(c.doc, A, { kind: 'placements', id: contact, field: 'locationId' }, p.s1.id);
    expect(p.texts(coil)).toEqual(['13/14  +S2/4.3']);
    expect(p.texts(contact)).toEqual(['(+S1/1.2)']);
    expect(p.project().byDevice.get(deviceId)!.map((l) => l.placement.id)).toEqual([coil, contact]);
    expect(p.project().designation(deviceId)).toBe('=A1+S1-1Q2');
    expect(p.project().annotations.get(contact)![0]!.jump).toEqual({ pageId: a.id, placementId: coil });
  });
  it('markiert Freitext als ungeprüft und meldet gelöschte Ziele', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const x = a.place('abbruch', 90, 60), y = a.place('abbruch', 130, 60);
    a.link(x, 'Fremdanlage Halle 2');
    expect(p.texts(x)).toEqual(['→ Fremdanlage Halle 2 (ungeprüft)']);
    expect(p.codes('ref-unchecked')).toHaveLength(1);
    a.link(x, S.linkValue(a.id, y));
    S.removeElements(a.doc, A, [y]);
    expect(p.codes('ref-broken').map((i) => i.id)).toEqual([x]);
  });
  it('behält gleichzeitig gesetzte Ziele und meldet den Konflikt', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const x = a.place('abbruch', 90, 60), y = a.place('abbruch', 130, 60), z = a.place('abbruch', 170, 60);
    const other = new Y.Doc();
    sync(a.doc, other);
    a.link(x, S.linkValue(a.id, y));
    a.link(x, S.linkValue(a.id, z), B, other);
    sync(a.doc, other);
    expect(p.codes('conflict')).toEqual([expect.objectContaining({ id: x, field: 'ref', pageId: a.id })]);
    expect(p.codes('conflict')[0]!.values.sort()).toEqual(['1.3', '1.4']);
  });
});

describe('Nachträglich entstehende Felder', () => {
  it('verlieren auch beim gleichzeitigen ersten Setzen einer Anschlussbezeichnung nichts und sind rückgängig machbar', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const x = a.place('klemme', 90, 60);
    const other = new Y.Doc();
    sync(a.doc, other);
    const h = new S.CommandHistory(A);
    h.push(S.setValue(a.doc, A, { kind: 'placements', id: x, field: 'pin:1' }, 'A'));
    S.setValue(other, B, { kind: 'placements', id: x, field: 'pin:1' }, 'B');
    sync(a.doc, other);
    expect(a.model().placements.get(x)!.pinNames!['1']!.candidates.map((c) => c.v).sort()).toEqual(['A', 'B']);
    S.setValue(a.doc, A, { kind: 'placements', id: x, field: 'pin:1' }, 'C');
    h.push(S.setValue(a.doc, A, { kind: 'placements', id: x, field: 'pin:1' }, 'D'));
    h.undo();
    expect(a.model().placements.get(x)!.pinNames!['1']).toMatchObject({ value: 'C', conflict: false });
  });
});

describe('Prüfungen', () => {
  it('meldet offene Pflichtanschlüsse, mehrfach belegte Klemmen und Duplikate je Schrank', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), c = p.page(p.s2, '1');
    const f = a.place('sicherung', 90, 60), t = a.place('klemme', 90, 120), s = a.place('schalter', 130, 60);
    expect(p.codes('pin-open').map((i) => i.values[0])).toEqual([`${a.tag(f)}:1`, `${a.tag(f)}:2`]);
    a.wire(f, '2', t, '1');
    a.wire(s, '14', t, '1');
    expect(p.codes('terminal-busy').map((i) => i.values[0])).toEqual([`${a.tag(t)}:1`]);
    c.place('sicherung', 90, 60);
    expect(p.codes('duplicate')).toEqual([]);
    S.setValue(p.s1.doc, A, { kind: 'devices', id: a.model().placements.get(s)!.deviceId!, field: 'tag' }, a.tag(f));
    expect(p.codes('duplicate')).toHaveLength(2);
  });
  it('meldet widersprüchliche Potenziale auch über verknüpfte Abbruchstellen', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), c = p.page(p.s2, '4');
    const l1 = S.createPotential(p.index, A, 'L1').id, n = S.createPotential(p.index, A, 'N').id;
    const x = a.place('abbruch', 90, 60), y = c.place('abbruch', 90, 60);
    S.setPlain(a.doc, A, { kind: 'placements', id: x, field: 'potentialId' }, l1);
    S.setPlain(c.doc, A, { kind: 'placements', id: y, field: 'potentialId' }, n);
    expect(p.codes('potentials')).toEqual([]);
    a.link(x, S.linkValue(c.id, y));
    expect(p.codes('potentials')[0]!.values).toEqual(['L1', 'N']);
    S.setPlain(c.doc, A, { kind: 'placements', id: y, field: 'potentialId' }, l1);
    expect(p.codes('potentials')).toEqual([]);
    S.setValue(p.index, A, { kind: 'potentials', id: l1, field: 'name' }, 'L1.1');
    expect(p.texts(x)).toContain('L1.1');
  });
});

describe('Tabelle und CSV', () => {
  it('übersteht den Rundlauf mit Formelschutz und meldet unbekannte Zeilen', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    a.place('schalter', 90, 60);
    S.createPotential(p.index, A, '=2+3;"x"');
    const rows = S.tableRows(p.project());
    const csv = S.toCsv(rows);
    expect(csv).toContain("'-1S2");
    expect(csv).toContain(`"'=2+3;""x"""`);
    expect(S.csvChanges(rows, csv)).toEqual({ changes: [], unknown: 0 });
    const edited = csv.replace("'-1S2;", '-S99;') + 'x;devices;tag;-Z\r\n';
    const result = S.csvChanges(rows, edited);
    expect(result.changes.map((c) => [c.row.kind, c.to])).toEqual([['devices', '-S99']]);
    expect(result.unknown).toBe(1);
    expect(S.toCsv(rows, false)).toContain(';-1S2;');
    expect(() => S.csvChanges(rows, 'a;b\n')).toThrow(S.CsvError);
  });
  it('behält ein echtes Hochkomma am Anfang', () => {
    const rows: S.Row[] = [{ id: 'i', kind: 'devices', field: 'tag', value: "'x", context: '', mode: 'auto', conflict: false }];
    expect(S.csvChanges(rows, S.toCsv(rows)).changes).toEqual([]);
  });
});

describe('Projektdatei Version 3', () => {
  it('liest eine Datei der Version 2', () => {
    const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v2.voltaro', import.meta.url))));
    expect([docs.locations.size, docs.pages.size]).toEqual([2, 3]);
  });
  it('bewahrt Potenziale, Verweise und Anschlussbezeichnungen', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const x = a.place('abbruch', 90, 60);
    S.createPotential(p.index, A, 'L1');
    a.link(x, 'extern');
    S.setValue(a.doc, A, { kind: 'placements', id: x, field: 'pin:1' }, 'K');
    const back = S.readProjectFile(S.writeProjectFile({ index: p.index, locations: new Map([[p.s1.id, p.s1.doc]]), pages: new Map([[a.id, a.doc]]) }, 'P', new Date())).docs;
    expect(S.readPage(back.pages.get(a.id)!)).toEqual(a.model());
    expect(S.readIndex(back.index).potentials).toEqual(S.readIndex(p.index).potentials);
  });
});

describe('Lage der Beschriftungen', () => {
  it('stellt Abbruchstellen senkrecht in einer Spalte, damit benachbarte sich nicht überdecken', () => {
    const p = plant();
    const a = p.page(p.s1, '1'), c = p.page(p.s1, '2');
    const x = a.place('abbruch', 90, 60), y = c.place('abbruch', 90, 60);
    S.setPlain(a.doc, A, { kind: 'placements', id: x, field: 'potentialId' }, S.createPotential(p.index, A, 'L1').id);
    a.link(x, S.linkValue(c.id, y));
    const shapes = p.project().annotations.get(x)!.map((n) => n.shape);
    expect(shapes.every((s) => s.vertical && s.at[0] === shapes[0]!.at[0])).toBe(true);
    expect(shapes[1]!.at[1]).toBeLessThan(shapes[0]!.at[1] - 2 * 100);
    S.orientElements(a.doc, A, [x], 'rotate');
    expect(p.project().annotations.get(x)![0]!.shape.vertical).toBeUndefined();
  });
  it('setzt den Kontaktspiegel links neben die Leitung unter der Spule', () => {
    const p = plant();
    const a = p.page(p.s1, '1');
    const coil = a.place('schuetz-spule', 90, 60), contact = a.place('schliesser', 130, 60);
    S.setPlain(a.doc, A, { kind: 'placements', id: contact, field: 'deviceId' }, a.model().placements.get(coil)!.deviceId);
    const mirror = p.project().annotations.get(coil)![0]!.shape;
    expect([mirror.anchor, mirror.at[0] < 9000]).toEqual(['end', true]);
  });
});

describe('Schrittweise Auswertung', () => {
  const comparable = (p: S.Project) => JSON.stringify({
    issues: p.issues.map((i) => JSON.stringify(i)).sort(),
    notes: [...p.placements.values()].map((l) => [l.placement.id, l.path, p.annotations.get(l.placement.id) ?? null]),
    devices: [...p.byDevice].map(([id, list]) => [id, list.map((l) => l.placement.id)]).sort(),
    links: p.links().map((l) => l.placement.id),
    incoming: p.links().map((l) => p.incoming.get(l.placement.id)?.map((s) => s.placement.id) ?? null),
  });
  it('baut nur geänderte Seiten neu und liefert dasselbe wie eine vollständige Auswertung', () => {
    const op = fc.record({ page: fc.nat(2), what: fc.nat(6), n: fc.nat(30) });
    fc.assert(fc.property(fc.array(op, { maxLength: 25 }), (ops) => {
      const p = plant();
      const pages = [p.page(p.s1, '1'), p.page(p.s1, '2'), p.page(p.s2, '3')];
      for (const page of pages) { page.place('abbruch', 60, 60); page.place('schuetz-spule', 100, 60); page.place('schliesser', 140, 60); }
      const resolver = new S.ProjectResolver();
      const cache = new Map<string, S.PageExtract>();
      const input = (changed: number[]) => {
        for (const i of changed) cache.set(pages[i]!.id, S.extractPage(pages[i]!.model()));
        const devices = new Map([p.s1, p.s2].flatMap((c) => [...S.readDevices(c.doc)].map(([id, d]) => [id, { ...d, locationId: c.id }] as const)));
        return { indexDoc: p.index, index: S.readIndex(p.index), symbols: S.readSymbols(p.index), devices, extracts: new Map(cache) };
      };
      resolver.resolve(input([0, 1, 2]));
      for (const o of ops) {
        const page = pages[o.page]!;
        const all = pages.flatMap((q) => [...q.model().placements.values()].map((e) => ({ q, e })));
        const mine = [...page.model().placements.keys()];
        const id = mine[o.n % Math.max(1, mine.length)];
        const other = all[o.n % Math.max(1, all.length)];
        let symbolsChanged = false;
        if (o.what === 0) { const before = S.readSymbols(p.index).size; page.place(['abbruch', 'schliesser', 'sicherung'][o.n % 3]!, 60 + o.n * 5, 100); symbolsChanged = before !== S.readSymbols(p.index).size; }
        else if (o.what === 1 && id) S.removeElements(page.doc, A, [id]);
        else if (o.what === 2 && id) S.moveElements(page.doc, A, [id], [o.n * 250, 0]);
        else if (o.what === 3 && id && other) page.link(id, S.linkValue(other.q.id, other.e.id));
        else if (o.what === 4 && id) page.link(id, o.n % 2 ? 'extern' : '');
        else if (o.what === 5 && id && other?.e.deviceId) S.setPlain(page.doc, A, { kind: 'placements', id, field: 'deviceId' }, other.e.deviceId);
        else if (o.what === 6) S.setSetting(p.index, A, 'pathsA3L', 1 + (o.n % 10));
        const next = input([o.page]);
        const result = resolver.resolve(next);
        if (!symbolsChanged && o.what !== 6) expect(resolver.rebuilt).toBeLessThanOrEqual(1);
        expect(comparable(result)).toBe(comparable(S.resolveProject(next)));
      }
    }), { numRuns: 40 });
  });
  it('bleibt bei 500 Seiten nach einer Änderung schnell', () => {
    const index = new Y.Doc();
    S.initDoc(index);
    const plantId = S.createPlant(index, A, { tag: '=A', name: '' }).id;
    const base = S.readIndex(index);
    const location = { kind: 'locations' as const, id: S.newId(), plantId, tag: S.EMPTY_MV, name: S.EMPTY_MV, order: 'a0', deleted: false, paths: {} };
    base.locations.set(location.id, location);
    const symbols = new Map(S.LIBRARY.map((s) => [S.symbolKey(s), s]));
    const devices = new Map<string, S.ProjectDevice>(), extracts = new Map<string, S.PageExtract>();
    const make = () => ({ p: Array.from({ length: 40 }, (_, i) => { const d = S.newId(); devices.set(d, { id: d, locationId: location.id, tag: { ...S.EMPTY_MV, value: d }, deleted: false }); return [S.newId(), 'basis:schliesser@1', d, 3000 + i * 500, 3000, 0, 0] as S.PageExtract['p'][number]; }), w: [], m: [], n: [], c: [] });
    for (let i = 0; i < 500; i++) {
      const id = S.newId();
      base.pages.set(id, { kind: 'pages', id, locationId: location.id, number: { ...S.EMPTY_MV, value: `${i}` }, name: S.EMPTY_MV, order: `a${String(i).padStart(4, '0')}`, deleted: false, type: 'schematic', format: 'A3L' });
      extracts.set(id, make());
    }
    const resolver = new S.ProjectResolver();
    const input = { indexDoc: index, index: base, symbols, devices, extracts };
    expect(resolver.resolve(input).issues.length).toBeGreaterThanOrEqual(0);
    const first = [...extracts.keys()][0]!;
    const times = [0, 1, 2, 3, 4].map(() => {
      extracts.set(first, make());
      const t = performance.now();
      const result = resolver.resolve(input);
      void result.issues.length;
      return performance.now() - t;
    }).sort((a, b) => a - b);
    expect(resolver.rebuilt).toBe(1);
    expect(times[2]!).toBeLessThan(80);
  });
});
