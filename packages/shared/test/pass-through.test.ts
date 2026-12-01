import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import * as S from '../src';
import { A, plant } from './plant';

const TITLE = { project: '', plant: '', location: '', pageNumber: '', pageName: '' };

function setup(rails: string[] = []) {
  const p = plant(), page = p.page(p.s1, '1');
  const ids = Object.fromEntries(rails.map((name, i) => [name, p.rail(page, name, 3000 + i * 750)]));
  const symbols = () => S.readSymbols(p.index);
  const index = () => S.readIndex(p.index);
  const pin = (placement: string, id: string): S.WireTarget => ({ type: 'pin', placement, pin: id });
  const rail = (n: string, x: number): S.WireTarget => ({ type: 'rail', rail: ids[n]!, x });
  const wire = (from: S.WireTarget, to: S.WireTarget) => S.connect(page.doc, A, symbols(), from, to)!;
  /** Die eine Leitung an diesem Anschluss. */
  const at = (placement: string, id: string): S.Id => {
    const found = [...page.model().connections.values()].filter((c) => [c.a, c.b].some((e) => 'placement' in e && e.placement === placement && e.pin === id));
    expect(found).toHaveLength(1);
    return found[0]!.id;
  };
  const entry = (code: string, color: string, color2: string | null = null) => S.createWireColor(p.index, A, { code, color, color2 }).id;
  const railPotential = (n: string) => page.model().rails.get(ids[n]!)!.potentialId;
  const looks = () => S.wireLooks(page.model(), index());
  const shapes = (wireCodes = S.readWireCodes(p.index)) => S.pageShapes({
    model: page.model(), symbols: symbols(), devices: new Map(), format: 'A3L', paths: 10, title: TITLE, potentials: index().potentials, wireColors: index().wireColors, wireCodes,
  });
  return { p, page, ids, symbols, index, pin, rail, wire, at, entry, railPotential, looks, shapes };
}

const texts = (shapes: S.Shape[]) => shapes.flatMap((s) => (s.t === 'text' ? [s.text] : []));

describe('durchgehende Pole', () => {
  it('nach Kennung ohne Version', () => {
    expect(S.passThrough('basis:ls-1p@1')).toEqual([['1', '2']]);
    expect(S.passThrough('basis:ls-3p@7')).toEqual([['1', '2'], ['3', '4'], ['5', '6']]);
    expect(S.passThrough('basis:fi-4p@1')).toEqual([['1', '2'], ['3', '4'], ['5', '6'], ['N', 'N2']]);
    expect(S.passThrough('basis:fils-2p@1')).toEqual([['1', '2'], ['N', 'N2']]);
    for (const id of ['sicherung', 'klemme', 'steckverbinder']) expect(S.passThrough(`basis:${id}@1`)).toEqual([['1', '2']]);
    for (const id of ['sicherung-3p', 'motorschutz-3p', 'ueberlastrelais-3p', 'hauptkontakte-3p', 'hauptschalter-3p']) expect(S.passThrough(`basis:${id}@1`)).toHaveLength(3);
    for (const key of ['basis:schliesser@1', 'basis:schuetz-spule@1', 'basis:netzteil@1', 'basis:ueberspannung-4p@1', 'basis:motor-3ph@1', 'loxone:relay-extension@2', 'qet-terminal:klemme@1', 'basis:klemme', 'x'])
      expect(S.passThrough(key)).toEqual([]);
  });

  it('L1 läuft durch LS und Schützkontakt bis zum Motor und endet nach Spule, Netzteil und Schliesser', () => {
    const t = setup(['L1']);
    const br = t.entry('BR', '#8b4513');
    S.setPlain(t.p.index, A, { kind: 'potentials', id: t.railPotential('L1'), field: 'colorId' }, br);
    const ls = t.page.place('ls-1p', 100, 60), hk = t.page.place('hauptkontakte-3p', 100, 100), motor = t.page.place('motor-3ph', 107.5, 140);
    const coil = t.page.place('schuetz-spule', 200, 60), psu = t.page.place('netzteil', 252.5, 60), nc = t.page.place('schliesser', 300, 60);
    const ends = [200, 250, 300].map((x) => t.page.place('klemme', x, 120));
    t.wire(t.rail('L1', 10000), t.pin(ls, '1'));
    t.wire(t.pin(ls, '2'), t.pin(hk, '1'));
    t.wire(t.pin(hk, '2'), t.pin(motor, 'U1'));
    t.wire(t.rail('L1', 20000), t.pin(coil, 'A1'));
    t.wire(t.pin(coil, 'A2'), t.pin(ends[0]!, '1'));
    t.wire(t.rail('L1', 25000), t.pin(psu, 'L'));
    t.wire(t.pin(psu, '+'), t.pin(ends[1]!, '1'));
    t.wire(t.rail('L1', 30000), t.pin(nc, '13'));
    t.wire(t.pin(nc, '14'), t.pin(ends[2]!, '1'));
    const looks = t.looks();
    const brown = { color: '#8b4513', code: 'BR' };
    for (const [p, pin] of [[ls, '1'], [ls, '2'], [hk, '2'], [coil, 'A1'], [psu, 'L'], [nc, '13']] as const) expect(looks.get(t.at(p, pin))).toEqual(brown);
    for (const [p, pin] of [[coil, 'A2'], [psu, '+'], [nc, '14']] as const) expect(looks.has(t.at(p, pin))).toBe(false);
    // Nur Darstellung: Netzliste und Potenziale je Netz bleiben.
    const model = t.page.model();
    expect(S.netPotentials(model).has(t.at(ls, '2'))).toBe(false);
    expect(S.netPotentials(model).has(t.at(hk, '2'))).toBe(false);
    expect(S.netPotentials(model).size).toBe(4);
    expect(S.computeNets(model, t.symbols())).toHaveLength(9);
    expect(S.displayPotentials(model).get(t.at(hk, '2'))).toBe(t.railPotential('L1'));
    // Die Linienart folgt ebenso.
    S.setPlain(t.p.index, A, { kind: 'potentials', id: t.railPotential('L1'), field: 'style' }, 'dash');
    expect(S.wireStyles(t.page.model(), t.index().potentials).get(t.at(hk, '2'))).toBe('dash');
  });

  it('N läuft durch den FI von N nach N2, nicht von N nach 2', () => {
    const t = setup(['N']);
    S.setPlain(t.p.index, A, { kind: 'potentials', id: t.railPotential('N'), field: 'color' }, '#3d9be9');
    const fi = t.page.place('fi-4p', 100, 60), k1 = t.page.place('klemme', 100, 100), k2 = t.page.place('klemme', 150, 100);
    t.wire(t.rail('N', 12250), t.pin(fi, 'N'));
    t.wire(t.pin(fi, 'N2'), t.pin(k1, '1'));
    t.wire(t.pin(fi, '2'), t.pin(k2, '1'));
    expect(t.looks().get(t.at(fi, 'N2'))).toEqual({ color: '#3d9be9', code: '' });
    expect(t.looks().has(t.at(fi, '2'))).toBe(false);
  });

  it('zwei Potenziale an einem Pol: die Leitung dazwischen bleibt schwarz, eigene Potenziale bleiben, Netzliste unverändert', () => {
    const t = setup(['L1', 'L2']);
    S.setPlain(t.p.index, A, { kind: 'potentials', id: t.railPotential('L1'), field: 'color' }, '#8b4513');
    S.setPlain(t.p.index, A, { kind: 'potentials', id: t.railPotential('L2'), field: 'color' }, '#000000');
    const k = t.page.place('klemme', 100, 100), k2 = t.page.place('klemme', 150, 100);
    t.wire(t.rail('L1', 10000), t.pin(k, '1'));
    t.wire(t.pin(k, '2'), t.pin(k2, '1'));
    expect(t.looks().get(t.at(k, '2'))?.color).toBe('#8b4513');
    t.wire(t.rail('L2', 15000), t.pin(k2, '2'));
    const model = t.page.model();
    expect(t.looks().has(t.at(k, '2'))).toBe(false);
    expect(t.looks().get(t.at(k, '1'))?.color).toBe('#8b4513');
    expect(t.looks().get(t.at(k2, '2'))?.color).toBe('#000000');
    expect(S.displayPotentials(model)).toEqual(S.netPotentials(model));
    expect(S.netPotentials(model).size).toBe(2);
    expect(S.checkPage(model, t.symbols(), new Map(), t.index().wireColors)).toEqual([]);
  });

  it('eigenes Potenzial bleibt: Schienen L1 und L11 beidseits eines Pols', () => {
    const t = setup(['L1', 'L11']);
    S.setPlain(t.p.index, A, { kind: 'potentials', id: t.railPotential('L1'), field: 'color' }, '#8b4513');
    S.setPlain(t.p.index, A, { kind: 'potentials', id: t.railPotential('L11'), field: 'color' }, '#d32f2f');
    const ls = t.page.place('ls-1p', 100, 60);
    t.wire(t.rail('L1', 10000), t.pin(ls, '1'));
    t.wire(t.rail('L11', 10000), t.pin(ls, '2'));
    expect(t.looks().get(t.at(ls, '1'))?.color).toBe('#8b4513');
    expect(t.looks().get(t.at(ls, '2'))?.color).toBe('#d32f2f');
  });

  it('N-Schiene durch den FI auf eine zweite N-Schiene: beide behalten N', () => {
    const t = setup(['N']);
    S.setPlain(t.p.index, A, { kind: 'potentials', id: t.railPotential('N'), field: 'color' }, '#3d9be9');
    const second = t.p.rail(t.page, 'N', 20000);
    const fi = t.page.place('fi-4p', 100, 100);
    t.wire(t.rail('N', 12250), t.pin(fi, 'N'));
    S.connect(t.page.doc, A, t.symbols(), t.pin(fi, 'N2'), { type: 'rail', rail: second, x: 12250 });
    expect([t.at(fi, 'N'), t.at(fi, 'N2')].map((c) => t.looks().get(c)?.color)).toEqual(['#3d9be9', '#3d9be9']);
  });

  it('ein Netz mit eigenem Potenzial in der Kette sperrt die fernere Quelle', () => {
    const t = setup(['L1']);
    S.setPlain(t.p.index, A, { kind: 'potentials', id: t.railPotential('L1'), field: 'color' }, '#8b4513');
    const l2 = t.p.potential('L2');
    S.setPlain(t.p.index, A, { kind: 'potentials', id: l2, field: 'color' }, '#000000');
    const ks = [0, 1, 2, 3].map((i) => t.page.place('klemme', 100 + i * 50, 100));
    t.wire(t.rail('L1', 10000), t.pin(ks[0]!, '1'));
    for (let i = 0; i < 3; i++) t.wire(t.pin(ks[i]!, '2'), t.pin(ks[i + 1]!, '1'));
    const [w1, w2, w3] = [0, 1, 2].map((i) => t.at(ks[i]!, '2'));
    S.setPlain(t.page.doc, A, { kind: 'connections', id: w2!, field: 'potentialId' }, l2);
    const looks = t.looks();
    expect([w1, w2, w3].map((c) => looks.get(c!)?.color)).toEqual([undefined, '#000000', '#000000']);
    // Reihenfolge egal.
    const model = t.page.model();
    expect(S.displayPotentials({ ...model, connections: new Map([...model.connections].reverse()) })).toEqual(S.displayPotentials(model));
  });

  it('ein Netz mit widersprüchlichen Potenzialen bleibt schwarz und gibt den Widerspruch weiter', () => {
    const t = setup(['L1', 'L2']);
    S.setPlain(t.p.index, A, { kind: 'potentials', id: t.railPotential('L1'), field: 'color' }, '#8b4513');
    const k = t.page.place('klemme', 100, 100), k2 = t.page.place('klemme', 150, 100);
    const made = t.wire(t.rail('L1', 10000), { type: 'free', point: [10000, 6000] });
    const j = (made.end as { junction: string }).junction;
    t.wire({ type: 'junction', id: j }, t.pin(k, '1'));
    t.wire(t.pin(k, '2'), t.pin(k2, '1'));
    expect(t.looks().get(t.at(k, '2'))?.color).toBe('#8b4513');
    t.wire({ type: 'junction', id: j }, t.rail('L2', 20000));
    expect(t.looks().size).toBe(0);
  });

  it('Ringschluss endet; vertauschte Reihenfolge ergibt dasselbe', () => {
    const t = setup(['L1']);
    const ks = [0, 1, 2].map((i) => t.page.place('klemme', 100 + i * 50, 100));
    t.wire(t.rail('L1', 10000), t.pin(ks[0]!, '1'));
    t.wire(t.pin(ks[0]!, '2'), t.pin(ks[1]!, '1'));
    t.wire(t.pin(ks[1]!, '2'), t.pin(ks[2]!, '1'));
    t.wire(t.pin(ks[2]!, '2'), t.pin(ks[0]!, '1'));
    const model = t.page.model();
    const reversed = { ...model, connections: new Map([...model.connections].reverse()), placements: new Map([...model.placements].reverse()) };
    const forward = S.displayPotentials(model);
    expect(forward.size).toBe(4);
    expect(S.displayPotentials(reversed)).toEqual(forward);
  });

  it('zwei Darstellungen derselben Klemme gelten als verbunden', () => {
    const t = setup(['L1']);
    S.setPlain(t.p.index, A, { kind: 'potentials', id: t.railPotential('L1'), field: 'color' }, '#8b4513');
    const k = t.page.place('klemme', 100, 100), copy = t.page.place('klemme', 200, 100), end = t.page.place('klemme', 200, 150);
    S.setPlain(t.page.doc, A, { kind: 'placements', id: copy, field: 'terminalId' }, t.page.model().placements.get(k)!.terminalId);
    t.wire(t.rail('L1', 10000), t.pin(k, '1'));
    t.wire(t.pin(copy, '2'), t.pin(end, '1'));
    expect(t.looks().get(t.at(copy, '2'))?.color).toBe('#8b4513');
  });
});

describe('Aussehen der Leitungen', () => {
  it('Rangfolge: Eintrag an der Leitung, freie Linienfarbe, Eintrag am Potenzial, freie Potenzialfarbe', () => {
    const t = setup(['L1']);
    const rt = t.entry('RT', '#d32f2f'), ws = t.entry('WS-DBL', '#ffffff', '#0d2f81'), gone = t.entry('X', '#00ff00');
    S.deleteWireColor(t.p.index, A, gone);
    const potential = t.railPotential('L1');
    const ks = [0, 1, 2, 3].map((i) => t.page.place('klemme', 100 + i * 50, 100));
    for (const [i, k] of ks.entries()) t.wire(t.rail('L1', 10000 + i * 5000), t.pin(k, '1'));
    const [own, free, inherited, missing] = ks.map((k) => t.at(k, '1'));
    const set = (doc: typeof t.p.index, kind: S.EntityKind, id: string, field: string, value: unknown) => S.setPlain(doc, A, { kind, id, field }, value);
    set(t.page.doc, 'connections', own!, 'colorId', ws);
    set(t.page.doc, 'connections', own!, 'lineColor', '#0000ff');
    set(t.page.doc, 'connections', free!, 'lineColor', '#0000ff');
    set(t.page.doc, 'connections', missing!, 'colorId', gone);
    set(t.page.doc, 'connections', missing!, 'lineColor', '#0000ff');
    set(t.p.index, 'potentials', potential, 'color', '#a05a2c');
    expect(t.looks().get(inherited!)).toEqual({ color: '#a05a2c', code: '' });
    set(t.p.index, 'potentials', potential, 'colorId', rt);
    const looks = t.looks();
    // Weiss wird hellgrau gezeichnet.
    expect(looks.get(own!)).toEqual({ color: '#c0c0c0', color2: '#0d2f81', code: 'WS-DBL' });
    expect(looks.get(free!)).toEqual({ color: '#0000ff', code: '' });
    expect(looks.get(inherited!)).toEqual({ color: '#d32f2f', code: 'RT' });
    // Gelöschter Eintrag: keine Farbe, kein Kürzel, auch nicht die freie Farbe dahinter.
    expect(looks.has(missing!)).toBe(false);
    S.setPlain(t.p.index, A, { kind: 'potentials', id: potential, field: 'colorId' }, gone);
    expect(t.looks().has(inherited!)).toBe(false);
    expect(S.potentialLook(t.index().potentials.get(potential), t.index())).toEqual({ code: '' });
    // Ungültig gespeicherte Farbe zählt als keine Farbe; das Kürzel bleibt.
    S.setPlain(t.p.index, A, { kind: 'wireColors', id: rt, field: 'color' }, 'rot');
    S.setPlain(t.p.index, A, { kind: 'potentials', id: potential, field: 'colorId' }, rt);
    expect(t.looks().get(inherited!)).toEqual({ code: 'RT' });
  });

  it('Schiene, Abgriff und Verzweigung zweifarbig; der Punkt ist nicht weiss', () => {
    const t = setup(['N']);
    const ws = t.entry('WS-RT', '#ffffff', '#d32f2f');
    S.setPlain(t.p.index, A, { kind: 'potentials', id: t.railPotential('N'), field: 'colorId' }, ws);
    const rail = S.railShapes(t.page.model().rails.get(t.ids.N!)!, t.index().potentials.get(t.railPotential('N')), {}, t.index().wireColors);
    expect(rail[0]).toMatchObject({ t: 'line', color: '#c0c0c0', color2: '#d32f2f' });
    expect(rail[1]).toMatchObject({ t: 'text', color: '#d32f2f' });
    const k = t.page.place('klemme', 150, 100), k2 = t.page.place('klemme', 200, 100);
    const made = t.wire(t.rail('N', 15000), { type: 'free', point: [15000, 6000] });
    const j = (made.end as { junction: string }).junction;
    t.wire({ type: 'junction', id: j }, t.pin(k, '1'));
    t.wire({ type: 'junction', id: j }, t.pin(k2, '1'));
    const dots = t.shapes().filter((s) => s.t === 'circle' && s.fill);
    expect(dots.length).toBeGreaterThanOrEqual(2);
    expect(dots.every((s) => s.t === 'circle' && s.color === '#d32f2f')).toBe(true);
    const lines = t.shapes().filter((s) => s.t === 'line' && s.color2);
    expect(lines.length).toBe(4); // Schiene und drei Leitungen
  });

  it('Striche zweifarbiger Linien: durchgezogen in Abschnitten von 3 mm, gestrichelt abwechselnd, Lücken bleiben', () => {
    const line = (dash?: true | 'dashdot'): Extract<S.Shape, { t: 'line' }> => ({ t: 'line', pts: [[0, 0], [10000, 0]], color: '#2e9e3f', color2: '#f2d500', ...(dash ? { dash } : {}) });
    expect(S.lineStrokes(line())).toEqual([{ color: '#2e9e3f', dash: null, offset: 0 }, { color: '#f2d500', dash: [300, 300], offset: 300 }]);
    expect(S.lineStrokes(line(true))).toEqual([{ color: '#2e9e3f', dash: [150, 350], offset: 0 }, { color: '#f2d500', dash: [150, 350], offset: 250 }]);
    expect(S.lineStrokes(line('dashdot'))).toEqual([{ color: '#2e9e3f', dash: [400, 250], offset: 0 }, { color: '#f2d500', dash: [50, 600], offset: 150 }]);
    // Schwarzweiss: eine schwarze Linie im ursprünglichen Muster.
    expect(S.lineStrokes(line('dashdot'), true)).toEqual([{ dash: [400, 100, 50, 100], offset: 0 }]);
    expect(S.lineStrokes({ t: 'line', pts: [[0, 0], [1, 0]], color: '#000000' })).toEqual([{ color: '#000000', dash: null, offset: 0 }]);
  });
});

describe('Kürzel', () => {
  function chain() {
    const t = setup(['L1']);
    const br = t.entry('BR', '#8b4513');
    S.setPlain(t.p.index, A, { kind: 'potentials', id: t.railPotential('L1'), field: 'colorId' }, br);
    const k = t.page.place('klemme', 200, 150), k2 = t.page.place('klemme', 250, 150);
    const first = t.wire(t.rail('L1', 10000), { type: 'free', point: [10000, 8000] });
    const j1 = (first.end as { junction: string }).junction;
    const second = t.wire({ type: 'junction', id: j1 }, { type: 'free', point: [20000, 8000] });
    const j2 = (second.end as { junction: string }).junction;
    t.wire({ type: 'junction', id: j2 }, t.pin(k, '1'));
    t.wire(t.pin(k, '2'), t.pin(k2, '1'));
    return { t, k, k2 };
  }

  it('genau einmal je zusammenhängender Leitung, am längsten geraden Stück; hinter der Klemme erneut', () => {
    const { t, k } = chain();
    const shapes = t.shapes();
    expect(texts(shapes).filter((s) => s === 'BR')).toHaveLength(2);
    const longest = shapes.find((s) => s.t === 'text' && s.text === 'BR' && !s.vertical);
    // Das längste Stück ist das waagrechte von (100/80) nach (200/80).
    expect(longest).toMatchObject({ at: [15000, 7940] });
    expect(t.page.model().connections.size).toBe(4);
    // Mit Querschnitt steht das Kürzel in derselben Beschriftung.
    const id = t.at(k, '2');
    S.setPlain(t.page.doc, A, { kind: 'connections', id, field: 'crossSection' }, '1.5');
    expect(texts(t.shapes())).toContain('BR 1.5 mm²');
  });

  it('Textfeld Aderfarbe ersetzt das Kürzel; abgeschaltet bleibt nur das Textfeld', () => {
    const { t, k } = chain();
    const id = t.at(k, '2');
    S.setPlain(t.page.doc, A, { kind: 'connections', id, field: 'color' }, 'BN');
    expect(texts(t.shapes()).filter((s) => s === 'BR' || s === 'BN').sort()).toEqual(['BN', 'BR']);
    expect(S.readWireCodes(t.p.index)).toBe(true);
    const applied = S.setWireCodes(t.p.index, A, false);
    expect(S.readWireCodes(t.p.index)).toBe(false);
    expect(texts(t.shapes()).filter((s) => s === 'BR' || s === 'BN')).toEqual(['BN']);
    // Farben bleiben.
    expect(t.shapes().some((s) => s.t === 'line' && s.color === '#8b4513')).toBe(true);
    S.undoCommand(A, applied);
    expect(S.readWireCodes(t.p.index)).toBe(true);
  });

  it('die Einstellung übersteht Projektdatei und Wiederherstellen', () => {
    const { t } = chain();
    const roundTrip = (docs: S.ProjectDocs) => S.readProjectFile(S.writeProjectFile(docs, 'T', new Date(0))).docs;
    S.setWireCodes(t.p.index, A, false);
    const old = roundTrip(t.p.docs());
    expect(S.readWireCodes(old.index)).toBe(false);
    S.setWireCodes(t.p.index, A, true);
    expect(S.compareStates(old, t.p.docs()).changes.filter((c) => c.kind === 'setting').map((c) => c.id)).toEqual(['wireCodes']);
    const [index] = S.restorePlan(old, t.p.docs());
    S.restoreDoc(t.p.index, index!, A);
    expect(S.readWireCodes(t.p.index)).toBe(false);
  });

  it('Vergleich zeichnet die Kürzel wie die Seite', () => {
    const { t } = chain();
    const roundTrip = (docs: S.ProjectDocs) => S.readProjectFile(S.writeProjectFile(docs, 'T', new Date(0))).docs;
    const old = roundTrip(t.p.docs());
    S.setWireCodes(t.p.index, A, false);
    const [page] = S.compareStates(old, t.p.docs()).pages;
    expect(texts(page!.removed)).toEqual(['BR', 'BR']);
    expect(texts(page!.added)).toEqual([]);
  });

  it('Dokumentation zeichnet Farben und Kürzel wie die Seite', () => {
    const { t } = chain();
    const sheet = () => {
      const context: S.DocContext = { projectName: 'T', indexDoc: t.p.index, project: t.p.project(), symbols: t.symbols(), pages: new Map([[t.page.id, t.page.model()]]) };
      return S.buildDocumentation(context, { pages: [t.page.id] })[0]!.draw().shapes;
    };
    const page = (on: boolean) => t.shapes(on).filter((s) => s.t !== 'text' || s.text === 'BR');
    expect(sheet().filter((s) => s.t !== 'text' || s.text === 'BR')).toEqual(expect.arrayContaining(page(true)));
    expect(texts(sheet()).filter((s) => s === 'BR')).toHaveLength(2);
    S.setWireCodes(t.p.index, A, false);
    expect(texts(sheet()).filter((s) => s === 'BR')).toHaveLength(0);
    expect(sheet().filter((s) => s.t === 'line' && s.color === '#8b4513')).toHaveLength(page(false).filter((s) => s.t === 'line' && s.color === '#8b4513').length);
  });
});

describe('Projekt mit freien Farben', () => {
  /** Formen je Seite der Datei aus Version 7, vor der Vererbung gerechnet (Kurzwert über JSON). */
  const BEFORE: Record<string, string> = {
    '01a230d5-b8d3-70d6-a917-0aaaefbe676d': 'ec658afce145c626', '01a230d5-b92d-7202-980c-a33a9d995249': 'ee81905570eaab37',
    '01a230d5-b972-7300-8663-5e544a821956': 'c65d63cf1aa2d20f', '01a230d5-b993-743b-9eb6-bcfa64539338': '3a047c9e1b48577e',
    '01a230d5-ba9c-7181-8567-109bc818584a': '74407e8e8121b817', '01a230d5-bad9-7713-802e-89c6ef3cb5c9': '681affca2bc6acac',
  };
  const hash = (shapes: S.Shape[]) => crypto.createHash('sha256').update(JSON.stringify(shapes)).digest('hex').slice(0, 16);

  it('zeichnet wie zuvor, ausser hinter durchgehenden Polen', () => {
    const { docs } = S.readProjectFile(new Uint8Array(fs.readFileSync(new URL('./fixtures/v7.voltaro', import.meta.url))));
    const index = S.readIndex(docs.index), symbols = S.readSymbols(docs.index);
    // Unter fremder Kennung führt kein Pol durch.
    const opaque = new Map([...symbols].map(([key, s]) => [`x:${key}`, s]));
    const draw = (model: S.PageModel, known: Map<string, S.SymbolDef>) =>
      S.pageShapes({ model, symbols: known, devices: new Map(), format: 'A3L', paths: 10, title: TITLE, potentials: index.potentials, wireColors: index.wireColors, wireCodes: S.readWireCodes(docs.index) });
    let changed = 0;
    for (const [id, doc] of docs.pages) {
      const model = S.readPage(doc);
      const plain = { ...model, placements: new Map([...model.placements].map(([pid, p]) => [pid, { ...p, symbol: `x:${p.symbol}` }])) };
      expect(hash(draw(plain, opaque))).toBe(BEFORE[id]);
      const inherited = [...S.displayPotentials(model).keys()].filter((c) => !S.netPotentials(model).has(c));
      if (hash(draw(model, symbols)) !== BEFORE[id]) { changed++; expect(inherited.length).toBeGreaterThan(0); }
    }
    expect(changed).toBeGreaterThan(0);
  });
  it('das Kürzel steht an einer Leitung ohne Text Aderfarbe, auch wenn die längste einen hat', () => {
    const t = setup(['L1']);
    S.applyColorTemplate(t.p.index, A);
    const k1 = t.page.place('klemme', 100, 100), k2 = t.page.place('klemme', 180, 100);
    t.wire(t.rail('L1', 10000), t.pin(k1, '1'));
    const trunk = t.at(k1, '1');
    S.connect(t.page.doc, A, t.symbols(), t.pin(k2, '1'), { type: 'wire', connection: trunk, point: [10000, 8000] });
    const net = [...t.page.model().connections.keys()];
    expect(net.length).toBeGreaterThan(1);
    const codeTexts = () => texts(t.shapes()).filter((x) => x.includes('BR'));
    expect(codeTexts()).toHaveLength(1);
    // Träger des Kürzels: die Leitung mit dem längsten geraden Stück. Mit Text Aderfarbe darauf wandert das Kürzel, es verschwindet nicht.
    const set = (id: string, value: string) => S.setPlain(t.page.doc, A, { kind: 'connections', id, field: 'color' }, value);
    const carrier = [...S.wireCodes(t.page.model(), t.looks(), S.wireRoutes(t.page.model(), t.symbols(), t.index().potentials).paths).keys()][0];
    expect(carrier).toBeDefined();
    set(carrier!, 'rot');
    expect(texts(t.shapes())).toContain('rot');
    expect(codeTexts()).toHaveLength(1);
  });

  describe('Abbruchstelle mit Potenzial als Quelle', () => {
    /** Vorlage, L1 → BR, Abbruchstelle mit L1 oben, dann Leitung → LS → Leitung → Motor. */
    function chain(potential: (t: ReturnType<typeof setup>, l1: S.Id) => S.Id | null = (_t, l1) => l1) {
      const t = setup();
      const l1 = t.p.potential('L1');
      S.applyColorTemplate(t.p.index, A);
      const brk = t.page.place('abbruch', 50, 40), ls = t.page.place('ls-1p', 100, 60), m = t.page.place('motor-1ph', 100, 120);
      const set = potential(t, l1);
      if (set) S.setPlain(t.page.doc, A, { kind: 'placements', id: brk, field: 'potentialId' }, set);
      t.wire(t.pin(brk, '1'), t.pin(ls, '1'));
      t.wire(t.pin(ls, '2'), t.pin(m, 'U1'));
      return { t, l1, brk, ls, m };
    }

    it('färbt die Leitungen dahinter und lässt Netzliste und netPotentials unberührt', () => {
      const { t, ls, m } = chain();
      expect([t.looks().get(t.at(ls, '1'))?.code, t.looks().get(t.at(m, 'U1'))?.code]).toEqual(['BR', 'BR']);
      expect(S.netPotentials(t.page.model()).size).toBe(0);
    });

    it('widerspricht ein anderes eigenes Potenzial im selben Netz, bleibt das Netz ohne Farbe', () => {
      const { t, ls, m } = chain();
      const l2 = t.p.potential('L2');
      S.applyColorTemplate(t.p.index, A);
      S.setPlain(t.page.doc, A, { kind: 'connections', id: t.at(ls, '1'), field: 'potentialId' }, l2);
      expect(t.looks().has(t.at(ls, '1'))).toBe(false);
      expect(t.looks().has(t.at(m, 'U1'))).toBe(false);
    });

    it('ohne Potenzial an der Abbruchstelle bleibt es ohne Farbe', () => {
      const { t } = chain(() => null);
      expect(t.looks().size).toBe(0);
    });

    it('ein gelöschtes Potenzial wirkt wie an Schiene und Leitung weiter (weiches Löschen)', () => {
      const { t, l1, ls } = chain();
      S.deleteEntity(t.p.index, A, 'potentials', l1);
      expect(t.looks().get(t.at(ls, '1'))?.code).toBe('BR');
    });

    it('unabhängig von der Reihenfolge der Leitungen', () => {
      const t = setup();
      const l1 = t.p.potential('L1');
      S.applyColorTemplate(t.p.index, A);
      const brk = t.page.place('abbruch', 50, 40), ls = t.page.place('ls-1p', 100, 60), m = t.page.place('motor-1ph', 100, 120);
      S.setPlain(t.page.doc, A, { kind: 'placements', id: brk, field: 'potentialId' }, l1);
      t.wire(t.pin(ls, '2'), t.pin(m, 'U1'));
      t.wire(t.pin(ls, '1'), t.pin(brk, '1'));
      expect([t.looks().get(t.at(ls, '1'))?.code, t.looks().get(t.at(m, 'U1'))?.code]).toEqual(['BR', 'BR']);
    });
  });
});
