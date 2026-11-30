import { buildApp } from './app';
import { loadConfig } from './config';
import { createDb, migrateDb } from './db';

const config = loadConfig(process.env);
const db = createDb(config.DATABASE_URL);
await migrateDb(db);
const app = await buildApp(config, db);
await app.http.listen({ host: config.HOST, port: config.PORT });

let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await app.close();
  await db.destroy();
  process.exit(0);
};
process.on('SIGTERM', () => void stop());
process.on('SIGINT', () => void stop());
