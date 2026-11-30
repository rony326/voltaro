import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { ELEMENT_LIMIT, importElmt, ImportError, parseXml, xmlName, type SymbolDef } from '@voltaro/shared';
import type { LibraryService } from './libraries';
import { readTar } from './tar';

export const QET_SOURCE = 'QElectroTech';
const LIMITS = { total: 1024 * 1024 * 1024, entry: ELEMENT_LIMIT, entries: 200_000 };
const MAX_LISTED = 2000;

export interface ImportReport {
  from: string; imported: number; failed: number;
  failures: { path: string; reason: string }[];
  /** Hinweise mit Anzahl betroffener Symbole. */
  warnings: Record<string, number>;
}

async function open(from: string): Promise<Readable> {
  if (!/^https?:\/\//.test(from)) return createReadStream(from);
  const response = await fetch(from, { signal: AbortSignal.timeout(600_000), headers: { 'user-agent': 'symbol-import' } });
  if (!response.ok || !response.body) throw new Error(`Download fehlgeschlagen (HTTP ${response.status}).`);
  return Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]);
}

/** Lädt die Sammlung (Archiv als .tar.gz, Adresse oder Datei) und ersetzt die globale Bibliothek. */
export async function importQet(libraries: LibraryService, from: string): Promise<ImportReport> {
  const elements: { path: string; source: string }[] = [];
  const names = new Map<string, string>();
  const report: ImportReport = { from, imported: 0, failed: 0, failures: [], warnings: {} };
  const fail = (path: string, reason: string) => { report.failed++; if (report.failures.length < MAX_LISTED) report.failures.push({ path, reason }); };
  const input = await open(from);
  const unzip = createGunzip();
  input.on('error', (e) => unzip.destroy(e));
  input.pipe(unzip);
  // Der oberste Ordner des Archivs trägt Name und Stand des Repos und gehört nicht zum Pfad.
  const relative = (path: string) => path.split('/').slice(1).join('/');
  await readTar(unzip, (path) => path.endsWith('.elmt') || path.endsWith('/qet_directory'), (path, data, tooLarge) => {
    const inner = relative(path);
    if (tooLarge) { fail(inner, 'Datei zu gross'); return; }
    if (path.endsWith('.elmt')) { elements.push({ path: inner, source: data.toString('utf8') }); return; }
    try {
      const root = parseXml(data.toString('utf8'))[0];
      if (root) names.set(inner.replace(/\/?qet_directory$/, ''), xmlName(root));
    } catch { /* Ohne Namen gilt der Ordnername. */ }
  }, LIMITS);
  const category = (path: string) => {
    const parts = path.split('/').slice(0, -1);
    return parts.map((part, i) => names.get(parts.slice(0, i + 1).join('/')) || part).join(' / ');
  };
  const symbols: SymbolDef[] = [];
  for (const [i, element] of elements.entries()) {
    try {
      const result = importElmt(element.source, element.path, category(element.path));
      symbols.push(result.symbol);
      for (const warning of result.warnings) report.warnings[warning] = (report.warnings[warning] ?? 0) + 1;
    } catch (error) {
      fail(element.path, error instanceof ImportError ? error.message : 'Unerwarteter Fehler');
    }
    // Andere Anfragen sollen während des Imports bedient werden.
    if (i % 100 === 99) await new Promise((r) => setImmediate(r));
  }
  if (!symbols.length) throw new Error(`Kein Symbol übernommen (${report.failed} Fehler). Die vorhandene Bibliothek bleibt.`);
  report.imported = symbols.length;
  await libraries.create({ name: QET_SOURCE, projectId: null, source: QET_SOURCE, symbols, report, replaceSource: true });
  return report;
}
