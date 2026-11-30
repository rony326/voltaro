import type { Id } from '@voltaro/shared';
import type { Collab } from './collab';
import { createDocumentPdf, type DocumentInput, type ExportRequest } from './pdf-document';
import { existing, inWorker } from './worker';

/** Im Bundle neben dem Programm, in der Entwicklung im gemeinsamen Paket. */
const FONT = existing(['./fonts/LiberationSans-Regular.ttf', '../../shared/fonts/LiberationSans-Regular.ttf']);
export type PdfOutcome = Buffer | 'empty' | 'too-large' | 'busy';

export class PdfService {
  private running = 0;
  constructor(private readonly collab: Collab) {}

  /** Hält in einem Zug den Stand aller Dokumente fest und gibt ihn zur Erzeugung weiter. */
  async export(projectId: Id, projectName: string, request: ExportRequest): Promise<PdfOutcome> {
    return this.render(projectId, projectName, () => this.collab.snapshotProject(projectId, (n) => !n.endsWith('/derived')), request);
  }

  async render(projectId: Id, projectName: string, documents: () => Promise<Map<string, Uint8Array>>, request: ExportRequest): Promise<PdfOutcome> {
    if (this.running >= 2) return 'busy';
    this.running++;
    try {
      if (!FONT) throw new Error('Schriftdatei fehlt');
      const result = await inWorker<DocumentInput, Awaited<ReturnType<typeof createDocumentPdf>>>('pdf-worker.js', { projectId, projectName, documents: await documents(), request, fontPath: FONT }, createDocumentPdf);
      return typeof result === 'string' ? result : Buffer.from(result);
    } finally {
      this.running--;
    }
  }
}
