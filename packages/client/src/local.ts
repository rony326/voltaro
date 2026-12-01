import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import { APP, emptyProjectDocs, indexDocName, newProjectIndex, parseDocName, T, writeProjectFile } from '@voltaro/shared';
import type { ProjectInfo, User } from './api';

const KEY = `${APP.id}:session`;
const PREFIX = `${APP.id}:doc:`;
const COMMENTS = `${APP.id}:comments:`;
export const commentKey = (userId: string, projectId: string) => `${COMMENTS}${userId}:${projectId}`;

/** Für den Start ohne Netz. Enthält keine Geheimnisse. */
export interface CachedSession { user: User; projects: ProjectInfo[] }

export function readCached(): CachedSession | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') as CachedSession | null; } catch { return null; }
}
export function writeCached(value: CachedSession): void {
  try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* Speicher nicht verfügbar */ }
}
export const localDocName = (userId: string, docName: string) => `${PREFIX}${userId}:${docName}`;

function drop(name: string): Promise<void> {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}
export const clearLocalDoc = (userId: string, docName: string) => drop(localDocName(userId, docName));
async function dropAll(prefix: string): Promise<void> {
  const names = (await indexedDB.databases()).map((d) => d.name).filter((n) => n !== undefined);
  await Promise.all(names.filter((n) => n.startsWith(prefix)).map(drop));
}
export function clearLocalProject(userId: string, projectId: string): Promise<void> {
  localStorage.removeItem(commentKey(userId, projectId));
  return dropAll(localDocName(userId, `p/${projectId}/`));
}

/** Namen der auf diesem Gerät gespeicherten Dokumente eines Projekts. */
export async function localDocs(userId: string, projectId: string): Promise<string[]> {
  const prefix = localDocName(userId, '');
  const wanted = `${prefix}p/${projectId}/`;
  return (await indexedDB.databases()).flatMap((d) => (d.name?.startsWith(wanted) ? [d.name.slice(prefix.length)] : []));
}

async function load(userId: string, docName: string): Promise<Y.Doc> {
  const doc = new Y.Doc();
  const store = new IndexeddbPersistence(localDocName(userId, docName), doc);
  await store.whenSynced;
  await store.destroy();
  return doc;
}

/**
 * Alles, was dieses Gerät vom Projekt kennt, als Projektdatei. Nie geöffnete Seiten fehlen darin. Offene
 * Dokumente haben Vorrang vor der gespeicherten Kopie.
 */
export async function saveLocalCopy(userId: string, project: { id: string; name: string }, open = new Map<string, Y.Doc>()): Promise<void> {
  const documents = new Map(open);
  for (const name of await localDocs(userId, project.id)) if (!documents.has(name)) documents.set(name, await load(userId, name));
  // Ohne gespeichertes Strukturdokument beginnt die Kopie wie ein neues Projekt.
  const stored = documents.get(indexDocName(project.id));
  const index = stored && stored.getMap('meta').size > 0 ? stored : newProjectIndex();
  const docs = emptyProjectDocs(index);
  for (const [docName, doc] of documents) {
    const name = parseDocName(docName);
    if (name?.type === 'loc') docs.locations.set(name.entityId, doc);
    if (name?.type === 'page' && doc.getMap('meta').size + doc.getMap('placements').size > 0) docs.pages.set(name.entityId, doc);
  }
  const title = `${project.name} (${T.localCopy})`.slice(0, 200);
  const url = URL.createObjectURL(new Blob([writeProjectFile(docs, title, new Date()) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${title}.${APP.fileExtension}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function clearLocalData(): Promise<void> {
  for (const key of Object.keys(localStorage)) if (key === KEY || key.startsWith(COMMENTS)) localStorage.removeItem(key);
  await dropAll(PREFIX);
}
