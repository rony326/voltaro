/** Prüfung und Freigabe: Inhalt eines Schranks, Sperren, Revisionsbezeichnungen. */
import * as Y from 'yjs';
import { z } from 'zod';
import type { Id } from './ids';
import type { ProjectIndex } from './index-doc';
import { exportDoc, type ProjectDocs } from './project-file';

/** Unabhängig von der Reihenfolge der Schlüssel; leere Abschnitte zählen nicht. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, canonical(v)]));
}
function content(doc: Y.Doc | undefined, type: 'loc' | 'page'): Record<string, unknown> {
  if (!doc) return {};
  return Object.fromEntries(Object.entries(exportDoc(doc, type)).filter(([, v]) => Object.keys(v as object).length > 0));
}

/**
 * Alles, was ein Schrank besitzt: Struktureintrag, Seiteneinträge, Betriebsmittel, Klemmen und Seiteninhalte.
 * Zwei gleiche Texte bedeuten, dass sich am Schrank nichts geändert hat.
 */
export function cabinetContent(docs: ProjectDocs, locationId: Id): string {
  const entry = (kind: 'locations' | 'pages', id: Id) => { const e = docs.index.getMap(kind).get(id); return e instanceof Y.Map ? (e.toJSON() as unknown) : null; };
  const pages = [...docs.index.getMap('pages')].filter(([, p]) => p instanceof Y.Map && p.get('locationId') === locationId).map(([id]) => id);
  return JSON.stringify(canonical({
    location: entry('locations', locationId),
    devices: content(docs.locations.get(locationId), 'loc'),
    pages: Object.fromEntries(pages.map((id) => [id, { entry: entry('pages', id), content: content(docs.pages.get(id), 'page') }])),
  }));
}

const lockSchema = z.object({ snapshotId: z.uuid(), label: z.string().max(20), approvedAt: z.string().max(40), docs: z.array(z.string().max(60)).max(20_000) });
export type Lock = z.infer<typeof lockSchema>;

/** Sperren stehen im abgeleiteten Dokument; nur der Server schreibt dort. */
export const readLocks = (derived: Y.Doc): Map<Id, Lock> =>
  new Map([...derived.getMap('locks')].flatMap(([id, raw]) => { const lock = lockSchema.safeParse(raw); return lock.success ? [[id, lock.data] as const] : []; }));

/** Kurznamen (`loc/…`, `page/…`) der Dokumente eines Schranks nach heutiger Zuordnung. */
export const cabinetDocs = (index: ProjectIndex, locationId: Id): string[] =>
  [`loc/${locationId}`, ...[...index.pages.values()].filter((p) => p.locationId === locationId).map((p) => `page/${p.id}`)];

/**
 * Gesperrte Dokumente: alles, was bei der Freigabe zum Schrank gehörte, und alles, was ihm heute zugeordnet
 * ist. Eine Seite wird durch Umhängen im Strukturdokument also nicht wieder beschreibbar.
 */
export const lockedDocs = (index: ProjectIndex, locks: Map<Id, Lock>): Set<string> =>
  new Set([...locks].flatMap(([id, lock]) => [...lock.docs, ...cabinetDocs(index, id)]));

const LETTERS = /^[A-Z]{1,2}$/;
export function nextRevision(used: string[]): string {
  const last = used.filter((u) => LETTERS.test(u)).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).at(-1);
  if (!last) return 'A';
  const number = [...last].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) + 1;
  let result = '';
  for (let n = number; n > 0; n = Math.floor((n - 1) / 26)) result = String.fromCharCode(65 + ((n - 1) % 26)) + result;
  return result;
}
