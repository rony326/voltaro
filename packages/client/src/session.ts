import { HocuspocusProvider, HocuspocusProviderWebsocket, WebSocketStatus } from '@hocuspocus/provider';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import {
  buildTree, can, checkIndex, CommandHistory, indexDocName, readIndex, type AppliedCommand, type CheckIssue, type CommandContext, type ProjectIndex, type ProjectTree, type Role,
} from '@voltaro/shared';
import type { ProjectInfo, User } from './api';
import { clearLocalDoc, localDocName } from './local';

export interface Peer { clientId: number; id: string; name: string; color: string; selection?: string; editing?: string }
export interface Snapshot {
  index: ProjectIndex; tree: ProjectTree; issues: CheckIssue[]; ready: boolean; status: 'connected' | 'connecting' | 'offline';
  unsynced: number; denied: boolean; readOnly: boolean; rejected: boolean; peers: Peer[]; canUndo: boolean; canRedo: boolean; notice: string | null;
}

const REJECT_AFTER_MS = 3000;

/** Ein geöffnetes Projekt: Dokument, Verbindung, lokale Kopie, Undo-Stapel. */
export class ProjectSession {
  readonly doc = new Y.Doc();
  readonly ctx: CommandContext;
  readonly history: CommandHistory;
  private readonly socket: HocuspocusProviderWebsocket;
  private readonly provider: HocuspocusProvider;
  private readonly local: IndexeddbPersistence | null;
  private listeners = new Set<() => void>();
  private snapshot: Snapshot;
  private status: Snapshot['status'] = 'connecting';
  private ready = false;
  private denied = false;
  private notice: string | null = null;
  private role: Role;
  private scheduled = false;
  private destroyed = false;
  private rejectedSince: number | null = null;

  constructor(readonly project: ProjectInfo, user: User, private readonly onReconnect: () => void) {
    this.role = project.role;
    this.ctx = { userId: user.id, now: Date.now };
    this.history = new CommandHistory(this.doc, this.ctx);
    const name = indexDocName(project.id);
    this.local = project.offlineAllowed ? new IndexeddbPersistence(localDocName(user.id, name), this.doc) : null;
    if (!this.local) void clearLocalDoc(user.id, name);
    this.socket = new HocuspocusProviderWebsocket({ url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`, minDelay: 500, delay: 1000, maxDelay: 10_000 });
    this.provider = new HocuspocusProvider({
      websocketProvider: this.socket, name, document: this.doc, token: 'session',
      onStatus: ({ status }) => {
        this.status = status === WebSocketStatus.Connected ? 'connected' : status === WebSocketStatus.Connecting && this.status !== 'offline' ? 'connecting' : 'offline';
        this.refresh();
      },
      onSynced: () => { this.ready = true; this.denied = false; this.onReconnect(); this.refresh(); },
      onUnsyncedChanges: () => this.refresh(),
      onAuthenticationFailed: () => { this.denied = true; this.onReconnect(); this.refresh(); },
      onAwarenessChange: () => this.refresh(),
    });
    // Erst die lokale Kopie laden, dann verbinden: Sonst ginge sie als Änderung an den Server,
    // die er bei Lesern nie bestätigt.
    void (this.local?.whenSynced ?? Promise.resolve()).then(() => {
      if (this.destroyed) return;
      if (this.doc.getMap('meta').size > 0) this.ready = true;
      this.provider.attach();
      this.refresh();
    });
    // Ohne eigene Angabe sendet der Client keine Präsenz. Name und Farbe ergänzt der Server.
    this.provider.setAwarenessField('online', true);
    this.doc.on('update', this.refresh);
    window.addEventListener('offline', this.goOffline);
    this.snapshot = this.compute();
  }

  private goOffline = () => { this.status = 'offline'; this.refresh(); };

  setRole(role: Role): void { this.role = role; this.refresh(); }
  get unsynced(): number { return this.provider.unsyncedChanges; }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getSnapshot = () => this.snapshot;

  /** Mehrere Änderungen innerhalb eines Ticks ergeben eine Neuberechnung. */
  private refresh = () => {
    if (this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => { this.scheduled = false; this.snapshot = this.compute(); for (const l of this.listeners) l(); });
  };

  private compute(): Snapshot {
    const index = readIndex(this.doc);
    const scopeReadOnly = this.status === 'connected' && this.provider.authorizedScope === 'readonly';
    const readOnly = !can(this.role, 'edit') || scopeReadOnly;
    // Während des Verbindungsaufbaus zählt der Provider kurz eine Änderung. Erst was bleibt, wurde abgelehnt.
    if (!(readOnly && this.status === 'connected' && this.provider.unsyncedChanges > 0)) this.rejectedSince = null;
    else if (this.rejectedSince === null) { this.rejectedSince = Date.now(); setTimeout(this.refresh, REJECT_AFTER_MS + 50); }
    const rejected = this.rejectedSince !== null && Date.now() - this.rejectedSince >= REJECT_AFTER_MS;
    const own = this.provider.awareness?.clientID;
    const peers = [...(this.provider.awareness?.getStates() ?? [])].flatMap(([clientId, s]): Peer[] => {
      const user = s.user as { id: string; name: string; color: string } | undefined;
      if (!user || clientId === own) return [];
      return [{ clientId, ...user, ...(typeof s.selection === 'string' ? { selection: s.selection } : {}), ...(typeof s.editing === 'string' ? { editing: s.editing } : {}) }];
    });
    return {
      index, tree: buildTree(index), issues: checkIndex(index), ready: this.ready, status: this.status, unsynced: this.provider.unsyncedChanges, denied: this.denied, readOnly,
      rejected, peers, canUndo: this.history.canUndo && !readOnly, canRedo: this.history.canRedo && !readOnly, notice: this.notice,
    };
  }

  run(command: () => AppliedCommand): void {
    if (this.snapshot.readOnly) return;
    this.notice = null;
    this.history.push(command());
    this.refresh();
  }
  create(command: () => { id: string; applied: AppliedCommand }): string | null {
    if (this.snapshot.readOnly) return null;
    const result = command();
    this.notice = null;
    this.history.push(result.applied);
    this.refresh();
    return result.id;
  }
  step(direction: 'undo' | 'redo', partialText: string): void {
    if (this.snapshot.readOnly) return;
    const result = this.history[direction]();
    this.notice = result && result.skipped > 0 ? partialText : null;
    this.refresh();
  }
  present(field: 'selection' | 'editing', value: string | null): void { this.provider.setAwarenessField(field, value); }

  async destroy(): Promise<void> {
    this.destroyed = true;
    window.removeEventListener('offline', this.goOffline);
    this.provider.destroy();
    this.socket.destroy();
    await this.local?.destroy();
    this.doc.destroy();
  }
}
