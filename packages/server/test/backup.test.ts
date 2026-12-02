import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '@voltaro/shared';
import { Client, emptyDatabase, project, start, until, type Ctx } from './helpers';

/** PostgreSQL-Client-Programme: aus PG_BIN, dem lokalen Cache oder dem System. */
const candidates = [process.env.PG_BIN, path.join(os.homedir(), '.cache/pg-client/root/usr/lib/postgresql/18/bin'), '/usr/lib/postgresql/18/bin'];
const bin = candidates.find((c) => c && ['pg_dump', 'pg_restore', 'psql'].every((p) => fs.existsSync(path.join(c, p))));
if (!bin) console.warn('ÜBERSPRUNGEN: Backup und Restore, keine PostgreSQL-18-Client-Programme gefunden (PG_BIN setzen).');

const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');

describe.skipIf(!bin)('Backup und Restore', () => {
  let ctx: Ctx;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-'));
  beforeAll(async () => { ctx = await start(); });
  afterAll(async () => { await ctx.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

  const script = async (name: 'backup' | 'restore', databaseUrl: string, arg: string) => {
    const url = new URL(databaseUrl);
    const lib = path.resolve(bin!, '../../../x86_64-linux-gnu');
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, LD_LIBRARY_PATH: lib, PG_EXEC: '', PGHOST: url.hostname, PGPORT: url.port, PGUSER: url.username, PGPASSWORD: url.password, PGDATABASE: url.pathname.slice(1) };
    try {
      const { stdout } = await promisify(execFile)(path.resolve(`deploy/${name}.sh`), [arg], { env });
      return { code: 0, out: stdout.trim() };
    } catch (error) {
      const e = error as { code: number; stderr: string };
      return { code: e.code, out: e.stderr };
    }
  };

  it('stellt Konten, Dokumente, Kommentare und unveränderliche Revisionen in einer leeren Datenbank wieder her', async () => {
    const p = await project(ctx);
    const index = p.admin.open(p.id);
    await until(() => index.state.synced);
    const cmd = { userId: 'a', now: Date.now };
    const plantId = S.createPlant(index.doc, cmd, { tag: '=A1', name: 'Halle' }).id;
    const locationId = S.createLocation(index.doc, cmd, { plantId, tag: '+S1', name: 'Schrank' }).id;
    await until(async () => S.readIndex(await ctx.app.collab.snapshot(S.indexDocName(p.id))).locations.size === 1);
    const url = `/api/projects/${p.id}`;
    const revision = (await p.admin.req('POST', `${url}/revisions`, { locationId, label: 'A', note: 'Erstausgabe' })).json.id as string;
    expect((await p.admin.req('POST', `${url}/revisions/${revision}/approve`)).status).toBe(200);
    await p.admin.req('POST', `${url}/comments`, { id: S.newId(), pageId: S.newId(), body: 'Bleibt erhalten' });
    const file = (await p.admin.req('GET', `${url}/snapshots/${revision}/file`)).buffer;
    index.close();

    // Während des Betriebs sichern.
    const made = await script('backup', ctx.databaseUrl, dir);
    expect(made.code, made.out).toBe(0);
    const dump = made.out;
    expect(fs.statSync(dump).mode & 0o077).toBe(0);
    expect(fs.readFileSync(`${dump}.sha256`, 'utf8')).toContain(sha(fs.readFileSync(dump)));
    expect(fs.readdirSync(dir).filter((f) => f.endsWith('.teil'))).toEqual([]);

    const target = await emptyDatabase();
    const restored = await script('restore', target, dump);
    expect(restored.code, restored.out).toBe(0);
    expect(restored.out).toMatch(/Konten 1, Projekte 1, Dokumente \d+, Stände 1, Kommentare 1, Freigabelinks 0$/);
    const copy = await start(100, { DATABASE_URL: target });
    try {
      const admin = new Client(copy);
      const email = (await p.admin.req('GET', '/api/me')).json.user.email as string;
      expect((await admin.login(email)).status).toBe(200);
      const live = new Y.Doc();
      const connection = admin.open(p.id, live);
      await until(() => connection.state.synced);
      expect([...S.readIndex(live).locations.values()].map((l) => l.tag.value)).toEqual(['+S1']);
      connection.close();
      expect((await admin.req('GET', `${url}/snapshots/${revision}/file`)).buffer.equals(file)).toBe(true);
      expect((await admin.req('GET', `${url}/comments`)).json[0].body).toBe('Bleibt erhalten');
      expect((await admin.req('GET', `${url}/review`)).json.locks).toHaveLength(1);
      await expect(copy.db.deleteFrom('snapshot').where('id', '=', revision).execute()).rejects.toThrow(/unveränderlich/);
    } finally { await copy.stop(); }

    // Vorhandenes wird nicht überschrieben, Beschädigtes nicht eingespielt.
    const again = await script('restore', target, dump);
    expect([again.code, again.out]).toEqual([1, expect.stringContaining('nicht leer')]);
    const broken = path.join(dir, 'kaputt.dump');
    const data = fs.readFileSync(dump);
    data[data.length - 10] = data[data.length - 10]! ^ 0xff;
    fs.writeFileSync(broken, data);
    fs.writeFileSync(`${broken}.sha256`, `${sha(fs.readFileSync(dump))}  kaputt.dump\n`);
    const fresh = await emptyDatabase();
    const damaged = await script('restore', fresh, broken);
    expect([damaged.code, damaged.out]).toEqual([1, expect.stringContaining('Prüfsumme')]);
    fs.rmSync(`${broken}.sha256`);
    expect((await script('restore', fresh, broken)).code).toBe(1);
  });

  it('spielt auch eine Sicherung aus der Zeit vor den Freigabelinks ein (ohne Tabelle share_link)', async () => {
    const old = await start();
    try {
      await old.db.schema.dropTable('share_link').execute();
      const made = await script('backup', old.databaseUrl, dir);
      expect(made.code, made.out).toBe(0);
      const restored = await script('restore', await emptyDatabase(), made.out);
      expect(restored.code, restored.out).toBe(0);
      expect(restored.out).toMatch(/Kommentare 0, Freigabelinks 0$/);
    } finally { await old.stop(); }
  });
});
