import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { APP, type Id, type Permission } from '@voltaro/shared';
import type { Collab } from './collab';
import type { Db } from './db';
import { HttpError, notFound } from './errors';
import type { ReviewService } from './review';

interface Deps {
  db: Db; collab: Collab; review: ReviewService;
  requireProject: (req: FastifyRequest, permission: Permission) => Promise<{ projectId: string }>;
  attachment: (name: string, extension: string) => string;
}

export function reviewRoutes(http: FastifyInstance, { db, collab, review, requireProject, attachment }: Deps): void {
  const params = (req: FastifyRequest, name: string): Id => {
    const parsed = z.uuid().safeParse((req.params as Record<string, string>)[name]);
    if (!parsed.success) throw notFound();
    return parsed.data;
  };
  const text = (max: number) => z.string().trim().max(max);

  // ---------------------------------------------------------------- Kommentare
  http.get('/api/projects/:id/comments', async (req) => {
    const { projectId } = await requireProject(req, 'read');
    return db.selectFrom('comment').innerJoin('users as a', 'a.id', 'comment.author_id').leftJoin('users as d', 'd.id', 'comment.done_by')
      .select(['comment.id', 'page_id as pageId', 'element_id as elementId', 'body', 'a.display_name as author', 'comment.created_at as createdAt', 'done_at as doneAt', 'd.display_name as doneBy'])
      .where('project_id', '=', projectId).orderBy('comment.created_at').orderBy('comment.id').execute();
  });
  http.post('/api/projects/:id/comments', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { projectId } = await requireProject(req, 'comment');
    const body = z.object({ id: z.uuid(), pageId: z.uuid(), elementId: z.uuid().optional(), body: text(2000).min(1) }).parse(req.body);
    const author = req.auth!.user.id;
    const inserted = await db.insertInto('comment').values({ id: body.id, project_id: projectId, page_id: body.pageId, element_id: body.elementId ?? null, body: body.body, author_id: author })
      .onConflict((c) => c.column('id').doNothing()).returning('id').executeTakeFirst();
    if (!inserted) {
      const same = await db.selectFrom('comment').select('id').where('id', '=', body.id).where('project_id', '=', projectId).where('author_id', '=', author).where('body', '=', body.body).executeTakeFirst();
      if (!same) throw new HttpError(409, 'exists', 'Diese Kennung ist schon vergeben.');
    } else collab.notify(projectId, 'comments');
    return reply.code(201).send({ id: body.id });
  });
  http.patch('/api/projects/:id/comments/:commentId', async (req) => {
    const { projectId } = await requireProject(req, 'comment');
    const { done } = z.object({ done: z.boolean() }).parse(req.body);
    const changed = await db.updateTable('comment').set({ done_at: done ? new Date() : null, done_by: done ? req.auth!.user.id : null })
      .where('id', '=', params(req, 'commentId')).where('project_id', '=', projectId).returning('id').executeTakeFirst();
    if (!changed) throw notFound();
    collab.notify(projectId, 'comments');
    return { ok: true };
  });

  // ---------------------------------------------------------------- Stände und Freigabe
  const label = text(100).min(1);
  const done = (projectId: Id) => collab.notify(projectId, 'review');
  http.get('/api/projects/:id/review', async (req) => review.overview((await requireProject(req, 'read')).projectId));
  http.post('/api/projects/:id/versions', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { projectId } = await requireProject(req, 'edit');
    const body = z.object({ name: label, note: text(500).default('') }).parse(req.body);
    const id = await review.createVersion(projectId, req.auth!.user.id, body.name, body.note);
    done(projectId);
    return reply.code(201).send({ id });
  });
  http.post('/api/projects/:id/revisions', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { projectId } = await requireProject(req, 'edit');
    const body = z.object({ locationId: z.uuid(), label: z.string().trim().regex(/^[\p{L}\p{N}._-]{1,20}$/u), note: text(500).default('') }).parse(req.body);
    const id = await review.submit(projectId, req.auth!.user.id, body.locationId, body.label, body.note);
    done(projectId);
    return reply.code(201).send({ id });
  });
  http.post('/api/projects/:id/revisions/:revisionId/approve', async (req) => {
    const { projectId } = await requireProject(req, 'approve');
    await review.approve(projectId, req.auth!, params(req, 'revisionId'));
    done(projectId);
    return { ok: true };
  });
  http.post('/api/projects/:id/revisions/:revisionId/reject', async (req) => {
    const { projectId } = await requireProject(req, 'approve');
    const { reason } = z.object({ reason: text(500).min(1) }).parse(req.body);
    await review.reject(projectId, req.auth!.user.id, params(req, 'revisionId'), reason);
    done(projectId);
    return { ok: true };
  });
  http.post('/api/projects/:id/locations/:locationId/reopen', async (req) => {
    const { projectId } = await requireProject(req, 'edit');
    await review.reopen(projectId, req.auth!.user.id, params(req, 'locationId'));
    done(projectId);
    return { ok: true };
  });
  http.get('/api/projects/:id/snapshots/:snapshotId/file', async (req, reply) => {
    const { projectId } = await requireProject(req, 'read');
    const row = await review.find(projectId, params(req, 'snapshotId'));
    return reply.type('application/zip').header('content-disposition', attachment(row.label, APP.fileExtension)).send(row.data);
  });
  http.get('/api/projects/:id/snapshots/:snapshotId/pdf', async (req, reply) => {
    const { projectId } = await requireProject(req, 'read');
    const row = await review.find(projectId, params(req, 'snapshotId'));
    if (!row.pdf) throw notFound();
    return reply.type('application/pdf').header('content-disposition', attachment(`Revision ${row.label}`, 'pdf')).send(row.pdf);
  });
  http.post('/api/projects/:id/snapshots/:snapshotId/restore', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const { projectId } = await requireProject(req, 'edit');
    const { locationId } = z.object({ locationId: z.uuid().optional() }).strict().parse(req.body ?? {});
    const result = await review.restore(projectId, req.auth!, params(req, 'snapshotId'), locationId);
    done(projectId);
    return result;
  });
  http.get('/api/projects/:id/compare', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const { projectId } = await requireProject(req, 'read');
    const query = z.object({ from: z.uuid(), to: z.union([z.uuid(), z.literal('current')]).default('current'), location: z.uuid().optional() }).strict().parse(req.query);
    return review.compare(projectId, query.from, query.to, query.location);
  });
}
