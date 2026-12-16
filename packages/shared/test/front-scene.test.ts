import { describe, expect, it } from 'vitest';
import * as S from '../src';

const mv = (value: string): S.MvValue => ({ ...S.EMPTY_MV, value });
const TITLE: S.TitleInfo = { project: 'P', plant: '=A1', location: '+S1', pageNumber: '1', pageName: 'Front' };
/** Ansichtssymbol wie die spätere Bibliothek «Front 22 mm»: Bohrung 22,5 mm um den Ursprung, kleinere Betätigung, ein Text in der Zeichnung. */
const VIEW: S.SymbolDef = {
  format: 1, id: 'front22-view:probe', version: 1, name: 'Probe', category: 'Front 22 mm', letter: 'S', pins: [],
  geometry: [
    { t: 'circle', c: [0, 0], r: 1125 },
    { t: 'line', closed: true, pts: [[-500, -500], [500, -500], [500, 500], [-500, 500]] },
    { t: 'text', at: [0, 100], text: 'I', size: 300, anchor: 'middle' },
  ],
  tagAt: { at: [1500, 0], anchor: 'start' }, source: 'Test', license: 'Test', author: 'Test', review: 'unverified',
};
const KEY = 'front22-view:probe@1';
const SCHEMATIC: S.SymbolDef = { ...VIEW, id: 'test:taster', geometry: [{ t: 'line', pts: [[0, -500], [0, 500]] }] };
const placement = (over: Partial<S.Placement> = {}): S.Placement => ({ id: 'p1', pos: [10000, 10000], rot: 0, mirror: false, symbol: KEY, deviceId: 'd1', locationId: 'l1', ...over });
const device = (over: Partial<S.Device> = {}): S.Device => ({ id: 'd1', tag: mv('-S1'), deleted: false, data: { label: mv('Start'), rating: mv('24 V'), purpose: mv('Pumpe') }, ...over });
const content = (model: S.PageModel, scale?: S.PageScale, devices = new Map([['d1', device()]])): S.PageContent => ({
  model, symbols: new Map([[KEY, VIEW], ['test:taster@1', SCHEMATIC]]), devices, format: 'A3L', paths: 0, title: TITLE, ...(scale ? { scale } : {}),
});
const texts = (shapes: S.Shape[]) => shapes.filter((s): s is Extract<S.Shape, { t: 'text' }> => s.t === 'text');
const textOf = (shapes: S.Shape[], text: string) => texts(shapes).find((s) => s.text === text)!;

describe('Massstab einer Seite', () => {
  it('sheetSize vervielfacht die Zeichenfläche', () => {
    expect(S.sheetSize('A3L', 5)).toEqual({ width: 5 * S.SHEETS.A3L.width, height: 5 * S.SHEETS.A3L.height });
    expect(S.sheetSize('A4P', 1)).toEqual(S.SHEETS.A4P);
  });

  it('scaleShapes vervielfacht Punkte, Radien, Schrift und Linienbreiten', () => {
    const out = S.scaleShapes([
      { t: 'circle', c: [10, 10], r: 100 },
      { t: 'text', at: [1, 2], text: 'x', size: 200, anchor: 'start' },
      { t: 'line', pts: [[0, 0], [3, 7]] },
      { t: 'line', w: 25, dash: true, pts: [[0, 0], [10, 0]] },
      { t: 'arc', c: [2, 2], r: 10, from: 0, to: 90 },
    ], 5);
    expect(out[0]).toMatchObject({ t: 'circle', c: [50, 50], r: 500, w: 5 * S.LINE_WIDTH });
    expect(out[1]).toMatchObject({ at: [5, 10], size: 1000 });
    expect(out[2]).toMatchObject({ pts: [[0, 0], [15, 35]], w: 5 * S.LINE_WIDTH });
    expect(out[3]).toMatchObject({ w: 125, dash: true, dashScale: 5 });
    expect(out[4]).toMatchObject({ c: [10, 10], r: 50, from: 0, to: 90, w: 5 * S.LINE_WIDTH });
    // Gestrichelte Linien behalten ihr Strichmuster auf dem Papier.
    expect(S.lineStrokes(out[3] as Extract<S.Shape, { t: 'line' }>)[0]!.dash).toEqual(S.dashPattern(true)!.map((v) => v * 5));
    for (const s of out) expect(JSON.stringify(s)).not.toMatch(/\.\d/);
  });

  it('printScale teilt durch den Massstab, der Gesamtmassstab ist gerundet', () => {
    expect(S.printScale('A3L', 5)).toBe(S.printScale('A3L') / 5);
    expect(S.printScale('A4L', 1)).toBe(S.printScale('A4L'));
    expect(S.scaleText('A4L', 5)).toBe('1:7,1');
    expect(S.scaleText('A4P', 5)).toBe('1:7,1');
    expect(S.scaleText('A3L', 5)).toBe('1:5');
    expect(S.scaleText('A3L', 1)).toBe('1:1');
    expect(S.scaleText('A4L', 2)).toBe('1:2,8');
    expect(S.frontDocType('A3L', 5)).toBe('Front (1:5)');
    expect(S.frontDocType('A4L', 10)).toBe('Front (1:14,1)');
  });

  it('Texte für Massstab und Seitenart liegen zentral', () => {
    expect(S.T.scale).toBe('Massstab');
    expect(S.T.pageScaleNames).toEqual({ 1: '1:1', 2: '1:2', 5: '1:5', 10: '1:10' });
    expect(S.PAGE_TYPE_NAMES.front).toBe('Front');
  });
});

describe('Gehäuse und Ausschnitte', () => {
  it('cutoutShapes: rund als ein Kreis um die Lage, eckig als geschlossenes Rechteck', () => {
    const round = S.cutoutShapes({ id: 'c', shape: 'round', w: 2250, h: 2250, pos: [0, 0] });
    expect(round.filter((s) => s.t === 'circle')).toHaveLength(1);
    expect(round[0]).toMatchObject({ t: 'circle', c: [0, 0], r: 1125 });
    const rect = S.cutoutShapes({ id: 'c', shape: 'rect', w: 3000, h: 1000, pos: [500, 500] });
    expect(rect).toEqual([{ t: 'line', closed: true, pts: [[-1000, 0], [2000, 0], [2000, 1000], [-1000, 1000]] }]);
  });

  it('panelShapes: Rechteck ab der linken oberen Ecke, Türe mit gestrichelter Innenlinie', () => {
    const plate = S.panelShapes({ id: 'x', kind: 'plate', pos: [1000, 2000], w: 60000, h: 80000 });
    expect(plate).toEqual([{ t: 'line', closed: true, w: 50, pts: [[1000, 2000], [61000, 2000], [61000, 82000], [1000, 82000]] }]);
    const door = S.panelShapes({ id: 'x', kind: 'door', pos: [0, 0], w: 60000, h: 80000 });
    expect(door).toHaveLength(2);
    expect(door[1]).toMatchObject({ t: 'line', closed: true, dash: true, pts: [[1000, 1000], [59000, 1000], [59000, 79000], [1000, 79000]] });
  });
});

describe('Beschriftung der Frontgeräte', () => {
  it('Kennzeichen über, Bezeichnung unter der Darstellung, ausserhalb der Bohrung', () => {
    const p = placement();
    const out = S.frontLabelShapes(p, device(), VIEW);
    const [tag, label] = [textOf(out, '-S1'), textOf(out, 'Start')];
    expect(tag).toMatchObject({ size: 250, anchor: 'middle', label: 'tag' });
    expect(label).toMatchObject({ size: 250, anchor: 'middle' });
    expect([tag.at[0], label.at[0]]).toEqual([p.pos[0], p.pos[0]]);
    // Grundlinie des Kennzeichens über der Bohrung, Oberkante der Bezeichnung (Grundlinie minus Schrifthöhe) darunter.
    expect(tag.at[1]).toBeLessThan(p.pos[1] - 1125);
    expect(label.at[1] - 250).toBeGreaterThan(p.pos[1] + 1125);
  });

  it('Lage folgt den Grenzen des Symbols und dem Massstab', () => {
    const big: S.SymbolDef = { ...VIEW, geometry: [{ t: 'circle', c: [0, 0], r: 2000 }] };
    const out = S.frontLabelShapes(placement({ pos: [0, 0] }), device(), big, 5);
    const [tag, label] = [textOf(out, '-S1'), textOf(out, 'Start')];
    expect([tag.size, label.size]).toEqual([1250, 1250]);
    expect(tag.at[1]).toBeLessThan(-2000);
    expect(label.at[1] - 1250).toBeGreaterThan(2000);
  });

  it('ohne Bezeichnung nur das Kennzeichen; ohne oder mit gelöschtem Betriebsmittel nichts', () => {
    expect(texts(S.frontLabelShapes(placement(), device({ data: {} }), VIEW)).map((t) => t.text)).toEqual(['-S1']);
    expect(S.frontLabelShapes(placement(), undefined, VIEW)).toEqual([]);
    expect(S.frontLabelShapes(placement(), device({ deleted: true }), VIEW)).toEqual([]);
  });
});

describe('pageShapes einer Front', () => {
  const sheet = (scale: S.PageScale) => S.scaleShapes(S.sheetShapes('A3L', 0, TITLE), scale);

  it('leere Front mit Massstab 5: nur Rahmen und Schriftfeld, vergrössert', () => {
    const out = S.pageShapes(content(S.emptyPage(), 5));
    expect(out).toEqual(sheet(5));
    expect(out.length).toBeGreaterThan(0);
  });

  it('Gehäuse und Ausschnitt in echten Massen, Linienbreite für das Papier', () => {
    const model = S.emptyPage();
    model.panels.set('x', { id: 'x', kind: 'plate', pos: [0, 0], w: 60000, h: 80000 });
    model.cutouts.set('c', { id: 'c', shape: 'round', pos: [10000, 10000], w: 2250, h: 2250 });
    const out = S.pageShapes(content(model, 5)).slice(sheet(5).length);
    expect(out).toContainEqual({ t: 'line', closed: true, w: 250, pts: [[0, 0], [60000, 0], [60000, 80000], [0, 80000]] });
    expect(out).toContainEqual({ t: 'circle', c: [10000, 10000], r: 1125, w: 5 * S.LINE_WIDTH });
  });

  it('Frontgerät: Symbol in echten Massen mit Papier-Linienbreite, Beschriftung statt Kennzeichen, Kenndaten und Zweck', () => {
    const model = S.emptyPage();
    model.placements.set('p1', placement());
    const out = S.pageShapes(content(model, 5)).slice(sheet(5).length);
    expect(out).toContainEqual({ t: 'circle', c: [10000, 10000], r: 1125, w: 5 * S.LINE_WIDTH });
    expect(out).toContainEqual(expect.objectContaining({ t: 'line', closed: true, w: 5 * S.LINE_WIDTH, pts: [[9500, 9500], [10500, 9500], [10500, 10500], [9500, 10500]] }));
    // Text der Symbolzeichnung bleibt in echten Massen.
    expect(textOf(out, 'I')).toMatchObject({ size: 300, at: [10000, 10100] });
    expect(texts(out).map((t) => t.text).sort()).toEqual(['-S1', 'I', 'Start']);
    expect(textOf(out, '-S1').size).toBe(1250);
    expect(textOf(out, '-S1').at[1]).toBeLessThan(textOf(out, 'Start').at[1]);
  });

  it('gelöschtes Betriebsmittel: Symbol bleibt, keine Ausnahme', () => {
    const model = S.emptyPage();
    model.placements.set('p1', placement());
    expect(() => S.pageShapes(content(model, 5, new Map()))).not.toThrow();
    const out = S.pageShapes(content(model, 5, new Map([['d1', device({ deleted: true })]]))).slice(sheet(5).length);
    expect(out.some((s) => s.t === 'circle' && s.r === 1125)).toBe(true);
    expect(texts(out).map((t) => t.text)).toEqual(['I']);
  });

  it('freie Texte behalten ihre Grösse auf dem Papier', () => {
    const model = S.emptyPage();
    model.texts.set('t', { id: 't', pos: [500, 700], text: 'Hinweis', size: 350 });
    expect(textOf(S.pageShapes(content(model, 5)), 'Hinweis')).toEqual({ t: 'text', at: [500, 700], text: 'Hinweis', size: 1750, anchor: 'start' });
  });

  it('andere Symbole auf einer Seite mit Massstab 1 wie bisher, mit Kennzeichen und Kenndaten', () => {
    const model = S.emptyPage();
    model.placements.set('p1', placement({ symbol: 'test:taster@1' }));
    model.texts.set('t', { id: 't', pos: [500, 700], text: 'Hinweis', size: 350 });
    const plain = S.pageShapes(content(model));
    expect(S.pageShapes(content(model, 1))).toEqual(plain);
    expect(plain.slice(0, S.sheetShapes('A3L', 0, TITLE).length)).toEqual(S.sheetShapes('A3L', 0, TITLE));
    expect(texts(plain).map((t) => t.text)).toEqual(expect.arrayContaining(['-S1', '24 V', 'Pumpe', 'Hinweis']));
    expect(textOf(plain, 'Hinweis').size).toBe(350);
    expect(plain.every((s) => !('w' in s) || s.t === 'line')).toBe(true);
  });

  it('jede Ansicht auf einer Front (auch WAGO und eigene) trägt die Beschriftung in Papiergrösse', () => {
    const wago: S.SymbolDef = { ...VIEW, id: 'wago-view:probe', geometry: [{ t: 'line', closed: true, pts: [[-600, -4000], [600, -4000], [600, 4000], [-600, 4000]] }] };
    const model = S.emptyPage();
    model.placements.set('p1', placement({ symbol: 'wago-view:probe@1' }));
    const out = S.pageShapes({ ...content(model, 5), symbols: new Map([['wago-view:probe@1', wago]]), front: true }).slice(sheet(5).length);
    expect(texts(out).map((t) => t.text).sort()).toEqual(['-S1', 'Start']);
    expect(textOf(out, '-S1')).toMatchObject({ size: 1250, anchor: 'middle' });
    expect(textOf(out, '-S1').at[1]).toBeLessThan(-4000 + 10000);
    expect(textOf(out, 'Start').at[1] - 1250).toBeGreaterThan(4000 + 10000);
  });

  it('eine Ansicht auf einem Stromlaufplan bleibt wie bisher', () => {
    const wago: S.SymbolDef = { ...VIEW, id: 'wago-view:probe' };
    const model = S.emptyPage();
    model.placements.set('p1', placement({ symbol: 'wago-view:probe@1' }));
    const out = S.pageShapes({ ...content(model), symbols: new Map([['wago-view:probe@1', wago]]) });
    const tag = textOf(out, '-S1');
    expect(tag.anchor).toBe('start');
    expect(tag.size).toBe(textOf(S.placementShapes(placement({ symbol: 'wago-view:probe@1' }), wago, '-S1'), '-S1').size);
  });

  it('Zahl der Ausschnitte: Ansichten «Front 22 mm» und freie Ausschnitte, in Papiergrösse über dem Schriftfeld', () => {
    const model = S.emptyPage();
    model.placements.set('p1', placement());
    model.placements.set('p2', placement({ id: 'p2', deviceId: null, pos: [20000, 10000] }));
    model.placements.set('p3', placement({ id: 'p3', symbol: 'wago-view:probe@1', pos: [30000, 10000] }));
    model.cutouts.set('c', { id: 'c', shape: 'rect', pos: [40000, 10000], w: 5000, h: 2500 });
    expect(S.openingCount(model)).toBe(3);
    const out = S.pageShapes({ ...content(model, 5), front: true });
    const line = textOf(out, S.T.openingCount(3));
    expect(line).toBeDefined();
    expect(S.T.openingCount(3)).toBe('Ausschnitte: 3');
    expect(line.size).toBe(1250);
    const area = S.drawingArea('A3L');
    expect(line.at[1]).toBeLessThanOrEqual(area.bottom * 5);
    expect(line.at[1]).toBeGreaterThan(area.y * 5);
    expect(line.at[0]).toBeGreaterThanOrEqual(area.x * 5);
    // Ohne Ausschnitt keine Zeile; Stromlaufpläne zeigen sie nie.
    expect(texts(S.pageShapes({ ...content(S.emptyPage(), 5), front: true })).some((t) => t.text.startsWith('Ausschnitte'))).toBe(false);
    expect(texts(S.pageShapes(content(model, 5))).some((t) => t.text.startsWith('Ausschnitte'))).toBe(false);
  });

  it('sheetImages vergrössert das Logo mit dem Massstab', () => {
    const url = 'data:image/png;base64,iVBORw0KGgo=';
    const logo: S.Logo = { data: url, gray: url, width: 100, height: 50 };
    const plain = S.sheetImages('A3L', { ...TITLE, logo });
    const big = S.sheetImages('A3L', { ...TITLE, logo }, 5);
    expect(plain.length).toBe(1);
    expect(big.length).toBe(1);
    for (const [i, a] of plain.entries()) expect(big[i]).toEqual({ ...a, x: a.x * 5, y: a.y * 5, w: a.w * 5, h: a.h * 5 });
  });
});
