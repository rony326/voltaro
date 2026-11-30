import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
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
  it('protokolliert Änderungen auf Seiten', async () => {
    const d = await drawn();
    await until(async () => (await ctx.db.selectFrom('change_log').select('doc_name').where('project_id', '=', d.p.id).execute()).some((r) => r.doc_name.includes('/page/')));
    d.close();
  });
});

describe('PDF', () => {
  it('ist massgenau, durchsuchbar, mit eingebetteter Schrift und Lesezeichen', async () => {
    const d = await drawn();
    const res = await d.p.admin.req('GET', `/api/projects/${d.p.id}/pdf`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    const pdf = await getDocument({ data: new Uint8Array(res.buffer), verbosity: 0 }).promise;
    expect(pdf.numPages).toBe(2);
    const mm = async (n: number) => (await pdf.getPage(n)).view.slice(2).map((v) => Math.round((v / 72) * 25.4 * 100) / 100);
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
    expect(await pages(`location=${d.location}`)).toBe(2);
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
    const all = await texts(`location=${d.location}`);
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
