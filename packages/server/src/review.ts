import { createHash } from 'node:crypto';
import * as Y from 'yjs';
import {
  cabinetContent, cabinetDocs, fieldSettingKey, FILE_LIMITS, indexDocName, newId, nextRevision, readIndex, readProjectFile, restoreDoc, restorePlan, writeProjectFile,
  type Id, type Lock, type ProjectDocs,
} from '@voltaro/shared';
import type { AuthSession } from './auth';
import { compareSides, type CompareInput, type CompareResult } from './compare-job';
import type { Collab } from './collab';
import { audit, type Db } from './db';
import { HttpError, notFound } from './errors';
import type { PdfService } from './pdf-service';
import { toProjectDocs } from './state';
import { inWorker } from './worker';

const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const conflict = (code: string, message: string) => new HttpError(409, code, message);
/** Datum für Revisionstabelle und Schriftfeld. */
const today = () => new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Zurich' }).format(new Date());

/** Versionsstände, Revisionen, Freigabe, Vergleich und Wiederherstellen. */
export class ReviewService {
  private queues = new Map<Id, Promise<unknown>>();
  private comparing = 0;
  constructor(private readonly db: Db, private readonly collab: Collab, private readonly pdf: PdfService) {}

  /** Freigabe, Aufheben der Sperre und Wiederherstellen laufen je Projekt nacheinander. */
  private exclusive<T>(projectId: Id, task: () => Promise<T>): Promise<T> {
    const next = (this.queues.get(projectId) ?? Promise.resolve()).then(task);
    this.queues.set(projectId, next.catch(() => undefined));
    return next;
  }

  async overview(projectId: Id) {
    const rows = await this.db.selectFrom('snapshot')
      .leftJoin('users as c', 'c.id', 'snapshot.created_by').leftJoin('users as d', 'd.id', 'snapshot.decided_by')
      .select(['snapshot.id', 'kind', 'location_id as locationId', 'label', 'note', 'status', 'reason', 'sha256', 'pdf_sha256 as pdfSha256', 'snapshot.created_at as createdAt', 'decided_at as decidedAt', 'c.display_name as createdBy', 'd.display_name as decidedBy'])
      .where('project_id', '=', projectId).orderBy('snapshot.created_at', 'desc').orderBy('snapshot.id', 'desc').execute();
    const locks = [...(await this.collab.locksOf(projectId))].map(([locationId, l]) => ({ locationId, snapshotId: l.snapshotId, label: l.label }));
    return { versions: rows.filter((r) => r.kind === 'version'), revisions: rows.filter((r) => r.kind === 'revision'), locks };
  }

  async find(projectId: Id, id: Id) {
    const row = await this.db.selectFrom('snapshot').selectAll().where('project_id', '=', projectId).where('id', '=', id).executeTakeFirst();
    if (!row) throw notFound();
    return row;
  }

  private documents(projectId: Id) { return this.collab.snapshotProject(projectId, (n) => !n.endsWith('/derived')); }

  /** Als Projektdatei: lesbar ohne laufendes Programm. Was sich nicht wieder lesen liesse, wird nicht gespeichert. */
  private pack(docs: ProjectDocs, name: string): Buffer {
    const bytes = writeProjectFile(docs, name, new Date());
    if (bytes.length > FILE_LIMITS.zipBytes) throw new HttpError(413, 'too-large', 'Das Projekt ist für einen Stand zu gross.');
    readProjectFile(bytes);
    return Buffer.from(bytes);
  }

  private async projectName(projectId: Id) {
    return (await this.db.selectFrom('project').select('name').where('id', '=', projectId).executeTakeFirstOrThrow()).name;
  }

  async createVersion(projectId: Id, userId: string, name: string, note: string): Promise<Id> {
    const data = this.pack(toProjectDocs(await this.documents(projectId)), await this.projectName(projectId));
    const id = newId();
    await this.db.insertInto('snapshot').values({ id, project_id: projectId, kind: 'version', label: name, note, data, sha256: sha256(data), created_by: userId }).execute();
    return id;
  }

  private cabinet(docs: ProjectDocs, locationId: Id) {
    const location = readIndex(docs.index).locations.get(locationId);
    if (!location || location.deleted) throw notFound();
    return location;
  }

  submit(projectId: Id, userId: string, locationId: Id, label: string, note: string): Promise<Id> {
    return this.exclusive(projectId, async () => {
      if ((await this.collab.locksOf(projectId)).has(locationId)) throw conflict('locked', 'Der Schrank ist freigegeben. Zuerst eine neue Revision eröffnen.');
      const revisions = await this.db.selectFrom('snapshot').select(['label', 'status']).where('project_id', '=', projectId).where('kind', '=', 'revision').where('location_id', '=', locationId).execute();
      if (revisions.some((r) => r.status === 'submitted')) throw conflict('open', 'Für diesen Schrank wartet schon eine Revision auf die Prüfung.');
      if (revisions.some((r) => r.status === 'approved' && r.label === label)) throw conflict('label', `Die Revision ${label} gibt es schon. Vorschlag: ${nextRevision(revisions.map((r) => r.label))}`);
      const docs = toProjectDocs(await this.documents(projectId));
      this.cabinet(docs, locationId);
      const data = this.pack(docs, await this.projectName(projectId));
      const id = newId();
      await this.db.insertInto('snapshot').values({ id, project_id: projectId, kind: 'revision', location_id: locationId, label, note, data, sha256: sha256(data), digest: sha256(cabinetContent(docs, locationId)), status: 'submitted', created_by: userId }).execute();
      await audit(this.db, userId, 'revision.submitted', { projectId, locationId, id, label });
      return id;
    });
  }

  private async submitted(projectId: Id, id: Id) {
    const row = await this.find(projectId, id);
    if (row.kind !== 'revision') throw notFound();
    if (row.status !== 'submitted') throw conflict('decided', 'Über diese Revision ist schon entschieden.');
    return row;
  }

  reject(projectId: Id, userId: string, id: Id, reason: string): Promise<void> {
    return this.exclusive(projectId, async () => {
      const row = await this.submitted(projectId, id);
      await this.db.updateTable('snapshot').set({ status: 'rejected', reason, decided_by: userId, decided_at: new Date() }).where('id', '=', id).execute();
      await audit(this.db, userId, 'revision.rejected', { projectId, locationId: row.location_id, id });
    });
  }

  /**
   * Zuerst sperren, dann den Stand festhalten: So kann nichts eintreffen, das im Schrank steht, aber in der
   * Revision fehlt. Schlägt etwas fehl, wird die Sperre zurückgenommen.
   */
  approve(projectId: Id, session: AuthSession, id: Id): Promise<void> {
    return this.exclusive(projectId, async () => {
      const row = await this.submitted(projectId, id);
      const locationId = row.location_id!;
      const approvedAt = new Date();
      const index = readIndex(await this.collab.snapshot(indexDocName(projectId)));
      const lock: Lock = { snapshotId: id, label: row.label, approvedAt: approvedAt.toISOString(), docs: cabinetDocs(index, locationId) };
      await this.collab.setLock(projectId, locationId, lock);
      try {
        const docs = toProjectDocs(await this.documents(projectId));
        this.cabinet(docs, locationId);
        if (sha256(cabinetContent(docs, locationId)) !== row.digest) throw conflict('changed', 'Der Schrank wurde seit dem Einreichen geändert. Bitte neu einreichen.');
        const author = await this.db.selectFrom('users').select('display_name').where('id', '=', row.created_by).executeTakeFirstOrThrow();
        const settings: [string, unknown][] = [
          [`rev:${id}`, { location: locationId, index: row.label, date: today(), text: row.note, by: author.display_name }],
          [fieldSettingKey('revision', locationId), row.label],
          [fieldSettingKey('checker', locationId), session.user.displayName],
        ];
        const apply = (doc: Y.Doc) => { for (const [key, value] of settings) doc.getMap('settings').set(key, value); };
        apply(docs.index);
        const name = await this.projectName(projectId);
        const data = this.pack(docs, name);
        const states = new Map<string, Uint8Array>([
          [indexDocName(projectId), Y.encodeStateAsUpdate(docs.index)],
          ...[...docs.locations].map(([e, d]): [string, Uint8Array] => [`p/${projectId}/loc/${e}`, Y.encodeStateAsUpdate(d)]),
          ...[...docs.pages].map(([e, d]): [string, Uint8Array] => [`p/${projectId}/page/${e}`, Y.encodeStateAsUpdate(d)]),
        ]);
        const pdf = await this.pdf.render(projectId, name, () => Promise.resolve(states), { locations: [locationId] });
        if (pdf === 'busy') throw new HttpError(429, 'busy', 'Es laufen bereits Exporte. Bitte kurz warten.');
        if (typeof pdf === 'string') throw new HttpError(422, 'pdf', 'Das PDF der Revision lässt sich nicht erzeugen.');
        await this.db.transaction().execute(async (tx) => {
          await tx.updateTable('snapshot').set({ status: 'approved', decided_by: session.user.id, decided_at: approvedAt, data, sha256: sha256(data), pdf, pdf_sha256: sha256(pdf) }).where('id', '=', id).execute();
          await tx.insertInto('location_lock').values({ project_id: projectId, location_id: locationId, snapshot_id: id, lock: JSON.stringify(lock) }).execute();
        });
        await this.collab.transact(indexDocName(projectId), session, apply);
        await audit(this.db, session.user.id, 'revision.approved', { projectId, locationId, id, label: row.label, sha256: sha256(data) });
      } catch (error) {
        await this.collab.setLock(projectId, locationId, null);
        throw error;
      }
    });
  }

  reopen(projectId: Id, userId: string, locationId: Id): Promise<void> {
    return this.exclusive(projectId, async () => {
      const removed = await this.db.deleteFrom('location_lock').where('project_id', '=', projectId).where('location_id', '=', locationId).returning('snapshot_id').executeTakeFirst();
      if (!removed) throw conflict('not-locked', 'Der Schrank ist nicht gesperrt.');
      await this.collab.setLock(projectId, locationId, null);
      await audit(this.db, userId, 'revision.reopened', { projectId, locationId, id: removed.snapshot_id });
    });
  }

  /** Schreibt einen alten Stand als neue Änderung; vorher entsteht ein Versionsstand. */
  restore(projectId: Id, session: AuthSession, id: Id, location: Id | undefined): Promise<{ skipped: Id[] }> {
    return this.exclusive(projectId, async () => {
      const row = await this.find(projectId, id);
      const scope = location ?? (row.kind === 'revision' ? row.location_id! : undefined);
      const locked = new Set((await this.collab.locksOf(projectId)).keys());
      if (scope && locked.has(scope)) throw conflict('locked', 'Der Schrank ist freigegeben. Zuerst eine neue Revision eröffnen.');
      const old = readProjectFile(new Uint8Array(row.data)).docs;
      await this.createVersion(projectId, session.user.id, `Vor Wiederherstellung von ${row.label}`.slice(0, 100), '');
      const live = toProjectDocs(await this.documents(projectId));
      const ctx = { userId: session.user.id, now: Date.now };
      for (const step of restorePlan(old, live, { ...(scope ? { location: scope } : {}), locked })) {
        const docName = step.type === 'index' ? indexDocName(projectId) : `p/${projectId}/${step.type}/${step.id}`;
        // Nur Dokumente öffnen, in denen sich etwas ändert.
        const copy = step.type === 'index' ? live.index : ((step.type === 'loc' ? live.locations : live.pages).get(step.id!) ?? new Y.Doc());
        let changes = false;
        const probe = new Y.Doc();
        Y.applyUpdate(probe, Y.encodeStateAsUpdate(copy));
        probe.on('update', () => { changes = true; });
        restoreDoc(probe, step, ctx);
        if (changes) await this.collab.transact(docName, session, (doc) => restoreDoc(doc, step, ctx));
      }
      await audit(this.db, session.user.id, 'snapshot.restored', { projectId, id, location: scope ?? null });
      return { skipped: scope ? [] : [...locked] };
    });
  }

  async compare(projectId: Id, from: Id, to: Id | 'current', location: Id | undefined): Promise<CompareResult> {
    if (this.comparing >= 2) throw new HttpError(429, 'busy', 'Es laufen bereits Vergleiche. Bitte kurz warten.');
    this.comparing++;
    try {
      const before = { file: new Uint8Array((await this.find(projectId, from)).data) };
      const after = to === 'current' ? { documents: await this.documents(projectId) } : { file: new Uint8Array((await this.find(projectId, to)).data) };
      return await inWorker<CompareInput, CompareResult>('compare-worker.js', { before, after, ...(location ? { location } : {}) }, compareSides);
    } finally {
      this.comparing--;
    }
  }
}
