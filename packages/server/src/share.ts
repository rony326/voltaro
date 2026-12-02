import { randomBytes } from 'node:crypto';
import { newId, type Id } from '@voltaro/shared';
import { sql, type Transaction } from 'kysely';
import { audit, type Database, type Db } from './db';

/** Sperrt die Links eines Schranks bis zum Ende der Transaktion: gleichzeitiges Ausstellen verletzte sonst den Teilindex. */
export const lockLinks = (tx: Transaction<Database>, projectId: Id, locationId: Id) =>
  sql`select pg_advisory_xact_lock(hashtext(${projectId + locationId}))`.execute(tx);

export interface ShareStatus { token: string; createdAt: Date; lastUsedAt: Date | null }

/**
 * Link je Schrank auf das PDF der neuesten Freigabe. Unbekannt, widerrufen, ersetzt, noch nicht freigegeben und
 * gelöschtes Projekt sind für den Aufrufer nicht zu unterscheiden (`resolve` liefert dann null).
 */
export class ShareService {
  constructor(private readonly db: Db, private readonly locationName: (projectId: Id, locationId: Id) => Promise<string | null> = () => Promise.resolve(null)) {}

  /** Stellt einen Link aus und entwertet den bisherigen aktiven. Das Token gehört nie in ein Protokoll. */
  async issue(projectId: Id, locationId: Id, userId: string): Promise<{ token: string }> {
    const token = randomBytes(32).toString('base64url');
    await this.db.transaction().execute(async (tx) => {
      await lockLinks(tx, projectId, locationId);
      const replaced = await tx.updateTable('share_link').set({ revoked_at: new Date() })
        .where('project_id', '=', projectId).where('location_id', '=', locationId).where('revoked_at', 'is', null).returning('id').executeTakeFirst();
      await tx.insertInto('share_link').values({ id: newId(), project_id: projectId, location_id: locationId, token, created_by: userId }).execute();
      await audit(tx, userId, 'share.issued', { projectId, locationId, replaced: replaced !== undefined });
    });
    return { token };
  }

  async status(projectId: Id, locationId: Id): Promise<ShareStatus | null> {
    const row = await this.db.selectFrom('share_link').select(['token', 'created_at', 'last_used_at'])
      .where('project_id', '=', projectId).where('location_id', '=', locationId).where('revoked_at', 'is', null).executeTakeFirst();
    return row ? { token: row.token, createdAt: row.created_at, lastUsedAt: row.last_used_at } : null;
  }

  tokenFor(projectId: Id, locationId: Id): Promise<string | null> {
    return this.status(projectId, locationId).then((s) => s?.token ?? null);
  }

  /** Aktive Token der Schränke eines Projekts (alle oder nur die genannten), für den Druck auf das Deckblatt. */
  async tokens(projectId: Id, locationIds?: Id[]): Promise<Map<Id, string>> {
    if (locationIds?.length === 0) return new Map();
    let query = this.db.selectFrom('share_link').select(['location_id', 'token']).where('project_id', '=', projectId).where('revoked_at', 'is', null);
    if (locationIds) query = query.where('location_id', 'in', locationIds);
    return new Map((await query.execute()).map((r) => [r.location_id, r.token]));
  }

  async revoke(projectId: Id, locationId: Id, userId: string): Promise<void> {
    const revoked = await this.db.updateTable('share_link').set({ revoked_at: new Date() })
      .where('project_id', '=', projectId).where('location_id', '=', locationId).where('revoked_at', 'is', null).returning('id').executeTakeFirst();
    if (revoked) await audit(this.db, userId, 'share.revoked', { projectId, locationId });
  }

  /** Das PDF der jüngsten Freigabe des Schranks, zu dem das Token gehört; sonst null. */
  async resolve(token: string): Promise<{ pdf: Buffer; label: string; locationName: string } | null> {
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
    const link = await this.db.selectFrom('share_link').innerJoin('project', 'project.id', 'share_link.project_id')
      .select(['share_link.id', 'share_link.project_id', 'share_link.location_id'])
      .where('share_link.token', '=', token).where('share_link.revoked_at', 'is', null).where('project.deleted_at', 'is', null).executeTakeFirst();
    if (!link) return null;
    const revision = await this.db.selectFrom('snapshot').select(['label', 'pdf'])
      .where('project_id', '=', link.project_id).where('location_id', '=', link.location_id).where('kind', '=', 'revision')
      .where('status', '=', 'approved').where('pdf', 'is not', null).orderBy('decided_at', 'desc').orderBy('id', 'desc').limit(1).executeTakeFirst();
    if (!revision?.pdf) return null;
    // Gelöschter oder fehlender Schrank: wie widerrufen.
    const locationName = await this.locationName(link.project_id, link.location_id);
    if (locationName === null) return null;
    await this.db.updateTable('share_link').set({ last_used_at: new Date() }).where('id', '=', link.id).execute();
    return { pdf: revision.pdf, label: revision.label, locationName };
  }
}
