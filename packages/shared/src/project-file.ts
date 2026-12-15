import * as Y from 'yjs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { z } from 'zod';
import { APP } from './app-config';
import { isLazyField, isMvField, KINDS, kindsOf, mvEntries, type DocKind } from './entities';
import { isId, type Id } from './ids';
import { entityMap, initDoc, SCHEMA_VERSION } from './index-doc';
import { mvEntrySchema, type MvEntry } from './mv';
import { symbolKey, symbolSchema } from './symbols';

export const FILE_LIMITS = { zipBytes: 50 * 1024 * 1024, entryBytes: 200 * 1024 * 1024, entries: 10_000 };

export interface ProjectDocs { index: Y.Doc; locations: Map<Id, Y.Doc>; pages: Map<Id, Y.Doc> }
export const emptyProjectDocs = (index: Y.Doc): ProjectDocs => ({ index, locations: new Map(), pages: new Map() });

const record = z.record(z.string(), z.unknown());
const manifestSchema = z.object({ format: z.string(), schemaVersion: z.number().int().positive(), projectName: z.string().min(1).max(200), exportedAt: z.string() });
export type FileContent = Record<string, Record<string, unknown>>;

export type Migration = (files: FileContent) => FileContent;
/** Schlüssel = Ausgangsversion. `MIGRATIONS[1]` hebt von 1 auf 2. */
export const MIGRATIONS: Record<number, Migration> = {
  // Version 2 führt Schrank- und Seitendateien ein. Version 1 hatte nur die Struktur; es ist nichts umzuformen.
  1: (files) => files,
  // Version 3 ergänzt Potenziale, Verweise und Anschlussbezeichnungen; vorhandene Daten bleiben gültig.
  2: (files) => files,
  // Version 4 ergänzt Klemmen, Kabel und Adern. Klemmensymbole ohne Zuordnung meldet die Prüfung.
  3: (files) => files,
  // Version 5 ergänzt Betriebsmitteldaten, Projektfelder, Logo, Schriftfeld, Revisionen und Legenden.
  4: (files) => files,
  // Version 6 ergänzt Busadresse und Linie sowie wählbare Legendenspalten.
  5: (files) => files,
  // Version 7 ergänzt Schienen, Abgriffe, Schienensätze, Linien- und Abgriffart der Potenziale sowie verschobene
  // Beschriftungen (`label:<Schlüssel>` an der Darstellung).
  6: (files) => files,
  // Version 8 ergänzt die Farbtabelle und die Verweise darauf an Potenzialen und Leitungen.
  7: (files) => files,
  // Version 9 erlaubt eine Farbe (`color`, #rrggbb) an Linien, Kreisen und Texten der Symbole. Eingefrorene Symbole
  // ohne Farbe bleiben gültig; ältere Programmstände lesen Symbole mit Farbe und zeichnen sie schwarz.
  8: (files) => files,
  // Version 10 ergänzt `pathX` an Symbolen und Ausschnitten; ältere Programmstände ignorieren es.
  9: (files) => files,
  // Version 11 ergänzt den Merker `routed` an Leitungen (Wegsuche); ältere Programmstände behalten ihn und zeichnen
  // die Leitung über ihre Zwischenpunkte.
  10: (files) => files,
  // Version 12 ergänzt den eigenen Verwendungszweck je Klemme (`terminals.purpose`, flach); ältere Stände ignorieren ihn.
  11: (files) => files,
  // Version 13 ergänzt die Lage des Verwendungszwecks an der Klemme (`placements.purposeAt`); ältere Stände behalten das
  // Feld und zeichnen den Zweck rechts der Klemme.
  12: (files) => files,
  // Version 14 ergänzt die Lage des Verwendungszwecks eines Klemmenblocks (`placements.blockPurposeAt`); ältere Stände
  // behalten das Feld und zeichnen den Text unter dem Block.
  13: (files) => files,
  // Version 15 ergänzt die Seitenart `front`, `pages.scale`, `panels` und `cutouts`; in älteren Programmständen
  // besteht eine Frontseite die Prüfung der Seitenart nicht: Sie fehlt im Baum, die Prüfungen melden «ungültige Daten»
  // (aus dem Code abgeleitet, nicht mit einem laufenden alten Stand erprobt; PLAN.md, Abschnitt 13).
  14: (files) => files,
};

export class ProjectFileError extends Error {}

export function migrate<T>(data: T, from: number, target = SCHEMA_VERSION, migrations = MIGRATIONS as unknown as Record<number, (d: T) => T>): T {
  if (from > target) throw new ProjectFileError('Die Datei stammt aus einer neueren Programmversion.');
  let current = data;
  for (let version = from; version < target; version++) {
    const step = migrations[version];
    if (!step) throw new ProjectFileError(`Keine Migration von Version ${version} vorhanden.`);
    current = step(current);
  }
  return current;
}

const EXTRA: Record<DocKind, string[]> = { index: ['meta', 'settings', 'symbols', 'macros'], loc: [], page: [] };

export function exportDoc(doc: Y.Doc, type: DocKind): Record<string, unknown> {
  return Object.fromEntries([...EXTRA[type], ...kindsOf(type)].map((name) => [name, doc.getMap(name).toJSON() as unknown]));
}

export function writeProjectFile(docs: ProjectDocs, projectName: string, exportedAt: Date): Uint8Array {
  const manifest = { format: APP.id, schemaVersion: SCHEMA_VERSION, projectName, exportedAt: exportedAt.toISOString() };
  const json = (value: unknown) => strToU8(JSON.stringify(value));
  return zipSync({
    'manifest.json': strToU8(JSON.stringify(manifest, null, 2)),
    'project.json': json(exportDoc(docs.index, 'index')),
    ...Object.fromEntries([...docs.locations].map(([id, d]) => [`locations/${id}.json`, json(exportDoc(d, 'loc'))])),
    ...Object.fromEntries([...docs.pages].map(([id, d]) => [`pages/${id}.json`, json(exportDoc(d, 'page'))])),
  }, { mtime: exportedAt.getTime() > Date.UTC(1980, 0, 2) ? exportedAt : new Date(Date.UTC(1980, 0, 2)) });
}

const ENTRY = /^(manifest|project)\.json$|^(locations|pages)\/[0-9a-f-]{36}\.json$/;

export function readProjectFile(bytes: Uint8Array): { projectName: string; docs: ProjectDocs } {
  if (bytes.length > FILE_LIMITS.zipBytes) throw new ProjectFileError('Die Datei ist zu gross.');
  let files: Record<string, Uint8Array>;
  try {
    let count = 0;
    let total = 0;
    files = unzipSync(bytes, {
      filter: (f) => {
        total += f.originalSize;
        if (++count > FILE_LIMITS.entries || total > FILE_LIMITS.entryBytes) throw new ProjectFileError('Der Inhalt der Datei ist zu gross.');
        return ENTRY.test(f.name);
      },
    });
  } catch (error) {
    if (error instanceof ProjectFileError) throw error;
    throw new ProjectFileError('Die Datei ist kein gültiges Projektarchiv.');
  }
  const parse = (name: string): unknown => {
    const file = files[name];
    if (!file) throw new ProjectFileError(`In der Datei fehlt ${name}.`);
    try { return JSON.parse(strFromU8(file)); } catch { throw new ProjectFileError(`${name} ist nicht lesbar.`); }
  };
  const manifest = manifestSchema.safeParse(parse('manifest.json'));
  if (!manifest.success || manifest.data.format !== APP.id) throw new ProjectFileError('Die Datei ist keine Projektdatei dieses Programms.');
  parse('project.json');
  const content: FileContent = {};
  for (const name of Object.keys(files)) {
    if (name === 'manifest.json') continue;
    const data = record.safeParse(parse(name));
    if (!data.success) throw new ProjectFileError(`${name} hat einen ungültigen Aufbau.`);
    content[name] = data.data;
  }
  const migrated = migrate(content, manifest.data.schemaVersion);
  const index = importDoc(migrated['project.json']!, 'index', 'project.json');
  for (const kind of ['plants', 'locations', 'pages']) if (!record.safeParse(migrated['project.json']![kind]).success) throw new ProjectFileError('project.json hat einen ungültigen Aufbau.');
  const docs = emptyProjectDocs(index);
  for (const [name, data] of Object.entries(migrated)) {
    const match = /^(locations|pages)\/(.+)\.json$/.exec(name);
    if (!match) continue;
    const id = match[2]!;
    if (!isId(id)) throw new ProjectFileError(`Ungültiger Dateiname: ${name}`);
    if (match[1] === 'locations') docs.locations.set(id, importDoc(data, 'loc', name));
    else docs.pages.set(id, importDoc(data, 'page', name));
  }
  return { projectName: manifest.data.projectName, docs };
}

function importDoc(data: Record<string, unknown>, type: DocKind, file: string): Y.Doc {
  const doc = new Y.Doc();
  const fail = (what: string) => new ProjectFileError(`${file}: ${what}`);
  const section = (name: string) => {
    const parsed = record.safeParse(data[name] ?? {});
    if (!parsed.success) throw fail(`Abschnitt ${name} ist ungültig.`);
    return Object.entries(parsed.data);
  };
  doc.transact(() => {
    initDoc(doc);
    for (const name of EXTRA[type]) {
      if (name === 'meta') continue;
      for (const [key, value] of section(name)) {
        if (name === 'symbols') {
          const symbol = symbolSchema.safeParse(value);
          if (!symbol.success || symbolKey(symbol.data) !== key) throw fail(`Ungültiges Symbol ${key.slice(0, 60)}`);
        }
        doc.getMap(name).set(key, value);
      }
    }
    for (const kind of kindsOf(type)) {
      for (const [id, entity] of section(kind)) {
        const object = record.safeParse(entity);
        if (!isId(id) || !object.success || !KINDS[kind].plain.safeParse(object.data).success) throw fail(`Ungültiges Objekt in ${kind}: ${id.slice(0, 40)}`);
        const map = new Y.Map<unknown>();
        for (const [field, value] of Object.entries(object.data)) {
          if (isLazyField(kind, field.split('#')[0]!) && field.includes('#') && !mvEntrySchema.safeParse(value).success) throw fail(`Ungültiger Wert in ${kind}/${id}: ${field}`);
          if (!isMvField(kind, field) || isLazyField(kind, field)) { map.set(field, value); continue; }
          const entries = mvEntries.safeParse(value);
          if (!entries.success) throw fail(`Ungültiger Wert in ${kind}/${id}: ${field}`);
          const array = new Y.Array<MvEntry>();
          array.push(entries.data);
          map.set(field, array);
        }
        entityMap(doc, kind).set(id, map);
      }
    }
  });
  return doc;
}
