import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '../src';

import { A, B, lib, plant, sync } from './plant';

type Page = ReturnType<ReturnType<typeof plant>['page']>;

/** Wie die Auswahl «Betriebsmittel»: mit dem Projektstand, den der Bearbeiter gerade sieht. */
function assign(p: ReturnType<typeof plant>, page: Page, id: string, deviceId: string, who = A, project = p.project(), doc = page.doc) {
  return S.assignToDevice(doc, who, project, id, deviceId, p.s1.id);
}
/** Angezeigte Anschlussnamen eines Kontakts in der Reihenfolge seiner Anschlüsse. */
function names(p: ReturnType<typeof plant>, page: Page, id: string, doc = page.doc): string[] {
  const placement = S.readPage(doc).placements.get(id)!;
  const symbol = S.readSymbols(p.index).get(placement.symbol)!;
  return symbol.pins.map((pin) => placement.pinNames?.[pin.id]?.value ?? pin.name);
}
const deviceOf = (page: Page, id: string) => page.model().placements.get(id)!.deviceId!;

describe('Bausteine', () => {
  it('kennt die Funktionsziffern nur der Hilfskontakte', () => {
    expect(S.contactDigits('basis:oeffner@1')).toEqual({ '21': 1, '22': 2 });
    expect(S.contactDigits('basis:schliesser@1')).toEqual({ '13': 3, '14': 4 });
    expect(S.contactDigits('basis:wechsler@1')).toEqual({ '11': 1, '12': 2, '14': 4 });
    expect(S.contactDigits('basis:hauptkontakte-3p@1')).toBeNull();
    expect(S.contactDigits('qet:schliesser-contact:abc@1')).toBeNull();
  });
  it('kennt die Funktionsziffern 7/8 und 5/6 der verzögerten Kontakte', () => {
    for (const id of ['schliesser-ansprech', 'schliesser-rueckfall']) expect(S.contactDigits(`basis:${id}@1`), id).toEqual({ '17': 7, '18': 8 });
    for (const id of ['oeffner-ansprech', 'oeffner-rueckfall']) expect(S.contactDigits(`basis:${id}@1`), id).toEqual({ '25': 5, '26': 6 });
  });
  it('liest die Ordnungsziffer und vergibt die kleinste freie', () => {
    expect(S.contactOrdinal(['21', '22'])).toBe(2);
    expect(S.contactOrdinal(['103', '104'])).toBe(10);
    expect(S.contactOrdinal(['21', '32'])).toBeNull();
    expect(S.contactOrdinal(['A1', 'A2'])).toBeNull();
    expect(S.contactOrdinal(['3', '4'])).toBeNull();
    expect(S.contactOrdinal([])).toBeNull();
    expect(S.nextOrdinal([])).toBe(1);
    expect(S.nextOrdinal([1, 3, 2, 5])).toBe(4);
    expect(S.contactNames('basis:schliesser@1', 10)).toEqual({ '13': '103', '14': '104' });
    expect(S.contactNames('basis:wechsler@1', 4)).toEqual({ '11': '41', '12': '42', '14': '44' });
    expect(S.contactNames('basis:hauptkontakte-3p@1', 1)).toEqual({});
  });
});

describe('Anschlussnummern der Kontakte', () => {
  /** Relais mit Spule und vier Kontakten in der Beispielreihenfolge. */
  function example() {
    const p = plant(), page = p.page(p.s1, '1');
    const coil = page.place('relais-spule', 50, 60);
    const k = deviceOf(page, coil);
    const contacts = (['oeffner', 'oeffner', 'schliesser', 'wechsler'] as const).map((s, i) => page.place(s, 100 + i * 40, 60));
    for (const c of contacts) assign(p, page, c, k);
    return { p, page, coil, k, contacts };
  }

  it('nummeriert in der Beispielreihenfolge fortlaufend', () => {
    const { p, page, contacts } = example();
    expect(contacts.map((c) => names(p, page, c))).toEqual([['11', '12'], ['21', '22'], ['33', '34'], ['42', '44', '41']]);
    expect(p.codes('contact-duplicate')).toEqual([]);
  });
  it('Löschen ändert die anderen nicht, die freie Ziffer erhält der nächste neue', () => {
    const { p, page, k, contacts } = example();
    S.removeElements(page.doc, A, [contacts[1]!]);
    expect([0, 2, 3].map((i) => names(p, page, contacts[i]!))).toEqual([['11', '12'], ['33', '34'], ['42', '44', '41']]);
    const next = page.place('schliesser', 300, 60);
    assign(p, page, next, k);
    expect(names(p, page, next)).toEqual(['23', '24']);
  });
  it('Lösen vom Gerät ändert die anderen nicht; das eigene Gerät beginnt bei 1', () => {
    const { p, page, k, contacts } = example();
    const own = S.createDevice(p.s1.doc, A, '-K9').id;
    assign(p, page, contacts[1]!, own);
    expect(names(p, page, contacts[1]!)).toEqual(['11', '12']);
    expect([0, 2, 3].map((i) => names(p, page, contacts[i]!))).toEqual([['11', '12'], ['33', '34'], ['42', '44', '41']]);
    const next = page.place('oeffner', 300, 60);
    assign(p, page, next, k);
    expect(names(p, page, next)).toEqual(['21', '22']);
  });
  it('von Hand gesetzte Nummern bleiben und belegen ihre Ordnungsziffer', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const k = deviceOf(page, page.place('relais-spule', 50, 60));
    const manual = page.place('oeffner', 100, 60);
    S.setValue(page.doc, A, { kind: 'placements', id: manual, field: 'pin:21' }, '21');
    S.setValue(page.doc, A, { kind: 'placements', id: manual, field: 'pin:22' }, '22');
    assign(p, page, manual, k);
    expect(names(p, page, manual)).toEqual(['21', '22']);
    const [a, b] = [page.place('oeffner', 140, 60), page.place('schliesser', 180, 60)];
    assign(p, page, a, k);
    assign(p, page, b, k);
    expect([a, b].map((c) => names(p, page, c))).toEqual([['11', '12'], ['33', '34']]);
    expect(page.model().placements.get(manual)!.pinNames!['21']!.mode).toBe('manual');
  });
  it('zählt über alle Seiten des Geräts', () => {
    const p = plant(), one = p.page(p.s1, '1'), two = p.page(p.s1, '2');
    const k = deviceOf(one, one.place('relais-spule', 50, 60));
    const a = one.place('schliesser', 100, 60), b = two.place('schliesser', 100, 60);
    assign(p, one, a, k);
    assign(p, two, b, k);
    expect([names(p, one, a), names(p, two, b)]).toEqual([['13', '14'], ['23', '24']]);
  });
  it('ein schon zugeordneter Kontakt ohne Namen zählt mit den Namen seines Symbols', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const k = deviceOf(page, page.place('relais-spule', 50, 60));
    const old = page.place('oeffner', 100, 60);
    S.setPlain(page.doc, A, { kind: 'placements', id: old, field: 'deviceId' }, k); // vor dieser Funktion zugeordnet: 21/22
    const next = page.place('oeffner', 140, 60);
    assign(p, page, next, k);
    expect([names(p, page, old), names(p, page, next)]).toEqual([['21', '22'], ['11', '12']]);
  });
  it('zweistellige Ordnungsziffern ab 10', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const k = deviceOf(page, page.place('relais-spule', 50, 60));
    const contacts = Array.from({ length: 10 }, (_, i) => page.place('schliesser', 60 + i * 30, 120));
    for (const c of contacts) assign(p, page, c, k);
    expect(names(p, page, contacts[9]!)).toEqual(['103', '104']);
  });
  it('gleichzeitiges Zuordnen: das Doppel wird gemeldet, nichts verändert', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const k = deviceOf(page, page.place('relais-spule', 50, 60));
    const first = page.place('oeffner', 100, 60);
    assign(p, page, first, k);
    const [a, b] = [page.place('oeffner', 140, 60), page.place('oeffner', 180, 60)];
    const other = new Y.Doc();
    sync(page.doc, other);
    const seen = p.project();
    assign(p, page, a, k, A, seen);
    assign(p, page, b, k, B, seen, other);
    sync(page.doc, other);
    expect([a, b].map((c) => names(p, page, c))).toEqual([['21', '22'], ['21', '22']]);
    const issues = p.codes('contact-duplicate');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ kind: 'placements', id: b, pageId: page.id, values: [page.tag(first), '21', '22'] });
    expect(S.issueText(issues[0]!)).toBe(`Anschlussnummern an ${page.tag(first)} mehrfach vergeben: 21, 22`);
  });
  it('die Prüfung meldet bestehende Doppel', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const k = deviceOf(page, page.place('relais-spule', 50, 60));
    const [a, b] = [page.place('schliesser', 100, 60), page.place('wechsler', 140, 60)];
    for (const c of [a, b]) S.setPlain(page.doc, A, { kind: 'placements', id: c, field: 'deviceId' }, k);
    expect(p.codes('contact-duplicate').map((i) => i.values)).toEqual([[page.tag(a), '14']]);
  });
  it('neu nummerieren in Blattreihenfolge lässt manuelle stehen', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const k = deviceOf(page, page.place('relais-spule', 50, 60));
    const [right, middle, left] = [page.place('schliesser', 220, 60), page.place('oeffner', 180, 60), page.place('schliesser', 100, 60)];
    for (const c of [right, middle, left]) assign(p, page, c, k);
    S.setValue(page.doc, A, { kind: 'placements', id: middle, field: 'pin:21' }, '21');
    S.setValue(page.doc, A, { kind: 'placements', id: middle, field: 'pin:22' }, '22');
    expect([left, middle, right].map((c) => names(p, page, c))).toEqual([['33', '34'], ['21', '22'], ['13', '14']]);
    const plan = S.planContactRenumber(p.project(), k);
    expect(plan).toEqual([
      { pageId: page.id, placementId: left, from: ['33', '34'], to: { '13': '13', '14': '14' } },
      { pageId: page.id, placementId: right, from: ['13', '14'], to: { '13': '33', '14': '34' } },
    ]);
    for (const r of plan) S.assignContactNames(page.doc, A, r.placementId, r.to);
    expect([left, middle, right].map((c) => names(p, page, c))).toEqual([['13', '14'], ['21', '22'], ['33', '34']]);
    expect(S.planContactRenumber(p.project(), k)).toEqual([]);
  });
  it('ein kopierter Kontakt erhält beim Zuordnen die nächste freie Ordnungsziffer, auch aus einem Makro', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const k = deviceOf(page, page.place('relais-spule', 50, 60));
    const c = page.place('oeffner', 100, 60);
    assign(p, page, c, k);
    const fragment = S.extractFragment(page.model(), S.readSymbols(p.index), [c]);
    const copy = S.insertFragment(page.target, A, fragment, [14000, 6000]).ids[0]!;
    expect(names(p, page, copy)).toEqual(['21', '22']);
    assign(p, page, copy, k);
    S.saveMacro(p.index, 'Öffner', fragment);
    const fromMacro = S.insertFragment(page.target, A, S.readMacros(p.index)[0]!.fragment, [18000, 6000]).ids[0]!;
    assign(p, page, fromMacro, k);
    expect([c, copy, fromMacro].map((x) => names(p, page, x))).toEqual([['11', '12'], ['21', '22'], ['31', '32']]);
    expect(p.codes('contact-duplicate')).toEqual([]);
    expect(S.planContactRenumber(p.project(), k)).toEqual([]);
  });
  it('Spule mit Kontakten kopiert oder als Makro eingefügt: eigene fortlaufende Nummern, ein Rückgängig', () => {
    const { p, page, coil, contacts } = example();
    const manual = page.place('schliesser', 260, 60);
    assign(p, page, manual, deviceOf(page, coil));
    S.setValue(page.doc, A, { kind: 'placements', id: manual, field: 'pin:13' }, '13');
    S.setValue(page.doc, A, { kind: 'placements', id: manual, field: 'pin:14' }, '14');
    const fragment = S.extractFragment(page.model(), S.readSymbols(p.index), [coil, ...contacts, manual]);
    S.saveMacro(p.index, 'Relais', fragment);
    for (const [source, y] of [[fragment, 12000], [S.readMacros(p.index)[0]!.fragment, 18000]] as const) {
      const history = new S.CommandHistory(A);
      const made = S.insertFragment(page.target, A, source, [0, y]);
      history.push(made.applied);
      const copies = made.ids.filter((id) => S.contactDigits(page.model().placements.get(id)?.symbol ?? ''));
      // Der von Hand gesetzte 13/14 behält seine Ziffer, die automatischen weichen aus.
      expect(copies.map((c) => names(p, page, c))).toEqual([['21', '22'], ['31', '32'], ['43', '44'], ['52', '54', '51'], ['13', '14']]);
      expect(new Set(copies.map((c) => deviceOf(page, c))).size).toBe(1);
      expect(p.codes('contact-duplicate')).toEqual([]);
      expect(page.model().placements.get(copies[0]!)!.pinNames!['21']!.mode).toBe('auto');
      history.undo();
      expect(copies.some((c) => page.model().placements.has(c))).toBe(false);
    }
  });
  it('ein einzeln eingefügter Kontakt behält wie ein neu gesetzter die Namen seines Symbols', () => {
    const { p, page, contacts } = example();
    const copy = S.insertFragment(page.target, A, S.extractFragment(page.model(), S.readSymbols(p.index), [contacts[0]!]), [0, 12000]).ids[0]!;
    expect(page.model().placements.get(copy)!.pinNames).toEqual({});
  });
  it('widersprüchliche automatische Namen werden nicht mitkopiert', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const c = page.place('oeffner', 100, 60);
    const other = new Y.Doc();
    sync(page.doc, other);
    S.assignContactNames(page.doc, A, c, { '21': '31', '22': '32' });
    S.assignContactNames(other, B, c, { '21': '41', '22': '42' });
    sync(page.doc, other);
    expect(page.model().placements.get(c)!.pinNames!['21']!.conflict).toBe(true);
    expect(S.extractFragment(page.model(), S.readSymbols(p.index), [c]).placements[0]!.pins).toBeUndefined();
  });
  it('von Hand gesetzte Namen werden mitkopiert', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const c = page.place('oeffner', 100, 60);
    S.setValue(page.doc, A, { kind: 'placements', id: c, field: 'pin:21' }, '71');
    const copy = S.insertFragment(page.target, A, S.extractFragment(page.model(), S.readSymbols(p.index), [c]), [14000, 6000]).ids[0]!;
    expect(names(p, page, copy)).toEqual(['71', '22']);
  });
  it('rasch nacheinander zugeordnet: die Seite zählt mit, auch wenn die Auswertung noch nachhinkt', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const k = deviceOf(page, page.place('relais-spule', 50, 60));
    const [a, b] = [page.place('oeffner', 100, 60), page.place('oeffner', 140, 60)];
    const stale = p.project();
    assign(p, page, a, k, A, stale);
    assign(p, page, b, k, A, stale);
    expect([a, b].map((x) => names(p, page, x))).toEqual([['11', '12'], ['21', '22']]);
  });
  it('Rückgängig stellt Gerät und Namen wieder her', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const k = deviceOf(page, page.place('relais-spule', 50, 60));
    const c = page.place('oeffner', 100, 60);
    const own = deviceOf(page, c);
    const history = new S.CommandHistory(A);
    history.push(assign(p, page, c, k));
    expect(names(p, page, c)).toEqual(['11', '12']);
    history.undo();
    expect(deviceOf(page, c)).toBe(own);
    expect(page.model().placements.get(c)!.pinNames).toEqual({});
    expect(names(p, page, c)).toEqual(['21', '22']);
    history.redo();
    expect([deviceOf(page, c), ...names(p, page, c)]).toEqual([k, '11', '12']);
  });
  it('Hauptkontakte bleiben unberührt', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const k = deviceOf(page, page.place('schuetz-spule', 50, 60));
    const main = page.place('hauptkontakte-3p', 100, 60);
    const applied = assign(p, page, main, k);
    expect(applied.changes.every((c) => c.type === 'plain')).toBe(true);
    expect(page.model().placements.get(main)!.pinNames).toEqual({});
  });
  it('der Auszug kennt fixierte Anschlussnamen', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const c = page.place('oeffner', 100, 60);
    S.setValue(page.doc, A, { kind: 'placements', id: c, field: 'pin:21' }, '51');
    expect(S.extractPage(page.model()).p[0]![7]).toMatchObject({ pn: { '21': '51' }, pf: ['21'] });
    expect(S.EXTRACT_VERSION).toBe(5);
  });
});

describe('Zeitrelais, Schrittschalter und verzögerte Kontakte', () => {
  const coils = [
    ['relais-ansprech', 'Relais ansprechverzögert'], ['relais-rueckfall', 'Relais rückfallverzögert'],
    ['relais-ansprech-rueckfall', 'Relais ansprech- und rückfallverzögert'], ['schrittschalter', 'Schrittschalter (Stromstossrelais)'],
  ] as const;
  const delayed = [
    ['schliesser-ansprech', 'Schliesser ansprechverzögert', 'schliesser', ['17', '18']], ['schliesser-rueckfall', 'Schliesser rückfallverzögert', 'schliesser', ['17', '18']],
    ['oeffner-ansprech', 'Öffner ansprechverzögert', 'oeffner', ['25', '26']], ['oeffner-rueckfall', 'Öffner rückfallverzögert', 'oeffner', ['25', '26']],
  ] as const;
  /** Lage und Richtung der Anschlüsse. */
  const layout = (s: S.SymbolDef) => s.pins.map((pin) => [pin.x, pin.y, pin.dir]);
  const check = (s: S.SymbolDef, name: string, like: string, pins: readonly string[], role: S.SymbolFunction) => {
    expect(S.symbolSchema.safeParse(s).error, s.id).toBeUndefined();
    expect([s.name, s.letter, s.review, s.version, S.symbolFunction(s), S.keyFunction(S.symbolKey(s))], s.id).toEqual([name, 'K', 'unverified', 1, role, role]);
    expect(s.pins.map((pin) => [pin.id, pin.name]), s.id).toEqual(pins.map((n) => [n, n]));
    expect(layout(s), s.id).toEqual(layout(lib(like)));
    expect(s.pins.every((pin) => pin.x % S.GRID === 0 && pin.y % S.GRID === 0), s.id).toBe(true);
  };

  it('Spulen: Anschlüsse und Lage wie die Relaisspule', () => {
    for (const [id, name] of coils) check(lib(id), name, 'relais-spule', ['A1', 'A2'], 'coil');
  });
  it('Kontakte: Anschlusslage wie Schliesser und Öffner', () => {
    for (const [id, name, like, pins] of delayed) check(lib(id), name, like, pins, 'contact');
  });
  it('jedes Symbol hat eine eigene Zeichnung', () => {
    const ids = ['relais-spule', 'schliesser', 'oeffner', ...coils.map((c) => c[0]), ...delayed.map((c) => c[0])];
    expect(new Set(ids.map((id) => JSON.stringify(lib(id).geometry))).size).toBe(ids.length);
  });
  it('jede neue Spule führt einen Kontaktspiegel', () => {
    for (const [id] of coils) {
      const p = plant(), page = p.page(p.s1, '1');
      const coil = page.place(id, 50, 60), contact = page.place('schliesser-ansprech', 100, 60);
      assign(p, page, contact, deviceOf(page, coil));
      expect(p.texts(coil).join(), id).toContain('17/18');
      expect(p.texts(contact), id).toHaveLength(1);
      expect(p.project().annotations.get(contact)![0]!.jump, id).toEqual({ pageId: page.id, placementId: coil });
    }
  });
  it('Öffner, ansprechverzögerter Schliesser, rückfallverzögerter Öffner: 11/12, 27/28, 35/36', () => {
    const p = plant(), page = p.page(p.s1, '1');
    const k = deviceOf(page, page.place('relais-ansprech', 50, 60));
    const contacts = ['oeffner', 'schliesser-ansprech', 'oeffner-rueckfall'].map((s, i) => page.place(s, 100 + i * 40, 60));
    for (const c of contacts) assign(p, page, c, k);
    expect(contacts.map((c) => names(p, page, c))).toEqual([['11', '12'], ['27', '28'], ['35', '36']]);
    expect(p.codes('contact-duplicate')).toEqual([]);
    expect(S.planContactRenumber(p.project(), k)).toEqual([]);
  });
});
