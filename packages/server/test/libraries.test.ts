import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { importElmt, LIBRARY, libraryFile, placementShapes, printScale } from '@voltaro/shared';
import { LibraryService } from '../src/libraries';
import { renderPdf } from '../src/pdf-render';
import { importQet } from '../src/qet';
import { newUser, project, start, type Ctx } from './helpers';

let ctx: Ctx;
beforeAll(async () => { ctx = await start(); });
afterAll(() => ctx.stop());

/** Kleines Tar-Archiv wie von GitHub, mit selbst geschriebenen Elementen. */
function tarball(files: [string, string][], long = false): Buffer {
  const blocks: Buffer[] = [];
  const entry = (name: string, data: Buffer, type: string) => {
    const h = Buffer.alloc(512);
    h.write(name.slice(0, 100), 0);
    h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
    h.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124); h.write('00000000000\0', 136);
    h.fill(' ', 148, 156); h.write(type, 156); h.write('ustar\0' + '00', 257);
    h.write(`${h.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0')}\0 `, 148);
    blocks.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  };
  for (const [name, content] of files) {
    const path = `repo-abc/${name}`;
    if (long || path.length > 100) {
      const record = ` path=${path}\n`;
      let length = record.length + 2;
      while (String(length).length + record.length !== length) length = String(length).length + record.length;
      entry('pax', Buffer.from(`${length}${record}`), 'x');
    }
    entry(path, Buffer.from(content), '0');
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}
const element = (name: string) => `<definition type="element" link_type="simple"><names><name lang="de">${name}</name></names><description>
<line x1="0" y1="-20" x2="0" y2="20"/><terminal x="0" y="-20" orientation="n"/></description></definition>`;
const directory = (name: string) => `<qet-directory><names><name lang="de">${name}</name></names></qet-directory>`;

async function serve(body: Buffer | null) {
  const server = createServer((_q, res) => { if (!body) { res.statusCode = 503; res.end(); return; } res.end(body); });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}/a.tar.gz`, close: () => new Promise((r) => server.close(r)) };
}

describe('QElectroTech-Import beim Setup', () => {
  const longName = `10_elektro/${'sehr_langer_ordner/'.repeat(6)}lang.elmt`;
  const archive = tarball([
    ['qet_directory', directory('Wurzel')], ['10_elektro/qet_directory', directory('Elektro')], ['10_elektro/sicherung.elmt', element('Sicherung A')],
    ['10_elektro/kaputt.elmt', '<definition'], [longName, element('Langer Pfad')], ['README.md', 'x'], ['10_elektro/riesig.elmt', 'x'.repeat(600_000)],
  ]);
  it('lädt das Archiv, ordnet nach Ordnernamen ein und listet Fehler im Bericht', async () => {
    const s = await serve(archive);
    const report = await importQet(new LibraryService(ctx.db), s.url);
    await s.close();
    expect([report.imported, report.failed]).toEqual([2, 2]);
    expect(report.failures.map((f) => f.path).sort()).toEqual(['10_elektro/kaputt.elmt', '10_elektro/riesig.elmt']);
    const user = await newUser(ctx, 'qet@t.ch');
    const [library] = (await user.req('GET', '/api/libraries')).json as { id: string; name: string; symbols: number }[];
    expect([library!.name, library!.symbols]).toEqual(['QElectroTech', 2]);
    const found = (await user.req('GET', `/api/libraries/${library!.id}/symbols?q=sicherung`)).json;
    expect(found.total).toBe(1);
    expect(found.symbols[0]).toMatchObject({ category: 'Elektro', license: 'CC-BY-3.0', source: 'QElectroTech: 10_elektro/sicherung.elmt' });
    expect((await user.req('GET', `/api/libraries/${library!.id}/report`)).json.report.failed).toBe(2);
    expect((await user.req('GET', `/api/libraries/${library!.id}/export`)).json.attributions).toEqual(['QElectroTech-Projekt (CC-BY-3.0)']);
  });
  it('ersetzt beim erneuten Import und behält bei Fehlern die vorhandene Bibliothek', async () => {
    const libraries = new LibraryService(ctx.db);
    for (const body of [null, Buffer.from('kein archiv'), archive.subarray(0, archive.length / 2), tarball([['x.elmt', 'kaputt']])]) {
      const s = await serve(body);
      await expect(importQet(libraries, s.url)).rejects.toThrow();
      await s.close();
    }
    expect((await libraries.list(null)).map((l) => l.symbols)).toEqual([2]);
    const s = await serve(tarball([['a/neu.elmt', element('Neu')]]));
    await importQet(libraries, s.url);
    await s.close();
    expect((await libraries.list(null)).map((l) => l.symbols)).toEqual([1]);
  });
});

describe('Gedrehte QElectroTech-Texte im PDF', () => {
  it('stehen senkrecht an derselben Stelle wie in der Vorlage', async () => {
    const text = (x: number, content: string, rotation: number) => `<text x="${x}" y="0" text="${content}" font="Sans,10" rotation="${rotation}"/>`;
    const { symbol } = importElmt(`<definition type="element"><description><line x1="0" y1="0" x2="1" y2="1"/>${text(-40, 'Aufwaerts', 270)}${text(40, 'Abwaerts', 90)}</description></definition>`, 'a.elmt', '');
    const shapes = placementShapes({ id: 'p', pos: [10_000, 10_000], rot: 0, mirror: false, symbol: 'x', deviceId: null, locationId: null }, symbol, '');
    const fontPath = fileURLToPath(new URL('../../shared/fonts/LiberationSans-Regular.ttf', import.meta.url));
    const buffer = await renderPdf({ title: 'T', fontPath, pages: [{ format: 'A4P', bookmark: '1', section: 'S', shapes, images: [] }], destinations: new Set() });
    const page = await (await getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise).getPage(1);
    const items = (await page.getTextContent()).items as { str: string; transform: number[]; width: number }[];
    const mm = (pt: number) => (pt / 72) * 25.4;
    // A4 wird auf A3-grosser Fläche gezeichnet und im PDF verkleinert: Zeichenmasse mal Druckmassstab.
    const k = printScale('A4P');
    /** Leserichtung, Grundlinie (x) und senkrechte Ausdehnung in mm ab der linken oberen Blattecke. */
    const placed = (str: string) => {
      const { transform: [a, b, , , e, f], width } = items.find((i) => i.str === str)!;
      return { upwards: Math.abs(a!) < 1e-6 && b! > 0, x: mm(e!), top: 297 - mm(f! + width), bottom: 297 - mm(f!) };
    };
    const up = placed('Aufwaerts'), down = placed('Abwaerts');
    expect([up.upwards, down.upwards]).toEqual([true, true]);
    // 270 Grad: Grundlinie durch den Punkt (90 mm / 100 mm), der Text beginnt dort und läuft nach oben.
    expect(up.x).toBeCloseTo(90 * k, 1);
    expect(up.bottom).toBeCloseTo(100 * k, 1);
    expect(up.top).toBeLessThan(90 * k);
    // 90 Grad: der Text läuft vom Punkt nach unten; die Grundlinie liegt um die Versalhöhe (2,31 mm) rechts davon.
    expect(down.x).toBeCloseTo(112.31 * k, 1);
    expect(down.top).toBeCloseTo(100 * k, 1);
    expect(down.bottom).toBeGreaterThan(110 * k);
  });
});

describe('Bibliotheken: Rechte und Versionen', () => {
  const symbol = { ...LIBRARY[0]!, id: 'eigen:test', version: 1 };
  it('trennt globale und Projektbibliotheken nach Rechten', async () => {
    const p = await project(ctx);
    const editor = await p.member('editor'), reader = await p.member('reader'), reviewer = await p.member('reviewer');
    const outsider = await newUser(ctx, 'aussen-lib@t.ch'), system = await newUser(ctx, 'sys-lib@t.ch', true);
    expect((await editor.req('POST', '/api/libraries', { name: 'G' })).status).toBe(403);
    const global = (await system.req('POST', '/api/libraries', { name: 'Global' })).json.id as string;
    const created = await editor.req('POST', '/api/libraries', { name: 'Projekt', project: p.id });
    expect(created.status).toBe(201);
    const own = created.json.id as string;
    const expectations: [typeof outsider, number, number, number][] = [[editor, 200, 200, 403], [reader, 200, 403, 403], [reviewer, 200, 403, 403], [outsider, 404, 404, 403], [system, 404, 404, 200]];
    for (const [who, read, write, writeGlobal] of expectations) {
      for (const path of ['symbols', 'categories', 'export', 'report']) expect((await who.req('GET', `/api/libraries/${own}/${path}`)).status, path).toBe(read);
      expect((await who.req('PUT', `/api/libraries/${own}/symbols`, symbol)).status).toBe(write);
      expect((await who.req('DELETE', `/api/libraries/${own}/symbols?symbol=eigen:x`)).status).toBe(write);
      expect((await who.req('PUT', `/api/libraries/${global}/symbols`, symbol)).status).toBe(writeGlobal);
      expect((await who.req('GET', `/api/libraries/${global}/symbols`)).status).toBe(200);
      expect((await who.req('POST', '/api/libraries/import', libraryFile('x', []))).status).toBe(who === system ? 201 : 403);
    }
    expect((await outsider.req('GET', `/api/libraries?project=${p.id}`)).status).toBe(404);
    expect(((await outsider.req('GET', '/api/libraries')).json as { projectId: unknown }[]).every((l) => l.projectId === null)).toBe(true);
    expect((await reader.req('DELETE', `/api/libraries/${own}`)).status).toBe(403);
    expect((await editor.req('DELETE', `/api/libraries/${own}`)).status).toBe(200);
  });
  it('vergibt bei Änderungen neue Versionen, auch bei gleichzeitigem Speichern, und prüft die Eingaben', async () => {
    const p = await project(ctx);
    const id = (await p.admin.req('POST', '/api/libraries', { name: 'V', project: p.id })).json.id as string;
    const save = async (name: string) => (await p.admin.req('PUT', `/api/libraries/${id}/symbols`, { ...symbol, name })).json.version as number;
    expect([await save('a'), await save('a'), await save('b')]).toEqual([1, 1, 2]);
    expect((await Promise.all([save('c'), save('d'), save('e')])).sort()).toEqual([3, 4, 5]);
    expect((await p.admin.req('PUT', `/api/libraries/${id}/symbols`, { ...symbol, geometry: [{ t: 'script' }] })).status).toBe(422);
    expect((await p.admin.req('POST', `/api/libraries/import?project=${p.id}`, { format: 'x' })).status).toBe(422);
    const file = (await p.admin.req('GET', `/api/libraries/${id}/export`)).json;
    const again = await p.admin.req('POST', `/api/libraries/import?project=${p.id}`, file);
    expect(again.status).toBe(201);
    expect((await p.admin.req('GET', `/api/libraries/${again.json.id as string}/symbols?q=%25`)).json.total).toBe(0);
  });
});
