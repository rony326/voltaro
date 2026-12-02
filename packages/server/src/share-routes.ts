import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Id, Permission } from '@voltaro/shared';
import type { Db } from './db';
import { notFound } from './errors';
import type { ShareService } from './share';
import { qrFor, shareUrl } from './qr';

interface Deps {
  db: Db; share: ShareService; origin: string;
  requireProject: (req: FastifyRequest, permission: Permission) => Promise<{ projectId: string }>;
  attachment: (name: string, extension: string) => string;
  /** Name des Schranks; null, wenn es ihn im Projekt nicht (mehr) gibt. */
  locationName: (projectId: Id, locationId: Id) => Promise<string | null>;
}

/** Verwaltung der Freigabelinks (Bearbeiter, Admin) und der öffentliche Abruf `/s/:token`. */
export function shareRoutes(http: FastifyInstance, { share, origin, requireProject, attachment, locationName }: Deps): void {
  const target = async (req: FastifyRequest) => {
    const { projectId } = await requireProject(req, 'edit');
    const parsed = z.uuid().safeParse((req.params as { locationId?: string }).locationId);
    if (!parsed.success || (await locationName(projectId, parsed.data)) === null) throw notFound();
    return { projectId, locationId: parsed.data };
  };
  const path = '/api/projects/:id/locations/:locationId/share-link';

  http.post(path, async (req, reply) => {
    const { projectId, locationId } = await target(req);
    return reply.code(201).send(await share.issue(projectId, locationId, req.auth!.user.id));
  });
  http.get(path, async (req) => {
    const { projectId, locationId } = await target(req);
    const status = await share.status(projectId, locationId);
    if (!status) return { active: false };
    const url = shareUrl(origin, status.token);
    return { active: true, ...status, url, qr: qrFor(url) };
  });
  http.delete(path, async (req) => {
    const { projectId, locationId } = await target(req);
    await share.revoke(projectId, locationId, req.auth!.user.id);
    return { ok: true };
  });

  http.get('/s/:token', { config: { public: true, rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    const found = await share.resolve((req.params as { token: string }).token);
    if (!found) throw notFound();
    return reply.type('application/pdf').header('x-robots-tag', 'noindex')
      .header('content-disposition', attachment(`${found.locationName} Revision ${found.label}`.trim(), 'pdf')).send(found.pdf);
  });
}
