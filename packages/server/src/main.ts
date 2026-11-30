import { buildApp } from './app';
import { loadConfig } from './config';
import { createDb, migrateDb } from './db';
import { LibraryService } from './libraries';
import { importQet, QET_SOURCE } from './qet';

const config = loadConfig(process.env);
const db = createDb(config.DATABASE_URL);
await migrateDb(db);
const app = await buildApp(config, db);
await app.http.listen({ host: config.HOST, port: config.PORT });

// Einmalig beim ersten Start; schlägt der Download fehl, versucht es der nächste Start erneut.
if (config.QET_AUTO_IMPORT) {
  const libraries = new LibraryService(db);
  if (!(await libraries.list(null)).some((l) => l.source === QET_SOURCE)) {
    app.http.log.warn(`Lade QElectroTech-Symbole von ${config.QET_URL}`);
    void importQet(libraries, config.QET_URL)
      .then((r) => app.http.log.warn(`QElectroTech: ${r.imported} Symbole übernommen, ${r.failed} fehlerhaft`))
      .catch((err: unknown) => app.http.log.error({ err }, 'Import der QElectroTech-Symbole fehlgeschlagen'));
  }
}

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
