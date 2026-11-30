import fs from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as S from '@voltaro/shared';
import { createDemo, DEMO_ACCOUNTS } from '../src/demo';
import { Client, start, until, type Ctx } from './helpers';

let ctx: Ctx;
beforeAll(async () => { ctx = await start(); });
afterAll(() => ctx.stop());
const example = () => new Uint8Array(fs.readFileSync('examples/beispiel.voltaro'));

it('legt vier Konten mit ihren Rollen und das Beispielprojekt an, genau einmal', async () => {
  const password = 'demo passwort lang';
  await expect(createDemo(ctx.db, ctx.app.auth, 'kurz', 12, example())).rejects.toThrow(/mindestens 12/);
  expect(await ctx.db.selectFrom('users').select('id').execute()).toEqual([]);
  const { projectId } = await createDemo(ctx.db, ctx.app.auth, password, 12, example());
  expect(DEMO_ACCOUNTS.map((a) => a.role)).toEqual([...S.ROLES]);
  for (const account of DEMO_ACCOUNTS) {
    const client = new Client(ctx);
    const login = await client.login(account.email, password);
    expect(login.status).toBe(200);
    expect(login.json.user.isSystemAdmin).toBe(account.role === 'admin');
    expect((await client.req('GET', '/api/projects')).json).toEqual([expect.objectContaining({ id: projectId, role: account.role })]);
  }
  const reader = new Client(ctx);
  await reader.login(DEMO_ACCOUNTS[3]!.email, password);
  const doc = new Y.Doc();
  const connection = reader.open(projectId, doc);
  await until(() => connection.state.synced);
  expect(S.readIndex(doc).locations.size).toBe(2);
  connection.close();
  await expect(createDemo(ctx.db, ctx.app.auth, password, 12, example())).rejects.toThrow(/gibt es schon/);
  expect(await ctx.db.selectFrom('project').select('id').execute()).toHaveLength(1);
});
