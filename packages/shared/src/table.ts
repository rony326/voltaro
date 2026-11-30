import { buildTree, byOrder } from './index-doc';
import { DEVICE_DATA, type EntityKind } from './entities';
import type { Id } from './ids';
import { sortedPotentials, type Project } from './refs';

/** Eine bearbeitbare Bezeichnung, für Tabellenansicht, Suchen/Ersetzen und CSV. */
export interface Row { id: Id; kind: EntityKind; field: string; value: string; context: string; mode: 'auto' | 'manual'; conflict: boolean; locationId?: Id }

export function tableRows(project: Project): Row[] {
  const rows: Row[] = [];
  const add = (kind: EntityKind, id: Id, field: string, v: { value: string; mode: 'auto' | 'manual'; conflict: boolean }, context: string, locationId?: Id) =>
    rows.push({ kind, id, field, value: v.value, mode: v.mode, conflict: v.conflict, context, ...(locationId ? { locationId } : {}) });
  for (const plant of buildTree(project.index).plants) {
    add('plants', plant.id, 'tag', plant.tag, plant.name.value);
    add('plants', plant.id, 'name', plant.name, plant.tag.value);
    for (const location of plant.locations) {
      const where = `${plant.tag.value}${location.tag.value}`;
      add('locations', location.id, 'tag', location.tag, where);
      add('locations', location.id, 'name', location.name, where);
      for (const page of location.pages) {
        add('pages', page.id, 'number', page.number, `${where} ${page.name.value}`);
        add('pages', page.id, 'name', page.name, `${where} / ${page.number.value}`);
      }
    }
  }
  for (const [deviceId, list] of project.byDevice) {
    const d = project.devices.get(deviceId);
    if (!d || d.deleted) continue;
    const main = list[0]!;
    const context = `${project.designation(d.id)} · ${main.symbol?.name ?? ''} · ${project.index.pages.get(main.pageId)!.number.value}.${main.path}`;
    add('devices', d.id, 'tag', d.tag, context, d.locationId);
    for (const field of DEVICE_DATA) add('devices', d.id, field, d.data?.[field] ?? { value: '', mode: 'auto', conflict: false }, context, d.locationId);
  }
  for (const p of sortedPotentials(project.index)) add('potentials', p.id, 'name', p.name, '');
  for (const strip of project.strips()) for (const t of project.strip(strip.id)) add('terminals', t.id, 'number', t.number, project.designation(strip.id), t.locationId);
  for (const cable of [...project.index.cables.values()].filter((c) => !c.deleted).sort(byOrder)) {
    add('cables', cable.id, 'tag', cable.tag, cable.type);
    for (const core of [...project.index.cores.values()].filter((c) => c.cableId === cable.id && !c.deleted).sort(byOrder)) add('cores', core.id, 'name', core.name, cable.tag.value);
  }
  return rows;
}

/** Zellen, die eine Tabellenkalkulation als Formel ausführen würde, erhalten ein Schutzzeichen. */
const FORMULA = /^['=+\-@\t\r]/;
const cell = (value: string, protect: boolean) => {
  const safe = protect && FORMULA.test(value) ? `'${value}` : value;
  return /[";\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
const HEADER = ['ID', 'Art', 'Feld', 'Wert', 'Kontext'];

export const toCsv = (rows: Row[], protect = true): string => tableCsv([HEADER, ...rows.map((r) => [r.id, r.kind, r.field, r.value, r.context])], protect);

/** Beliebige Tabelle als CSV, die erste Zeile ist die Kopfzeile. */
export function tableCsv(lines: string[][], protect = true): string {
  return '﻿' + lines.map((line) => line.map((c) => cell(c, protect)).join(';')).join('\r\n') + '\r\n';
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], value = '', quoted = false;
  const source = text.replace(/^﻿/, '');
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') { value += '"'; i++; } else if (c === '"') quoted = false; else value += c;
    } else if (c === '"' && value === '') quoted = true;
    else if (c === ';') { row.push(value); value = ''; }
    else if (c === '\n') { row.push(value.replace(/\r$/, '')); rows.push(row); row = []; value = ''; }
    else value += c;
  }
  if (value !== '' || row.length) { row.push(value.replace(/\r$/, '')); rows.push(row); }
  return rows;
}

export interface ValueChange { row: Row; to: string }
export class CsvError extends Error {}

/** Vergleicht eine CSV-Datei mit dem Stand. Unbekannte Zeilen werden gezählt, nicht still übergangen. */
export function csvChanges(rows: Row[], text: string): { changes: ValueChange[]; unknown: number } {
  const [header, ...lines] = parseCsv(text);
  if (!header || HEADER.some((h, i) => header[i] !== h)) throw new CsvError(`Erwartet werden die Spalten ${HEADER.join('; ')}.`);
  const byKey = new Map(rows.map((r) => [`${r.id}|${r.field}`, r]));
  const changes: ValueChange[] = [];
  let unknown = 0;
  for (const line of lines) {
    if (line.every((c) => c === '')) continue;
    const row = byKey.get(`${line[0]}|${line[2]}`);
    if (!row || line.length < 4) { unknown++; continue; }
    // Genau ein Schutzzeichen entfernen, wenn es eines geschützten Werts wegen dasteht.
    const raw = line[3]!;
    const to = (raw.startsWith("'") && FORMULA.test(raw.slice(1)) ? raw.slice(1) : raw).slice(0, 200);
    if (to !== row.value) changes.push({ row, to });
  }
  return { changes, unknown };
}
