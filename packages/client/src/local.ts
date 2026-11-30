import { APP } from '@voltaro/shared';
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

export async function clearLocalData(): Promise<void> {
  for (const key of Object.keys(localStorage)) if (key === KEY || key.startsWith(COMMENTS)) localStorage.removeItem(key);
  await dropAll(PREFIX);
}
