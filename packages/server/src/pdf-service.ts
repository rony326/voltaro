import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import type { Id } from '@voltaro/shared';
import type { Collab } from './collab';
import { createDocumentPdf, type DocumentInput, type DocumentResult, type ExportRequest } from './pdf-document';

const existing = (candidates: string[]) => candidates.map((c) => fileURLToPath(new URL(c, import.meta.url))).find((p) => fs.existsSync(p));
/** Im Bundle neben dem Programm, in der Entwicklung im gemeinsamen Paket. */
const FONT = existing(['./fonts/LiberationSans-Regular.ttf', '../../shared/fonts/LiberationSans-Regular.ttf']);
const WORKER = existing(['./pdf-worker.js']);
const TIMEOUT_MS = 300_000;

/** Im gebauten Programm in einem eigenen Thread, damit die Zusammenarbeit während des Exports weiterläuft. */
function render(input: DocumentInput): Promise<DocumentResult> {
  if (!WORKER) return createDocumentPdf(input);
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER, { workerData: input, resourceLimits: { maxOldGenerationSizeMb: 2048 } });
    const timer = setTimeout(() => void worker.terminate(), TIMEOUT_MS);
    worker.once('message', (data: DocumentResult) => resolve(data));
    worker.once('error', reject);
    worker.once('exit', (code) => { clearTimeout(timer); reject(new Error(`PDF-Erzeugung abgebrochen (${code})`)); });
  });
}

export class PdfService {
  private running = 0;
  constructor(private readonly collab: Collab) {}

  /** Hält in einem Zug den Stand aller Dokumente fest und gibt ihn zur Erzeugung weiter. */
  async export(projectId: Id, projectName: string, request: ExportRequest): Promise<Buffer | 'empty' | 'too-large' | 'busy'> {
    if (this.running >= 2) return 'busy';
    this.running++;
    try {
      if (!FONT) throw new Error('Schriftdatei fehlt');
      const documents = await this.collab.snapshotProject(projectId, (n) => !n.endsWith('/derived'));
      const result = await render({ projectId, projectName, documents, request, fontPath: FONT });
      return typeof result === 'string' ? result : Buffer.from(result);
    } finally {
      this.running--;
    }
  }
}
