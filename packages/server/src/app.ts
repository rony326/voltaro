import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { WebSocketServer, type WebSocket } from 'ws';
import { sql } from 'kysely';
import { z } from 'zod';
import {
  APP, can, CSP, DOC_PARTS, indexDocName, libraryFile, libraryFileSchema, symbolSchema, emptyProjectDocs, FILE_LIMITS, isId, newProjectIndex, ProjectFileError, readIndex, readProjectFile, ROLES, writeProjectFile,
  type Permission, type Role,
} from '@voltaro/shared';
import { AuthService, csrfMatches, type AuthSession } from './auth';
import { Collab } from './collab';
import type { Config } from './config';
import { LibraryService } from './libraries';
import { oidcRoutes } from './oidc';
import { MAX_SHEETS } from './pdf-document';
import { PdfService } from './pdf-service';
import { createProject } from './projects';
import { audit, type Db } from './db';
import { forbidden, HttpError, notFound } from './errors';
import { ReviewService } from './review';
import { reviewRoutes } from './review-routes';
import { qrCodes } from './qr';
import { ShareService } from './share';
import { shareRoutes } from './share-routes';
import { toProjectDocs } from './state';

declare module 'fastify' {
  interface FastifyRequest { auth: AuthSession | null }
}

export interface App {
  http: FastifyInstance; collab: Collab; auth: AuthService; close: () => Promise<void>; databaseUrl: string;
  /** Alle Endpunkte als `VERB /pfad`, für den Nachweis der Rollenprüfung. */
  routes: string[];
}

export async function buildApp(config: Config, db: Db, options: { storeDebounce?: number; logStream?: NodeJS.WritableStream } = {}): Promise<App> {
  const http = Fastify({ logger: {
    level: config.LOG_LEVEL, ...(options.logStream ? { stream: options.logStream } : {}),
    // Das Token des Freigabelinks steht in der Adresse und gehört nie ins Protokoll.
    serializers: { req: (req: { method?: string; url?: string; host?: string; ip?: string; socket?: { remotePort?: number | undefined } }): Record<string, unknown> => ({ method: req.method, url: req.url?.replace(/^\/s\/[^?#]*/i, '/s/***'), host: req.host, remoteAddress: req.ip, remotePort: req.socket?.remotePort }) },
  }, trustProxy: (_address: string, hop: number) => hop < config.TRUST_PROXY_HOPS, bodyLimit: 1024 * 1024 });
  const auth = new AuthService(db, config);
  const collab = new Collab(db, auth, (message, err) => http.log.error({ err }, message), options.storeDebounce);
  const pdf = new PdfService(collab);
  const libraries = new LibraryService(db);
  const cookieName = `${APP.id}_session`;
  const routes: string[] = [];
  http.addHook('onRoute', (route) => { for (const method of [route.method].flat()) if (method !== 'HEAD') routes.push(`${method} ${route.url}`); });
  const password = z.string().min(config.PASSWORD_MIN_LENGTH).max(200);

  await http.register(cookie);
  await http.register(rateLimit, { global: false });
  http.decorateRequest('auth', null);
  http.addContentTypeParser('application/zip', { parseAs: 'buffer', bodyLimit: FILE_LIMITS.zipBytes }, (_req, body, done) => done(null, body));

  http.addHook('onRequest', async (req, reply) => {
    reply.headers({ 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' });
    req.auth = await auth.session(req.cookies[cookieName]);
  });
  // Standard ist «verweigert»: Nur ausdrücklich öffentliche Routen gehen ohne Sitzung.
  http.addHook('preHandler', (req, _reply, done) => {
    if (req.is404) return done();
    const isPublic = (req.routeOptions.config as { public?: boolean }).public === true;
    if (!['GET', 'HEAD'].includes(req.method)) {
      const origin = req.headers.origin;
      if (origin !== undefined && origin !== config.PUBLIC_ORIGIN) return done(new HttpError(403, 'origin', 'Ungültige Herkunft der Anfrage.'));
      if (!isPublic && req.auth && !csrfMatches(req.auth.csrf, req.headers['x-csrf-token'])) return done(new HttpError(403, 'csrf', 'Sicherheitsprüfung fehlgeschlagen. Bitte neu laden.'));
    }
    if (!isPublic && !req.auth) return done(new HttpError(401, 'unauthenticated', 'Bitte anmelden.'));
    done();
  });
  // Der Standard-404 schreibt die Adresse ins Protokoll; bei `/s/<token>/` wäre das Token darin.
  http.setNotFoundHandler((_req, reply) => reply.code(notFound().status).send({ code: 'not-found', message: notFound().message }));
  http.setErrorHandler((error: Error & { statusCode?: number; status?: number; code?: string }, req, reply) => {
    if (error instanceof HttpError) return reply.code(error.status).send({ code: error.code, message: error.message });
    if (error instanceof z.ZodError) return reply.code(400).send({ code: 'invalid', message: z.prettifyError(error) });
    if (error instanceof ProjectFileError) return reply.code(422).send({ code: 'project-file', message: error.message });
    if (error.statusCode === 429) return reply.code(429).send({ code: 'rate-limit', message: 'Zu viele Versuche. Bitte später erneut.' });
    if (error.statusCode && error.statusCode < 500) return reply.code(error.statusCode).send({ code: 'bad-request', message: 'Ungültige Anfrage.' });
    req.log.error({ err: error }, 'Unerwarteter Fehler');
    return reply.code(500).send({ code: 'internal', message: 'Interner Fehler.' });
  });

  const user = (req: FastifyRequest) => { if (!req.auth) throw new HttpError(401, 'unauthenticated', 'Bitte anmelden.'); return req.auth.user; };
  const requireSystemAdmin = (req: FastifyRequest) => { if (!user(req).isSystemAdmin) throw forbidden(); };
  /** Nicht-Mitglieder erhalten 404, damit Projekte nicht erratbar sind. */
  async function requireProject(req: FastifyRequest, permission: Permission): Promise<{ projectId: string; role: Role }> {
    const projectId = (req.params as { id?: string }).id;
    if (!isId(projectId)) throw notFound();
    const role = await auth.role(user(req).id, projectId);
    if (!role) throw notFound();
    if (!can(role, permission)) throw forbidden();
    return { projectId, role };
  }
  const setCookie = (reply: FastifyReply, token: string) =>
    reply.setCookie(cookieName, token, { httpOnly: true, secure: config.COOKIE_SECURE, sameSite: 'lax', path: '/', maxAge: Math.floor(config.SESSION_TTL_HOURS * 3600) });
  const me = (s: AuthSession) => ({ user: s.user, csrf: s.csrf, passwordMinLength: config.PASSWORD_MIN_LENGTH });

  http.get('/api/health', { config: { public: true } }, async (_req, reply) => {
    try {
      await sql`select 1`.execute(db);
      if (collab.store.failures > 0) throw new Error('Speichern gestört');
      return { ok: true };
    } catch { return reply.code(503).send({ ok: false }); }
  });

  http.post('/api/login', { config: { public: true, rateLimit: { max: config.LOGIN_MAX_PER_IP, timeWindow: '5 minutes' } } }, async (req, reply) => {
    const body = z.object({ email: z.string().max(200), password: z.string().max(200) }).parse(req.body);
    const result = await auth.login(body.email, body.password);
    if (!result) throw new HttpError(401, 'login-failed', 'E-Mail oder Passwort ist falsch, oder das Konto ist vorübergehend gesperrt.');
    setCookie(reply, result.token);
    return me(result.session);
  });
  http.post('/api/logout', async (req, reply) => {
    const { idHash } = req.auth!;
    await auth.logout(idHash);
    collab.disconnect((c) => c.idHash.equals(idHash));
    reply.clearCookie(cookieName, { path: '/' });
    return { ok: true };
  });
  http.get('/api/me', (req) => Promise.resolve(me(req.auth!)));
  http.post('/api/me/password', { config: { rateLimit: { max: 10, timeWindow: '5 minutes' } } }, async (req) => {
    const body = z.object({ current: z.string().max(200), next: password }).parse(req.body);
    if (!(await auth.verifyPassword(user(req).id, body.current))) throw new HttpError(403, 'password', 'Das bisherige Passwort ist falsch.');
    const keep = req.auth!.idHash;
    await auth.setPassword(user(req).id, body.next, keep);
    collab.disconnect((c) => c.user.id === user(req).id && !c.idHash.equals(keep));
    return { ok: true };
  });

  http.get('/api/users', async (req) => {
    requireSystemAdmin(req);
    return db.selectFrom('users').select(['id', 'email', 'display_name as displayName', 'is_system_admin as isSystemAdmin', 'disabled_at as disabledAt']).select((eb) => eb('oidc_subject', 'is not', null).as('oidcLinked')).orderBy('email').execute();
  });
  http.post('/api/users', async (req, reply) => {
    requireSystemAdmin(req);
    const body = z.object({ email: z.email().max(200), displayName: z.string().trim().min(1).max(100), password, isSystemAdmin: z.boolean().default(false) }).parse(req.body);
    const exists = await db.selectFrom('users').select('id').where('email', '=', body.email.toLowerCase()).executeTakeFirst();
    if (exists) throw new HttpError(409, 'exists', 'Dieses Konto gibt es schon.');
    const id = await auth.createUser(body);
    await audit(db, user(req).id, 'user.created', { id });
    return reply.code(201).send({ id });
  });
  http.patch('/api/users/:id', async (req) => {
    requireSystemAdmin(req);
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const body = z.object({ disabled: z.boolean().optional(), password: password.optional(), oidcUnlink: z.boolean().optional() }).parse(req.body);
    if (id === user(req).id) throw new HttpError(409, 'self', 'Das eigene Konto lässt sich hier nicht ändern.');
    const found = await db.selectFrom('users').select('id').where('id', '=', id).executeTakeFirst();
    if (!found) throw notFound();
    if (body.password) await auth.setPassword(id, body.password);
    if (body.disabled !== undefined) {
      await db.updateTable('users').set({ disabled_at: body.disabled ? new Date() : null }).where('id', '=', id).execute();
      if (body.disabled) await db.deleteFrom('session').where('user_id', '=', id).execute();
      await audit(db, user(req).id, body.disabled ? 'user.disabled' : 'user.enabled', { id });
    }
    if (body.oidcUnlink) {
      await db.updateTable('users').set({ oidc_issuer: null, oidc_subject: null }).where('id', '=', id).execute();
      await db.deleteFrom('session').where('user_id', '=', id).execute();
      await audit(db, user(req).id, 'oidc.unlinked', { id });
    }
    if (body.password || body.disabled || body.oidcUnlink) collab.disconnect((c) => c.user.id === id);
    return { ok: true };
  });

  http.get('/api/projects', (req) =>
    db.selectFrom('project').innerJoin('project_member', 'project_member.project_id', 'project.id')
      .select(['project.id', 'project.name', 'project.offline_allowed as offlineAllowed', 'project_member.role'])
      .where('project_member.user_id', '=', user(req).id).where('project.deleted_at', 'is', null).orderBy('project.name').execute());

  const projectName = z.string().trim().min(1).max(200);
  const attachment = (name: string, extension: string) =>
    `attachment; filename*=UTF-8''${encodeURIComponent(name.replace(/[^\p{L}\p{N} ._-]/gu, '_'))}.${extension}`;
  http.post('/api/projects', async (req, reply) => {
    const body = z.object({ name: projectName }).parse(req.body);
    return reply.code(201).send({ id: await createProject(db, body.name, user(req).id, emptyProjectDocs(newProjectIndex())) });
  });
  http.post('/api/projects/import', { bodyLimit: FILE_LIMITS.zipBytes }, async (req, reply) => {
    if (!Buffer.isBuffer(req.body)) throw new HttpError(415, 'type', 'Erwartet wird eine Projektdatei.');
    const file = readProjectFile(new Uint8Array(req.body));
    return reply.code(201).send({ id: await createProject(db, file.projectName, user(req).id, file.docs) });
  });
  http.patch('/api/projects/:id', async (req) => {
    const { projectId } = await requireProject(req, 'manage');
    const body = z.object({ name: projectName.optional(), offlineAllowed: z.boolean().optional() }).parse(req.body);
    const set = { ...(body.name ? { name: body.name } : {}), ...(body.offlineAllowed !== undefined ? { offline_allowed: body.offlineAllowed } : {}) };
    if (Object.keys(set).length) await db.updateTable('project').set(set).where('id', '=', projectId).execute();
    return { ok: true };
  });
  http.delete('/api/projects/:id', async (req) => {
    const { projectId } = await requireProject(req, 'manage');
    await db.updateTable('project').set({ deleted_at: new Date() }).where('id', '=', projectId).execute();
    await audit(db, user(req).id, 'project.deleted', { id: projectId });
    collab.disconnect((_c, p) => p === projectId);
    return { ok: true };
  });
  http.get('/api/projects/:id/export', async (req, reply) => {
    const { projectId } = await requireProject(req, 'read');
    const project = await db.selectFrom('project').select('name').where('id', '=', projectId).executeTakeFirstOrThrow();
    const docs = toProjectDocs(await collab.snapshotProject(projectId));
    const bytes = writeProjectFile(docs, project.name, new Date());
    return reply.type('application/zip').header('content-disposition', attachment(project.name, APP.fileExtension)).send(Buffer.from(bytes));
  });
  http.get('/api/projects/:id/pdf', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { projectId, role } = await requireProject(req, 'read');
    const list = z.string().max(8000).transform((v) => v.split(','));
    const ids = list.pipe(z.array(z.uuid()).min(1).max(200));
    const flag = z.literal('1').transform(() => true);
    const query = z.object({
      page: z.uuid().optional(), pages: ids.optional(), location: z.uuid().optional(), locations: ids.optional(), strip: z.uuid().optional(),
      legend: z.string().regex(/^[0-9a-z-]{1,64}$/).optional(), parts: list.pipe(z.array(z.enum(DOC_PARTS)).min(1)).optional(), blackWhite: flag.optional(), controlMark: flag.optional(),
    }).strict().parse(req.query);
    const pages = query.page ? [query.page] : query.pages;
    const locations = query.location ? [query.location] : query.locations;
    const project = await db.selectFrom('project').select('name').where('id', '=', projectId).executeTakeFirstOrThrow();
    // Das Token ist geheim: Nur Bearbeiter und Admins bekommen den Code des Freigabelinks; eine eigene Adresse setzt der PDF-Erzeuger für alle ein.
    const qr = can(role, 'edit') ? await qrCodes(share, config.PUBLIC_ORIGIN, projectId, locations) : {};
    const result = await pdf.export(projectId, project.name, {
      ...(Object.keys(qr).length ? { qr } : {}),
      ...(pages ? { pages } : {}), ...(locations ? { locations } : {}), ...(query.strip ? { strip: query.strip } : {}), ...(query.legend ? { legend: query.legend } : {}),
      ...(query.parts ? { parts: query.parts } : {}), ...(query.blackWhite ? { blackWhite: true } : {}), ...(query.controlMark ? { controlMark: true } : {}),
    });
    if (result === 'empty') throw new HttpError(404, 'no-pages', 'Es gibt keine Seite zum Exportieren.');
    if (result === 'too-large') throw new HttpError(413, 'too-many-pages', `Höchstens ${MAX_SHEETS} Blätter je Export. Bitte weniger Schränke wählen.`);
    if (result === 'busy') throw new HttpError(429, 'busy', 'Es laufen bereits Exporte. Bitte kurz warten.');
    return reply.type('application/pdf').header('content-disposition', attachment(project.name, 'pdf')).send(result);
  });
  http.get('/api/projects/:id/changes', async (req) => {
    const { projectId } = await requireProject(req, 'read');
    const { before } = z.object({ before: z.string().regex(/^\d{1,18}$/).optional() }).parse(req.query);
    let query = db.selectFrom('change_log').leftJoin('users', 'users.id', 'change_log.user_id')
      .select(['change_log.id', 'change_log.at', 'change_log.entries', 'users.display_name as userName']).where('change_log.project_id', '=', projectId);
    if (before) query = query.where('change_log.id', '<', before);
    return query.orderBy('change_log.id', 'desc').limit(100).execute();
  });

  http.get('/api/projects/:id/members', async (req) => {
    const { projectId } = await requireProject(req, 'read');
    return db.selectFrom('project_member').innerJoin('users', 'users.id', 'project_member.user_id')
      .select(['users.id', 'users.display_name as displayName', 'users.email', 'project_member.role']).where('project_member.project_id', '=', projectId).orderBy('users.email').execute();
  });
  async function changeMembers(projectId: string, change: (tx: Parameters<Parameters<ReturnType<Db['transaction']>['execute']>[0]>[0]) => Promise<void>) {
    await db.transaction().execute(async (tx) => {
      await tx.selectFrom('project').select('id').where('id', '=', projectId).forUpdate().execute();
      await change(tx);
      const admins = await tx.selectFrom('project_member').select('user_id').where('project_id', '=', projectId).where('role', '=', 'admin').execute();
      if (admins.length === 0) throw new HttpError(409, 'last-admin', 'Das Projekt braucht mindestens einen Admin.');
    });
  }
  http.put('/api/projects/:id/members', async (req) => {
    const { projectId } = await requireProject(req, 'manage');
    const body = z.object({ email: z.email().max(200), role: z.enum(ROLES) }).parse(req.body);
    const target = await db.selectFrom('users').select('id').where('email', '=', body.email.toLowerCase()).where('disabled_at', 'is', null).executeTakeFirst();
    if (!target) throw new HttpError(404, 'user-not-found', 'Dieses Konto gibt es nicht.');
    await changeMembers(projectId, async (tx) => {
      await tx.insertInto('project_member').values({ project_id: projectId, user_id: target.id, role: body.role })
        .onConflict((c) => c.columns(['project_id', 'user_id']).doUpdateSet({ role: body.role })).execute();
    });
    await audit(db, user(req).id, 'member.set', { projectId, userId: target.id, role: body.role });
    collab.disconnect((c, p) => p === projectId && c.user.id === target.id);
    return { ok: true };
  });
  http.delete('/api/projects/:id/members/:userId', async (req) => {
    const { projectId } = await requireProject(req, 'manage');
    const { userId } = z.object({ userId: z.uuid() }).parse(req.params);
    await changeMembers(projectId, async (tx) => { await tx.deleteFrom('project_member').where('project_id', '=', projectId).where('user_id', '=', userId).execute(); });
    await audit(db, user(req).id, 'member.removed', { projectId, userId });
    collab.disconnect((c, p) => p === projectId && c.user.id === userId);
    return { ok: true };
  });

  oidcRoutes(http, config, db, auth, (reply, token) => { void setCookie(reply, token); });
  const locationName = async (projectId: string, locationId: string) => {
    const location = readIndex(await collab.snapshot(indexDocName(projectId))).locations.get(locationId);
    return location && !location.deleted ? location.name.value || location.tag.value : null;
  };
  const share = new ShareService(db, locationName);
  reviewRoutes(http, { db, collab, review: new ReviewService(db, collab, pdf, share, config.PUBLIC_ORIGIN), requireProject, attachment });
  shareRoutes(http, { share, origin: config.PUBLIC_ORIGIN, requireProject, attachment, locationName });

  // -------------------------------------------------------------- Bibliotheken
  /** Globale Bibliotheken ändern nur Systemadministratoren, Projektbibliotheken wer das Projekt bearbeiten darf. */
  async function requireProjectRight(req: FastifyRequest, projectId: string | null, permission: 'read' | 'edit'): Promise<void> {
    if (!projectId) { if (permission === 'edit') requireSystemAdmin(req); else user(req); return; }
    const role = await auth.role(user(req).id, projectId);
    if (!role) throw notFound();
    if (!can(role, permission)) throw forbidden();
  }
  async function requireLibrary(req: FastifyRequest, permission: 'read' | 'edit') {
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const library = await libraries.find(id);
    if (!library) throw notFound();
    await requireProjectRight(req, library.project_id, permission);
    return library;
  }
  const projectQuery = z.object({ project: z.uuid().optional() }).strict();
  const libraryName = z.string().trim().min(1).max(100);
  const LIBRARY_BYTES = 50 * 1024 * 1024;

  http.get('/api/libraries', async (req) => {
    const { project = null } = projectQuery.parse(req.query);
    await requireProjectRight(req, project, 'read');
    return libraries.list(project);
  });
  http.post('/api/libraries', async (req, reply) => {
    const body = z.object({ name: libraryName, project: z.uuid().optional() }).parse(req.body);
    await requireProjectRight(req, body.project ?? null, 'edit');
    return reply.code(201).send({ id: await libraries.create({ name: body.name, projectId: body.project ?? null, source: 'eigen' }) });
  });
  http.post('/api/libraries/import', { bodyLimit: LIBRARY_BYTES }, async (req, reply) => {
    const { project = null } = projectQuery.parse(req.query);
    await requireProjectRight(req, project, 'edit');
    const file = libraryFileSchema.safeParse(req.body);
    if (!file.success) throw new HttpError(422, 'library-file', 'Die Datei ist keine gültige Bibliothek.');
    return reply.code(201).send({ id: await libraries.create({ name: file.data.name, projectId: project, source: 'Datei', symbols: file.data.symbols }) });
  });
  http.delete('/api/libraries/:id', async (req) => {
    const library = await requireLibrary(req, 'edit');
    await libraries.remove(library.id);
    await audit(db, user(req).id, 'library.deleted', { id: library.id, name: library.name });
    return { ok: true };
  });
  http.get('/api/libraries/:id/symbols', async (req) => {
    const library = await requireLibrary(req, 'read');
    const query = z.object({ q: z.string().max(200).optional(), category: z.string().max(200).optional(), offset: z.coerce.number().int().min(0).max(1_000_000).default(0) }).parse(req.query);
    return libraries.search(library.id, query);
  });
  http.get('/api/libraries/:id/categories', async (req) => libraries.categories((await requireLibrary(req, 'read')).id));
  http.get('/api/libraries/:id/report', async (req) => ({ report: (await requireLibrary(req, 'read')).report }));
  http.get('/api/libraries/:id/export', async (req, reply) => {
    const library = await requireLibrary(req, 'read');
    return reply.header('content-disposition', attachment(library.name, 'json')).send(libraryFile(library.name, await libraries.all(library.id)));
  });
  http.put('/api/libraries/:id/symbols', async (req) => {
    const library = await requireLibrary(req, 'edit');
    const symbol = symbolSchema.safeParse(req.body);
    if (!symbol.success) throw new HttpError(422, 'symbol', 'Das Symbol ist unvollständig oder ungültig.');
    return { version: await libraries.save(library.id, symbol.data) };
  });
  http.delete('/api/libraries/:id/symbols', async (req) => {
    const library = await requireLibrary(req, 'edit');
    const { symbol } = z.object({ symbol: z.string().max(100) }).parse(req.query);
    await libraries.removeSymbol(library.id, symbol);
    return { ok: true };
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 * 1024 });
  http.server.on('upgrade', (req, socket, head) => {
    void (async () => {
      const reject = (status: string) => { socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`); socket.destroy(); };
      if (new URL(req.url ?? '/', 'http://x').pathname !== '/ws') return reject('404 Not Found');
      if (req.headers.origin !== config.PUBLIC_ORIGIN) return reject('403 Forbidden');
      const session = await auth.session(http.parseCookie(req.headers.cookie ?? '')[cookieName]);
      if (!session) return reject('401 Unauthorized');
      wss.handleUpgrade(req, socket, head, (ws: WebSocket) => {
        const request = new Request(new URL(req.url ?? '/', config.PUBLIC_ORIGIN), { headers: { origin: config.PUBLIC_ORIGIN } });
        const client = collab.hocuspocus.handleConnection(ws, request, { user: session.user, idHash: session.idHash });
        ws.on('message', (data: Buffer) => client.handleMessage(new Uint8Array(data)));
        ws.on('close', (code, reason) => client.handleClose({ code, reason: reason.toString() }));
        ws.on('error', () => ws.terminate());
      });
    })().catch((err: unknown) => { http.log.error({ err }, 'WebSocket-Aufbau fehlgeschlagen'); socket.destroy(); });
  });

  return {
    http, collab, auth, routes, databaseUrl: config.DATABASE_URL,
    close: async () => {
      await collab.close();
      for (const c of wss.clients) c.terminate();
      await http.close();
    },
  };
}
