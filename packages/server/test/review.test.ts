import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import * as S from '@voltaro/shared';
import { pause, project, start, until, type Client, type Ctx } from './helpers';

interface Rev { label: string; status: string }
interface Change { userName: string | null; entries: { kind: string }[] }
let ctx: Ctx;
beforeAll(async () => { ctx = await start(); });
afterAll(() => ctx.stop());
const cmd = (userId: string): S.CommandContext => ({ userId, now: Date.now });

/** Projekt mit zwei Schränken, je einer Seite und einem Betriebsmittel, über das WebSocket angelegt. */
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
    const deviceId = S.createDevice(loc.doc, cmd('a'), `-F${tag.slice(-1)}`).id;
    S.createText(page.doc, cmd('a'), [5000, 5000], `Text ${tag}`);
    return { id, pageId, deviceId, loc, page };
  };
  const s1 = await cabinet('+S1'), s2 = await cabinet('+S2');
  const url = `/api/projects/${p.id}`;
  const saved = async () => { await until(async () => tag(await server(`p/${p.id}/loc/${s2.id}`), s2.deviceId) === '-F2' && S.readPage(await server(`p/${p.id}/page/${s2.pageId}`)).texts.size === 1); };
  const server = (name: string) => ctx.app.collab.snapshot(name);
  await saved();
  const submit = (who: Client, locationId = s1.id, label = 'A') => who.req('POST', `${url}/revisions`, { locationId, label, note: 'Erstausgabe' });
  return { ...p, url, index, s1, s2, server, submit };
}
const tag = (doc: Y.Doc, id: string) => S.readDevices(doc).get(id)?.tag.value;
const rename = (doc: Y.Doc, id: string, value: string) => S.setValue(doc, cmd('a'), { kind: 'devices', id, field: 'tag' }, value);
const texts = (doc: Y.Doc) => [...S.readPage(doc).texts.values()].map((t) => t.text).sort();

describe('Kommentare', () => {
  it('dürfen Prüfer schreiben und erledigen, Leser nur lesen', async () => {
    const p = await plant();
    const reviewer = await p.member('reviewer'), reader = await p.member('reader'), outsider = (await project(ctx)).admin;
    const body = { id: S.newId(), pageId: p.s1.pageId, elementId: S.newId(), body: 'Bitte Querschnitt prüfen' };
    expect((await reader.req('POST', `${p.url}/comments`, { ...body, id: S.newId() })).status).toBe(403);
    expect((await outsider.req('POST', `${p.url}/comments`, body)).status).toBe(404);
    expect((await outsider.req('GET', `${p.url}/comments`)).status).toBe(404);
    expect((await reviewer.req('POST', `${p.url}/comments`, body)).status).toBe(201);
    // Wiederholtes Senden aus der Ausgangsliste legt nichts doppelt an.
    expect((await reviewer.req('POST', `${p.url}/comments`, body)).status).toBe(201);
    expect((await p.admin.req('POST', `${p.url}/comments`, { ...body, body: 'anders' })).status).toBe(409);
    expect((await reader.req('PATCH', `${p.url}/comments/${body.id}`, { done: true })).status).toBe(403);
    expect((await p.admin.req('PATCH', `${p.url}/comments/${body.id}`, { done: true })).status).toBe(200);
    const list = (await reader.req('GET', `${p.url}/comments`)).json;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: body.id, pageId: body.pageId, elementId: body.elementId, body: body.body, author: expect.stringContaining('reviewer'), doneBy: expect.stringContaining('admin') });
    expect((await reviewer.req('PATCH', `${p.url}/comments/${body.id}`, { done: false })).status).toBe(200);
    expect((await reader.req('GET', `${p.url}/comments`)).json[0].doneAt).toBeNull();
    expect((await p.admin.req('PATCH', `${(await plant()).url}/comments/${body.id}`, { done: true })).status).toBe(404);
  });
  it('benachrichtigen geöffnete Projekte', async () => {
    const p = await plant();
    const messages: string[] = [];
    p.index.provider.on('stateless', ({ payload }: { payload: string }) => messages.push(payload));
    await p.admin.req('POST', `${p.url}/comments`, { id: S.newId(), pageId: p.s1.pageId, body: 'Neu' });
    await until(() => messages.includes('comments'));
  });
});

describe('Versionsstände', () => {
  it('legen Bearbeiter an, alle Mitglieder laden sie', async () => {
    const p = await plant();
    const editor = await p.member('editor'), reviewer = await p.member('reviewer'), reader = await p.member('reader');
    for (const who of [reviewer, reader]) expect((await who.req('POST', `${p.url}/versions`, { name: 'x' })).status).toBe(403);
    const made = await editor.req('POST', `${p.url}/versions`, { name: 'Vor Umbau', note: 'Stand Kunde' });
    expect(made.status).toBe(201);
    const list = (await reader.req('GET', `${p.url}/review`)).json.versions;
    expect(list[0]).toMatchObject({ id: made.json.id, label: 'Vor Umbau', note: 'Stand Kunde', createdBy: expect.stringContaining('editor') });
    const file = await reader.req('GET', `${p.url}/snapshots/${made.json.id}/file`);
    expect(tag(S.readProjectFile(new Uint8Array(file.buffer)).docs.locations.get(p.s1.id)!, p.s1.deviceId)).toBe('-F1');
    const outsider = (await project(ctx)).admin;
    for (const path of [`snapshots/${made.json.id}/file`, `snapshots/${made.json.id}/pdf`, 'review']) expect((await outsider.req('GET', `${p.url}/${path}`)).status).toBe(404);
    for (const path of ['versions', `snapshots/${made.json.id}/restore`, `locations/${p.s1.id}/reopen`, `revisions/${made.json.id}/approve`])
      expect((await outsider.req('POST', `${p.url}/${path}`, {})).status).toBe(404);
    // Ein eigener Stand lässt sich nicht über ein fremdes Projekt erreichen.
    const other = await project(ctx);
    expect((await other.admin.req('GET', `/api/projects/${other.id}/snapshots/${made.json.id}/file`)).status).toBe(404);
  });
});

describe('Freigabe', () => {
  it('verlangt Einreichen und Prüfrecht; die eigene Arbeit darf man freigeben', async () => {
    const p = await plant();
    const editor = await p.member('editor'), reviewer = await p.member('reviewer'), reader = await p.member('reader');
    for (const who of [reviewer, reader]) expect((await p.submit(who)).status).toBe(403);
    const first = await p.submit(editor);
    expect(first.status).toBe(201);
    expect((await p.submit(editor)).status).toBe(409);
    for (const who of [editor, reader]) expect((await who.req('POST', `${p.url}/revisions/${first.json.id}/approve`)).status).toBe(403);
    expect((await reader.req('POST', `${p.url}/revisions/${first.json.id}/reject`, { reason: 'x' })).status).toBe(403);
    expect((await reviewer.req('POST', `${p.url}/revisions/${first.json.id}/reject`, { reason: 'Absicherung fehlt' })).status).toBe(200);
    expect((await reviewer.req('POST', `${p.url}/revisions/${first.json.id}/approve`)).status).toBe(409);
    const own = await p.submit(p.admin);
    expect((await p.admin.req('POST', `${p.url}/revisions/${own.json.id}/approve`)).status).toBe(200);
    const list = (await reader.req('GET', `${p.url}/review`)).json;
    expect((list.revisions as Rev[]).map((r) => [r.label, r.status]).sort()).toEqual([['A', 'approved'], ['A', 'rejected']]);
    expect(list.locks).toEqual([{ locationId: p.s1.id, snapshotId: own.json.id, label: 'A' }]);
    expect((await p.submit(editor, p.s1.id, 'B')).status).toBe(409);
  });

  it('wird abgelehnt, wenn sich der Schrank seit dem Einreichen geändert hat', async () => {
    const p = await plant();
    const made = await p.submit(p.admin);
    rename(p.s1.loc.doc, p.s1.deviceId, '-F9');
    await until(async () => tag(await p.server(`p/${p.id}/loc/${p.s1.id}`), p.s1.deviceId) === '-F9');
    const approve = await p.admin.req('POST', `${p.url}/revisions/${made.json.id}/approve`);
    expect([approve.status, approve.json.code]).toEqual([409, 'changed']);
    expect((await p.admin.req('GET', `${p.url}/review`)).json.locks).toEqual([]);
    // Danach ist der Schrank wieder beschreibbar.
    const again = p.admin.open(p.id, new Y.Doc(), `p/${p.id}/loc/${p.s1.id}`);
    await until(() => again.state.synced);
    rename(again.doc, p.s1.deviceId, '-F8');
    await until(async () => tag(await p.server(`p/${p.id}/loc/${p.s1.id}`), p.s1.deviceId) === '-F8');
    again.close();
  });

  it('macht die Revision unveränderlich und sperrt Seiten und Betriebsmittel, auch gegen manipulierte Clients', async () => {
    const p = await plant();
    const editor = await p.member('editor');
    const locName = `p/${p.id}/loc/${p.s1.id}`, pageName = `p/${p.id}/page/${p.s1.pageId}`;
    // Schon vor der Freigabe verbunden.
    const loc = editor.open(p.id, new Y.Doc(), locName);
    await until(() => loc.state.synced);
    const made = await p.submit(editor);
    expect((await p.admin.req('POST', `${p.url}/revisions/${made.json.id}/approve`)).status).toBe(200);
    const file = (await editor.req('GET', `${p.url}/snapshots/${made.json.id}/file`)).buffer;
    const released = S.readProjectFile(new Uint8Array(file));
    expect(tag(released.docs.locations.get(p.s1.id)!, p.s1.deviceId)).toBe('-F1');
    expect(S.readRevisions(released.docs.index, p.s1.id).map((r) => r.index)).toEqual(['A']);
    expect(S.fieldValues(released.docs.index, p.s1.id).revision).toBe('A');
    const pdf = await editor.req('GET', `${p.url}/snapshots/${made.json.id}/pdf`);
    expect(pdf.buffer.subarray(0, 5).toString()).toBe('%PDF-');
    const derived = editor.open(p.id, new Y.Doc(), S.derivedDocName(p.id));
    await until(() => S.readLocks(derived.doc).get(p.s1.id)?.label === 'A');
    expect(S.readRevisions(await p.server(S.indexDocName(p.id)), p.s1.id).map((r) => r.index)).toEqual(['A']);

    // Der bestehende und neue Client, Seiten und Betriebsmittel: Der Provider sendet ungeprüft.
    rename(loc.doc, p.s1.deviceId, '-NACH');
    const prepared = new Y.Doc();
    Y.applyUpdate(prepared, Y.encodeStateAsUpdate(await p.server(pageName)));
    S.createText(prepared, cmd('x'), [100, 100], 'VOR');
    for (const who of [p.admin, editor]) {
      const s = who.open(p.id, prepared, pageName);
      await until(() => s.state.synced);
      S.createText(s.doc, cmd('x'), [200, 200], 'NACH');
      s.doc.getMap('texts').clear();
      await pause(300);
      s.close();
    }
    await pause(400);
    expect(tag(await p.server(locName), p.s1.deviceId)).toBe('-F1');
    expect(texts(await p.server(pageName))).toEqual(['Text +S1']);

    // Neue Seite im freigegebenen Schrank und umgehängte Seite sind ebenfalls gesperrt.
    const added = S.createPage(p.index.doc, cmd('a'), { locationId: p.s1.id, name: 'Neu' }).id;
    S.moveEntity(p.index.doc, cmd('a'), 'pages', p.s1.pageId, { parentId: p.s2.id });
    await until(async () => S.readIndex(await p.server(S.indexDocName(p.id))).pages.get(p.s1.pageId)?.locationId === p.s2.id);
    for (const pageId of [added, p.s1.pageId]) {
      const s = editor.open(p.id, new Y.Doc(), `p/${p.id}/page/${pageId}`);
      await until(() => s.state.synced);
      S.createText(s.doc, cmd('x'), [300, 300], 'UMGEHAENGT');
      await pause(300);
      expect(texts(await p.server(`p/${p.id}/page/${pageId}`))).not.toContain('UMGEHAENGT');
      s.close();
    }
    // Der andere Schrank bleibt beschreibbar.
    const other = editor.open(p.id, new Y.Doc(), `p/${p.id}/loc/${p.s2.id}`);
    await until(() => other.state.synced);
    rename(other.doc, p.s2.deviceId, '-F7');
    await until(async () => tag(await p.server(`p/${p.id}/loc/${p.s2.id}`), p.s2.deviceId) === '-F7');

    // Die Datenbank selbst verweigert jede Änderung.
    await expect(ctx.db.updateTable('snapshot').set({ note: 'anders' }).where('id', '=', made.json.id).execute()).rejects.toThrow(/unveränderlich/);
    await expect(ctx.db.deleteFrom('snapshot').where('id', '=', made.json.id).execute()).rejects.toThrow(/unveränderlich/);

    // Neustart: Die Sperre bleibt.
    for (const c of [loc, derived, other]) c.close();
    await ctx.restart();
    const after = editor.open(p.id, new Y.Doc(), locName);
    await until(() => after.state.synced);
    rename(after.doc, p.s1.deviceId, '-NEUSTART');
    await pause(400);
    expect(tag(await p.server(locName), p.s1.deviceId)).toBe('-F1');
    after.close();

    // Neue Revision eröffnen hebt die Sperre auf; die alte Revision bleibt Byte für Byte gleich.
    const reader = await p.member('reader'), reviewer = await p.member('reviewer');
    for (const who of [reader, reviewer]) expect((await who.req('POST', `${p.url}/locations/${p.s1.id}/reopen`)).status).toBe(403);
    expect((await editor.req('POST', `${p.url}/locations/${p.s1.id}/reopen`)).status).toBe(200);
    const open = editor.open(p.id, new Y.Doc(), locName);
    await until(() => open.state.synced);
    rename(open.doc, p.s1.deviceId, '-F5');
    await until(async () => tag(await p.server(locName), p.s1.deviceId) === '-F5');
    expect((await editor.req('GET', `${p.url}/snapshots/${made.json.id}/file`)).buffer.equals(file)).toBe(true);
    open.close();
  });

  it('übersteht gleichzeitige Änderungen: Was nach dem Festhalten eintrifft, landet auch nicht im Schrank', async () => {
    const p = await plant();
    const editor = await p.member('editor');
    const name = `p/${p.id}/page/${p.s1.pageId}`;
    const s = editor.open(p.id, new Y.Doc(), name);
    await until(() => s.state.synced);
    const made = await p.submit(editor);
    // Genau zwischen dem Festhalten des Stands und dem Abschluss der Freigabe schreibt jemand weiter.
    const collab = ctx.app.collab;
    const original = collab.snapshotProject.bind(collab);
    const spy = vi.spyOn(collab, 'snapshotProject').mockImplementationOnce(async (...args) => {
      const result = await original(...args);
      await pause(600); // Der Client darf sich neu verbunden haben.
      S.createText(s.doc, cmd('e'), [1000, 1000], 'WAEHREND');
      await pause(400);
      return result;
    });
    expect((await p.admin.req('POST', `${p.url}/revisions/${made.json.id}/approve`)).status).toBe(200);
    spy.mockRestore();
    await pause(300);
    expect(texts(await p.server(name))).toEqual(['Text +S1']);
    const file = (await editor.req('GET', `${p.url}/snapshots/${made.json.id}/file`)).buffer;
    expect(texts(S.readProjectFile(new Uint8Array(file)).docs.pages.get(p.s1.pageId)!)).toEqual(['Text +S1']);
    s.close();
  });

  it('sperrt auch eine schon geöffnete Seite, die erst nachträglich in den Schrank kommt', async () => {
    const p = await plant();
    const editor = await p.member('editor');
    const made = await p.submit(editor);
    expect((await p.admin.req('POST', `${p.url}/revisions/${made.json.id}/approve`)).status).toBe(200);
    const index = editor.open(p.id);
    const name = `p/${p.id}/page/${p.s2.pageId}`;
    const s = editor.open(p.id, new Y.Doc(), name);
    await until(() => s.state.synced && index.state.synced);
    S.createText(s.doc, cmd('e'), [100, 100], 'vorher');
    await until(async () => texts(await p.server(name)).includes('vorher'));
    S.moveEntity(index.doc, cmd('e'), 'pages', p.s2.pageId, { parentId: p.s1.id });
    await until(async () => S.readIndex(await p.server(S.indexDocName(p.id))).pages.get(p.s2.pageId)?.locationId === p.s1.id);
    S.createText(s.doc, cmd('e'), [200, 200], 'nachher');
    await pause(500);
    expect(texts(await p.server(name))).not.toContain('nachher');
    // Nach dem Aufheben ist auch diese Seite ohne Neustart wieder beschreibbar.
    expect((await editor.req('POST', `${p.url}/locations/${p.s1.id}/reopen`)).status).toBe(200);
    await pause(600);
    S.createText(s.doc, cmd('e'), [300, 300], 'offen');
    await until(async () => texts(await p.server(name)).includes('offen'));
    index.close(); s.close();
  });
});

describe('Vergleich und Wiederherstellen', () => {
  it('vergleicht Stände und stellt einen alten als neue Änderung her', async () => {
    const p = await plant();
    const editor = await p.member('editor'), reader = await p.member('reader');
    const version = (await editor.req('POST', `${p.url}/versions`, { name: 'Alt' })).json.id as string;
    rename(p.s1.loc.doc, p.s1.deviceId, '-F9');
    rename(p.s2.loc.doc, p.s2.deviceId, '-F8');
    S.createText(p.s1.page.doc, cmd('a'), [100, 100], 'Zusatz');
    await until(async () => tag(await p.server(`p/${p.id}/loc/${p.s2.id}`), p.s2.deviceId) === '-F8' && texts(await p.server(`p/${p.id}/page/${p.s1.pageId}`)).length === 2);
    const compare = await reader.req('GET', `${p.url}/compare?from=${version}&to=current&location=${p.s1.id}`);
    expect(compare.status).toBe(200);
    expect((compare.json as { changes: S.Difference[] }).changes.map((c) => [c.kind, c.change]).sort()).toEqual([['devices', 'changed'], ['texts', 'added']]);
    expect(compare.json.pages).toHaveLength(1);
    expect((await (await project(ctx)).admin.req('GET', `${p.url}/compare?from=${version}&to=current`)).status).toBe(404);

    expect((await reader.req('POST', `${p.url}/snapshots/${version}/restore`, {})).status).toBe(403);
    // Schrank 2 ist freigegeben und bleibt, wie er ist.
    const made = await p.submit(p.admin, p.s2.id);
    expect((await p.admin.req('POST', `${p.url}/revisions/${made.json.id}/approve`)).status).toBe(200);
    expect((await editor.req('POST', `${p.url}/snapshots/${version}/restore`, { locationId: p.s2.id })).status).toBe(409);
    const restored = await editor.req('POST', `${p.url}/snapshots/${version}/restore`, {});
    expect([restored.status, restored.json.skipped]).toEqual([200, [p.s2.id]]);
    expect(tag(await p.server(`p/${p.id}/loc/${p.s1.id}`), p.s1.deviceId)).toBe('-F1');
    expect(texts(await p.server(`p/${p.id}/page/${p.s1.pageId}`))).toEqual(['Text +S1']);
    expect(tag(await p.server(`p/${p.id}/loc/${p.s2.id}`), p.s2.deviceId)).toBe('-F8');
    // Vorher entsteht ein Versionsstand, und die Änderung steht im Protokoll mit dem Benutzer.
    const versions = (await editor.req('GET', `${p.url}/review`)).json.versions;
    expect(versions[0].label).toContain('Vor Wiederherstellung');
    await until(async () => ((await editor.req('GET', `${p.url}/changes`)).json as Change[]).some((r) => r.userName?.startsWith('editor') && r.entries.some((e) => e.kind === 'texts')));
    await until(() => tag(p.s1.loc.doc, p.s1.deviceId) === '-F1');
  });
});
