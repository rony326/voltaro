import { afterEach, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import * as S from '@voltaro/shared';
import { saveLocalCopy } from '../src/local';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

/** Fängt den Download der Sicherungskopie ab und liest sie wieder ein. */
async function backup(open: Map<string, Y.Doc>, projectId: string) {
  let saved: Blob | undefined;
  vi.useFakeTimers();
  vi.stubGlobal('indexedDB', { databases: () => Promise.resolve([]) });
  vi.stubGlobal('document', { createElement: () => ({ click: () => undefined }) });
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => { saved = blob as Blob; return 'blob:kopie'; });
  await saveLocalCopy('anna', { id: projectId, name: 'P' }, open);
  return S.readProjectFile(new Uint8Array(await saved!.arrayBuffer())).docs.index;
}

it('eine Sicherungskopie ohne gespeichertes Strukturdokument erhält keine Vorlage', async () => {
  const index = await backup(new Map(), S.newId());
  expect(S.readIndex(index).wireColors.size).toBe(0);
});

it('eine Sicherungskopie behält ein gespeichertes Strukturdokument, auch ohne Angaben zum Stand', async () => {
  const id = S.newId(), stored = new Y.Doc();
  S.createPlant(stored, { userId: 'anna', now: () => 1 }, { tag: '=A1', name: '' });
  const index = S.readIndex(await backup(new Map([[S.indexDocName(id), stored]]), id));
  expect([index.plants.size, index.wireColors.size, index.schemaVersion]).toEqual([1, 0, S.SCHEMA_VERSION]);
});
