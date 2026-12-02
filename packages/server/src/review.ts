import * as Y from 'yjs';
import { cabinetDocs, fieldSettingKey, indexDocName, newId, nextRevision, readIndex, type Id, type Lock } from '@voltaro/shared';
import type { AuthSession } from './auth';
import type { Collab } from './collab';
import { audit, type Db } from './db';
import { HttpError, notFound } from './errors';
import type { PdfService } from './pdf-service';
import { qrCodesOf } from './qr';
import { lockLinks, type ShareService } from './share';
import { JOBS, runJob, sha256, type CompareResult, type Job, type PackInput, type PackResult } from './review-job';
import { inWorker } from './worker';

const job = <K extends Job['job']>(name: K, input: Extract<Job, { job: K }>['input']) =>
  inWorker<Job, ReturnType<(typeof JOBS)[K]>>('review-worker.js', { job: name, input } as Job, (j) => runJob(j) as ReturnType<(typeof JOBS)[K]>);
const conflict = (code: string, message: string) => new HttpError(409, code, message);
/** Datum für Revisionstabelle und Schriftfeld. */
const today = () => new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Zurich' }).format(new Date());

/** Versionsstände, Revisionen, Freigabe, Vergleich und Wiederherstellen. */
export class ReviewService {
  private queues = new Map<Id, Promise<unknown>>();
  private comparing = 0;
  constructor(private readonly db: Db, private readonly collab: Collab, private readonly pdf: PdfService, private readonly share: ShareService, private readonly origin: string) {}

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

  private async projectName(projectId: Id) {
    return (await this.db.selectFrom('project').select('name').where('id', '=', projectId).executeTakeFirstOrThrow()).name;
  }

  /** Hält den Stand aller Dokumente als Projektdatei fest. */
  private async pack(input: Omit<PackInput, 'documents'>): Promise<Extract<PackResult, { data: Uint8Array }>> {
    const result = await job('pack', { ...input, documents: await this.documents(input.projectId) });
    if (!('problem' in result)) return result;
    if (result.problem === 'missing') throw notFound();
    if (result.problem === 'too-large') throw new HttpError(413, 'too-large', 'Das Projekt ist für einen Stand zu gross.');
    throw new HttpError(422, 'unreadable', `Das Projekt enthält Daten, die sich nicht wieder lesen liessen: ${result.detail ?? ''}`);
  }

  async createVersion(projectId: Id, userId: string, name: string, note: string): Promise<Id> {
    const packed = await this.pack({ projectId, name: await this.projectName(projectId) });
    const id = newId();
    await this.db.insertInto('snapshot').values({ id, project_id: projectId, kind: 'version', label: name, note, data: Buffer.from(packed.data), sha256: packed.sha256, created_by: userId }).execute();
    return id;
  }

  submit(projectId: Id, userId: string, locationId: Id, label: string, note: string): Promise<Id> {
    return this.exclusive(projectId, async () => {
      if ((await this.collab.locksOf(projectId)).has(locationId)) throw conflict('locked', 'Der Schrank ist freigegeben. Zuerst eine neue Revision eröffnen.');
      const revisions = await this.db.selectFrom('snapshot').select(['label', 'status']).where('project_id', '=', projectId).where('kind', '=', 'revision').where('location_id', '=', locationId).execute();
      if (revisions.some((r) => r.status === 'submitted')) throw conflict('open', 'Für diesen Schrank wartet schon eine Revision auf die Prüfung.');
      if (revisions.some((r) => r.status === 'approved' && r.label === label)) throw conflict('label', `Die Revision ${label} gibt es schon. Vorschlag: ${nextRevision(revisions.map((r) => r.label))}`);
      const packed = await this.pack({ projectId, name: await this.projectName(projectId), location: locationId });
      const id = newId();
      await this.db.insertInto('snapshot').values({ id, project_id: projectId, kind: 'revision', location_id: locationId, label, note, data: Buffer.from(packed.data), sha256: packed.sha256, digest: packed.digest, status: 'submitted', created_by: userId }).execute();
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
        const author = await this.db.selectFrom('users').select('display_name').where('id', '=', row.created_by).executeTakeFirstOrThrow();
        const settings: [string, unknown][] = [
          [`rev:${id}`, { location: locationId, index: row.label, date: today(), text: row.note, by: author.display_name }],
          [fieldSettingKey('revision', locationId), row.label],
          [fieldSettingKey('checker', locationId), session.user.displayName],
        ];
        const name = await this.projectName(projectId);
        const packed = await this.pack({ projectId, name, location: locationId, settings });
        if (packed.digest !== row.digest) throw conflict('changed', 'Der Schrank wurde seit dem Einreichen geändert. Bitte neu einreichen.');
        const data = Buffer.from(packed.data);
        // Das Token, das ins unveränderliche PDF gedruckt wird; beim Speichern muss es noch das aktive sein.
        const printed = (await this.share.tokens(projectId, [locationId])).get(locationId);
        const pdf = await this.pdf.render(projectId, name, () => Promise.resolve(packed.documents), { locations: [locationId], qr: qrCodesOf(this.origin, new Map(printed ? [[locationId, printed]] : [])) });
        if (pdf === 'busy') throw new HttpError(429, 'busy', 'Es laufen bereits Exporte. Bitte kurz warten.');
        if (typeof pdf === 'string') throw new HttpError(422, 'pdf', 'Das PDF der Revision lässt sich nicht erzeugen.');
        await this.db.transaction().execute(async (tx) => {
          await lockLinks(tx, projectId, locationId);
          // Neu ausgestellt oder widerrufen, während das PDF entstand: Der gedruckte Code wäre tot.
          const active = await tx.selectFrom('share_link').select('token').where('project_id', '=', projectId).where('location_id', '=', locationId).where('revoked_at', 'is', null).executeTakeFirst();
          if ((active?.token ?? undefined) !== printed) throw conflict('share-changed', 'Der Freigabelink wurde während der Freigabe geändert. Bitte erneut freigeben.');
          await tx.updateTable('snapshot').set({ status: 'approved', decided_by: session.user.id, decided_at: approvedAt, data, sha256: packed.sha256, pdf, pdf_sha256: sha256(pdf) }).where('id', '=', id).execute();
          await tx.insertInto('location_lock').values({ project_id: projectId, location_id: locationId, snapshot_id: id, lock: JSON.stringify(lock) }).execute();
        });
        await this.collab.transact(indexDocName(projectId), session, (doc) => { for (const [key, value] of settings) doc.getMap('settings').set(key, value); });
        await audit(this.db, session.user.id, 'revision.approved', { projectId, locationId, id, label: row.label, sha256: packed.sha256 });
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
      await this.createVersion(projectId, session.user.id, `Vor Wiederherstellung von ${row.label}`.slice(0, 100), '');
      const changes = await job('restore', {
        projectId, old: new Uint8Array(row.data), documents: await this.documents(projectId), userId: session.user.id, locked: [...locked], ...(scope ? { location: scope } : {}),
      });
      // Als Änderung auf den laufenden Stand: Was inzwischen dazukam, bleibt.
      for (const [docName, update] of changes) await this.collab.transact(docName, session, (doc) => Y.applyUpdate(doc, update));
      await audit(this.db, session.user.id, 'snapshot.restored', { projectId, id, location: scope ?? null });
      return { skipped: scope ? [] : [...locked] };
    });
  }

  async compare(projectId: Id, from: Id, to: string, location: Id | undefined): Promise<CompareResult> {
    if (this.comparing >= 2) throw new HttpError(429, 'busy', 'Es laufen bereits Vergleiche. Bitte kurz warten.');
    this.comparing++;
    try {
      const before = { file: new Uint8Array((await this.find(projectId, from)).data) };
      const after = to === 'current' ? { documents: await this.documents(projectId) } : { file: new Uint8Array((await this.find(projectId, to)).data) };
      return await job('compare', { before, after, ...(location ? { location } : {}) });
    } finally {
      this.comparing--;
    }
  }
}
