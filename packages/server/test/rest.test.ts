import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createPlant, readIndex, readProjectFile, sortedWireColors, WIRE_COLOR_TEMPLATE } from '@voltaro/shared';
import { Client, newUser, ORIGIN, PASSWORD, project, start, type Ctx } from './helpers';

let ctx: Ctx;
beforeAll(async () => { ctx = await start(); });
afterAll(() => ctx.stop());

describe('Anmeldung', () => {
  it('speichert Argon2id und nie das Sitzungs-Token im Klartext', async () => {
    const c = await newUser(ctx, 'hash@t.ch');
    const row = await ctx.db.selectFrom('users').select('password_hash').where('email', '=', 'hash@t.ch').executeTakeFirstOrThrow();
    expect(row.password_hash).toMatch(/^\$argon2id\$/);
    const sessions = await ctx.db.selectFrom('session').select('id_hash').execute();
    expect(sessions.some((s) => c.cookie.includes(s.id_hash.toString('base64url')))).toBe(false);
  });
  it('vergibt den ersten Konten unterschiedliche Farben', async () => {
    const own = await start();
    for (let i = 0; i < 8; i++) await newUser(own, `f${i}@t.ch`);
    const rows = await own.db.selectFrom('users').select('color').execute();
    expect(new Set(rows.map((r) => r.color)).size).toBe(8);
    await own.stop();
  });
  it('setzt ein HttpOnly-Cookie mit SameSite', async () => {
    const r = await new Client(ctx).login('hash@t.ch');
    expect(r.headers.get('set-cookie')).toMatch(/HttpOnly.*SameSite=Lax/i);
  });
  it('antwortet bei unbekanntem Konto und falschem Passwort gleich', async () => {
    const a = await new Client(ctx).login('gibtsnicht@t.ch', 'x');
    const b = await new Client(ctx).login('hash@t.ch', 'x');
    expect([a.status, a.json]).toEqual([b.status, b.json]);
    expect(a.status).toBe(401);
  });
  it('sperrt nach wiederholten Fehlversuchen, auch parallelen', async () => {
    await newUser(ctx, 'lock@t.ch');
    await Promise.all(Array.from({ length: 8 }, () => new Client(ctx).login('lock@t.ch', 'falsch')));
    expect((await new Client(ctx).login('lock@t.ch', PASSWORD)).status).toBe(401);
  });
  it('lehnt schreibende Anfragen ohne CSRF-Token oder mit fremder Herkunft ab', async () => {
    const c = await newUser(ctx, 'csrf@t.ch');
    expect((await c.req('POST', '/api/projects', { name: 'x' }, { 'x-csrf-token': 'falsch' })).status).toBe(403);
    expect((await c.req('POST', '/api/projects', { name: 'x' }, { origin: 'https://boese.test' })).status).toBe(403);
    expect((await c.req('POST', '/api/projects', { name: 'x' })).status).toBe(201);
  });
  it('beendet die Sitzung beim Abmelden und beim Sperren', async () => {
    const c = await newUser(ctx, 'out@t.ch');
    await c.req('POST', '/api/logout');
    expect((await c.req('GET', '/api/me')).status).toBe(401);
    const sys = await newUser(ctx, 'sys@t.ch', true);
    const d = await newUser(ctx, 'weg@t.ch');
    expect((await sys.req('PATCH', `/api/users/${d.userId}`, { disabled: true })).status).toBe(200);
    expect((await d.req('GET', '/api/me')).status).toBe(401);
    expect((await d.login('weg@t.ch')).status).toBe(401);
  });
  it('beendet bei Passwortwechsel alle anderen Sitzungen', async () => {
    const a = await newUser(ctx, 'pw@t.ch');
    const b = new Client(ctx);
    await b.login('pw@t.ch');
    expect((await a.req('POST', '/api/me/password', { current: 'falsch', next: 'neues langes passwort' })).status).toBe(403);
    expect((await a.req('POST', '/api/me/password', { current: PASSWORD, next: 'kurz' })).status).toBe(400);
    expect((await a.req('POST', '/api/me/password', { current: PASSWORD, next: 'neues langes passwort' })).status).toBe(200);
    expect((await a.req('GET', '/api/me')).status).toBe(200);
    expect((await b.req('GET', '/api/me')).status).toBe(401);
  });
  it('verlangt auf allen Routen ausser Login und Health eine Sitzung', async () => {
    const anon = new Client(ctx);
    for (const [m, p] of [['GET', '/api/me'], ['GET', '/api/projects'], ['POST', '/api/projects'], ['GET', '/api/users'], ['POST', '/api/projects/import'], ['POST', '/api/logout']] as const)
      expect((await anon.req(m, p, m === 'POST' ? {} : undefined)).status, p).toBe(401);
    expect((await anon.req('GET', '/api/health')).status).toBe(200);
  });
});

describe('Rollenmatrix', () => {
  const id = '00000000-0000-4000-8000-000000000000';
  const routes: { m: string; p: string; body?: unknown; allowed: string[] }[] = [
    { m: 'GET', p: '/members', allowed: ['admin', 'editor', 'reviewer', 'reader'] },
    { m: 'GET', p: '/changes', allowed: ['admin', 'editor', 'reviewer', 'reader'] },
    { m: 'GET', p: '/export', allowed: ['admin', 'editor', 'reviewer', 'reader'] },
    { m: 'GET', p: '/pdf', allowed: ['admin', 'editor', 'reviewer', 'reader'] },
    { m: 'PATCH', p: '', body: { name: 'N' }, allowed: ['admin'] },
    { m: 'PUT', p: '/members', body: { email: 'hash@t.ch', role: 'reader' }, allowed: ['admin'] },
    { m: 'DELETE', p: `/members/${id}`, allowed: ['admin'] },
    { m: 'DELETE', p: '', allowed: [] },
  ];
  it('gilt für jede Projektroute, Aussenstehende und Systemadmins sehen 404', async () => {
    const p = await project(ctx);
    const clients: Record<string, Client> = { admin: p.admin };
    for (const role of ['editor', 'reviewer', 'reader'] as const) clients[role] = await p.member(role);
    clients.fremd = await newUser(ctx, 'fremd@t.ch');
    clients.system = await newUser(ctx, 'sys2@t.ch', true);
    for (const r of routes) for (const [role, c] of Object.entries(clients)) {
      if (role === 'admin' && r.allowed.length === 0) continue;
      const res = await c.req(r.m, `/api/projects/${p.id}${r.p}`, r.body);
      // Das leere Projekt hat keine Seite: Berechtigte erhalten dort 404 mit eigenem Code.
      if (r.p === '/pdf' && r.allowed.includes(role)) { expect(res.json.code).toBe('no-pages'); continue; }
      const expected = r.allowed.includes(role) ? 200 : role === 'fremd' || role === 'system' ? 404 : 403;
      expect(res.status, `${role} ${r.m} ${r.p}`).toBe(expected);
    }
    expect((await p.admin.req('DELETE', `/api/projects/${p.id}`)).status).toBe(200);
    expect((await p.admin.req('GET', `/api/projects/${p.id}/members`)).status).toBe(404);
  });
  it('Kontoverwaltung nur für Systemadmins', async () => {
    const c = await newUser(ctx, 'normal@t.ch');
    for (const [m, u, b] of [['GET', '/api/users'], ['POST', '/api/users', {}], ['PATCH', `/api/users/${id}`, {}]] as const) expect((await c.req(m, u, b)).status).toBe(403);
  });
  it('behält immer einen Admin', async () => {
    const p = await project(ctx);
    expect((await p.admin.req('DELETE', `/api/projects/${p.id}/members/${p.admin.userId}`)).status).toBe(409);
    const email = (await p.admin.req('GET', '/api/me')).json.user.email as string;
    expect((await p.admin.req('PUT', `/api/projects/${p.id}/members`, { email, role: 'reader' })).status).toBe(409);
    expect((await p.admin.req('GET', `/api/projects/${p.id}/members`)).json[0].role).toBe('admin');
  });
});

describe('Export und Import', () => {
  it('enthält den laufenden Stand und lässt sich einlesen', async () => {
    const p = await project(ctx);
    const s = p.admin.open(p.id);
    await expect.poll(() => s.state.synced).toBe(true);
    // Ein neues Projekt bringt die Vorlage der Farbtabelle mit.
    expect(sortedWireColors(readIndex(s.doc)).map((c) => c.code.value)).toEqual(WIRE_COLOR_TEMPLATE.map((c) => c.code));
    createPlant(s.doc, { userId: p.admin.userId, now: Date.now }, { tag: '=A1', name: 'Halle' });
    await expect.poll(async () => readIndex(readProjectFile(new Uint8Array((await p.admin.req('GET', `/api/projects/${p.id}/export`)).buffer)).docs.index).plants.size).toBe(1);
    const file = await p.admin.req('GET', `/api/projects/${p.id}/export`);
    const imported = await p.admin.req('POST', '/api/projects/import', new Uint8Array(file.buffer), { 'content-type': 'application/zip' });
    expect(imported.status).toBe(201);
    const t = p.admin.open(imported.json.id as string, new Y.Doc());
    await expect.poll(() => readIndex(t.doc).plants.size).toBe(1);
    s.close(); t.close();
  });
  it('meldet defekte Dateien verständlich', async () => {
    const c = await newUser(ctx, 'imp@t.ch');
    const r = await c.req('POST', '/api/projects/import', new Uint8Array([1, 2]), { 'content-type': 'application/zip' });
    expect([r.status, r.json.message]).toEqual([422, 'Die Datei ist kein gültiges Projektarchiv.']);
  });
  it('setzt Sicherheitsheader', async () => {
    const r = await new Client(ctx).req('GET', '/api/health', undefined, { origin: ORIGIN });
    expect(r.headers.get('content-security-policy')).toContain("default-src 'self'");
  });
});
