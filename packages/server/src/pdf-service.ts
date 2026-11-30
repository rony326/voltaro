import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import * as Y from 'yjs';
import { buildTree, indexDocName, pageShapes, pathCount, readDevices, readIndex, readPage, readSymbols, type Device, type Id } from '@voltaro/shared';
import type { Collab } from './collab';
import { renderPdf, type PdfInput, type PdfPage } from './pdf-render';

const existing = (candidates: string[]) => candidates.map((c) => fileURLToPath(new URL(c, import.meta.url))).find((p) => fs.existsSync(p));
/** Im Bundle neben dem Programm, in der Entwicklung im gemeinsamen Paket. */
const FONT = existing(['./fonts/LiberationSans-Regular.ttf', '../../shared/fonts/LiberationSans-Regular.ttf']);
const WORKER = existing(['./pdf-worker.js']);

/** Im gebauten Programm in einem eigenen Thread, damit die Zusammenarbeit während des Exports weiterläuft. */
function render(input: PdfInput): Promise<Buffer> {
  if (!WORKER) return renderPdf(input);
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER, { workerData: input, resourceLimits: { maxOldGenerationSizeMb: 1024 } });
    const timer = setTimeout(() => void worker.terminate(), 120_000);
    worker.once('message', (data: Uint8Array) => resolve(Buffer.from(data)));
    worker.once('error', reject);
    worker.once('exit', (code) => { clearTimeout(timer); reject(new Error(`PDF-Erzeugung abgebrochen (${code})`)); });
  });
}

export class PdfService {
  static readonly MAX_PAGES = 500;
  private running = 0;
  constructor(private readonly collab: Collab) {}

  /** Exportiert Stromlaufpläne auf einem gemeinsamen Stand: eine Seite, ein Schrank oder alles. */
  async export(projectId: Id, projectName: string, filter: { page?: Id | undefined; location?: Id | undefined }): Promise<Buffer | 'empty' | 'too-large' | 'busy'> {
    if (this.running >= 2) return 'busy';
    this.running++;
    try {
      const load = (data: Uint8Array | undefined) => { const d = new Y.Doc(); if (data) Y.applyUpdate(d, data); return d; };
      const structure = await this.collab.snapshotProject(projectId, (n) => n === indexDocName(projectId));
      const select = (index: Y.Doc) => buildTree(readIndex(index)).plants.flatMap((plant) => plant.locations.flatMap((location) =>
        location.pages.filter((p) => p.type === 'schematic' && (!filter.page || p.id === filter.page) && (!filter.location || location.id === filter.location))
          .map((page) => ({ plant, location, page }))));
      const preselected = select(load(structure.get(indexDocName(projectId))));
      if (preselected.length === 0) return 'empty';
      if (preselected.length > PdfService.MAX_PAGES) return 'too-large';
      // Struktur, Seiten und Schränke gemeinsam in einem Zug, damit der Stand zusammenpasst.
      const names = new Set([indexDocName(projectId), ...preselected.flatMap((s) => [`p/${projectId}/page/${s.page.id}`])]);
      const snapshot = await this.collab.snapshotProject(projectId, (n) => names.has(n) || n.startsWith(`p/${projectId}/loc/`));
      const index = load(snapshot.get(indexDocName(projectId)));
      const symbols = readSymbols(index);
      const devices = new Map<Id, Device>();
      for (const [name, data] of snapshot) if (name.startsWith(`p/${projectId}/loc/`)) for (const [id, d] of readDevices(load(data))) devices.set(id, d);
      const locations = readIndex(index).locations;
      const pages: PdfPage[] = select(index).filter((s) => names.has(`p/${projectId}/page/${s.page.id}`)).map(({ plant, location, page }) => ({
        format: page.format,
        section: `${plant.tag.value}${location.tag.value} ${location.name.value}`,
        bookmark: `${page.number.value} ${page.name.value}`,
        shapes: pageShapes({
          model: readPage(load(snapshot.get(`p/${projectId}/page/${page.id}`))), symbols, devices, format: page.format,
          paths: pathCount(index, locations.get(location.id), page.format),
          title: { project: projectName, plant: plant.tag.value, location: location.tag.value, pageNumber: page.number.value, pageName: page.name.value },
        }),
      }));
      if (pages.length === 0) return 'empty';
      if (!FONT) throw new Error('Schriftdatei fehlt');
      return await render({ title: projectName, fontPath: FONT, pages });
    } finally {
      this.running--;
    }
  }
}
