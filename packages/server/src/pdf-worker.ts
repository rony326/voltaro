import { parentPort, workerData } from 'node:worker_threads';
import { createDocumentPdf, type DocumentInput } from './pdf-document';

void createDocumentPdf(workerData as DocumentInput).then((result) => parentPort!.postMessage(result));
