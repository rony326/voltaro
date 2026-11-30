import { parentPort, workerData } from 'node:worker_threads';
import { renderPdf, type PdfInput } from './pdf-render';

void renderPdf(workerData as PdfInput).then((result) => parentPort!.postMessage(result));
