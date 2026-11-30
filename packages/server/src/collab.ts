import { Hocuspocus, type Document } from '@hocuspocus/server';
import * as Y from 'yjs';
import { can, derivedDocName, EXTRACT_VERSION, extractPage, indexDocName, isCurrentClient, kindsOf, parseDocName, readLocks, readMvEntries, readPage, type Id, type Lock } from '@voltaro/shared';
import type { AuthService, AuthSession, AuthUser } from './auth';
import type { Db } from './db';
import { DocStore } from './doc-store';

export interface CollabContext { user: AuthUser; idHash: Buffer }
export interface LogEntry { kind: string; id: string; field: string; before?: unknown; after?: unknown }

const summary = (value: unknown): unknown =>
  value instanceof Y.Array ? readMvEntries(value).map((e) => e.v) : value instanceof Y.Map ? '(neu)' : (value ?? null);

const ALLOWED = new Set(['index', 'loc', 'page', 'derived']);
const DERIVE_DELAY_MS = 300;

/** Schreibt den Auszug einer Seite, nur wenn er sich geändert hat. */
function writeExtract(derived: Y.Doc, pageId: string, page: Y.Doc): void {
  const extract = extractPage(readPage(page));
  const pages = derived.getMap('pages');
  if (JSON.stringify(pages.get(pageId)) !== JSON.stringify(extract)) pages.set(pageId, extract);
}

function publishLocks(derived: Y.Doc, locks: Map<Id, Lock>): void {
  const map = derived.getMap('locks');
  const present = readLocks(derived);
  derived.transact(() => {
    for (const id of [...map.keys()]) if (!locks.has(id)) map.delete(id);
    for (const [id, lock] of locks) if (present.get(id)?.snapshotId !== lock.snapshotId) map.set(id, lock);
  });
}

export class Collab {
  readonly store: DocStore;
  readonly hocuspocus: Hocuspocus<CollabContext>;
  private sweep: NodeJS.Timeout;
  private pending = new Map<string, { timer: NodeJS.Timeout; page: Y.Doc }>();
  private deriving = new Set<Promise<void>>();
  private locks = new Map<Id, Promise<Map<Id, Lock>>>();

  constructor(private readonly db: Db, private readonly auth: AuthService, private readonly log: (message: string, error: unknown) => void, storeDebounce = 2000) {
    this.store = new DocStore(db, log);
    this.hocuspocus = new Hocuspocus<CollabContext>({
      quiet: true, debounce: storeDebounce, maxDebounce: 10_000, unloadImmediately: true,
      onAuthenticate: async ({ documentName, context, connectionConfig, token }) => {
        if (!isCurrentClient(token)) throw Object.assign(new Error('reload'), { reason: 'reload' });
        const name = parseDocName(documentName);
        // Sitzung und Rolle werden bei jedem Öffnen eines Dokuments neu gelesen.
        const session = context.idHash ? await this.auth.sessionByHash(context.idHash) : null;
        const role = name && session ? await this.auth.role(session.user.id, name.projectId) : null;
        if (!name || !session || !ALLOWED.has(name.type) || !can(role, 'read')) throw new Error('permission-denied');
        // Abgeleitete Daten schreibt nur der Server. Freigegebenes ist für alle nur lesbar.
        connectionConfig.readOnly = name.type === 'derived' || !can(role, 'edit') || (await this.isLocked(documentName));
        return { user: session.user, idHash: session.idHash };
      },
      // Je Nachricht: Eine Sperre kann nach dem Verbinden entstehen oder eine Seite neu in einen gesperrten Schrank kommen.
      beforeHandleMessage: async ({ documentName, connection }) => {
        if (!connection.readOnly && (await this.isLocked(documentName))) connection.readOnly = true;
      },
      onLoadDocument: async ({ documentName, document }) => {
        const data = await this.store.load(documentName);
        if (data) Y.applyUpdate(document, data);
        const name = parseDocName(documentName);
        if (name?.type === 'derived') {
          await this.rebuild(name.projectId, document);
          publishLocks(document, await this.locksOf(name.projectId));
        }
        return document;
      },
      afterLoadDocument: ({ document, documentName }) => {
        this.observe(document, documentName);
        // Holt Auszüge nach, die ein Absturz zwischen Änderung und Berechnung verhindert hätte.
        if (parseDocName(documentName)?.type === 'page') this.schedule(documentName, document);
        return Promise.resolve();
      },
      onChange: async ({ documentName, update, context, document }) => {
        const name = parseDocName(documentName);
        if (name?.type === 'page') this.schedule(documentName, document);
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

  /** Fehlt der Stand oder stammt er aus einem älteren Aufbau, werden alle Seiten neu ausgewertet. */
  private async rebuild(projectId: string, derived: Y.Doc): Promise<void> {
    if (derived.getMap('meta').get('extract') === EXTRACT_VERSION) return;
    const pages = await this.snapshotProject(projectId, (n) => parseDocName(n)?.type === 'page');
    for (const [docName, data] of pages) {
      const name = parseDocName(docName);
      if (name?.type !== 'page') continue;
      const page = new Y.Doc();
      Y.applyUpdate(page, data);
      writeExtract(derived, name.entityId, page);
    }
    derived.getMap('meta').set('extract', EXTRACT_VERSION);
    await this.store.compact(derivedDocName(projectId), projectId, () => Y.encodeStateAsUpdate(derived));
  }

  /** Sperren eines Projekts, je Schrank. */
  locksOf(projectId: Id): Promise<Map<Id, Lock>> {
    let cached = this.locks.get(projectId);
    if (!cached) {
      cached = this.db.selectFrom('location_lock').select(['location_id', 'lock']).where('project_id', '=', projectId).execute()
        .then((rows) => new Map(rows.map((r) => [r.location_id, r.lock as Lock])));
      this.locks.set(projectId, cached);
      cached.catch(() => this.locks.delete(projectId)); // Beim nächsten Zugriff erneut lesen.
    }
    return cached;
  }

  /** Seiten und Schrankdokumente freigegebener Schränke: damals zugehörig oder heute zugeordnet. */
  async isLocked(documentName: string): Promise<boolean> {
    const name = parseDocName(documentName);
    if (!name || (name.type !== 'loc' && name.type !== 'page')) return false;
    const locks = await this.locksOf(name.projectId);
    if (locks.size === 0) return false;
    const short = `${name.type}/${name.entityId}`;
    if (name.type === 'loc') return locks.has(name.entityId);
    if ([...locks.values()].some((l) => l.docs.includes(short))) return true;
    const index = this.hocuspocus.documents.get(indexDocName(name.projectId)) ?? (await this.snapshot(indexDocName(name.projectId)));
    const page = index.getMap('pages').get(name.entityId);
    return page instanceof Y.Map && locks.has(page.get('locationId') as Id);
  }

  /**
   * Setzt oder entfernt eine Sperre. Betroffene Verbindungen werden sofort auf Lesen gesetzt und getrennt;
   * sie verbinden sich neu und erhalten die geltenden Rechte.
   */
  async setLock(projectId: Id, locationId: Id, lock: Lock | null): Promise<void> {
    const open = [...this.hocuspocus.documents.keys()].filter((n) => parseDocName(n)?.projectId === projectId);
    // Betroffen ist, was vorher oder nachher gesperrt ist.
    const affected = new Set<string>();
    const collect = async () => { for (const name of open) if (await this.isLocked(name)) affected.add(name); };
    await collect();
    const locks = new Map(await this.locksOf(projectId));
    if (lock) locks.set(locationId, lock); else locks.delete(locationId);
    this.locks.set(projectId, Promise.resolve(locks));
    await collect();
    this.disconnect((_c, p, documentName) => p === projectId && affected.has(documentName));
    await this.transact(derivedDocName(projectId), null, (derived) => publishLocks(derived, locks));
  }

  /** Änderung durch den Server; mit Sitzung erscheint sie unter diesem Benutzer im Protokoll. */
  async transact(documentName: string, session: AuthSession | null, change: (doc: Y.Doc) => void): Promise<void> {
    const connection = await this.hocuspocus.openDirectConnection(documentName, session ? { user: session.user, idHash: session.idHash } : undefined);
    try { await connection.transact(change); } finally { await connection.disconnect(); }
  }

  /** Hinweis an alle, die das Projekt offen haben. */
  notify(projectId: Id, message: 'comments' | 'review'): void {
    this.hocuspocus.documents.get(indexDocName(projectId))?.broadcastStateless(message);
  }

  private schedule(docName: string, page: Y.Doc): void {
    const previous = this.pending.get(docName);
    if (previous) clearTimeout(previous.timer);
    this.pending.set(docName, { page, timer: setTimeout(() => this.derive(docName), DERIVE_DELAY_MS) });
  }

  private derive(docName: string): void {
    const entry = this.pending.get(docName);
    const name = parseDocName(docName);
    if (!entry || name?.type !== 'page') return;
    clearTimeout(entry.timer);
    this.pending.delete(docName);
    // Jetzt auswerten: Das Seitendokument kann danach entladen werden.
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(entry.page));
    const task = this.transact(derivedDocName(name.projectId), null, (derived) => writeExtract(derived, name.entityId, copy)).catch((e: unknown) => this.log(`Auswertung von ${docName} fehlgeschlagen`, e));
    this.deriving.add(task);
    void task.finally(() => this.deriving.delete(task));
  }

  private observe(document: Document, documentName: string): void {
    const name = parseDocName(documentName);
    if (!name || name.type === 'derived') return;
    const { projectId } = name;
    const pending = new Map<unknown, LogEntry[]>();
    for (const kind of kindsOf(name.type)) {
      document.getMap(kind).observeDeep((events, transaction) => {
        const entries = pending.get(transaction) ?? [];
        pending.set(transaction, entries);
        for (const event of events) {
          const [id, field] = event.path.map(String);
          if (event.target instanceof Y.Array) {
            const deleted = [...event.changes.deleted].flatMap((item): unknown[] => item.content.getContent());
            entries.push({ kind, id: id ?? '', field: field ?? '', before: readMvEntries(deleted).map((e) => e.v), after: summary(event.target) });
          } else {
            const flat = new Map<string, LogEntry>();
            for (const [key, change] of event.changes.keys) {
              const target = event.target as Y.Map<unknown>;
              if (id === undefined) entries.push({ kind, id: key, field: '*', after: change.action === 'delete' ? '(entfernt)' : '(neu)' });
              else if (key.includes('#')) {
                // Flach gespeicherte Felder: entfernte und neue Schlüssel ergeben zusammen eine Änderung.
                const field = key.split('#')[0]!;
                const entry = flat.get(field) ?? { kind, id, field, before: [] as unknown[], after: [] as unknown[] };
                flat.set(field, entry);
                if (change.action === 'delete') (entry.before as unknown[]).push(...readMvEntries([change.oldValue]).map((e) => e.v));
                else (entry.after as unknown[]).push(...readMvEntries([target.get(key)]).map((e) => e.v));
              } else entries.push({ kind, id, field: key, before: summary(change.oldValue), after: summary(target.get(key)) });
            }
            entries.push(...flat.values());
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
  disconnect(match: (context: CollabContext, projectId: string | undefined, documentName: string) => boolean): void {
    for (const document of this.hocuspocus.documents.values()) {
      const projectId = parseDocName(document.name)?.projectId;
      for (const connection of document.getConnections()) {
        if (match(connection.context as CollabContext, projectId, document.name)) {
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

  /**
   * Stand aller Dokumente eines Projekts. Gespeicherte werden zuerst geladen; geöffnete werden danach
   * in einem Zug ohne Unterbrechung kodiert, sodass keine Änderung zwischen ihnen liegt.
   */
  async snapshotProject(projectId: string, wanted?: (docName: string) => boolean): Promise<Map<string, Uint8Array>> {
    const stored = await this.db.selectFrom('doc_state').select('doc_name').where('project_id', '=', projectId)
      .union(this.db.selectFrom('doc_update').select('doc_name').where('project_id', '=', projectId)).orderBy('doc_name').execute();
    const names = new Set(stored.map((r) => r.doc_name));
    const live = this.hocuspocus.documents;
    for (const name of live.keys()) if (parseDocName(name)?.projectId === projectId) names.add(name);
    const selected = [...names].filter((n) => wanted?.(n) ?? true);
    // Während des Lesens schliessen und öffnen sich Dokumente. Gelesen wird, bis jedes nicht geöffnete in seinem
    // heutigen Stand vorliegt; erst dann folgt ohne Unterbrechung das Zusammensetzen.
    const loaded = new Map<string, { data: Uint8Array | null; version: number }>();
    for (;;) {
      const outdated = selected.filter((n) => !live.has(n) && loaded.get(n)?.version !== this.store.version(n));
      if (outdated.length === 0) break;
      for (const name of outdated) {
        const version = this.store.version(name);
        loaded.set(name, { data: await this.store.load(name), version });
      }
    }
    const result = new Map<string, Uint8Array>();
    for (const name of selected) {
      const document = live.get(name);
      const data = document ? Y.encodeStateAsUpdate(document) : loaded.get(name)?.data;
      if (data) result.set(name, data);
    }
    return result;
  }

  /** Wartet auf ausstehende Auswertungen. */
  async settle(): Promise<void> {
    for (const docName of [...this.pending.keys()]) this.derive(docName);
    await Promise.all(this.deriving);
  }

  async close(): Promise<void> {
    clearInterval(this.sweep);
    await this.settle();
    this.hocuspocus.closeConnections();
    await this.settle();
    this.hocuspocus.flushPendingStores();
    await new Promise((r) => setTimeout(r, 50));
    await this.store.flush();
  }
}
