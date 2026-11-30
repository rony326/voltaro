import { isId, type Id } from './ids';

export type DocName = { projectId: Id; type: 'index' } | { projectId: Id; type: 'loc' | 'page' | 'derived'; entityId: Id };

export const indexDocName = (projectId: Id) => `p/${projectId}/index`;

/** Strenge Prüfung: alles, was nicht exakt passt, ist kein gültiges Dokument. */
export function parseDocName(name: string): DocName | null {
  const parts = name.split('/');
  const [prefix, projectId, type, entityId] = parts;
  if (prefix !== 'p' || !isId(projectId)) return null;
  if (type === 'index' && parts.length === 3) return { projectId, type };
  if ((type === 'loc' || type === 'page' || type === 'derived') && parts.length === 4 && isId(entityId)) return { projectId, type, entityId };
  return null;
}
