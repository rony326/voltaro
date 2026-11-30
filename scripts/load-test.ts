// Gleichzeitige Benutzer auf einem grossen Projekt: npm run build && npx tsx scripts/load-test.ts <Projektdatei> [Benutzer] [Sekunden]
// Alle Clients laufen in diesem einen Prozess; ab etwa 1000 Seiten NODE_OPTIONS=--max-old-space-size=4096 setzen.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import WebSocket from 'ws';
import * as Y from 'yjs';
import * as S from '../packages/shared/src/index';

// Das Hilfsprogramm ist reines JavaScript ohne Typen.
const helpers = './local-pg.mjs';
const { freePort, startPg } = (await import(helpers)) as { freePort: () => Promise<number>; startPg: (dir: string, port: number, persistent: boolean) => Promise<{ url: string; stop: () => Promise<void> }> };

const [file, userCount = '20', seconds = '60'] = process.argv.slice(2);
if (!file) throw new Error('Aufruf: load-test.ts <Projektdatei> [Benutzer] [Sekunden]');
const USERS = Number(userCount), PASSWORD = 'last test passwort';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'last-'));
const pg = await startPg(`${dir}/pg`, await freePort(), false);
const port = await freePort(), base = `http://127.0.0.1:${port}`;
const env = { ...process.env, DATABASE_URL: pg.url, PUBLIC_ORIGIN: base, COOKIE_SECURE: 'false', PORT: String(port), LOG_LEVEL: 'warn', LOGIN_MAX_PER_IP: '1000', ARGON2_MEMORY_KIB: '8192' };
// Der Server läuft mit den üblichen Grenzen; mehr Speicher brauchen nur die vielen Clients dieses Programms.
delete (env as NodeJS.ProcessEnv).NODE_OPTIONS;
spawnSync('node', ['packages/server/dist/cli.js', 'create-admin', 'admin@last.test', 'Admin'], { env, input: `${PASSWORD}\n` });
const server = spawn('node', ['packages/server/dist/main.js'], { env, stdio: ['ignore', 'inherit', 'inherit'] });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (check: () => boolean, ms = 300_000) => { const end = Date.now() + ms; while (!check()) { if (Date.now() > end) throw new Error('Zeitüberschreitung'); await wait(20); } };
const memory = () => Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${server.pid}/status`, 'utf8'))?.[1] ?? 0) / 1024;
const percentile = (list: number[], p: number) => Math.round(list[Math.min(list.length - 1, Math.floor(list.length * p))] ?? NaN);

async function session(email: string) {
  let cookie = '', csrf = '';
  const req = async (method: string, url: string, body?: unknown) => {
    const binary = body instanceof Uint8Array;
    const res = await fetch(`${base}/api${url}`, { method, headers: { cookie, origin: base, 'x-csrf-token': csrf, ...(body === undefined ? {} : { 'content-type': binary ? 'application/zip' : 'application/json' }) }, ...(body === undefined ? {} : { body: binary ? Buffer.from(body) : JSON.stringify(body) }) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0]!;
    if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`);
    return (await res.json()) as Record<string, string>;
  };
  csrf = (await req('POST', '/login', { email, password: PASSWORD })).csrf!;
  return { req, cookie: () => cookie };
}

try {
  for (;;) { try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* startet noch */ } await wait(200); }
  const admin = await session('admin@last.test');
  const bytes = new Uint8Array(fs.readFileSync(file));
  const { docs } = S.readProjectFile(bytes);
  const id = (await admin.req('POST', '/projects/import', bytes)).id!;
  const locations = [...docs.locations.keys()];
  // Je zwei Benutzer teilen sich eine Seite: So lässt sich die Zeit bis zur Anzeige beim anderen messen.
  const pages = [...docs.pages].filter(([, d]) => d.getMap('placements').size > 0).map(([pageId]) => pageId).slice(0, Math.ceil(USERS / 2));
  const users = [];
  for (let i = 0; i < USERS; i++) {
    const email = `u${i}@last.test`;
    await admin.req('POST', '/users', { email, displayName: `U${i}`, password: PASSWORD });
    await admin.req('PUT', `/projects/${id}/members`, { email, role: 'editor' });
    users.push(await session(email));
  }
  console.log(`Projekt: ${docs.pages.size} Seiten, ${locations.length} Schränke. Serverspeicher nach Import: ${Math.round(memory())} MB`);

  const started = performance.now();
  const clients = users.map((user, i) => {
    class Socket extends WebSocket { constructor(url: string) { super(url, { headers: { cookie: user.cookie(), origin: base } }); } }
    const socket = new HocuspocusProviderWebsocket({ url: `${base.replace('http', 'ws')}/ws`, WebSocketPolyfill: Socket });
    const open = (name: string) => {
      const doc = new Y.Doc();
      const state = { synced: false };
      const provider = new HocuspocusProvider({ websocketProvider: socket, name, document: doc, token: S.clientToken(), onSynced: () => { state.synced = true; } });
      provider.attach();
      return { doc, provider, state };
    };
    // Wie die Oberfläche: Struktur, Auszüge, alle Schränke und die eigene Seite.
    const own = open(`p/${id}/page/${pages[Math.floor(i / 2)]}`);
    const all = [open(S.indexDocName(id)), open(S.derivedDocName(id)), ...locations.map((l) => open(`p/${id}/loc/${l}`)), own];
    return { i, all, own, socket };
  });
  await until(() => clients.every((c) => c.all.every((d) => d.state.synced)));
  console.log(`${USERS} Benutzer vollständig verbunden nach ${Math.round((performance.now() - started) / 1000)} s, Serverspeicher ${Math.round(memory())} MB`);
  await wait(10_000);

  const sent = new Map<string, number>(), latencies: number[] = [];
  for (const c of clients) {
    const partner = clients[c.i ^ 1];
    if (!partner) continue;
    partner.own.doc.getMap('texts').observe((event) => {
      for (const key of event.keys.keys()) { const at = sent.get(key); if (at !== undefined && key.length) { latencies.push(performance.now() - at); sent.delete(key); } }
    });
  }
  let peak = 0, health = 0, edits = 0;
  const end = Date.now() + Number(seconds) * 1000;
  const monitor = (async () => { while (Date.now() < end) { peak = Math.max(peak, memory()); const a = performance.now(); await fetch(`${base}/api/health`); health = Math.max(health, performance.now() - a); await wait(500); } })();
  await Promise.all(clients.map(async (c) => {
    await wait((c.i * 1000) / USERS);
    const ctx = { userId: `u${c.i}`, now: Date.now };
    while (Date.now() < end) {
      // Ein neuer Text und eine Verschiebung je Sekunde und Benutzer.
      const before = performance.now();
      const made = S.createText(c.own.doc, ctx, [1000 + c.i * 500, 1000], 'x');
      sent.set(made.id, before);
      const placement = [...S.readPage(c.own.doc).placements.values()][c.i % 5]!;
      S.setPlain(c.own.doc, ctx, { kind: 'placements', id: placement.id, field: 'pos' }, [placement.pos[0] + (edits % 2 ? 250 : -250), placement.pos[1]]);
      edits++;
      await wait(1000);
    }
  }));
  await monitor;
  await until(() => sent.size === 0 || USERS % 2 === 1, 30_000).catch(() => undefined);
  latencies.sort((a, b) => a - b);
  console.log(`${edits} Änderungsrunden in ${seconds} s. Bis zur Ankunft beim anderen: Median ${percentile(latencies, 0.5)} ms, 95 % ${percentile(latencies, 0.95)} ms, höchstens ${percentile(latencies, 1)} ms. Nicht angekommen: ${sent.size}`);
  console.log(`Serverantwort höchstens ${Math.round(health)} ms, Serverspeicher höchstens ${Math.round(peak)} MB`);
  for (const c of clients) { for (const d of c.all) d.provider.destroy(); c.socket.destroy(); }
} finally {
  // Erst die Datenbank stoppen, wenn der Server fertig gespeichert hat.
  const stopped = new Promise((r) => server.once('exit', r));
  server.kill('SIGTERM');
  await stopped;
  await pg.stop();
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(process.exitCode ?? 0);
}
