import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

export const existing = (candidates: string[]) => candidates.map((c) => fileURLToPath(new URL(c, import.meta.url))).find((p) => fs.existsSync(p));
const TIMEOUT_MS = 300_000;

/** Im gebauten Programm in einem eigenen Thread, damit die Zusammenarbeit währenddessen weiterläuft. */
export function inWorker<I, O>(file: string, input: I, direct: (input: I) => O | Promise<O>): Promise<O> {
  const worker = existing([`./${file}`]);
  if (!worker) return Promise.resolve(direct(input));
  return new Promise((resolve, reject) => {
    const thread = new Worker(worker, { workerData: input, resourceLimits: { maxOldGenerationSizeMb: 2048 } });
    const timer = setTimeout(() => void thread.terminate(), TIMEOUT_MS);
    thread.once('message', (data: O) => resolve(data));
    thread.once('error', reject);
    thread.once('exit', (code) => { clearTimeout(timer); reject(new Error(`Hintergrundauftrag abgebrochen (${code})`)); });
  });
}
