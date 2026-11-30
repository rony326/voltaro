import { Hocuspocus, type Document } from '@hocuspocus/server';
import * as Y from 'yjs';
import { can, ENTITY_KINDS, parseDocName, readMvEntries } from '@voltaro/shared';
import type { AuthService, AuthUser } from './auth';
import type { Db } from './db';
import { DocStore } from './doc-store';

export interface CollabContext { user: AuthUser; idHash: Buffer }
export interface LogEntry { kind: string; id: string; field: string; before?: unknown; after?: unknown }

const summary = (value: unknown): unknown =>
  value instanceof Y.Array ? readMvEntries(value).map((e) => e.v) : value instanceof Y.Map ? '(neu)' : (value ?? null);

const ALLOWED = new Set(['index']); // Weitere Dokumentarten werden mit ihrer Phase freigeschaltet.

export class Collab {
  readonly store: DocStore;
  readonly hocuspocus: Hocuspocus<CollabContext>;
  private sweep: NodeJS.Timeout;

  constructor(private readonly db: Db, private readonly auth: AuthService, private readonly log: (message: string, error: unknown) => void, storeDebounce = 2000) {
    this.store = new DocStore(db, log);
    this.hocuspocus = new Hocuspocus<CollabContext>({
      quiet: true, debounce: storeDebounce, maxDebounce: 10_000, unloadImmediately: true,
      onAuthenticate: async ({ documentName, context, connectionConfig }) => {
        const name = parseDocName(documentName);
        // Sitzung und Rolle werden bei jedem Öffnen eines Dokuments neu gelesen.
        const session = context.idHash ? await this.auth.sessionByHash(context.idHash) : null;
        const role = name && session ? await this.auth.role(session.user.id, name.projectId) : null;
        if (!name || !session || !ALLOWED.has(name.type) || !can(role, 'read')) throw new Error('permission-denied');
        connectionConfig.readOnly = !can(role, 'edit');
        return { user: session.user, idHash: session.idHash };
      },
      onLoadDocument: async ({ documentName, document }) => {
        const data = await this.store.load(documentName);
        if (data) Y.applyUpdate(document, data);
        return document;
      },
      afterLoadDocument: ({ document, documentName }) => {
        this.observe(document, documentName);
        return Promise.resolve();
      },
      onChange: async ({ documentName, update, context }) => {
        const name = parseDocName(documentName);
        if (name) await this.store.append(documentName, name.projectId, update, context?.user?.id ?? null);
      },
      onStoreDocument: async ({ documentName, document }) => {
        const name = parseDocName(documentName);
        if (name) await this.store.compact(documentName, name.projectId, () => Y.encodeStateAsUpdate(document));
      },
      beforeHandleAwareness: ({ states, context }) => {
        // Identität kommt ausschliesslich aus der Sitzung.
        for (const [clientId, state] of states) {
          if (!context?.user) { states.delete(clientId); continue; }
          state.user = { id: context.user.id, name: context.user.displayName, color: context.user.color };
        }
        return Promise.resolve();
      },
    });
    this.sweep = setInterval(() => void this.closeExpired().catch((e: unknown) => this.log('Sitzungsprüfung fehlgeschlagen', e)), 60_000);
    this.sweep.unref();
  }

  private observe(document: Document, documentName: string): void {
    const projectId = parseDocName(documentName)?.projectId;
    if (!projectId) return;
    const pending = new Map<unknown, LogEntry[]>();
    for (const kind of ENTITY_KINDS) {
      document.getMap(kind).observeDeep((events, transaction) => {
        const entries = pending.get(transaction) ?? [];
        pending.set(transaction, entries);
        for (const event of events) {
          const [id, field] = event.path.map(String);
          if (event.target instanceof Y.Array) {
            const deleted = [...event.changes.deleted].flatMap((item): unknown[] => item.content.getContent());
            entries.push({ kind, id: id ?? '', field: field ?? '', before: readMvEntries(deleted).map((e) => e.v), after: summary(event.target) });
          } else {
            for (const [key, change] of event.changes.keys) {
              const target = event.target as Y.Map<unknown>;
              if (id === undefined) entries.push({ kind, id: key, field: '*', after: change.action === 'delete' ? '(entfernt)' : '(neu)' });
              else entries.push({ kind, id, field: key, before: summary(change.oldValue), after: summary(target.get(key)) });
            }
          }
        }
      });
    }
    document.on('afterTransaction', (transaction: Y.Transaction) => {
      const entries = pending.get(transaction);
      pending.delete(transaction);
      if (!entries?.length) return;
      const origin = transaction.origin as { connection?: { context?: CollabContext }; context?: CollabContext } | null;
      const userId = origin?.connection?.context?.user?.id ?? origin?.context?.user?.id ?? null;
      this.db.insertInto('change_log').values({ project_id: projectId, doc_name: documentName, user_id: userId, entries: JSON.stringify(entries) })
        .execute().catch((e: unknown) => this.log('Änderungsprotokoll fehlgeschlagen', e));
    });
  }

  /** Trennt Verbindungen; der Client verbindet neu und erhält die aktuellen Rechte oder eine Ablehnung. */
  disconnect(match: (context: CollabContext, projectId: string | undefined) => boolean): void {
    for (const document of this.hocuspocus.documents.values()) {
      const projectId = parseDocName(document.name)?.projectId;
      for (const connection of document.getConnections()) {
        if (match(connection.context as CollabContext, projectId)) {
          connection.readOnly = true; // Bis zur Trennung eintreffende Nachrichten dürfen nichts mehr ändern.
          connection.webSocket.close(4403, 'rights-changed');
        }
      }
    }
  }

  async closeExpired(): Promise<void> {
    const seen = new Map<string, Buffer>();
    for (const d of this.hocuspocus.documents.values())
      for (const c of d.getConnections()) { const h = (c.context as CollabContext).idHash; seen.set(h.toString('hex'), h); }
    for (const [hex, h] of seen) if (!(await this.auth.sessionByHash(h))) this.disconnect((c) => c.idHash.toString('hex') === hex);
  }

  /** Aktueller Stand, auch wenn das Dokument gerade bearbeitet wird. */
  async snapshot(docName: string): Promise<Y.Doc> {
    const copy = new Y.Doc();
    const live = this.hocuspocus.documents.get(docName);
    const data = live ? Y.encodeStateAsUpdate(live) : await this.store.load(docName);
    if (data) Y.applyUpdate(copy, data);
    return copy;
  }

  async close(): Promise<void> {
    clearInterval(this.sweep);
    this.hocuspocus.closeConnections();
    this.hocuspocus.flushPendingStores();
    await new Promise((r) => setTimeout(r, 50));
    await this.store.flush();
  }
}
