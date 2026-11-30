import * as Y from 'yjs';
import { emptyProjectDocs, parseDocName, type ProjectDocs } from '@voltaro/shared';

const load = (data: Uint8Array) => { const doc = new Y.Doc(); Y.applyUpdate(doc, data); return doc; };

/** Aus den Zuständen aller Dokumente eines Projekts. Abgeleitetes bleibt weg. */
export function toProjectDocs(documents: Map<string, Uint8Array>): ProjectDocs {
  const docs = emptyProjectDocs(new Y.Doc());
  for (const [docName, data] of documents) {
    const name = parseDocName(docName);
    if (name?.type === 'index') Y.applyUpdate(docs.index, data);
    if (name?.type === 'loc') docs.locations.set(name.entityId, load(data));
    if (name?.type === 'page') docs.pages.set(name.entityId, load(data));
  }
  return docs;
}
