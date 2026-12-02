/** Vollständige Rollenmatrix: Jede Route steht hier mit der verlangten Berechtigung. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { can, newId, ROLES, type Permission, type Role } from '@voltaro/shared';
import { Client, newUser, project, start, type Ctx } from './helpers';

/** `public`: ohne Anmeldung. `session`: jedes Konto. `sysadmin`. Sonst die Projektberechtigung. */
type Rule = 'public' | 'session' | 'sysadmin' | Permission;
const RULES: Record<string, Rule> = {
  'GET /api/health': 'public',
  'POST /api/login': 'public',
  'GET /api/auth/options': 'public',
  'GET /api/oidc/start': 'public',
  'GET /api/oidc/callback': 'public',
  'POST /api/logout': 'session',
  'GET /api/me': 'session',
  'POST /api/me/password': 'session',
  'GET /api/users': 'sysadmin',
  'POST /api/users': 'sysadmin',
  'PATCH /api/users/:id': 'sysadmin',
  'GET /api/projects': 'session',
  'POST /api/projects': 'session',
  'POST /api/projects/import': 'session',
  'GET /api/projects/:id/export': 'read',
  'GET /api/projects/:id/pdf': 'read',
  'GET /api/projects/:id/changes': 'read',
  'GET /api/projects/:id/members': 'read',
  'PUT /api/projects/:id/members': 'manage',
  'DELETE /api/projects/:id/members/:userId': 'manage',
  'GET /api/projects/:id/comments': 'read',
  'POST /api/projects/:id/comments': 'comment',
  'PATCH /api/projects/:id/comments/:commentId': 'comment',
  'GET /api/projects/:id/review': 'read',
  'POST /api/projects/:id/versions': 'edit',
  'POST /api/projects/:id/revisions': 'edit',
  'POST /api/projects/:id/revisions/:revisionId/approve': 'approve',
  'POST /api/projects/:id/revisions/:revisionId/reject': 'approve',
  'POST /api/projects/:id/locations/:locationId/reopen': 'edit',
  'GET /api/projects/:id/snapshots/:snapshotId/file': 'read',
  'GET /api/projects/:id/snapshots/:snapshotId/pdf': 'read',
  'POST /api/projects/:id/snapshots/:snapshotId/restore': 'edit',
  'GET /api/projects/:id/compare': 'read',
  'POST /api/projects/:id/locations/:locationId/share-link': 'edit',
  'GET /api/projects/:id/locations/:locationId/share-link': 'edit',
  'DELETE /api/projects/:id/locations/:locationId/share-link': 'edit',
  'GET /s/:token': 'public',
  'PATCH /api/projects/:id': 'manage',
  // Bibliotheken eines Projekts; globale prüft libraries.test.ts.
  'GET /api/libraries': 'read',
  'POST /api/libraries': 'edit',
  'POST /api/libraries/import': 'edit',
  'GET /api/libraries/:id/symbols': 'read',
  'GET /api/libraries/:id/categories': 'read',
  'GET /api/libraries/:id/report': 'read',
  'GET /api/libraries/:id/export': 'read',
  'PUT /api/libraries/:id/symbols': 'edit',
  'DELETE /api/libraries/:id/symbols': 'edit',
  'DELETE /api/libraries/:id': 'edit',
  // Zuletzt: Danach gibt es das Projekt nicht mehr.
  'DELETE /api/projects/:id': 'manage',
};

let ctx: Ctx;
beforeAll(async () => { ctx = await start(); });
afterAll(() => ctx.stop());

describe('Rollenmatrix', () => {
  it('kennt jede Route', () => {
    expect([...ctx.app.routes].sort()).toEqual(Object.keys(RULES).sort());
  });

  it('wird von jeder Route für jede Rolle eingehalten', async () => {
    const p = await project(ctx);
    const members = new Map<Role, Client>([['admin', p.admin]]);
    for (const role of ROLES) if (role !== 'admin') members.set(role, await p.member(role));
    const outsider = await newUser(ctx, `fremd-${Date.now()}@t.ch`);
    const sysadmin = await newUser(ctx, `chef-${Date.now()}@t.ch`, true);
    const anonymous = new Client(ctx);
    const library = (await p.admin.req('POST', '/api/libraries', { name: 'L', project: p.id })).json.id as string;

    const failures: string[] = [];
    // Reihenfolge der Tabelle: Was das Projekt oder die Bibliothek löscht, kommt zuletzt.
    for (const [route, rule] of Object.entries(RULES)) {
      const [method, pattern] = route.split(' ') as [string, string];
      const isLibrary = pattern.startsWith('/api/libraries');
      let path = pattern.replace(':id', pattern.startsWith('/api/users') ? newId() : isLibrary ? library : p.id).replace(/:\w+/g, () => newId());
      if (pattern === '/api/libraries' && method === 'GET') path += `?project=${p.id}`;
      if (pattern === '/api/libraries/import') path += `?project=${p.id}`;
      const body = pattern === '/api/libraries' && method === 'POST' ? { name: 'X', project: p.id } : method === 'GET' ? undefined : {};
      const call = async (who: Client) => (await who.req(method, path, body)).status;
      const expectStatus = (who: string, status: number, allowed: number[] | 'passes') => {
        // «passes»: Die Berechtigung genügt; Eingabefehler und fehlende Unterobjekte sind erlaubt.
        const ok = allowed === 'passes' ? status !== 401 && status !== 403 && status < 500 : allowed.includes(status);
        if (!ok) failures.push(`${route} als ${who}: ${status}`);
      };
      if (rule === 'public') { expectStatus('anonym', await call(anonymous), [200, 302, 400, 404]); continue; }
      expectStatus('anonym', await call(anonymous), [401]);
      if (pattern === '/api/logout' || pattern === '/api/me/password') continue; // verändern die Testsitzung
      if (rule === 'session') { expectStatus('Konto', await call(outsider), 'passes'); continue; }
      if (rule === 'sysadmin') {
        for (const [role, who] of members) expectStatus(role, await call(who), [403]);
        expectStatus('Systemadmin', await call(sysadmin), 'passes');
        continue;
      }
      // Systemadministratoren haben ohne Mitgliedschaft keinen Zugriff.
      for (const [name, who] of [['fremd', outsider], ['Systemadmin', sysadmin]] as const) expectStatus(name, await call(who), [404]);
      // Verweigertes zuerst, damit erlaubte Löschungen die Prüfung nicht vorwegnehmen.
      for (const [role, who] of members) if (!can(role, rule)) expectStatus(role, await call(who), [403]);
      for (const [role, who] of [...members].reverse()) if (can(role, rule)) {
        const status = await call(who);
        // Nach dem Löschen des Projekts gibt es nichts mehr zu finden.
        expectStatus(role, status, 'passes');
      }
    }
    expect(failures).toEqual([]);
  }, 60_000);
});
