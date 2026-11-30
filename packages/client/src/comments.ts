import { newId, T, type Id } from '@voltaro/shared';
import { api, ApiError, errorText, type User } from './api';
import { commentKey } from './local';

export interface Comment {
  id: Id; pageId: Id; elementId: Id | null; body: string; author: string; createdAt: string; doneAt: string | null; doneBy: string | null;
  /** Noch nicht beim Server. */
  pending?: boolean;
}
interface Draft { id: Id; pageId: Id; elementId?: Id; body: string; createdAt: string }
interface Stored { items: Comment[]; outbox: Draft[] }

/** Kommentare eines Projekts mit Ausgangsliste für offline Verfasstes. */
export class CommentStore {
  private items: Comment[] = [];
  private outbox: Draft[] = [];
  private busy: Promise<void> | null = null;
  private again = false;
  list: Comment[] = [];
  error: string | null = null;

  constructor(private readonly projectId: Id, private readonly user: User, private readonly keep: boolean, private readonly changed: () => void) {
    try {
      const stored = keep ? (JSON.parse(localStorage.getItem(commentKey(user.id, projectId)) ?? 'null') as Stored | null) : null;
      if (stored) ({ items: this.items, outbox: this.outbox } = stored);
    } catch { /* ohne lokale Kopie weiter */ }
    this.publish();
  }

  private publish() {
    const known = new Set(this.items.map((c) => c.id));
    this.list = [...this.items, ...this.outbox.filter((d) => !known.has(d.id)).map((d): Comment => ({ ...d, elementId: d.elementId ?? null, author: this.user.displayName, doneAt: null, doneBy: null, pending: true }))];
    if (this.keep) try { localStorage.setItem(commentKey(this.user.id, this.projectId), JSON.stringify({ items: this.items, outbox: this.outbox } satisfies Stored)); } catch { /* Speicher voll */ }
    this.changed();
  }

  add(pageId: Id, body: string, elementId?: Id): void {
    this.outbox.push({ id: newId(), pageId, body, createdAt: new Date().toISOString(), ...(elementId ? { elementId } : {}) });
    this.error = null;
    this.publish();
    void this.refresh();
  }

  async setDone(id: Id, done: boolean): Promise<void> {
    this.error = null;
    try { await api('PATCH', `/projects/${this.projectId}/comments/${id}`, { done }); } catch (e) { this.error = errorText(e); this.publish(); return; }
    await this.refresh();
  }

  /** Sendet Wartendes und liest den Stand. Gleichzeitige Aufrufe laufen nacheinander. */
  refresh(): Promise<void> {
    if (this.busy) { this.again = true; return this.busy; }
    this.busy = this.sync().finally(() => { this.busy = null; if (this.again) { this.again = false; void this.refresh(); } });
    return this.busy;
  }

  private async sync(): Promise<void> {
    try {
      for (const draft of [...this.outbox]) {
        const body = { id: draft.id, pageId: draft.pageId, body: draft.body, ...(draft.elementId ? { elementId: draft.elementId } : {}) };
        try { await api('POST', `/projects/${this.projectId}/comments`, body); } catch (e) {
          // Abgelehntes (fehlendes Recht, ungültig) wird gemeldet und nicht endlos wiederholt.
          if (!(e instanceof ApiError) || e.status === 401 || e.status === 429 || e.status >= 500) throw e;
          this.error = `${T.commentRejected} ${e.message} «${draft.body.slice(0, 80)}»`;
        }
        this.outbox = this.outbox.filter((d) => d.id !== draft.id);
      }
      this.items = await api<Comment[]>('GET', `/projects/${this.projectId}/comments`);
    } catch { /* Ohne Netz bleibt alles, wie es ist. */ }
    this.publish();
  }
}
