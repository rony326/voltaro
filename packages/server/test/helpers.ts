import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import pg from 'pg';
import { inject } from 'vitest';
import WebSocket from 'ws';
import * as Y from 'yjs';
import { clientToken, indexDocName, type Role } from '@voltaro/shared';
import { buildApp, type App } from '../src/app';
import { loadConfig } from '../src/config';
import { createDb, migrateDb, type Db } from '../src/db';

export const ORIGIN = 'http://app.test';
export const PASSWORD = 'korrektes pferd batterie';
let counter = 0;

export interface Ctx { app: App; db: Db; databaseUrl: string; url: string; port: number; restart: () => Promise<void>; stop: () => Promise<void> }

/** Leere Datenbank ohne Tabellen. */
export async function emptyDatabase(): Promise<string> {
  const base = inject('pgUrl');
  const name = `t_${process.pid}_${Date.now()}_${counter++}`;
  const admin = new pg.Client({ connectionString: `${base}/postgres` });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.end();
  return `${base}/${name}`;
}

export async function start(storeDebounce = 100, env: Record<string, string> = {}): Promise<Ctx> {
  const config = loadConfig({ DATABASE_URL: env.DATABASE_URL ?? (await emptyDatabase()), PUBLIC_ORIGIN: ORIGIN, COOKIE_SECURE: 'false', ARGON2_MEMORY_KIB: '8192', ARGON2_TIME_COST: '1', LOGIN_MAX_PER_IP: '1000', LOG_LEVEL: 'silent', ...env });
  const db = createDb(config.DATABASE_URL);
  await migrateDb(db);
  const ctx = { db, databaseUrl: config.DATABASE_URL } as Ctx;
  const boot = async () => {
    ctx.app = await buildApp(config, db, { storeDebounce });
    await ctx.app.http.listen({ host: '127.0.0.1', port: ctx.port ?? 0 });
    ctx.port = (ctx.app.http.server.address() as { port: number }).port;
    ctx.url = `http://127.0.0.1:${ctx.port}`;
  };
  await boot();
  ctx.restart = async () => { await ctx.app.close(); await boot(); };
  ctx.stop = async () => { await ctx.app.close(); await db.destroy(); };
  return ctx;
}

export class Client {
  cookie = '';
  csrf = '';
  userId = '';
  constructor(readonly ctx: Ctx) {}
  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(this.ctx.url + path, {
      method,
      headers: { cookie: this.cookie, origin: ORIGIN, 'x-csrf-token': this.csrf, ...(body !== undefined && !(body instanceof Uint8Array) ? { 'content-type': 'application/json' } : {}), ...headers },
      ...(body !== undefined ? { body: body instanceof Uint8Array ? Buffer.from(body) : JSON.stringify(body) } : {}),
    });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0]!;
    const buffer = Buffer.from(await res.arrayBuffer());
    let json: any = null;
    try { json = JSON.parse(buffer.toString()); } catch { /* kein JSON */ }
    return { status: res.status, json, buffer, headers: res.headers };
  }
  async login(email: string, password = PASSWORD) {
    const r = await this.req('POST', '/api/login', { email, password });
    if (r.status === 200) { this.csrf = r.json.csrf; this.userId = r.json.user.id; }
    return r;
  }
  open(projectId: string, doc = new Y.Doc(), name = indexDocName(projectId), origin = ORIGIN, token = clientToken()) {
    const { cookie } = this;
    class Socket extends WebSocket { constructor(url: string) { super(url, { headers: { cookie, origin } }); } }
    const socket = new HocuspocusProviderWebsocket({ url: this.ctx.url.replace('http', 'ws') + '/ws', WebSocketPolyfill: Socket, delay: 100, minDelay: 50, maxDelay: 300 });
    const state = { denied: false, synced: false, reason: '' };
    const provider = new HocuspocusProvider({ websocketProvider: socket, name, document: doc, token, onAuthenticationFailed: ({ reason }) => { state.denied = true; state.reason = reason; }, onSynced: () => { state.synced = true; } });
    provider.attach();
    return { doc, provider, socket, state, close: () => { provider.destroy(); socket.destroy(); } };
  }
}

export async function newUser(ctx: Ctx, email: string, isSystemAdmin = false): Promise<Client> {
  await ctx.app.auth.createUser({ email, displayName: email.split('@')[0]!, password: PASSWORD, isSystemAdmin });
  const client = new Client(ctx);
  await client.login(email);
  return client;
}

export async function project(ctx: Ctx) {
  const n = counter++;
  const admin = await newUser(ctx, `admin${n}@t.ch`);
  const id = (await admin.req('POST', '/api/projects', { name: 'Projekt' })).json.id as string;
  const member = async (role: Role) => {
    const c = await newUser(ctx, `${role}${n}-${counter++}@t.ch`);
    const email = (await c.req('GET', '/api/me')).json.user.email as string;
    const r = await admin.req('PUT', `/api/projects/${id}/members`, { email, role });
    if (r.status !== 200) throw new Error(r.buffer.toString());
    return Object.assign(c, { email });
  };
  return { id, admin, member };
}

export async function until(check: () => boolean | Promise<boolean>, ms = 5000) {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error('Zeitüberschreitung');
    await new Promise((r) => setTimeout(r, 20));
  }
}
export const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
