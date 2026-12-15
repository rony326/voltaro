import * as Y from 'yjs';
import {
  buildDocumentation, extractPage, indexDocName, parseDocName, readDevices, readIndex, readLogo, readPage, readSymbols, readTerminals, resolveProject,
  printScale, sheetSize, type DocOptions, type Id, type ProjectDevice, type ProjectTerminal, type Shape,
} from '@voltaro/shared';
import { renderPdf, type PdfPage } from './pdf-render';
import { coverCodes } from './qr';

export const MAX_SHEETS = 4000;
export interface ExportRequest extends DocOptions { controlMark?: boolean }
export interface DocumentInput { projectId: Id; projectName: string; documents: Map<string, Uint8Array>; request: ExportRequest; fontPath: string }
export type DocumentResult = Uint8Array | 'empty' | 'too-large';

/** 100-mm-Strecke zum Nachmessen am unteren Rand. */
export function controlMark(height: number, scale: number): Shape[] {
  // Alle Masse in Zeichenmassen durch den Druckmassstab, damit die Strecke auf dem Papier 100 mm misst.
  const m = (v: number) => Math.round(v / scale);
  const y = height - m(400);
  return [
    { t: 'line', w: m(25), pts: [[m(2000), y], [m(2000) + m(10000), y]] },
    { t: 'line', w: m(25), pts: [[m(2000), y - m(150)], [m(2000), y + m(150)]] },
    { t: 'line', w: m(25), pts: [[m(2000) + m(10000), y - m(150)], [m(2000) + m(10000), y + m(150)]] },
    { t: 'text', at: [m(12300), y + m(90)], text: 'Kontrollmass 100 mm', size: m(250), anchor: 'start' },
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
  // Aus demselben Stand wie das PDF: Die eigene Adresse eines Schranks gewinnt über den Freigabelink.
  const qr = coverCodes(indexDoc, request.qr, request.locations);
  const sheets = buildDocumentation({ projectName, indexDoc, project, symbols, pages }, { ...request, qr });
  if (sheets.length === 0) return 'empty';
  if (sheets.length > MAX_SHEETS) return 'too-large';
  const destinations = new Set(sheets.flatMap((s) => (s.pageId ? [s.pageId] : [])));
  // Erst beim Schreiben zeichnen, damit nie alle Blätter gleichzeitig im Speicher liegen.
  function* rendered(): Generator<PdfPage> {
    for (const sheet of sheets) {
      const drawing = sheet.draw();
      const scale = sheet.scale ?? 1;
      yield {
        format: sheet.format, ...(sheet.scale ? { scale: sheet.scale } : {}), section: sheet.section, bookmark: `${sheet.number} ${sheet.name}`, ...(sheet.pageId ? { pageId: sheet.pageId } : {}),
        shapes: request.controlMark ? [...drawing.shapes, ...controlMark(sheetSize(sheet.format, scale).height, printScale(sheet.format, scale))] : drawing.shapes, images: drawing.images,
      };
    }
  }
  return renderPdf({ title: projectName, fontPath, pages: rendered(), destinations, blackWhite: request.blackWhite === true });
}
