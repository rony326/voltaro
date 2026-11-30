import { isId, type Id } from './ids';

export type DocName = { projectId: Id; type: 'index' | 'derived' } | { projectId: Id; type: 'loc' | 'page'; entityId: Id };

export const indexDocName = (projectId: Id) => `p/${projectId}/index`;
/** Vom Server berechnete Seitenauszüge, für alle nur lesbar. */
export const derivedDocName = (projectId: Id) => `p/${projectId}/derived`;

/** Strenge Prüfung: alles, was nicht exakt passt, ist kein gültiges Dokument. */
export function parseDocName(name: string): DocName | null {
  const parts = name.split('/');
  const [prefix, projectId, type, entityId] = parts;
  if (prefix !== 'p' || !isId(projectId)) return null;
  if ((type === 'index' || type === 'derived') && parts.length === 3) return { projectId, type };
  if ((type === 'loc' || type === 'page') && parts.length === 4 && isId(entityId)) return { projectId, type, entityId };
  return null;
}
