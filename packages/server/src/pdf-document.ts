import * as Y from 'yjs';
import {
  buildDocumentation, extractPage, indexDocName, parseDocName, readDevices, readIndex, readLogo, readPage, readSymbols, readTerminals, resolveProject,
  SHEETS, type DocOptions, type Id, type ProjectDevice, type ProjectTerminal, type Shape,
} from '@voltaro/shared';
import { renderPdf, type PdfPage } from './pdf-render';

export const MAX_SHEETS = 4000;
export interface ExportRequest extends DocOptions { blackWhite?: boolean; controlMark?: boolean }
export interface DocumentInput { projectId: Id; projectName: string; documents: Map<string, Uint8Array>; request: ExportRequest; fontPath: string }
export type DocumentResult = Uint8Array | 'empty' | 'too-large';

/** 100-mm-Strecke zum Nachmessen am unteren Rand. */
function controlMark(height: number): Shape[] {
  const y = height - 400;
  return [
    { t: 'line', w: 25, pts: [[2000, y], [12000, y]] }, { t: 'line', w: 25, pts: [[2000, y - 150], [2000, y + 150]] }, { t: 'line', w: 25, pts: [[12000, y - 150], [12000, y + 150]] },
    { t: 'text', at: [12300, y + 90], text: 'Kontrollmass 100 mm', size: 250, anchor: 'start' },
  ];
}

/** Aus einem festen Stand aller Dokumente ein PDF. Läuft im Worker. */
export async function createDocumentPdf({ projectId, projectName, documents, request, fontPath }: DocumentInput): Promise<DocumentResult> {
  const load = (data: Uint8Array | undefined) => { const d = new Y.Doc(); if (data) Y.applyUpdate(d, data); return d; };
  const indexDoc = load(documents.get(indexDocName(projectId)));
  if (request.blackWhite) {
    const logo = readLogo(indexDoc);
    if (logo) indexDoc.getMap('settings').set('logo', { ...logo, data: logo.gray });
  }
  const devices = new Map<Id, ProjectDevice>();
  const terminals = new Map<Id, ProjectTerminal>();
  const pages = new Map<Id, ReturnType<typeof readPage>>();
  for (const [docName, data] of documents) {
    const name = parseDocName(docName);
    if (name?.type === 'loc') {
      const doc = load(data);
      for (const [id, d] of readDevices(doc)) devices.set(id, { ...d, locationId: name.entityId });
      for (const [id, t] of readTerminals(doc)) terminals.set(id, { ...t, locationId: name.entityId });
    }
    if (name?.type === 'page') pages.set(name.entityId, readPage(load(data)));
  }
  const symbols = readSymbols(indexDoc);
  const project = resolveProject({ indexDoc, index: readIndex(indexDoc), symbols, devices, terminals, extracts: new Map([...pages].map(([id, m]) => [id, extractPage(m)])) });
  const sheets = buildDocumentation({ projectName, indexDoc, project, symbols, pages }, request);
  if (sheets.length === 0) return 'empty';
  if (sheets.length > MAX_SHEETS) return 'too-large';
  const destinations = new Set(sheets.flatMap((s) => (s.pageId ? [s.pageId] : [])));
  // Erst beim Schreiben zeichnen, damit nie alle Blätter gleichzeitig im Speicher liegen.
  function* rendered(): Generator<PdfPage> {
    for (const sheet of sheets) {
      const drawing = sheet.draw();
      yield {
        format: sheet.format, section: sheet.section, bookmark: `${sheet.number} ${sheet.name}`, ...(sheet.pageId ? { pageId: sheet.pageId } : {}),
        shapes: request.controlMark ? [...drawing.shapes, ...controlMark(SHEETS[sheet.format].height)] : drawing.shapes, images: drawing.images,
      };
    }
  }
  return renderPdf({ title: projectName, fontPath, pages: rendered(), destinations, blackWhite: request.blackWhite === true });
}
