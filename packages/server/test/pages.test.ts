import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '@voltaro/shared';
import { pause, project, start, until, type Ctx } from './helpers';

let ctx: Ctx;
beforeAll(async () => { ctx = await start(); });
afterAll(() => ctx.stop());
const cmd: S.CommandContext = { userId: 'x', now: Date.now };

/** Ein Projekt mit einer Seite, gezeichnet über den WebSocket. */
async function drawn() {
  const p = await project(ctx);
  const index = p.admin.open(p.id);
  await until(() => index.state.synced);
  const plant = S.createPlant(index.doc, cmd, { tag: '=A1', name: 'Halle' }).id;
  const location = S.createLocation(index.doc, cmd, { plantId: plant, tag: '+S1', name: 'Hauptschrank' }).id;
  const page = S.createPage(index.doc, cmd, { locationId: location, name: 'Einspeisung' }).id;
  const second = S.createPage(index.doc, cmd, { locationId: location, name: 'Steuerung', format: 'A4P' }).id;
  const loc = p.admin.open(p.id, new Y.Doc(), `p/${p.id}/loc/${location}`);
  const sheet = p.admin.open(p.id, new Y.Doc(), `p/${p.id}/page/${page}`);
  await until(() => loc.state.synced && sheet.state.synced);
  const target = { indexDoc: index.doc, locationDoc: loc.doc, pageDoc: sheet.doc, locationId: location };
  const f = S.insertFragment(target, cmd, S.symbolFragment(S.LIBRARY[0]!), [5000, 5000]).ids[0]!;
  S.connect(sheet.doc, cmd, S.readSymbols(index.doc), { type: 'pin', placement: f, pin: '2' }, { type: 'free', point: [5000, 10000] });
  await until(async () => S.readPage(await ctx.app.collab.snapshot(`p/${p.id}/page/${page}`)).connections.size === 1);
  await until(async () => S.readDevices(await ctx.app.collab.snapshot(`p/${p.id}/loc/${location}`)).size === 1);
  return { p, location, page, second, close: () => { index.close(); loc.close(); sheet.close(); } };
}

describe('Schrank- und Seitendokumente', () => {
  for (const type of ['loc', 'page'] as const)
    it(`Leser können ${type}-Dokumente lesen, aber nicht ändern; Fremde erhalten nichts`, async () => {
      const d = await drawn();
      const name = `p/${d.p.id}/${type}/${type === 'loc' ? d.location : d.page}`;
      const map = type === 'loc' ? 'devices' : 'placements';
      const reader = (await d.p.member('reader')).open(d.p.id, new Y.Doc(), name);
      await until(() => reader.doc.getMap(map).size === 1);
      reader.doc.getMap(map).clear();
      await pause(500);
      expect((await ctx.app.collab.snapshot(name)).getMap(map).size).toBe(1);
      const other = await project(ctx);
      const outsider = other.admin.open(d.p.id, new Y.Doc(), name);
      await until(() => outsider.state.denied);
      reader.close(); outsider.close(); d.close();
    });
  it('exportiert und importiert alle Dokumente, auch nicht geöffnete', async () => {
    const d = await drawn();
    d.close();
    await until(() => ctx.app.collab.hocuspocus.documents.size === 0);
    const file = await d.p.admin.req('GET', `/api/projects/${d.p.id}/export`);
    const content = S.readProjectFile(new Uint8Array(file.buffer)).docs;
    expect([content.locations.size, content.pages.size]).toEqual([1, 1]);
    const imported = await d.p.admin.req('POST', '/api/projects/import', new Uint8Array(file.buffer), { 'content-type': 'application/zip' });
    const copy = await ctx.app.collab.snapshot(`p/${imported.json.id as string}/page/${d.page}`);
    expect(S.readPage(copy).connections.size).toBe(1);
  });
  it('Leser legen auf einer Front-Seite auch mit manipuliertem Client kein Gehäuse und keinen Ausschnitt an; Bearbeiter schon', async () => {
    const p = await project(ctx);
    const index = p.admin.open(p.id);
    await until(() => index.state.synced);
    const plant = S.createPlant(index.doc, cmd, { tag: '=A1', name: '' }).id;
    const location = S.createLocation(index.doc, cmd, { plantId: plant, tag: '+S1', name: '' }).id;
    const page = S.createPage(index.doc, cmd, { locationId: location, name: 'Front', type: 'front' }).id;
    const name = `p/${p.id}/page/${page}`;
    const owner = p.admin.open(p.id, new Y.Doc(), name);
    await until(() => owner.state.synced);
    S.createPanel(owner.doc, cmd, { pos: [0, 0], w: 60000, h: 90000, kind: 'door' });
    const stored = async () => S.readPage(await ctx.app.collab.snapshot(name));
    await until(async () => (await stored()).panels.size === 1);
    expect(S.readIndex(await ctx.app.collab.snapshot(S.indexDocName(p.id))).pages.get(page)?.type).toBe('front');

    // Der Provider prüft keine Rechte: Er sendet wie ein manipulierter Client, vor und nach dem Sync.
    const prepared = new Y.Doc();
    S.createCutout(prepared, cmd, { pos: [5000, 5000], w: 2250, h: 2250, shape: 'round' });
    const reader = (await p.member('reader')).open(p.id, prepared, name);
    await until(() => S.readPage(reader.doc).panels.size === 1);
    S.createPanel(reader.doc, cmd, { pos: [70000, 0], w: 10000, h: 10000, kind: 'plate' });
    S.createCutout(reader.doc, cmd, { pos: [10000, 10000], w: 2250, h: 2250, shape: 'round' });
    reader.doc.getMap('panels').clear();
    await pause(500);
    const afterReader = await stored();
    expect([afterReader.panels.size, afterReader.cutouts.size]).toEqual([1, 0]);
    expect(S.readPage(owner.doc).cutouts.size).toBe(0);

    const editor = (await p.member('editor')).open(p.id, new Y.Doc(), name);
    await until(() => editor.state.synced && S.readPage(editor.doc).panels.size === 1);
    S.createPanel(editor.doc, cmd, { pos: [70000, 0], w: 10000, h: 10000, kind: 'plate' });
    S.createCutout(editor.doc, cmd, { pos: [10000, 10000], w: 2250, h: 2250, shape: 'round' });
    await until(async () => { const s = await stored(); return s.panels.size === 2 && s.cutouts.size === 1; });
    reader.close(); editor.close(); owner.close(); index.close();
  });
  it('protokolliert Änderungen auf Seiten', async () => {
    const d = await drawn();
    await until(async () => (await ctx.db.selectFrom('change_log').select('doc_name').where('project_id', '=', d.p.id).execute()).some((r) => r.doc_name.includes('/page/')));
    d.close();
  });
});

describe('PDF', () => {
  it('ist massgenau, durchsuchbar, mit eingebetteter Schrift und Lesezeichen', async () => {
    const d = await drawn();
    const res = await d.p.admin.req('GET', `/api/projects/${d.p.id}/pdf?location=${d.location}&parts=schematics`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    const pdf = await getDocument({ data: new Uint8Array(res.buffer), verbosity: 0 }).promise;
    expect(pdf.numPages).toBe(2);
    const mm = async (n: number) => (await pdf.getPage(n)).view.slice(2).map((v) => Math.round((v / 72) * 25.4 * 100) / 100);
    // A4 hat die Papiergrösse 210 × 297 mm (die Zeichnung ist A3-gross und wird verkleinert).
    expect([await mm(1), await mm(2)]).toEqual([[420, 297], [210, 297]]);
    const page = await pdf.getPage(1);
    const items = (await page.getTextContent()).items as { str: string; transform: number[] }[];
    const text = items.map((i) => i.str).join('|');
    for (const part of ['-F1', 'Einspeisung', '=A1+S1', 'Blatt 1']) expect(text).toContain(part);
    // Das Kennzeichen steht links vom Symbol bei x = 50 mm - 3.5 mm, Grundlinie 49 mm von oben.
    const tag = items.find((i) => i.str === '-F1')!;
    expect((tag.transform[5]! / 72) * 25.4).toBeCloseTo(297 - 49, 0);
    expect((tag.transform[4]! / 72) * 25.4).toBeLessThan(46.5);
    expect((tag.transform[4]! / 72) * 25.4).toBeGreaterThan(40);
    expect(res.buffer.toString('latin1')).toContain('LiberationSans');
    expect(res.buffer.toString('latin1')).not.toContain('/Helvetica');
    expect((await pdf.getOutline())[0]!.items).toHaveLength(2);
    d.close();
  });
  it('exportiert einzelne Seiten und Schränke und meldet leere Auswahl', async () => {
    const d = await drawn();
    const pages = async (query: string) => (await getDocument({ data: new Uint8Array((await d.p.admin.req('GET', `/api/projects/${d.p.id}/pdf?${query}`)).buffer), verbosity: 0 }).promise).numPages;
    expect(await pages(`page=${d.second}`)).toBe(1);
    expect(await pages(`location=${d.location}&parts=schematics`)).toBe(2);
    expect(await pages(`pages=${d.page},${d.second}`)).toBe(2);
    expect((await d.p.admin.req('GET', `/api/projects/${d.p.id}/pdf?page=${S.newId()}`)).status).toBe(404);
    expect((await d.p.admin.req('GET', `/api/projects/${d.p.id}/pdf?page=../x`)).status).toBe(400);
    d.close();
  });
});

describe('Abgeleitete Seitenauszüge', () => {
  const derivedName = (id: string) => S.derivedDocName(id);
  const extracts = async (id: string) => S.readExtracts(await ctx.app.collab.snapshot(derivedName(id)));
  it('werden nachgeführt und sind für alle nur lesbar', async () => {
    const d = await drawn();
    const admin = d.p.admin.open(d.p.id, new Y.Doc(), derivedName(d.p.id));
    await until(() => S.readExtracts(admin.doc).get(d.page)?.p.length === 1);
    // Ausstehende Auswertungen dürfen eine fremde Löschung nicht zufällig wieder überschreiben.
    await ctx.app.collab.settle();
    admin.doc.getMap('pages').clear();
    await pause(500);
    expect((await extracts(d.p.id)).get(d.page)!.w).toHaveLength(1);
    const sheet = d.p.admin.open(d.p.id, new Y.Doc(), `p/${d.p.id}/page/${d.page}`);
    await until(() => sheet.state.synced);
    const id = [...S.readPage(sheet.doc).placements.keys()][0]!;
    S.setValue(sheet.doc, cmd, { kind: 'placements', id, field: 'ref' }, 'extern');
    await until(async () => (await extracts(d.p.id)).get(d.page)!.p[0]![7]?.r === 'extern');
    admin.close(); sheet.close(); d.close();
  });
  it('entstehen für vorhandene und importierte Seiten beim ersten Öffnen', async () => {
    const d = await drawn();
    d.close();
    await ctx.app.collab.settle();
    const file = await d.p.admin.req('GET', `/api/projects/${d.p.id}/export`);
    const copy = (await d.p.admin.req('POST', '/api/projects/import', new Uint8Array(file.buffer), { 'content-type': 'application/zip' })).json.id as string;
    const reader = d.p.admin.open(copy, new Y.Doc(), derivedName(copy));
    await until(() => S.readExtracts(reader.doc).get(d.page)?.p.length === 1);
    reader.close();
  });
  it('werden aus einem älteren Aufbau beim Laden neu erzeugt', async () => {
    const d = await drawn();
    d.close();
    await ctx.app.collab.settle();
    // Stand vor Aufbau 4: ohne Schienen.
    await ctx.app.collab.transact(derivedName(d.p.id), null, (derived) => {
      const pages = derived.getMap('pages');
      for (const [id, value] of [...pages]) pages.set(id, { ...(value as S.PageExtract), r: undefined, a: undefined, mc: undefined });
      derived.getMap('meta').set('extract', S.EXTRACT_VERSION - 1);
    });
    // Der alte Aufbau bleibt lesbar; neu erzeugt ist er erst, wenn die Felder wieder gespeichert sind.
    const stored = (doc: Y.Doc) => doc.getMap('pages').get(d.page) as Partial<S.PageExtract> | undefined;
    expect((await extracts(d.p.id)).get(d.page)!.r).toEqual([]);
    expect(stored(await ctx.app.collab.snapshot(derivedName(d.p.id)))!.r).toBeUndefined();
    await until(() => ctx.app.collab.hocuspocus.documents.size === 0);
    const reader = d.p.admin.open(d.p.id, new Y.Doc(), derivedName(d.p.id));
    await until(() => stored(reader.doc)?.r !== undefined);
    expect(stored(reader.doc)).toMatchObject({ r: [], a: [], mc: [] });
    reader.close();
  });
  it('gehen bei einem Neustart direkt nach der Änderung nicht verloren', async () => {
    const d = await drawn();
    d.close();
    await ctx.restart();
    expect((await extracts(d.p.id)).get(d.page)!.p).toHaveLength(1);
  });
  it('schreiben Verweise ins PDF, auch auf nicht exportierte Seiten', async () => {
    const d = await drawn();
    const index = d.p.admin.open(d.p.id);
    const first = d.p.admin.open(d.p.id, new Y.Doc(), `p/${d.p.id}/page/${d.page}`);
    const second = d.p.admin.open(d.p.id, new Y.Doc(), `p/${d.p.id}/page/${d.second}`);
    const loc = d.p.admin.open(d.p.id, new Y.Doc(), `p/${d.p.id}/loc/${d.location}`);
    await until(() => [index, first, second, loc].every((s) => s.state.synced));
    const symbol = S.LIBRARY.find((s) => s.id === 'basis:abbruch')!;
    const place = (doc: Y.Doc, pageId: string) => S.insertFragment({ indexDoc: index.doc, locationDoc: loc.doc, pageDoc: doc, locationId: d.location, pageId }, cmd, S.symbolFragment(symbol), [9000, 9000]).ids[0]!;
    const a = place(first.doc, d.page), b = place(second.doc, d.second);
    S.setValue(first.doc, cmd, { kind: 'placements', id: a, field: 'ref' }, S.linkValue(d.second, b));
    await until(async () => S.readPage(await ctx.app.collab.snapshot(`p/${d.p.id}/page/${d.page}`)).placements.get(a)?.ref?.value !== '');
    await until(async () => S.readPage(await ctx.app.collab.snapshot(`p/${d.p.id}/page/${d.second}`)).placements.size === 1);
    const res = await d.p.admin.req('GET', `/api/projects/${d.p.id}/pdf?page=${d.page}`);
    const pdf = await getDocument({ data: new Uint8Array(res.buffer), verbosity: 0 }).promise;
    const text = (await (await pdf.getPage(1)).getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join('|');
    expect(text).toMatch(/→ 2\.\d/);
    [index, first, second, loc].forEach((s) => s.close()); d.close();
  });
});

describe('Klemmenplan im PDF', () => {
  it('folgt im Schrankexport den Stromlaufplänen und lässt sich je Leiste exportieren', async () => {
    const d = await drawn();
    const index = d.p.admin.open(d.p.id);
    const loc = d.p.admin.open(d.p.id, new Y.Doc(), `p/${d.p.id}/loc/${d.location}`);
    const sheet = d.p.admin.open(d.p.id, new Y.Doc(), `p/${d.p.id}/page/${d.page}`);
    await until(() => [index, loc, sheet].every((s) => s.state.synced));
    const symbol = S.LIBRARY.find((s) => s.id === 'basis:klemme')!;
    const placed = S.insertFragment({ indexDoc: index.doc, locationDoc: loc.doc, pageDoc: sheet.doc, locationId: d.location, pageId: d.page }, cmd, S.symbolFragment(symbol), [9000, 9000]).ids[0]!;
    const strip = S.readPage(sheet.doc).placements.get(placed)!.deviceId!;
    await until(async () => S.readTerminals(await ctx.app.collab.snapshot(`p/${d.p.id}/loc/${d.location}`)).size === 1);
    await until(async () => S.readPage(await ctx.app.collab.snapshot(`p/${d.p.id}/page/${d.page}`)).placements.size === 2);
    const texts = async (query: string) => {
      const res = await d.p.admin.req('GET', `/api/projects/${d.p.id}/pdf?${query}`);
      const pdf = await getDocument({ data: new Uint8Array(res.buffer), verbosity: 0 }).promise;
      return Promise.all(Array.from({ length: pdf.numPages }, async (_, i) => (await (await pdf.getPage(i + 1)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join('|')));
    };
    const all = await texts(`location=${d.location}&parts=schematics,terminals`);
    expect(all).toHaveLength(3);
    expect(all[2]).toContain('Externes Ziel');
    const one = await texts(`strip=${strip}`);
    expect(one).toHaveLength(1);
    expect(one[0]).toContain('Klemmenplan');
    expect(await texts(`page=${d.page}`)).toHaveLength(1);
    expect((await d.p.admin.req('GET', `/api/projects/${d.p.id}/pdf?strip=${S.newId()}`)).status).toBe(404);
    [index, loc, sheet].forEach((s) => s.close()); d.close();
  });
});

describe('Vollständige Dokumentation', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  async function documented() {
    const d = await drawn();
    const index = d.p.admin.open(d.p.id);
    const first = d.p.admin.open(d.p.id, new Y.Doc(), `p/${d.p.id}/page/${d.page}`);
    const second = d.p.admin.open(d.p.id, new Y.Doc(), `p/${d.p.id}/page/${d.second}`);
    const loc = d.p.admin.open(d.p.id, new Y.Doc(), `p/${d.p.id}/loc/${d.location}`);
    await until(() => [index, first, second, loc].every((s) => s.state.synced) && S.readPage(first.doc).placements.size === 1);
    const symbol = S.LIBRARY.find((s) => s.id === 'basis:abbruch')!;
    const place = (doc: Y.Doc, pageId: string) => S.insertFragment({ indexDoc: index.doc, locationDoc: loc.doc, pageDoc: doc, locationId: d.location, pageId }, cmd, S.symbolFragment(symbol), [9000, 9000]).ids[0]!;
    const a = place(first.doc, d.page), b = place(second.doc, d.second);
    S.setValue(first.doc, cmd, { kind: 'placements', id: a, field: 'ref' }, S.linkValue(d.second, b));
    S.setSetting(index.doc, cmd, 'logo', { data: PNG, gray: PNG, width: 1, height: 1 });
    S.setSetting(index.doc, cmd, 'field:customer', 'Muster AG');
    const device = [...S.readDevices(loc.doc).keys()][0]!;
    S.setValue(loc.doc, cmd, { kind: 'devices', id: device, field: 'purpose' }, 'Steckdosen Werkstatt');
    await until(async () => S.readDevices(await ctx.app.collab.snapshot(`p/${d.p.id}/loc/${d.location}`)).get(device)?.data?.purpose !== undefined);
    await until(async () => S.readPage(await ctx.app.collab.snapshot(`p/${d.p.id}/page/${d.second}`)).placements.size === 1);
    await until(async () => S.readPage(await ctx.app.collab.snapshot(`p/${d.p.id}/page/${d.page}`)).placements.get(a)?.ref?.value !== '');
    await until(async () => (await ctx.app.collab.snapshot(S.indexDocName(d.p.id))).getMap('settings').has('field:customer'));
    const get = async (query: string) => {
      const res = await d.p.admin.req('GET', `/api/projects/${d.p.id}/pdf?${query}`);
      expect(res.status, res.buffer.toString().slice(0, 200)).toBe(200);
      const pdf = await getDocument({ data: new Uint8Array(res.buffer), verbosity: 0 }).promise;
      const pages = await Promise.all(Array.from({ length: pdf.numPages }, async (_, i) => {
        const page = await pdf.getPage(i + 1);
        return { text: (await page.getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join('|'), links: await page.getAnnotations() };
      }));
      return { pdf, pages, raw: res.buffer.toString('latin1') };
    };
    return { d, get, close: () => { [index, first, second, loc].forEach((s) => s.close()); d.close(); } };
  }
  it('enthält Deckblatt, Verzeichnis, Pläne, Legende und Stückliste mit Logo und anklickbaren Verweisen', async () => {
    const x = await documented();
    const { pdf, pages, raw } = await x.get(`location=${x.d.location}`);
    const joined = pages.map((p) => p.text);
    expect(joined[0]).toContain('Muster AG');
    expect(joined[1]).toContain('Inhaltsverzeichnis');
    expect(joined.some((t) => t.includes('Sicherungslegende') && t.includes('Steckdosen Werkstatt'))).toBe(true);
    expect(joined.at(-2)).toContain('Stückliste');
    // Ein neues Projekt bringt die Farbtabelle mit; ihr Blatt folgt der Stückliste.
    expect(joined.at(-1)).toContain('WS-DBL');
    expect(raw).toContain('/Subtype /Image');
    // Verzeichnis und Querverweis führen zur richtigen Seite.
    const target = async (dest: unknown) => pdf.getPageIndex((await pdf.getDestination(dest as string))![0] as never);
    const plan = joined.findIndex((t) => t.includes('Einspeisung') && t.includes('→ 2.'));
    expect(pages[1]!.links.length).toBeGreaterThan(0);
    const targets = await Promise.all(pages[plan]!.links.map((l) => target(l.dest)));
    expect(targets).toContain(plan + 1);
    expect(await Promise.all(pages[1]!.links.map((l) => target(l.dest)))).toEqual(expect.arrayContaining([plan, plan + 1]));
    x.close();
  });
  it('lässt Verweise auf nicht exportierte Seiten Text bleiben', async () => {
    const x = await documented();
    const { pages } = await x.get(`page=${x.d.page}`);
    expect(pages[0]!.text).toMatch(/→ 2\.\d/);
    expect(pages[0]!.links).toEqual([]);
    x.close();
  });
  it('exportiert Legende allein, druckt ein Kontrollmass und weist unbekannte Angaben ab', async () => {
    const x = await documented();
    const legend = await x.get(`location=${x.d.location}&legend=sicherungen&controlMark=1&blackWhite=1`);
    expect(legend.pages).toHaveLength(1);
    expect(legend.pages[0]!.text).toContain('Kontrollmass 100 mm');
    expect(legend.pdf.numPages).toBe(1);
    // Das Kontrollmass misst auch auf A4 (71 %) auf dem Papier 100 mm: der Text steht 3 mm hinter der Marke (20 mm + 100 mm).
    const mark = ((await (await legend.pdf.getPage(1)).getTextContent()).items as { str: string; transform: number[] }[]).find((i) => i.str.startsWith('Kontrollmass'))!;
    expect((mark.transform[4]! / 72) * 25.4).toBeCloseTo(123, 0);
    expect((await legend.pdf.getPage(1)).view.slice(2).map((v) => Math.round((v / 72) * 25.4))).toEqual([210, 297]);
    for (const bad of ['parts=alles', 'unbekannt=1', 'legend=../x', 'locations=', 'blackWhite=ja'])
      expect((await x.d.p.admin.req('GET', `/api/projects/${x.d.p.id}/pdf?${bad}`)).status, bad).toBe(400);
    x.close();
  });
  it('gibt das Blatt «Farben» aus, schwarzweiss mit dem Kürzel statt des Musters', async () => {
    const x = await documented();
    /** Wie oft das Kürzel auf dem Blatt steht. */
    const shown = async (query: string) => {
      const { pages } = await x.get(`location=${x.d.location}&parts=colors${query}`);
      expect(pages).toHaveLength(1);
      return pages[0]!.text.split('GNGE').length - 1;
    };
    expect(await shown('')).toBe(1);
    expect(await shown('&blackWhite=1')).toBe(2);
    x.close();
  });
  it('erzeugt auch mit beschädigtem Logo ein PDF', async () => {
    const x = await documented();
    const index = x.d.p.admin.open(x.d.p.id);
    await until(() => index.state.synced);
    const broken = 'data:image/png;base64,iVBORw0KGgoAAAA=';
    S.setSetting(index.doc, cmd, 'logo', { data: broken, gray: broken, width: 10, height: 10 });
    await until(async () => (S.readLogo(await ctx.app.collab.snapshot(S.indexDocName(x.d.p.id)))?.width) === 10);
    expect((await x.get(`location=${x.d.location}`)).pages.length).toBeGreaterThan(3);
    index.close(); x.close();
  });
});

describe('Schienen im PDF', () => {
  it('zeichnen Zeilen und die Fortsetzung mit Verweistext und internem Link auf die Nachbarseite', async () => {
    const d = await drawn();
    const index = d.p.admin.open(d.p.id);
    const first = d.p.admin.open(d.p.id, new Y.Doc(), `p/${d.p.id}/page/${d.page}`);
    const second = d.p.admin.open(d.p.id, new Y.Doc(), `p/${d.p.id}/page/${d.second}`);
    await until(() => [index, first, second].every((s) => s.state.synced));
    const potentialId = S.createPotential(index.doc, cmd, 'L1').id;
    S.createRail(first.doc, cmd, { potentialId, y: 3000, x1: 3500, x2: 40000 });
    S.createRail(second.doc, cmd, { potentialId, y: 3000, x1: 3500, x2: 19000 });
    for (const id of [d.page, d.second]) await until(async () => S.readPage(await ctx.app.collab.snapshot(`p/${d.p.id}/page/${id}`)).rails.size === 1);
    await until(async () => S.readIndex(await ctx.app.collab.snapshot(S.indexDocName(d.p.id))).potentials.has(potentialId));
    const res = await d.p.admin.req('GET', `/api/projects/${d.p.id}/pdf?location=${d.location}&parts=schematics`);
    expect(res.status).toBe(200);
    const pdf = await getDocument({ data: new Uint8Array(res.buffer), verbosity: 0 }).promise;
    expect(pdf.numPages).toBe(2);
    const pages = await Promise.all([1, 2].map(async (n) => {
      const page = await pdf.getPage(n);
      return { text: (await page.getTextContent()).items.map((x) => ('str' in x ? x.str : '')), links: await page.getAnnotations() };
    }));
    expect(pages[0]!.text).toEqual(expect.arrayContaining(['2.1', 'L1', 'A', 'F']));
    expect(pages[1]!.text).toEqual(expect.arrayContaining(['1.10', 'L1']));
    const target = async (dest: unknown) => pdf.getPageIndex((await pdf.getDestination(dest as string))![0] as never);
    expect(await Promise.all(pages[0]!.links.map((l) => target(l.dest)))).toEqual([1]);
    expect(await Promise.all(pages[1]!.links.map((l) => target(l.dest)))).toEqual([0]);
    [index, first, second].forEach((s) => s.close()); d.close();
  });
  it('zeichnen Potenzialfarben, mit blackWhite=1 alles schwarz', async () => {
    const d = await drawn();
    const index = d.p.admin.open(d.p.id);
    const first = d.p.admin.open(d.p.id, new Y.Doc(), `p/${d.p.id}/page/${d.page}`);
    await until(() => [index, first].every((s) => s.state.synced));
    const potentialId = S.createPotential(index.doc, cmd, 'L1').id;
    S.setPlain(index.doc, cmd, { kind: 'potentials', id: potentialId, field: 'color' }, '#a05a2c');
    S.createRail(first.doc, cmd, { potentialId, y: 3000, x1: 3500, x2: 40000 });
    await until(async () => S.readPage(await ctx.app.collab.snapshot(`p/${d.p.id}/page/${d.page}`)).rails.size === 1);
    await until(async () => S.readIndex(await ctx.app.collab.snapshot(S.indexDocName(d.p.id))).potentials.get(potentialId)?.color === '#a05a2c');
    /** Alle gesetzten Farben der ersten Seite als `#rrggbb`. */
    const colors = async (query: string) => {
      const res = await d.p.admin.req('GET', `/api/projects/${d.p.id}/pdf?page=${d.page}${query}`);
      expect(res.status).toBe(200);
      const pdf = await getDocument({ data: new Uint8Array(res.buffer), verbosity: 0 }).promise;
      const ops = await (await pdf.getPage(1)).getOperatorList();
      const hex = (args: unknown): string => {
        const list = args as (string | number)[];
        if (typeof list[0] === 'string') return list[0].toLowerCase();
        return `#${list.slice(0, 3).map((v) => Math.round(Number(v)).toString(16).padStart(2, '0')).join('')}`;
      };
      return new Set(ops.fnArray.flatMap((fn, i) => (fn === OPS.setStrokeRGBColor || fn === OPS.setFillRGBColor ? [hex(ops.argsArray[i])] : [])));
    };
    expect(await colors('')).toContain('#a05a2c');
    expect(await colors('&blackWhite=1')).not.toContain('#a05a2c');
    [index, first].forEach((s) => s.close()); d.close();
  });
});
