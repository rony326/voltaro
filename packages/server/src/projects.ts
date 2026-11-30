import * as Y from 'yjs';
import { indexDocName, newId, type ProjectDocs } from '@voltaro/shared';
import { audit, type Db } from './db';

/** Neues Projekt mit allen Dokumenten; die anlegende Person ist Admin. */
export async function createProject(db: Db, name: string, userId: string, docs: ProjectDocs): Promise<string> {
  const id = newId();
  await db.transaction().execute(async (tx) => {
    await tx.insertInto('project').values({ id, name, created_by: userId, deleted_at: null }).execute();
    await tx.insertInto('project_member').values({ project_id: id, user_id: userId, role: 'admin' }).execute();
    const entries: [string, Y.Doc][] = [
      [indexDocName(id), docs.index],
      ...[...docs.locations].map(([e, d]): [string, Y.Doc] => [`p/${id}/loc/${e}`, d]),
      ...[...docs.pages].map(([e, d]): [string, Y.Doc] => [`p/${id}/page/${e}`, d]),
    ];
    for (const [docName, doc] of entries)
      await tx.insertInto('doc_state').values({ doc_name: docName, project_id: id, data: Buffer.from(Y.encodeStateAsUpdate(doc)) }).execute();
  });
  await audit(db, userId, 'project.created', { id });
  return id;
}
