import { HocuspocusProvider, HocuspocusProviderWebsocket, WebSocketStatus } from '@hocuspocus/provider';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import {
  buildTree, can, clientToken, checkIndex, CommandHistory, LockedError, lockedDocs, readLocks, type EntityKind, type Lock, ProjectResolver, readTerminals, type ProjectTerminal, derivedDocName, extractPage, indexDocName, initDoc, parseDocName, readDevices, readExtracts, readIndex, readPage, readSymbols,
  type AppliedCommand, type SymbolDef, type CheckIssue, type CommandContext, type Id, type PageExtract, type Project, type ProjectDevice, type ProjectIndex,
  type ProjectTree, type Role,
} from '@voltaro/shared';
import type { ProjectInfo, User } from './api';
import { CommentStore, type Comment } from './comments';
import { clearLocalDoc, clearLocalProject, localDocName, saveLocalCopy } from './local';

export interface Peer {
  clientId: number; id: string; name: string; color: string; selection?: string; editing?: string;
  /** Nur auf Seitendokumenten. */
  cursor?: [number, number]; selected?: string[]; drag?: [number, number];
}
export interface Snapshot {
  index: ProjectIndex; tree: ProjectTree; issues: CheckIssue[]; ready: boolean; status: 'connected' | 'connecting' | 'offline';
  /** Projektweite Auswertung: Betriebsmittel, Verweise, Prüfungen. */
  project: Project;
  unsynced: number; denied: boolean; readOnly: boolean; rejected: boolean; peers: Peer[]; canUndo: boolean; canRedo: boolean; notice: string | null;
  /** Freigegebene Schränke. */
  locks: Map<Id, Lock>;
  /** Änderungen an Freigegebenem, die der Server nicht annimmt. */
  lockedPending: boolean;
  /** Der Server verlangt einen neueren Programmstand. */
  outdated: boolean;
  comments: Comment[]; commentError: string | null;
  /** Zählt, wenn sich Versionsstände oder Revisionen ändern. */
  reviewRevision: number;
  /** Hinweis nach dem Löschen mit dem Angebot, es rückgängig zu machen. */
  undoOffer: string | null;
}

const REJECT_AFTER_MS = 3000;

class Store {
  private listeners = new Set<() => void>();
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  protected emit() { for (const l of this.listeners) l(); }
}

/** Ein geöffnetes Yjs-Dokument mit Verbindung und lokaler Kopie. */
export class DocHandle extends Store {
  readonly doc = new Y.Doc();
  readonly provider: HocuspocusProvider;
  private readonly local: IndexeddbPersistence | null;
  /** Inhalt ist bekannt: lokal vorhanden oder vom Server abgeglichen. */
  ready = false;
  revision = 0;
  peerRevision = 0;
  private destroyed = false;
  private scheduled = false;
  private peerCache: Peer[] = [];

  constructor(name: string, socket: HocuspocusProviderWebsocket, localName: string | null, hooks: { changed: () => void; synced?: () => void; denied?: (reason: string) => void; peers?: () => void; message?: (payload: string) => void }) {
    super();
    this.local = localName ? new IndexeddbPersistence(localName, this.doc) : null;
    this.provider = new HocuspocusProvider({
      websocketProvider: socket, name, document: this.doc, token: clientToken(),
      onSynced: () => { this.ready = true; hooks.synced?.(); this.bump(); hooks.changed(); },
      onUnsyncedChanges: () => hooks.changed(),
      onAuthenticationFailed: ({ reason }) => hooks.denied?.(reason),
      onStateless: ({ payload }) => hooks.message?.(payload),
      onAwarenessChange: () => { this.readPeers(); this.emit(); hooks.peers?.(); },
    });
    this.doc.on('update', () => { this.bump(); hooks.changed(); });
    // Erst die lokale Kopie laden, dann verbinden: Sonst ginge sie als Änderung an den Server,
    // die er bei Lesern nie bestätigt.
    void (this.local?.whenSynced ?? Promise.resolve()).then(() => {
      if (this.destroyed) return;
      if (this.doc.getMap('meta').size > 0) this.ready = true;
      this.provider.attach();
      // Ohne eigene Angabe sendet der Client keine Präsenz. Name und Farbe ergänzt der Server.
      this.provider.setAwarenessField('online', true);
      this.bump();
      hooks.changed();
    });
  }

  private bump() {
    if (this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => { this.scheduled = false; this.revision++; this.emit(); });
  }

  private readPeers() {
    const own = this.provider.awareness?.clientID;
    this.peerCache = [...(this.provider.awareness?.getStates() ?? [])].flatMap(([clientId, s]): Peer[] => {
      const user = s.user as { id: string; name: string; color: string } | undefined;
      if (!user || clientId === own) return [];
      const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every((n) => Number.isFinite(n));
      return [{
        clientId, ...user,
        ...(typeof s.selection === 'string' ? { selection: s.selection } : {}), ...(typeof s.editing === 'string' ? { editing: s.editing } : {}),
        ...(pair(s.cursor) ? { cursor: s.cursor } : {}), ...(pair(s.drag) ? { drag: s.drag } : {}),
        ...(Array.isArray(s.selected) ? { selected: s.selected.filter((x): x is string => typeof x === 'string').slice(0, 2000) } : {}),
      }];
    });
    this.peerRevision++;
  }
  get peers() { return this.peerCache; }
  present(field: 'selection' | 'editing' | 'cursor' | 'selected' | 'drag', value: unknown): void { this.provider.setAwarenessField(field, value); }
  getRevision = () => this.revision;
  getVersion = () => `${this.revision}:${this.peerRevision}`;

  async destroy(): Promise<void> {
    this.destroyed = true;
    this.provider.destroy();
    await this.local?.destroy();
    this.doc.destroy();
  }
}

/** Ein geöffnetes Projekt: Strukturdokument, weitere Dokumente nach Bedarf, ein Undo-Stapel für alle. */
export class ProjectSession extends Store {
  readonly ctx: CommandContext;
  readonly history: CommandHistory;
  readonly main: DocHandle;
  private readonly socket: HocuspocusProviderWebsocket;
  private readonly docs = new Map<string, DocHandle>();
  private snapshot: Snapshot;
  private status: Snapshot['status'] = 'connecting';
  private denied = false;
  private outdated = false;
  private notice: string | null = null;
  private warning: string | null = null;
  /** Zuletzt Gelöschtes, solange es der nächste Schritt zurück ist. */
  private offer: { command: AppliedCommand; text: string } | null = null;
  role: Role;
  private scheduled = false;
  private rejectedSince: number | null = null;
  private lockedSince: number | null = null;
  private reviewRevision = 0;
  readonly comments: CommentStore;
  private lockCache: { version: number; main: number; locks: Map<Id, Lock>; docs: Set<string> } | null = null;
  private lockVersion = 0;
  private derived: { revision: number; index: ProjectIndex; tree: ProjectTree; issues: CheckIssue[] } | null = null;
  private readonly cleared: Promise<void>;
  private resolved: { key: string; project: Project } | null = null;
  private readonly extracts = new WeakMap<DocHandle, { revision: number; extract: PageExtract }>();
  private readonly deviceCache = new WeakMap<DocHandle, { revision: number; devices: Map<Id, ProjectDevice>; terminals: Map<Id, ProjectTerminal> }>();
  private devices: { key: string; devices: Map<Id, ProjectDevice>; terminals: Map<Id, ProjectTerminal> } | null = null;
  private readonly resolver = new ProjectResolver();
  private derivedCache: { revision: number; extracts: Map<Id, PageExtract> } | null = null;
  private symbolCache: { revision: number; symbols: Map<string, SymbolDef> } | null = null;

  constructor(readonly project: ProjectInfo, private readonly user: User, private readonly onReconnect: () => void) {
    super();
    this.role = project.role;
    this.ctx = { userId: user.id, now: Date.now, guard: (doc, kind, id, plain) => this.guard(doc, kind, id, plain) };
    this.comments = new CommentStore(project.id, user, project.offlineAllowed, () => this.refresh());
    this.history = new CommandHistory(this.ctx);
    this.cleared = project.offlineAllowed ? Promise.resolve() : clearLocalProject(user.id, project.id);
    this.socket = new HocuspocusProviderWebsocket({ url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`, minDelay: 500, delay: 1000, maxDelay: 10_000 });
    // Der Zustand gilt für die gemeinsame Verbindung. Ein Dokument, das erst später angehängt wird,
    // erfährt vergangene Wechsel nicht; deshalb wird die Verbindung selbst beobachtet.
    this.socket.on('status', ({ status }: { status: WebSocketStatus }) => this.setStatus(status));
    this.main = this.create(indexDocName(project.id), {
      synced: () => { this.denied = false; this.reviewRevision++; void this.comments.refresh(); this.onReconnect(); },
      message: (payload) => {
        if (payload === 'comments') void this.comments.refresh();
        if (payload === 'review') { this.reviewRevision++; this.refresh(); }
      },
      denied: (reason) => { if (reason === 'reload') this.outdated = true; else this.denied = true; this.onReconnect(); this.refresh(); },
      peers: () => this.refresh(),
    });
    this.derivedHandle = this.create(derivedDocName(project.id));
    this.derivedHandle.doc.getMap('locks').observe(() => { this.lockVersion++; this.refresh(); });
    window.addEventListener('offline', this.goOffline);
    window.addEventListener('online', this.goOnline);
    this.snapshot = this.compute();
  }

  private setStatus(status: WebSocketStatus): void {
    if (status === WebSocketStatus.Connected) queueMicrotask(() => void this.comments.refresh());
    this.status = status === WebSocketStatus.Connected ? 'connected' : status === WebSocketStatus.Connecting && this.status !== 'offline' ? 'connecting' : 'offline';
    this.refresh();
  }

  private create(name: string, hooks: { synced?: () => void; denied?: (reason: string) => void; peers?: () => void; message?: (payload: string) => void } = {}): DocHandle {
    if (!this.project.offlineAllowed) void this.cleared.then(() => clearLocalDoc(this.user.id, name));
    const handle = new DocHandle(name, this.socket, this.project.offlineAllowed ? localDocName(this.user.id, name) : null, { ...hooks, changed: () => this.refresh() });
    this.docs.set(name, handle);
    return handle;
  }
  /** Dokumente bleiben bis zum Verlassen des Projekts offen, damit Undo auf sie wirken kann. */
  open(type: 'loc' | 'page', id: Id): DocHandle {
    const name = `p/${this.project.id}/${type}/${id}`;
    return this.docs.get(name) ?? this.create(name);
  }
  /** Für neu angelegte Objekte: Das Dokument gilt sofort als bekannt, auch ohne Verbindung. */
  prepare(type: 'loc' | 'page', id: Id): void {
    const handle = this.open(type, id);
    initDoc(handle.doc);
    handle.ready = true;
  }

  private readonly derivedHandle: DocHandle;

  /** Serverauszüge, überlagert mit den hier geöffneten Seiten: So stimmen Verweise auch offline für alles Lokale. */
  private resolve(index: ProjectIndex): Project {
    for (const location of index.locations.values()) if (!location.deleted) this.open('loc', location.id);
    const handles = [...this.docs.entries()];
    const key = handles.map(([, h]) => `${h.revision}${h.ready ? '+' : ''}`).join();
    if (this.resolved?.key === key) return this.resolved.project;
    const deviceKey = handles.map(([n, h]) => (parseDocName(n)?.type === 'loc' ? `${n}:${h.revision}` : '')).join();
    if (this.devices?.key !== deviceKey) {
      const devices = new Map<Id, ProjectDevice>();
      const terminals = new Map<Id, ProjectTerminal>();
      for (const [docName, handle] of handles) {
        const name = parseDocName(docName);
        if (name?.type !== 'loc') continue;
        let cached = this.deviceCache.get(handle);
        if (cached?.revision !== handle.revision)
          this.deviceCache.set(handle, (cached = {
            revision: handle.revision, devices: new Map([...readDevices(handle.doc)].map(([id, d]) => [id, { ...d, locationId: name.entityId }])),
            terminals: new Map([...readTerminals(handle.doc)].map(([id, t]) => [id, { ...t, locationId: name.entityId }])),
          }));
        for (const [id, d] of cached.devices) devices.set(id, d);
        for (const [id, t] of cached.terminals) terminals.set(id, t);
      }
      this.devices = { key: deviceKey, devices, terminals };
    }
    const { devices, terminals } = this.devices;
    if (this.derivedCache?.revision !== this.derivedHandle.revision) this.derivedCache = { revision: this.derivedHandle.revision, extracts: readExtracts(this.derivedHandle.doc) };
    const extracts = new Map(this.derivedCache.extracts);
    for (const [docName, handle] of handles) {
      const name = parseDocName(docName);
      if (name?.type === 'page' && handle.ready) {
        let cached = this.extracts.get(handle);
        if (cached?.revision !== handle.revision) this.extracts.set(handle, (cached = { revision: handle.revision, extract: extractPage(readPage(handle.doc)) }));
        extracts.set(name.entityId, cached.extract);
      }
    }
    if (this.symbolCache?.revision !== this.main.revision) this.symbolCache = { revision: this.main.revision, symbols: readSymbols(this.main.doc) };
    const project = this.resolver.resolve({ indexDoc: this.main.doc, index, symbols: this.symbolCache.symbols, devices, terminals, extracts });
    this.resolved = { key, project };
    return project;
  }

  /**
   * Meldet der Browser «offline», kann die Verbindung scheinbar weiterbestehen. Sie wird geschlossen; der
   * Provider verbindet selbst neu, sobald der Server erreichbar ist, und der Status stimmt wieder.
   */
  private goOffline = () => { this.status = 'offline'; this.socket.webSocket?.close(); this.refresh(); };
  private goOnline = () => { void this.socket.connect(); };

  setRole(role: Role): void { this.role = role; this.refresh(); }

  /** Sperren aus dem abgeleiteten Dokument, mit den Namen der gesperrten Dokumente. */
  private locked(): { locks: Map<Id, Lock>; docs: Set<string> } {
    // Das abgeleitete Dokument ändert sich bei jeder Seitenänderung; neu gerechnet wird nur bei neuen Sperren oder neuer Struktur.
    if (this.lockCache?.version !== this.lockVersion) this.lockCache = { version: this.lockVersion, main: -1, locks: readLocks(this.derivedHandle.doc), docs: new Set() };
    const cache = this.lockCache;
    if (cache.locks.size && this.derived && cache.main !== this.derived.revision) {
      cache.main = this.derived.revision;
      cache.docs = new Set([...lockedDocs(this.derived.index, cache.locks)].map((d) => `p/${this.project.id}/${d}`));
    }
    return cache;
  }

  /** Verhindert Änderungen an Freigegebenem schon hier; verbindlich ist die Prüfung im Server. */
  private guard(doc: Y.Doc, kind: EntityKind | 'setting', id: string | null, plain?: Record<string, unknown>): void {
    const { locks, docs } = this.locked();
    if (locks.size === 0) return;
    if (doc !== this.main.doc) {
      for (const [name, handle] of this.docs) if (handle.doc === doc && docs.has(name)) throw new LockedError();
      return;
    }
    const entry = (map: string) => (id ? (doc.getMap(map).get(id) as Y.Map<unknown> | undefined) : undefined);
    if (kind === 'locations' && id && locks.has(id)) throw new LockedError();
    if (kind === 'pages' && locks.has((plain?.locationId ?? entry('pages')?.get('locationId')) as Id)) throw new LockedError();
    if (kind === 'setting' && [...locks.keys()].some((l) => id?.startsWith(`loc:${l}:`))) throw new LockedError();
  }
  get unsynced(): number { return [...this.docs.values()].reduce((sum, h) => sum + h.provider.unsyncedChanges, 0); }
  get doc(): Y.Doc { return this.main.doc; }
  getSnapshot = () => this.snapshot;

  /** Mehrere Änderungen innerhalb eines Ticks ergeben eine Neuberechnung. */
  private refresh = () => {
    if (this.scheduled || !this.main) return;
    this.scheduled = true;
    queueMicrotask(() => { this.scheduled = false; this.snapshot = this.compute(); this.emit(); });
  };

  private compute(): Snapshot {
    // `revision` zählt erst nach dem Microtask hoch; der Zustandsvektor ändert sich sofort.
    const revision = this.main.revision;
    if (!this.derived || this.derived.revision !== revision) {
      const index = readIndex(this.main.doc);
      this.derived = { revision, index, tree: buildTree(index), issues: checkIndex(index) };
    }
    const scopeReadOnly = this.status === 'connected' && this.main.provider.authorizedScope === 'readonly';
    const readOnly = !can(this.role, 'edit') || scopeReadOnly;
    const unsynced = this.unsynced;
    const { locks, docs } = this.locked();
    const stuck = this.status === 'connected' && [...this.docs].some(([name, h]) => docs.has(name) && h.provider.unsyncedChanges > 0);
    if (!stuck) this.lockedSince = null;
    else if (this.lockedSince === null) { this.lockedSince = Date.now(); setTimeout(this.refresh, REJECT_AFTER_MS + 50); }
    // Während des Verbindungsaufbaus zählt der Provider kurz eine Änderung. Erst was bleibt, wurde abgelehnt.
    if (!(readOnly && this.status === 'connected' && unsynced > 0)) this.rejectedSince = null;
    else if (this.rejectedSince === null) { this.rejectedSince = Date.now(); setTimeout(this.refresh, REJECT_AFTER_MS + 50); }
    return {
      ...this.derived, project: this.resolve(this.derived.index), ready: this.main.ready, status: this.status, unsynced, denied: this.denied, readOnly,
      rejected: this.rejectedSince !== null && Date.now() - this.rejectedSince >= REJECT_AFTER_MS, peers: this.main.peers,
      canUndo: this.history.canUndo && !readOnly, canRedo: this.history.canRedo && !readOnly, notice: this.notice,
      locks, lockedPending: this.lockedSince !== null && Date.now() - this.lockedSince >= REJECT_AFTER_MS,
      comments: this.comments.list, commentError: this.comments.error, reviewRevision: this.reviewRevision, outdated: this.outdated,
      undoOffer: !readOnly && this.offer && this.history.next('undo') === this.offer.command ? this.offer.text : null,
    };
  }

  /** Führt eine Änderung aus; trifft sie Freigegebenes, bleibt sie aus und wird gemeldet. */
  private attempt<R>(change: () => R): R | null {
    try { return change(); } catch (error) {
      if (!(error instanceof LockedError)) throw error;
      this.notice = error.message;
      return null;
    } finally { this.refresh(); }
  }

  /** Hinweis, der die nächste Änderung überdauert. */
  warn(text: string): void { this.warning = text; this.refresh(); }
  /** Hinweis sofort zeigen, bis zur nächsten Änderung. */
  tell(text: string): void { this.notice = text; this.refresh(); }

  /** Mit `merge` werden aufeinanderfolgende Übernahmen desselben Felds ein Rückgängig-Schritt. */
  run(command: () => AppliedCommand, merge?: string): void {
    if (this.snapshot.readOnly) return;
    this.notice = this.warning;
    this.warning = null;
    this.attempt(() => this.history.push(command(), merge));
  }
  /** Esc im Feld: nimmt die Übernahmen mit diesem Schlüssel zurück, ohne Wiederholen-Eintrag. */
  revert(merge: string): void {
    if (this.snapshot.readOnly) return;
    this.attempt(() => this.history.revert(merge));
  }
  /** Löschen ohne Rückfrage: Danach wird angeboten, es rückgängig zu machen. */
  remove(text: string, command: () => AppliedCommand): void {
    const before = this.history.next('undo');
    this.run(command);
    const made = this.history.next('undo');
    this.offer = made && made !== before ? { command: made, text } : null;
    this.refresh();
  }
  dismissOffer(): void { this.offer = null; this.refresh(); }
  insert<R extends { applied: AppliedCommand }>(command: () => R): R | null {
    if (this.snapshot.readOnly) return null;
    this.notice = null;
    return this.attempt(() => { const result = command(); this.history.push(result.applied); return result; });
  }
  step(direction: 'undo' | 'redo', partialText: string): void {
    if (this.snapshot.readOnly) return;
    this.notice = null;
    this.attempt(() => {
      // Erst alles prüfen: Ein halb ausgeführter Schritt wäre nicht mehr umkehrbar.
      for (const c of this.history.next(direction)?.changes ?? []) this.guard(c.doc, c.type === 'setting' ? 'setting' : c.kind, c.type === 'setting' ? c.key : c.id);
      const result = this.history[direction]();
      if (result && result.skipped > 0) this.notice = partialText;
    });
  }
  present(field: 'selection' | 'editing', value: string | null): void { this.main.present(field, value); }

  /** Sichert, was auf diesem Gerät vorliegt, als Projektdatei. */
  saveLocalCopy(): Promise<void> {
    return saveLocalCopy(this.user.id, this.project, new Map([...this.docs].map(([name, h]) => [name, h.doc])));
  }
  /**
   * Verwirft die lokalen Kopien aller Dokumente mit nicht angenommenen Änderungen und lädt neu; danach gilt dort
   * der Stand des Servers.
   */
  async discardPending(): Promise<void> {
    const pending = [...this.docs].filter(([, h]) => h.provider.unsyncedChanges > 0).map(([name]) => name);
    await this.destroy();
    await Promise.all(pending.map((name) => clearLocalDoc(this.user.id, name)));
    location.reload();
  }

  async destroy(): Promise<void> {
    window.removeEventListener('offline', this.goOffline);
    window.removeEventListener('online', this.goOnline);
    const handles = [...this.docs.values()];
    const done = Promise.all(handles.map((h) => h.destroy()));
    this.socket.destroy();
    await done;
  }
}
