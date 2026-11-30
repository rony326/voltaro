import fs from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { AuthService } from './auth';
import { loadConfig } from './config';
import { createDb, migrateDb } from './db';
import { createDemo, DEMO_ACCOUNTS } from './demo';
import { LibraryService } from './libraries';
import { importQet } from './qet';
import { existing } from './worker';

const [command, email, displayName] = process.argv.slice(2);
const config = loadConfig(process.env);
const db = createDb(config.DATABASE_URL);
/** Passwort über die Standardeingabe, damit es nicht in Prozessliste oder Shell-Verlauf steht. */
async function askPassword(): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const password = (await rl.question('Passwort: ')).trim();
  rl.close();
  return password;
}
try {
  const applied = await migrateDb(db);
  if (command === 'migrate') console.log(applied.length ? `Angewendet: ${applied.join(', ')}` : 'Datenbank ist aktuell.');
  else if (command === 'create-admin' && email && displayName) {
    const password = await askPassword();
    if (password.length < config.PASSWORD_MIN_LENGTH) throw new Error(`Das Passwort braucht mindestens ${config.PASSWORD_MIN_LENGTH} Zeichen.`);
    await new AuthService(db, config).createUser({ email, displayName, password, isSystemAdmin: true });
    console.log(`Systemadministrator ${email} angelegt.`);
  } else if (command === 'demo') {
    // Im Bundle neben dem Programm, in der Entwicklung im Projektordner.
    const example = existing(['./examples/beispiel.voltaro', '../../../examples/beispiel.voltaro']);
    if (!example) throw new Error('Das Beispielprojekt fehlt.');
    console.error('Demo-Umgebung: vier Konten mit demselben Passwort und das Beispielprojekt. Nicht für den produktiven Betrieb.');
    await createDemo(db, new AuthService(db, config), await askPassword(), config.PASSWORD_MIN_LENGTH, new Uint8Array(fs.readFileSync(example)));
    for (const a of DEMO_ACCOUNTS) console.log(`${a.email}  (${a.name})`);
  } else if (command === 'import-qet') {
    const report = await importQet(new LibraryService(db), email ?? config.QET_URL);
    console.log(`QElectroTech: ${report.imported} Symbole übernommen, ${report.failed} fehlerhaft.`);
    for (const [warning, count] of Object.entries(report.warnings)) console.log(`  ${count} × ${warning}`);
    for (const f of report.failures.slice(0, 20)) console.log(`  FEHLER ${f.path}: ${f.reason}`);
    if (report.failed > 20) console.log('  … vollständiger Bericht in der Oberfläche unter «Bibliotheken».');
  } else {
    console.error('Aufruf: cli migrate | cli create-admin <E-Mail> "<Anzeigename>" | cli import-qet [Adresse oder Datei.tar.gz] | cli demo');
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
