import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:net';
import type { TestProject } from 'vitest/node';

const freePort = () => new Promise<number>((resolve) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => resolve(port)); });
});

export default async function setup(project: TestProject) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pgtest-'));
  const port = await freePort();
  const server = new EmbeddedPostgres({ databaseDir: dir, port, user: 'test', password: 'test', persistent: false, onLog: () => {}, onError: () => {} });
  await server.initialise();
  await server.start();
  project.provide('pgUrl', `postgres://test:test@127.0.0.1:${port}`);
  return async () => { await server.stop(); fs.rmSync(dir, { recursive: true, force: true }); };
}

declare module 'vitest' {
  export interface ProvidedContext { pgUrl: string }
}
