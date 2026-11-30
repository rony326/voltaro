import pg from 'pg';
import { sql } from 'kysely';
import { expect, it, vi } from 'vitest';
import { createDb } from '../src/db';
import { emptyDatabase, pause } from './helpers';

it('übersteht den Abbruch einer gerade belegten Verbindung', async () => {
  const url = await emptyDatabase();
  const db = createDb(url);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const killer = new pg.Client({ connectionString: url });
  await killer.connect();
  // Die Verbindung ist belegt, führt aber gerade keine Abfrage aus: Ihr Fehler hat sonst keinen Empfänger.
  await expect(db.transaction().execute(async (tx) => {
    const { rows } = await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(tx);
    await killer.query('select pg_terminate_backend($1)', [rows[0]!.pid]);
    await pause(300);
    await sql`select 1`.execute(tx);
  })).rejects.toThrow();
  // Danach arbeitet das Programm mit neuen Verbindungen weiter.
  expect((await sql<{ one: number }>`select 1 as one`.execute(db)).rows[0]!.one).toBe(1);
  expect(log).toHaveBeenCalled();
  log.mockRestore();
  await killer.end();
  await db.destroy();
});
