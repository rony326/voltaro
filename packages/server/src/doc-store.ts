import * as Y from 'yjs';
import type { Db } from './db';

/**
 * Jedes Update wird sofort angehängt, periodisch verdichtet. Schreibvorgänge je Dokument laufen nacheinander.
 */
export class DocStore {
  private queues = new Map<string, Promise<void>>();
  private lastId = new Map<string, string>();
  private versions = new Map<string, number>();
  failures = 0;
  constructor(private readonly db: Db, private readonly log: (message: string, error: unknown) => void) {}

  async load(docName: string): Promise<Uint8Array | null> {
    await this.queues.get(docName);
    return this.db.transaction().setIsolationLevel('repeatable read').execute(async (tx) => {
      const state = await tx.selectFrom('doc_state').select('data').where('doc_name', '=', docName).executeTakeFirst();
      const updates = await tx.selectFrom('doc_update').select('data').where('doc_name', '=', docName).orderBy('id').execute();
      const all = [...(state ? [state] : []), ...updates].map((r) => new Uint8Array(r.data));
      return all.length === 0 ? null : Y.mergeUpdates(all);
    });
  }

  /** Zählt die Änderungen eines Dokuments seit dem Start; steigt sofort, nicht erst nach dem Speichern. */
  version(docName: string): number { return this.versions.get(docName) ?? 0; }

  append(docName: string, projectId: string, data: Uint8Array, userId: string | null): Promise<void> {
    this.versions.set(docName, this.version(docName) + 1);
    return this.enqueue(docName, async () => {
      const row = await this.db.insertInto('doc_update').values({ doc_name: docName, project_id: projectId, data: Buffer.from(data), user_id: userId })
        .returning('id').executeTakeFirstOrThrow();
      this.lastId.set(docName, row.id);
    });
  }

  /** `encode` läuft erst, wenn alle früheren Updates geschrieben sind; der Zustand enthält sie damit sicher. */
  compact(docName: string, projectId: string, encode: () => Uint8Array): Promise<void> {
    return this.enqueue(docName, async () => {
      const data = Buffer.from(encode());
      const upTo = this.lastId.get(docName);
      await this.db.transaction().execute(async (tx) => {
        await tx.insertInto('doc_state').values({ doc_name: docName, project_id: projectId, data })
          .onConflict((c) => c.column('doc_name').doUpdateSet({ data, updated_at: new Date() })).execute();
        if (upTo) await tx.deleteFrom('doc_update').where('doc_name', '=', docName).where('id', '<=', upTo).execute();
      });
    });
  }

  async flush(): Promise<void> { await Promise.all(this.queues.values()); }

  private enqueue(docName: string, task: () => Promise<void>): Promise<void> {
    const next = (this.queues.get(docName) ?? Promise.resolve()).then(async () => {
      for (let attempt = 1; ; attempt++) {
        try { await task(); this.failures = 0; return; } catch (error) {
          this.failures++;
          this.log(`Speichern von ${docName} fehlgeschlagen (Versuch ${attempt})`, error);
          if (attempt >= 5) return; // Nicht verloren: Dokument im Speicher und nächste Verdichtung enthalten den Stand.
          await new Promise((r) => setTimeout(r, 200 * 2 ** attempt));
        }
      }
    });
    this.queues.set(docName, next);
    void next.finally(() => { if (this.queues.get(docName) === next) this.queues.delete(docName); });
    return next;
  }
}
