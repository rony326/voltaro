/**
 * Rechenarbeit an ganzen Projektständen. Sie läuft in einem eigenen Thread: Bei grossen Projekten dauert sie
 * Sekunden, in denen die Zusammenarbeit weiterlaufen muss.
 */
import { createHash } from 'node:crypto';
import * as Y from 'yjs';
import {
  cabinetContent, compareStates, FILE_LIMITS, indexDocName, readIndex, readProjectFile, restoreDoc, restorePlan, writeProjectFile,
  type Comparison, type Id, type ProjectDocs, type RestoreOptions,
} from '@voltaro/shared';
import { toProjectDocs } from './state';

type Documents = Map<string, Uint8Array>;
/** Ein Stand: gespeicherte Projektdatei oder die laufenden Dokumente. */
export type Side = { file: Uint8Array } | { documents: Documents };

export const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

export interface PackInput {
  projectId: Id; documents: Documents; name: string;
  /** Prüft den Schrank und liefert die Prüfsumme seines Inhalts. */
  location?: Id;
  /** Ergänzungen im Strukturdokument des Stands, etwa die Angaben zur Freigabe. */
  settings?: [string, unknown][];
}
export type PackResult =
  | { problem: 'missing' | 'too-large' | 'unreadable'; detail?: string }
  | { data: Uint8Array; sha256: string; digest: string | null; documents: Documents };

/** Stand als Projektdatei: lesbar ohne laufendes Programm. Was sich nicht wieder lesen liesse, wird nicht gespeichert. */
function pack({ projectId, documents, name, location, settings = [] }: PackInput): PackResult {
  const docs = toProjectDocs(documents);
  let digest: string | null = null;
  if (location) {
    const found = readIndex(docs.index).locations.get(location);
    if (!found || found.deleted) return { problem: 'missing' };
    digest = sha256(cabinetContent(docs, location));
  }
  for (const [key, value] of settings) docs.index.getMap('settings').set(key, value);
  const data = writeProjectFile(docs, name, new Date());
  if (data.length > FILE_LIMITS.zipBytes) return { problem: 'too-large' };
  try { readProjectFile(data); } catch (error) { return { problem: 'unreadable', detail: error instanceof Error ? error.message : '' }; }
  const result = new Map(documents);
  if (settings.length) result.set(indexDocName(projectId), Y.encodeStateAsUpdate(docs.index));
  return { data, sha256: sha256(data), digest, documents: result };
}

export interface CompareInput { before: Side; after: Side; location?: Id }
export type CompareResult = Comparison & { truncated: boolean };
const MAX_CHANGES = 2000, MAX_PAGES = 100;
const docs = (side: Side): ProjectDocs => ('file' in side ? readProjectFile(side.file).docs : toProjectDocs(side.documents));

function compare({ before, after, location }: CompareInput): CompareResult {
  const result = compareStates(docs(before), docs(after), location ? { location } : {});
  return { changes: result.changes.slice(0, MAX_CHANGES), pages: result.pages.slice(0, MAX_PAGES), truncated: result.changes.length > MAX_CHANGES || result.pages.length > MAX_PAGES };
}

export interface RestoreInput { projectId: Id; old: Uint8Array; documents: Documents; userId: Id; location?: Id; locked: Id[] }
/** Je geändertem Dokument die Änderung gegenüber dem festgehaltenen Stand. */
export type RestoreResult = [string, Uint8Array][];

function restore({ projectId, old, documents, userId, location, locked }: RestoreInput): RestoreResult {
  const live = toProjectDocs(documents);
  const options: RestoreOptions = { ...(location ? { location } : {}), locked: new Set(locked) };
  const ctx = { userId, now: Date.now };
  return restorePlan(readProjectFile(old).docs, live, options).flatMap((step): RestoreResult => {
    const name = step.type === 'index' ? indexDocName(projectId) : `p/${projectId}/${step.type}/${step.id}`;
    const target = step.type === 'index' ? live.index : ((step.type === 'loc' ? live.locations : live.pages).get(step.id!) ?? new Y.Doc());
    const before = Y.encodeStateVector(target);
    let changed = false;
    target.on('update', () => { changed = true; });
    restoreDoc(target, step, ctx);
    return changed ? [[name, Y.encodeStateAsUpdate(target, before)]] : [];
  });
}

export const JOBS = { pack, compare, restore };
type Jobs = typeof JOBS;
export type Job = { [K in keyof Jobs]: { job: K; input: Parameters<Jobs[K]>[0] } }[keyof Jobs];
export const runJob = ({ job, input }: Job) => (JOBS[job] as (i: unknown) => ReturnType<Jobs[keyof Jobs]>)(input);
