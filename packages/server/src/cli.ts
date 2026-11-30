import { createInterface } from 'node:readline/promises';
import { AuthService } from './auth';
import { loadConfig } from './config';
import { createDb, migrateDb } from './db';

const [command, email, displayName] = process.argv.slice(2);
const config = loadConfig(process.env);
const db = createDb(config.DATABASE_URL);
try {
  const applied = await migrateDb(db);
  if (command === 'migrate') console.log(applied.length ? `Angewendet: ${applied.join(', ')}` : 'Datenbank ist aktuell.');
  else if (command === 'create-admin' && email && displayName) {
    // Passwort über die Standardeingabe, damit es nicht in Prozessliste oder Shell-Verlauf steht.
    const rl = createInterface({ input: process.stdin, output: process.stderr });
    const password = (await rl.question('Passwort: ')).trim();
    rl.close();
    if (password.length < config.PASSWORD_MIN_LENGTH) throw new Error(`Das Passwort braucht mindestens ${config.PASSWORD_MIN_LENGTH} Zeichen.`);
    await new AuthService(db, config).createUser({ email, displayName, password, isSystemAdmin: true });
    console.log(`Systemadministrator ${email} angelegt.`);
  } else {
    console.error('Aufruf: cli migrate | cli create-admin <E-Mail> "<Anzeigename>"');
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
