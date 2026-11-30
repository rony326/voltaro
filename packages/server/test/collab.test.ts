import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import WebSocket from 'ws';
import * as S from '@voltaro/shared';
import { Client, newUser, ORIGIN, pause, project, start, until, type Ctx } from './helpers';

let ctx: Ctx;
beforeAll(async () => { ctx = await start(); });
afterAll(() => ctx.stop());
const cmd = (userId: string): S.CommandContext => ({ userId, now: Date.now });
const plants = (d: Y.Doc) => [...S.readIndex(d).plants.values()].map((p) => p.tag.value).sort();
const serverPlants = async (id: string) => plants(await ctx.app.collab.snapshot(S.indexDocName(id)));

describe('Rechte am WebSocket', () => {
  for (const role of ['reader', 'reviewer'] as const)
    it(`${role} kann auch mit manipuliertem Client nichts ändern`, async () => {
      const p = await project(ctx);
      const owner = p.admin.open(p.id);
      await until(() => owner.state.synced);
      S.createPlant(owner.doc, cmd('x'), { tag: '=A1', name: '' });
      // Der Provider prüft keine Rechte: Er sendet wie ein manipulierter Client, vor und nach dem Sync.
      const prepared = new Y.Doc();
      S.createPlant(prepared, cmd('x'), { tag: '=VOR', name: '' });
      const s = (await p.member(role)).open(p.id, prepared);
      await until(() => plants(s.doc).includes('=A1'));
      S.createPlant(s.doc, cmd('x'), { tag: '=NACH', name: '' });
      s.doc.getMap('plants').clear();
      await pause(500);
      expect(await serverPlants(p.id)).toEqual(['=A1']);
      expect(plants(owner.doc)).toEqual(['=A1']);
      const stored = new Y.Doc();
      Y.applyUpdate(stored, (await ctx.app.collab.store.load(S.indexDocName(p.id)))!);
      expect(plants(stored)).toEqual(['=A1']);
      owner.close(); s.close();
    });
  it('lehnt Fremde, fremde Dokumentarten und unbekannte Namen ab', async () => {
    const p = await project(ctx);
    const outsider = (await newUser(ctx, `x${Date.now()}@t.ch`)).open(p.id);
    await until(() => outsider.state.denied);
    for (const name of [`p/${p.id}/derived/${S.newId()}`, 'p/index', `p/${S.newId()}/index`, `p/${S.newId()}/page/${S.newId()}`]) {
      const s = p.admin.open(p.id, new Y.Doc(), name);
      await until(() => s.state.denied);
      s.close();
    }
    outsider.close();
  });
  it('lehnt Verbindungen ohne Sitzung und mit fremder Herkunft ab', async () => {
    const p = await project(ctx);
    const status = (headers: Record<string, string>, path = '/ws') => new Promise<number>((resolve) => {
      const ws = new WebSocket(ctx.url.replace('http', 'ws') + path, { headers });
      ws.on('unexpected-response', (_r, res) => resolve(res.statusCode!));
      ws.on('open', () => { ws.close(); resolve(101); });
      ws.on('error', () => {});
    });
    expect(await status({ origin: ORIGIN })).toBe(401);
    expect(await status({ origin: 'https://boese.test', cookie: p.admin.cookie })).toBe(403);
    expect(await status({ cookie: p.admin.cookie })).toBe(403);
    expect(await status({ origin: ORIGIN, cookie: p.admin.cookie }, '/wsx')).toBe(404);
    expect(await status({ origin: ORIGIN, cookie: p.admin.cookie })).toBe(101);
  });
  it('wirkt sofort bei Rollenwechsel und Ausschluss', async () => {
    const p = await project(ctx);
    const editor = await p.member('editor');
    const s = editor.open(p.id);
    await until(() => s.state.synced);
    S.createPlant(s.doc, cmd('e'), { tag: '=A1', name: '' });
    await until(async () => (await serverPlants(p.id)).length === 1);
    await p.admin.req('PUT', `/api/projects/${p.id}/members`, { email: editor.email, role: 'reader' });
    S.createPlant(s.doc, cmd('e'), { tag: '=A2', name: '' });
    await pause(800);
    expect(await serverPlants(p.id)).toEqual(['=A1']);
    await p.admin.req('DELETE', `/api/projects/${p.id}/members/${editor.userId}`);
    await until(() => s.state.denied);
    s.close();
  });
  it('weist veraltete Programmstände mit «Bitte neu laden» ab', async () => {
    const p = await project(ctx);
    for (const token of ['session', `schema:${S.MIN_CLIENT_SCHEMA - 1}`, 'schema:abc']) {
      const s = p.admin.open(p.id, new Y.Doc(), S.indexDocName(p.id), ORIGIN, token);
      await until(() => s.state.denied);
      expect(s.state.reason).toBe('reload');
      expect(s.state.synced).toBe(false);
      s.close();
    }
    // Ein neuerer Client wird nicht abgewiesen.
    const newer = p.admin.open(p.id, new Y.Doc(), S.indexDocName(p.id), ORIGIN, `schema:${S.SCHEMA_VERSION + 1}`);
    await until(() => newer.state.synced);
    newer.close();
  });
  it('verliert im Projektstand kein Dokument, das während des Festhaltens geschlossen wird', async () => {
    const p = await project(ctx);
    const index = p.admin.open(p.id);
    await until(() => index.state.synced);
    // Ein gespeichertes, nicht geöffnetes Dokument sorgt dafür, dass der Stand aus der Datenbank lesen muss.
    const other = p.admin.open(p.id, new Y.Doc(), `p/${p.id}/page/${S.newId()}`);
    await until(() => other.state.synced);
    S.createText(other.doc, cmd('a'), [0, 0], 'andere Seite');
    await until(async () => S.readPage(await ctx.app.collab.snapshot(other.provider.configuration.name)).texts.size === 1);
    other.close();
    await until(() => !ctx.app.collab.hocuspocus.documents.has(other.provider.configuration.name));

    for (const change of [false, true]) {
      // Schrankdokumente sortieren vor Seiten: Dieses wird geprüft, bevor aus der Datenbank gelesen wird.
      const name = `p/${p.id}/loc/${S.newId()}`;
      const page = p.admin.open(p.id, new Y.Doc(), name);
      await until(() => page.state.synced);
      S.createDevice(page.doc, cmd('a'), 'vorher');
      await until(async () => S.readDevices(await ctx.app.collab.snapshot(name)).size === 1);
      if (change) { page.close(); await until(() => !ctx.app.collab.hocuspocus.documents.has(name)); }
      const store = ctx.app.collab.store;
      const load = store.load.bind(store);
      let done = false;
      const spy = vi.spyOn(store, 'load').mockImplementation(async (docName) => {
        const data = await load(docName);
        if (done) return data;
        done = true;
        // Während gelesen wird: geöffnete Seite schliessen, oder eine schon gelesene ändern und wieder schliessen.
        const again = change ? p.admin.open(p.id, new Y.Doc(), name) : page;
        if (change) { await until(() => again.state.synced); S.createDevice(again.doc, cmd('a'), 'nachher'); await until(() => again.provider.unsyncedChanges === 0); }
        again.close();
        await until(() => !ctx.app.collab.hocuspocus.documents.has(name));
        return data;
      });
      const snapshot = await ctx.app.collab.snapshotProject(p.id);
      spy.mockRestore();
      expect(done).toBe(true);
      const state = new Y.Doc();
      expect(snapshot.has(name), 'Dokument fehlt im Stand').toBe(true);
      Y.applyUpdate(state, snapshot.get(name)!);
      expect([...S.readDevices(state).values()].map((x) => x.tag.value).sort()).toEqual(change ? ['nachher', 'vorher'] : ['vorher']);
    }
    index.close();
  });
  it('trennt beim Abmelden', async () => {
    const p = await project(ctx);
    const s = p.admin.open(p.id);
    await until(() => s.state.synced);
    await p.admin.req('POST', '/api/logout');
    await until(() => ctx.app.collab.hocuspocus.documents.get(S.indexDocName(p.id)) === undefined);
    s.close();
  });
  it('trennt abgelaufene Sitzungen', async () => {
    const p = await project(ctx);
    const s = p.admin.open(p.id);
    await until(() => s.state.synced);
    await ctx.db.updateTable('session').set({ expires_at: new Date(0) }).where('user_id', '=', p.admin.userId).execute();
    await ctx.app.collab.closeExpired();
    await until(() => ctx.app.collab.hocuspocus.documents.get(S.indexDocName(p.id)) === undefined);
    s.close();
  });
  it('setzt die Identität in der Präsenz serverseitig', async () => {
    const p = await project(ctx);
    const a = p.admin.open(p.id), reader = await p.member('reader'), b = reader.open(p.id);
    await until(() => a.state.synced && b.state.synced);
    b.provider.setAwarenessField('user', { id: p.admin.userId, name: 'Gefälscht' });
    b.provider.setAwarenessField('page', 'x');
    await until(() => [...a.provider.awareness!.getStates().values()].some((s) => s.page === 'x'));
    const states = [...a.provider.awareness!.getStates().values()].filter((s) => s.page === 'x');
    expect(states.map((s) => (s.user as { id: string }).id)).toEqual([reader.userId]);
    a.close(); b.close();
  });
});

describe('Persistenz und Zusammenführung', () => {
  it('behält Änderungen über einen Serverneustart', async () => {
    const p = await project(ctx);
    const s = p.admin.open(p.id);
    await until(() => s.state.synced);
    S.createPlant(s.doc, cmd('a'), { tag: '=A1', name: '' });
    await until(async () => (await serverPlants(p.id)).length === 1);
    s.close();
    await ctx.restart();
    expect(await serverPlants(p.id)).toEqual(['=A1']);
  });
  it('übersteht einen Absturz vor der Verdichtung', async () => {
    const slow = await start(60_000);
    const p = await project(slow);
    const s = p.admin.open(p.id);
    await until(() => s.state.synced);
    S.createPlant(s.doc, cmd('a'), { tag: '=A1', name: '' });
    await until(async () => (await slow.db.selectFrom('doc_update').select('id').execute()).length > 0);
    const fresh = new Y.Doc();
    Y.applyUpdate(fresh, (await slow.app.collab.store.load(S.indexDocName(p.id)))!);
    expect(plants(fresh)).toEqual(['=A1']);
    s.close();
    await slow.stop();
  });
  it('verdichtet ohne Verlust bei gleichzeitigen Änderungen', async () => {
    const p = await project(ctx);
    const s = p.admin.open(p.id);
    await until(() => s.state.synced);
    for (let i = 0; i < 60; i++) { S.createPlant(s.doc, cmd('a'), { tag: `=A${i}`, name: '' }); await pause(8); }
    await until(async () => (await serverPlants(p.id)).length === 60);
    s.close();
    await until(() => !ctx.app.collab.hocuspocus.documents.has(S.indexDocName(p.id)));
    await ctx.app.collab.store.flush();
    expect((await serverPlants(p.id)).length).toBe(60);
    expect(await ctx.db.selectFrom('doc_update').select('id').where('project_id', '=', p.id).execute()).toEqual([]);
  });
  it('führt Offline-Änderungen zusammen und zeigt Konflikte', async () => {
    const p = await project(ctx);
    const a = p.admin.open(p.id), b = (await p.member('editor')).open(p.id);
    await until(() => a.state.synced && b.state.synced);
    const { id } = S.createPlant(a.doc, cmd('a'), { tag: '=A1', name: '' });
    await until(() => plants(b.doc).length === 1);
    a.socket.disconnect();
    await pause(100);
    S.setValue(a.doc, cmd('a'), { kind: 'plants', id, field: 'tag' }, '=OFF');
    S.createPlant(a.doc, cmd('a'), { tag: '=A2', name: '' });
    S.setValue(b.doc, cmd('b'), { kind: 'plants', id, field: 'tag' }, '=ON');
    await pause(200);
    void a.socket.connect();
    await until(() => S.readIndex(a.doc).plants.get(id)!.tag.conflict && S.readIndex(b.doc).plants.get(id)!.tag.conflict);
    expect(plants(a.doc)).toEqual(plants(b.doc));
    expect(plants(a.doc)).toContain('=A2');
    a.close(); b.close();
  });
  it('protokolliert mit dem Benutzer der Verbindung, nicht mit Angaben des Clients', async () => {
    const p = await project(ctx);
    const editor = await p.member('editor');
    const s = editor.open(p.id);
    await until(() => s.state.synced);
    const { id } = S.createPlant(s.doc, cmd('gefaelscht'), { tag: '=A1', name: '' });
    S.setValue(s.doc, cmd('gefaelscht'), { kind: 'plants', id, field: 'tag' }, '=A2');
    const rows = () => ctx.db.selectFrom('change_log').selectAll().where('project_id', '=', p.id).orderBy('id').execute();
    await until(async () => (await rows()).length >= 2);
    const all = await rows();
    expect(all.every((r) => r.user_id === editor.userId)).toBe(true);
    expect(all.flatMap((r) => r.entries as object[])).toContainEqual({ kind: 'plants', id, field: 'tag', before: ['=A1'], after: ['=A2'] });
    const api = await new Client(ctx).req('GET', `/api/projects/${p.id}/changes`);
    expect(api.status).toBe(401);
    s.close();
  });
});
