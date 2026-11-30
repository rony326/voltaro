import * as Y from 'yjs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { z } from 'zod';
import { APP } from './app-config';
import { isId } from './ids';
import { ENTITY_FIELDS, ENTITY_KINDS, entityMap, plainSchemas, SCHEMA_VERSION } from './index-doc';
import { mvEntrySchema, type MvEntry } from './mv';

export const FILE_LIMITS = { zipBytes: 50 * 1024 * 1024, entryBytes: 100 * 1024 * 1024, entries: 10_000 };

const entitySchema = z.record(z.string(), z.unknown());
const dataSchema = z.object({
  meta: z.record(z.string(), z.unknown()).default({}),
  plants: z.record(z.string(), entitySchema),
  locations: z.record(z.string(), entitySchema),
  pages: z.record(z.string(), entitySchema),
});
export type ProjectData = z.infer<typeof dataSchema>;
const manifestSchema = z.object({ format: z.string(), schemaVersion: z.number().int().positive(), projectName: z.string().min(1).max(200), exportedAt: z.string() });

export type Migration = (data: Record<string, unknown>) => Record<string, unknown>;
/** Schlüssel = Ausgangsversion. `MIGRATIONS[1]` hebt von 1 auf 2. */
export const MIGRATIONS: Record<number, Migration> = {};

export class ProjectFileError extends Error {}

export function migrate(data: Record<string, unknown>, from: number, target = SCHEMA_VERSION, migrations = MIGRATIONS): Record<string, unknown> {
  if (from > target) throw new ProjectFileError('Die Datei stammt aus einer neueren Programmversion.');
  let current = data;
  for (let version = from; version < target; version++) {
    const step = migrations[version];
    if (!step) throw new ProjectFileError(`Keine Migration von Version ${version} vorhanden.`);
    current = step(current);
  }
  return current;
}

export function exportIndex(doc: Y.Doc): ProjectData {
  return { meta: doc.getMap('meta').toJSON(), plants: entityMap(doc, 'plants').toJSON(), locations: entityMap(doc, 'locations').toJSON(), pages: entityMap(doc, 'pages').toJSON() };
}

export function writeProjectFile(doc: Y.Doc, projectName: string, exportedAt: Date): Uint8Array {
  const manifest = { format: APP.id, schemaVersion: SCHEMA_VERSION, projectName, exportedAt: exportedAt.toISOString() };
  return zipSync({
    'manifest.json': strToU8(JSON.stringify(manifest, null, 2)),
    'project.json': strToU8(JSON.stringify(exportIndex(doc))),
  });
}

function parseJson(files: Record<string, Uint8Array>, name: string): unknown {
  const file = files[name];
  if (!file) throw new ProjectFileError(`In der Datei fehlt ${name}.`);
  try {
    return JSON.parse(strFromU8(file));
  } catch {
    throw new ProjectFileError(`${name} ist nicht lesbar.`);
  }
}

export function readProjectFile(bytes: Uint8Array): { projectName: string; doc: Y.Doc } {
  if (bytes.length > FILE_LIMITS.zipBytes) throw new ProjectFileError('Die Datei ist zu gross.');
  let files: Record<string, Uint8Array>;
  try {
    let count = 0;
    let total = 0;
    files = unzipSync(bytes, {
      filter: (f) => {
        total += f.originalSize;
        if (++count > FILE_LIMITS.entries || total > FILE_LIMITS.entryBytes) throw new ProjectFileError('Der Inhalt der Datei ist zu gross.');
        return f.name === 'manifest.json' || f.name === 'project.json';
      },
    });
  } catch (error) {
    if (error instanceof ProjectFileError) throw error;
    throw new ProjectFileError('Die Datei ist kein gültiges Projektarchiv.');
  }
  const manifest = manifestSchema.safeParse(parseJson(files, 'manifest.json'));
  if (!manifest.success || manifest.data.format !== APP.id) throw new ProjectFileError('Die Datei ist keine Projektdatei dieses Programms.');
  const raw = z.record(z.string(), z.unknown()).safeParse(parseJson(files, 'project.json'));
  if (!raw.success) throw new ProjectFileError('project.json hat einen ungültigen Aufbau.');
  const data = dataSchema.safeParse(migrate(raw.data, manifest.data.schemaVersion));
  if (!data.success) throw new ProjectFileError('project.json hat einen ungültigen Aufbau.');
  return { projectName: manifest.data.projectName, doc: importIndex(data.data) };
}

function importIndex(data: ProjectData): Y.Doc {
  const doc = new Y.Doc();
  doc.transact(() => {
    doc.getMap('meta').set('schemaVersion', SCHEMA_VERSION);
    for (const kind of ENTITY_KINDS) {
      for (const [id, entity] of Object.entries(data[kind])) {
        if (!isId(id) || !plainSchemas[kind].safeParse(entity).success) throw new ProjectFileError(`Ungültiges Objekt in ${kind}: ${id.slice(0, 40)}`);
        const map = new Y.Map<unknown>();
        const mvFields: readonly string[] = ENTITY_FIELDS[kind].mv;
        for (const [field, value] of Object.entries(entity)) {
          if (!mvFields.includes(field)) { map.set(field, value); continue; }
          const entries = z.array(mvEntrySchema).safeParse(value);
          if (!entries.success) throw new ProjectFileError(`Ungültiger Wert in ${kind}/${id}: ${field}`);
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
