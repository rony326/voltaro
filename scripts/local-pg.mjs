import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import { createServer } from 'node:net';

export const freePort = () => new Promise((resolve) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

/** PostgreSQL ohne Root und ohne Docker, nur für Entwicklung und Tests. */
export async function startPg(dir, port, persistent) {
  const pg = new EmbeddedPostgres({ databaseDir: dir, port, user: 'dev', password: 'dev', persistent, onLog: () => {}, onError: () => {} });
  if (!fs.existsSync(`${dir}/PG_VERSION`)) await pg.initialise();
  await pg.start();
  return { stop: () => pg.stop(), url: `postgres://dev:dev@127.0.0.1:${port}/postgres` };
}
