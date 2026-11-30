import { compareStates, readProjectFile, type Comparison, type Id, type ProjectDocs } from '@voltaro/shared';
import { toProjectDocs } from './state';

/** Ein Stand: gespeicherte Projektdatei oder die laufenden Dokumente. */
export type Side = { file: Uint8Array } | { documents: Map<string, Uint8Array> };
export interface CompareInput { before: Side; after: Side; location?: Id }
export type CompareResult = Comparison & { truncated: boolean };

const MAX_CHANGES = 2000, MAX_PAGES = 100;
const docs = (side: Side): ProjectDocs => ('file' in side ? readProjectFile(side.file).docs : toProjectDocs(side.documents));

export function compareSides({ before, after, location }: CompareInput): CompareResult {
  const result = compareStates(docs(before), docs(after), location ? { location } : {});
  return { changes: result.changes.slice(0, MAX_CHANGES), pages: result.pages.slice(0, MAX_PAGES), truncated: result.changes.length > MAX_CHANGES || result.pages.length > MAX_PAGES };
}
