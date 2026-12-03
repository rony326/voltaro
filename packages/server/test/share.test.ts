import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import * as S from '@voltaro/shared';
import { createHash } from 'node:crypto';
import { Writable } from 'node:stream';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PdfService } from '../src/pdf-service';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { Client, ORIGIN, project, start, until, type Ctx } from './helpers';

let ctx: Ctx;
beforeAll(async () => { ctx = await start(); });
afterAll(() => ctx.stop());
afterEach(() => { vi.restoreAllMocks(); });
const cmd = (userId: string): S.CommandContext => ({ userId, now: Date.now });

/** Projekt mit zwei Schränken, je einer Seite mit eigenem Text (damit sich die PDFs unterscheiden). */
async function plant() {
  const p = await project(ctx);
  const index = p.admin.open(p.id);
  await until(() => index.state.synced);
  const plantId = S.createPlant(index.doc, cmd('a'), { tag: '=A1', name: 'Halle' }).id;
  const cabinet = async (tag: string) => {
    const id = S.createLocation(index.doc, cmd('a'), { plantId, tag, name: tag }).id;
    const pageId = S.createPage(index.doc, cmd('a'), { locationId: id, name: 'Steuerung', number: '1' }).id;
    const loc = p.admin.open(p.id, new Y.Doc(), `p/${p.id}/loc/${id}`);
    const page = p.admin.open(p.id, new Y.Doc(), `p/${p.id}/page/${pageId}`);
    await until(() => loc.state.synced && page.state.synced);
    S.createDevice(loc.doc, cmd('a'), `-F${tag.slice(-1)}`);
    S.createText(page.doc, cmd('a'), [5000, 5000], `Text ${tag}`);
    return { id, pageId };
  };
  const s1 = await cabinet('+S1'), s2 = await cabinet('+S2');
  await until(async () => S.readPage(await ctx.app.collab.snapshot(`p/${p.id}/page/${s2.pageId}`)).texts.size === 1
    && S.readPage(await ctx.app.collab.snapshot(`p/${p.id}/page/${s1.pageId}`)).texts.size === 1);
  const url = `/api/projects/${p.id}`;
  const link = (id: string) => `${url}/locations/${id}/share-link`;
  /** Reicht ein und gibt frei; liefert die Revisions-Kennung. */
  const approve = async (locationId: string, label: string) => {
    const made = await p.admin.req('POST', `${url}/revisions`, { locationId, label, note: '' });
    expect(made.status).toBe(201);
    expect((await p.admin.req('POST', `${url}/revisions/${made.json.id}/approve`)).status).toBe(200);
    return made.json.id as string;
  };
  return { ...p, url, link, s1, s2, approve };
}
/** Text der ersten Seite des PDFs (Deckblatt). */
async function coverText(pdf: Uint8Array): Promise<string> {
  const page = await (await getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise).getPage(1);
  return (await page.getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join(' ');
}
const anonymous = () => new Client(ctx);
const fetchLink = (token: string) => anonymous().req('GET', `/s/${token}`);

describe('Freigabelink', () => {
  it('liefert das freigegebene PDF ohne Anmeldung', async () => {
    const p = await plant();
    const issued = await p.admin.req('POST', p.link(p.s1.id));
    expect(issued.status).toBe(201);
    await p.approve(p.s1.id, 'A');
    const r = await fetchLink(issued.json.token);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('application/pdf');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('x-robots-tag')).toBe('noindex');
    expect(r.headers.get('content-disposition')).toContain('attachment');
    expect(r.buffer.subarray(0, 4).toString()).toBe('%PDF');
    const status = await p.admin.req('GET', p.link(p.s1.id));
    expect(status.json).toMatchObject({ token: issued.json.token });
    expect(status.json.lastUsedAt).not.toBeNull();
  });

  it('gleichzeitiges Ausstellen für einen Schrank gelingt zweimal und lässt genau einen aktiven Link', async () => {
    const p = await plant();
    const results = await Promise.all([1, 2, 3].map(() => p.admin.req('POST', p.link(p.s1.id))));
    expect(results.map((r) => r.status)).toEqual([201, 201, 201]);
    const active = await ctx.db.selectFrom('share_link').select('token').where('project_id', '=', p.id).where('location_id', '=', p.s1.id).where('revoked_at', 'is', null).execute();
    expect(active).toHaveLength(1);
    expect(results.map((r) => r.json.token)).toContain(active[0]!.token);
  });

  it('Freigabe schlägt mit 409 fehl, wenn der Link während der Erzeugung des PDFs neu ausgestellt wird', async () => {
    const p = await plant();
    const old = (await p.admin.req('POST', p.link(p.s1.id))).json.token as string;
    const made = await p.admin.req('POST', `${p.url}/revisions`, { locationId: p.s1.id, label: 'A', note: '' });
    // eslint-disable-next-line @typescript-eslint/unbound-method -- wird mit apply(this) aufgerufen
    const render = PdfService.prototype.render;
    let reissued = '';
    vi.spyOn(PdfService.prototype, 'render').mockImplementationOnce(async function (this: PdfService, ...args) {
      const outcome = await render.apply(this, args);
      reissued = (await p.admin.req('POST', p.link(p.s1.id))).json.token as string;
      return outcome;
    });
    const r = await p.admin.req('POST', `${p.url}/revisions/${made.json.id}/approve`);
    expect(r.status).toBe(409);
    expect(r.json.code).toBe('share-changed');
    expect(reissued).not.toBe(old);
    // Nichts ist freigegeben, die Sperre ist zurückgenommen; ein neuer Versuch gelingt und druckt den neuen Link.
    expect((await ctx.db.selectFrom('snapshot').select('status').where('id', '=', made.json.id).executeTakeFirstOrThrow()).status).toBe('submitted');
    expect((await p.admin.req('POST', `${p.url}/revisions/${made.json.id}/approve`)).status).toBe(200);
    expect((await fetchLink(reissued)).status).toBe(200);
    expect((await fetchLink(old)).status).toBe(404);
  });

  it('liefert dem Bearbeiter Adresse und QR-Raster des aktiven Links', async () => {
    const p = await plant();
    const editor = await p.member('editor');
    expect((await editor.req('GET', p.link(p.s1.id))).json).toEqual({ active: false });
    const token = (await editor.req('POST', p.link(p.s1.id))).json.token as string;
    const { json } = await editor.req('GET', p.link(p.s1.id));
    expect(json.url).toBe(`${ORIGIN}/s/${token}`);
    expect(json.qr.size).toBeGreaterThanOrEqual(21);
    expect(json.qr.dark).toHaveLength(json.qr.size ** 2);
    expect((json.qr.dark as unknown[]).every((x) => typeof x === 'boolean')).toBe(true);
  });

  it('ohne Freigabe, unbekanntes und falsches Token ergeben dieselbe 404-Antwort', async () => {
    const p = await plant();
    const issued = (await p.admin.req('POST', p.link(p.s1.id))).json.token as string;
    const answers = [await fetchLink(issued), await fetchLink(S.newId()), await fetchLink('x'.repeat(43)), await fetchLink('%00')];
    expect(answers.map((a) => a.status)).toEqual([404, 404, 404, 404]);
    expect(new Set(answers.map((a) => a.buffer.toString())).size).toBe(1);
  });

  it('Token von Schrank A liefert nie Schrank B', async () => {
    const p = await plant();
    const a = (await p.admin.req('POST', p.link(p.s1.id))).json.token as string;
    const b = (await p.admin.req('POST', p.link(p.s2.id))).json.token as string;
    expect(a).not.toBe(b);
    await p.approve(p.s1.id, 'A');
    expect((await fetchLink(b)).status).toBe(404);
    await p.approve(p.s2.id, 'A');
    const [pa, pb] = [await fetchLink(a), await fetchLink(b)];
    expect([pa.status, pb.status]).toEqual([200, 200]);
    expect(pa.buffer.equals(pb.buffer)).toBe(false);
    const stored = (id: string) => ctx.db.selectFrom('snapshot').select('pdf').where('project_id', '=', p.id).where('location_id', '=', id).where('status', '=', 'approved').executeTakeFirstOrThrow();
    expect(pa.buffer.equals((await stored(p.s1.id)).pdf!)).toBe(true);
    expect(pb.buffer.equals((await stored(p.s2.id)).pdf!)).toBe(true);
  });

  it('neue Freigabe wechselt, Neu ausstellen entwertet den alten Link', async () => {
    const p = await plant();
    const first = (await p.admin.req('POST', p.link(p.s1.id))).json.token as string;
    await p.approve(p.s1.id, 'A');
    const before = await fetchLink(first);
    expect((await p.admin.req('POST', `${p.url}/locations/${p.s1.id}/reopen`)).status).toBe(200);
    // Zweite Freigabe mit geänderter Seite: derselbe Link liefert jetzt das neue PDF.
    const page = p.admin.open(p.id, new Y.Doc(), `p/${p.id}/page/${p.s1.pageId}`);
    await until(() => page.state.synced);
    S.createText(page.doc, cmd('a'), [9000, 9000], 'Neu');
    await until(async () => S.readPage(await ctx.app.collab.snapshot(`p/${p.id}/page/${p.s1.pageId}`)).texts.size === 2);
    await p.approve(p.s1.id, 'B');
    const after = await fetchLink(first);
    expect(after.status).toBe(200);
    expect(after.buffer.equals(before.buffer)).toBe(false);
    const second = (await p.admin.req('POST', p.link(p.s1.id))).json.token as string;
    expect(second).not.toBe(first);
    expect((await fetchLink(first)).status).toBe(404);
    expect((await fetchLink(second)).status).toBe(200);
    expect((await p.admin.req('GET', p.link(p.s1.id))).json.token).toBe(second);
  });

  it('Widerrufen und gelöschtes Projekt ergeben 404', async () => {
    const p = await plant();
    const token = (await p.admin.req('POST', p.link(p.s1.id))).json.token as string;
    await p.approve(p.s1.id, 'A');
    expect((await fetchLink(token)).status).toBe(200);
    expect((await p.admin.req('DELETE', p.link(p.s1.id))).status).toBe(200);
    expect((await fetchLink(token)).status).toBe(404);
    expect((await p.admin.req('GET', p.link(p.s1.id))).json).toEqual({ active: false });
    const again = (await p.admin.req('POST', p.link(p.s1.id))).json.token as string;
    expect((await fetchLink(again)).status).toBe(200);
    expect((await p.admin.req('DELETE', p.url)).status).toBe(200);
    expect((await fetchLink(again)).status).toBe(404);
  });

  it('Zurückweisen und Wiedereröffnen lässt die letzte Freigabe stehen', async () => {
    const p = await plant();
    const token = (await p.admin.req('POST', p.link(p.s1.id))).json.token as string;
    await p.approve(p.s1.id, 'A');
    const first = await fetchLink(token);
    expect((await p.admin.req('POST', `${p.url}/locations/${p.s1.id}/reopen`)).status).toBe(200);
    const made = await p.admin.req('POST', `${p.url}/revisions`, { locationId: p.s1.id, label: 'B', note: '' });
    expect((await p.admin.req('POST', `${p.url}/revisions/${made.json.id}/reject`, { reason: 'Nein' })).status).toBe(200);
    const after = await fetchLink(token);
    expect(after.status).toBe(200);
    expect(after.buffer.equals(first.buffer)).toBe(true);
  });

  it('nur Bearbeiter und Admin verwalten, Unbekannte und Fremde erhalten 404', async () => {
    const p = await plant();
    const editor = await p.member('editor');
    expect((await editor.req('POST', p.link(p.s1.id))).status).toBe(201);
    for (const role of ['reader', 'reviewer'] as const) {
      const who = await p.member(role);
      expect((await who.req('POST', p.link(p.s1.id))).status).toBe(403);
      expect((await who.req('GET', p.link(p.s1.id))).status).toBe(403);
      expect((await who.req('DELETE', p.link(p.s1.id))).status).toBe(403);
    }
    expect((await anonymous().req('POST', p.link(p.s1.id))).status).toBe(401);
    expect((await (await project(ctx)).admin.req('GET', p.link(p.s1.id))).status).toBe(404);
    expect((await p.admin.req('POST', p.link(S.newId()))).status).toBe(404);
  });

  it('protokolliert Verwaltung ohne das Token', async () => {
    const p = await plant();
    const token = (await p.admin.req('POST', p.link(p.s1.id))).json.token as string;
    await p.admin.req('DELETE', p.link(p.s1.id));
    const rows = await ctx.db.selectFrom('audit_log').select(['action', 'detail']).where('action', 'like', 'share.%').execute();
    expect(rows.map((r) => r.action)).toEqual(expect.arrayContaining(['share.issued', 'share.revoked']));
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it('begrenzt Abrufe je Minute auf 60', async () => {
    const own = await start();
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 62; i++) statuses.push((await new Client(own).req('GET', `/s/${S.newId()}`)).status);
      expect(statuses.slice(0, 60).every((s) => s === 404)).toBe(true);
      expect(statuses[60]).toBe(429);
    } finally { await own.stop(); }
  }, 30_000);

  it('gelöschter Schrank ergibt 404', async () => {
    const p = await plant();
    const token = (await p.admin.req('POST', p.link(p.s1.id))).json.token as string;
    await p.approve(p.s1.id, 'A');
    expect((await fetchLink(token)).status).toBe(200);
    const index = p.admin.open(p.id);
    await until(() => index.state.synced);
    S.deleteEntity(index.doc, cmd('a'), 'locations', p.s1.id);
    await until(async () => S.readIndex(await ctx.app.collab.snapshot(S.indexDocName(p.id))).locations.get(p.s1.id)?.deleted === true);
    expect((await fetchLink(token)).status).toBe(404);
  });

  it('schreibt das Token nicht ins Protokoll', async () => {
    const lines: string[] = [];
    const stream = new Writable({ write(chunk, _enc, done) { lines.push(String(chunk)); done(); } });
    const config = loadConfig({ DATABASE_URL: ctx.databaseUrl, PUBLIC_ORIGIN: ORIGIN, COOKIE_SECURE: 'false', ARGON2_MEMORY_KIB: '8192', ARGON2_TIME_COST: '1', LOG_LEVEL: 'info' });
    const app = await buildApp(config, ctx.db, { logStream: stream });
    try {
      const token = S.newId().replaceAll('-', '') + 'abcdefghijklmnopqrstuv';
      await app.http.inject({ method: 'GET', url: `/s/${token}?x=1` });
      for (const url of [`/s/${token}/`, `/S/${token}`, `/s/${token}/mehr/pfad`]) {
        const r = await app.http.inject({ method: 'GET', url });
        expect(r.statusCode, url).toBe(404);
        expect(r.json().code).toBe('not-found');
      }
      const log = lines.join('');
      expect(log).toContain('/s/***');
      expect(log).not.toContain(token);
    } finally { await app.close(); }
  });

  it('das freigegebene PDF enthält den Link-Code', async () => {
    const p = await plant();
    expect((await p.admin.req('POST', p.link(p.s1.id))).status).toBe(201);
    await p.approve(p.s1.id, 'A');
    const token = (await p.admin.req('GET', p.link(p.s1.id))).json.token as string;
    expect(await coverText((await fetchLink(token)).buffer)).toContain(S.T.qrCaption);
    // Der Export des Schranks zeigt den Code ebenfalls.
    const exported = await p.admin.req('GET', `${p.url}/pdf?location=${p.s1.id}`);
    expect(exported.status).toBe(200);
    expect(await coverText(exported.buffer)).toContain(S.T.qrCaption);
    // Der andere Schrank hat keinen Link und damit keinen Code.
    const other = await p.admin.req('GET', `${p.url}/pdf?location=${p.s2.id}`);
    expect(await coverText(other.buffer)).not.toContain(S.T.qrCaption);
  });

  it('ohne Link kein Code', async () => {
    const p = await plant();
    await p.approve(p.s1.id, 'A');
    const issued = (await p.admin.req('POST', p.link(p.s1.id))).json.token as string;
    // Das Deckblatt ist bei der Freigabe entstanden, da gab es noch keinen Link.
    expect(await coverText((await fetchLink(issued)).buffer)).not.toContain(S.T.qrCaption);
  });

  it('Link nach der Freigabe ausgestellt: bestehendes PDF bleibt unverändert', async () => {
    const p = await plant();
    await p.approve(p.s1.id, 'A');
    const stored = async () => (await ctx.db.selectFrom('snapshot').select('pdf_sha256').where('project_id', '=', p.id).where('location_id', '=', p.s1.id).execute()).map((r) => r.pdf_sha256);
    const before = await stored();
    const issued = (await p.admin.req('POST', p.link(p.s1.id))).json.token as string;
    expect(await stored()).toEqual(before);
    const pdf = (await fetchLink(issued)).buffer;
    expect(createHash('sha256').update(pdf).digest('hex')).toBe(before[0]);
  });

  it('eigene Adresse: Code im freigegebenen PDF ohne Link und im Export für alle Rollen', async () => {
    const p = await plant();
    const index = p.admin.open(p.id);
    await until(() => index.state.synced);
    S.setSetting(index.doc, cmd('a'), S.qrUrlKey(p.s1.id), 'https://files.example.ch/S1.pdf');
    await until(async () => S.readQrUrl(await ctx.app.collab.snapshot(S.indexDocName(p.id)), p.s1.id) !== null);
    const id = await p.approve(p.s1.id, 'A');
    const stored = await ctx.db.selectFrom('snapshot').select('pdf').where('id', '=', id).executeTakeFirstOrThrow();
    expect(await coverText(stored.pdf!)).toContain(S.T.qrCaption);
    for (const role of ['reader', 'reviewer'] as const) {
      const r = await (await p.member(role)).req('GET', `${p.url}/pdf?location=${p.s1.id}`);
      expect(await coverText(r.buffer)).toContain(S.T.qrCaption);
    }
    expect(await coverText((await p.admin.req('GET', `${p.url}/pdf?location=${p.s2.id}`)).buffer)).not.toContain(S.T.qrCaption);
  });

  it('Export zeigt den Code nur Bearbeitern, nie Lesern und Prüfern', async () => {
    const p = await plant();
    await p.admin.req('POST', p.link(p.s1.id));
    for (const role of ['reader', 'reviewer'] as const) {
      const who = await p.member(role);
      for (const query of [`location=${p.s1.id}`, '']) {
        const r = await who.req('GET', `${p.url}/pdf?${query}`);
        expect(r.status).toBe(200);
        expect(await coverText(r.buffer)).not.toContain(S.T.qrCaption);
      }
    }
    const editor = await p.member('editor');
    expect(await coverText((await editor.req('GET', `${p.url}/pdf?location=${p.s1.id}`)).buffer)).toContain(S.T.qrCaption);
    expect(await coverText((await p.admin.req('GET', `${p.url}/pdf?location=${p.s1.id}`)).buffer)).toContain(S.T.qrCaption);
  });
});
