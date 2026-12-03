import * as Y from 'yjs';
import { z } from 'zod';
import { SITE_FIELDS } from './entities';
import { newId, type Id } from './ids';
import { entityMap, mvSource } from './index-doc';
import { resolveMv } from './mv';

/** Angaben für Deckblatt und Schriftfeld, Logo, Vorlage, Revisionen und Legenden. Liegt in den Projekteinstellungen. */
export const FIELDS = ['customer', 'projectNumber', 'creator', 'checker', 'date', 'revision'] as const;
export const FIELD_LABELS: Record<(typeof FIELDS)[number], string> = { customer: 'Kunde', projectNumber: 'Projektnummer', creator: 'Ersteller', checker: 'Prüfer', date: 'Datum', revision: 'Revision' };

/** Standortangaben des Schranks als Platzhalter `{building}`, `{section}`, `{room}`. */
export const SITE_LABELS: Record<(typeof SITE_FIELDS)[number], string> = { building: 'Gebäude', section: 'Gebäudeteil', room: 'Raum' };

const settings = (doc: Y.Doc) => doc.getMap('settings');
const fieldKey = (name: string, locationId?: Id | null) => (locationId ? `loc:${locationId}:field:${name}` : `field:${name}`);

export const fieldSettingKey = fieldKey;
export function readField(doc: Y.Doc, name: string, locationId?: Id | null): string {
  const value: unknown = settings(doc).get(fieldKey(name, locationId));
  return typeof value === 'string' ? value.slice(0, 200) : '';
}

/**
 * Eigene Adresse für den QR-Code auf dem Deckblatt eines Schranks, z. B. das PDF auf einem eigenen Server.
 * Gewinnt über den Freigabelink. Nur http und https ohne Anmeldedaten; Ungültiges zählt nicht.
 */
export const QR_URL_MAX = 500;
export const qrUrlKey = (locationId: Id): string => `loc:${locationId}:qrUrl`;
export function parseQrUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text || text.length > QR_URL_MAX) return null;
  let url: URL;
  try { url = new URL(text); } catch { return null; }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname || url.username || url.password) return null;
  return url.href.length <= QR_URL_MAX ? url.href : null;
}
export const readQrUrl = (doc: Y.Doc, locationId: Id): string | null => parseQrUrl(settings(doc).get(qrUrlKey(locationId)));

export interface CustomField { id: Id; label: string }
const entries = <T>(doc: Y.Doc, prefix: string, schema: z.ZodType<T>): (T & { id: Id })[] =>
  [...settings(doc)].flatMap(([key, raw]) => {
    if (!key.startsWith(prefix)) return [];
    const parsed = schema.safeParse(raw);
    return parsed.success && (parsed.data as { deletedAt?: unknown }).deletedAt == null ? [{ ...parsed.data, id: key.slice(prefix.length) }] : [];
  }).sort((a, b) => (a.id < b.id ? -1 : 1));

const deletedAt = z.number().nullish();
const customSchema = z.object({ label: z.string().min(1).max(60), deletedAt });
export const readCustomFields = (doc: Y.Doc): CustomField[] => entries(doc, 'custom:', customSchema);

/** Feldwerte eines Schranks: eigene Angabe, sonst die des Projekts; dazu seine ausgefüllten Standortangaben. */
export function fieldValues(doc: Y.Doc, locationId?: Id | null): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, name] of [...FIELDS.map((f) => [f, f] as const), ...readCustomFields(doc).map((c) => [`custom-${c.id}`, c.label] as const)])
    result[name] = (locationId ? readField(doc, key, locationId) : '') || readField(doc, key);
  const location = locationId ? entityMap(doc, 'locations').get(locationId) : undefined;
  if (location instanceof Y.Map)
    for (const field of SITE_FIELDS) {
      // Leere Angaben fehlen: Das Deckblatt führt nur Ausgefülltes auf.
      const value = resolveMv(mvSource(location, 'locations', field)).value.trim();
      if (value) result[field] = value;
    }
  return result;
}

const revisionSchema = z.object({ location: z.string().nullable(), index: z.string().max(20), date: z.string().max(30), text: z.string().max(500), by: z.string().max(100), deletedAt });
export type Revision = z.infer<typeof revisionSchema> & { id: Id };
/** Einträge eines Schranks samt den projektweiten. Ohne Schrank alle projektweiten. */
export const readRevisions = (doc: Y.Doc, locationId?: Id | null): Revision[] =>
  entries(doc, 'rev:', revisionSchema).filter((r) => r.location === null || r.location === locationId)
    .sort((a, b) => a.index.localeCompare(b.index, 'de-CH', { numeric: true }) || (a.id < b.id ? -1 : 1));

export const LEGEND_FORMATS = ['A4P', 'A4L', 'A3L'] as const;

/** Wählbare Spalten einer Legende. */
export const LEGEND_FIELDS = ['tag', 'label', 'type', 'purpose', 'manufacturer', 'article', 'busAddress', 'busLine', 'rating', 'symbol', 'pageRef'] as const;
export type LegendField = (typeof LEGEND_FIELDS)[number];
export const LEGEND_FIELD_NAMES: Record<LegendField, string> = {
  tag: 'Kennzeichen', label: 'Beschriftung', type: 'Typ', purpose: 'Verwendungszweck', manufacturer: 'Hersteller', article: 'Artikelnummer',
  busAddress: 'Physikalische Adresse', busLine: 'Linie', rating: 'Kenndaten', symbol: 'Bezeichnung', pageRef: 'Seite.Pfad',
};
const LEGEND_WIDTHS: Record<LegendField, number> = { tag: 14, label: 20, type: 24, purpose: 42, manufacturer: 16, article: 16, busAddress: 14, busLine: 10, rating: 22, symbol: 24, pageRef: 12 };
const columnSchema = z.object({ field: z.enum(LEGEND_FIELDS), label: z.string().max(60), width: z.number().int().min(1).max(100) });
export type LegendColumn = z.infer<typeof columnSchema>;
export const legendColumn = (field: LegendField): LegendColumn => ({ field, label: LEGEND_FIELD_NAMES[field], width: LEGEND_WIDTHS[field] });
/** Eigene Spalten, sonst die Standardauswahl. */
export const legendColumns = (legend: { columns?: LegendColumn[] | undefined; pageRef: boolean }): LegendColumn[] =>
  legend.columns?.length ? legend.columns : (['tag', 'label', 'type', 'purpose', ...(legend.pageRef ? (['pageRef'] as const) : [])] as LegendField[]).map(legendColumn);
const legendSchema = z.object({ name: z.string().min(1).max(100), categories: z.array(z.string().max(60)).max(50), format: z.enum(LEGEND_FORMATS), pageRef: z.boolean(), columns: z.array(columnSchema).min(1).max(12).optional(), deletedAt });
export type Legend = z.infer<typeof legendSchema> & { id: Id };
export const DEFAULT_LEGEND: Legend = { id: 'sicherungen', name: 'Sicherungslegende', categories: ['Schutzorgane'], format: 'A4P', pageRef: false };
/** Ohne eigene Definition gilt die Sicherungslegende; auch sie lässt sich ändern oder löschen. */
export function readLegends(doc: Y.Doc): Legend[] {
  const own = entries(doc, 'legend:', legendSchema);
  return settings(doc).has(`legend:${DEFAULT_LEGEND.id}`) ? own : [DEFAULT_LEGEND, ...own];
}

/** Schriftfeld: Zellen mit Lage in Promille der Breite und 1/100 mm der Höhe (20 mm). */
export const TITLE_HEIGHT = 2000;
const cellSchema = z.object({
  x: z.number().int().min(0).max(999), w: z.number().int().min(1).max(1000), y: z.number().int().min(0).max(TITLE_HEIGHT - 1), h: z.number().int().min(1).max(TITLE_HEIGHT),
  label: z.string().max(60), value: z.string().max(200), size: z.number().int().min(150).max(1000),
}).refine((c) => c.x + c.w <= 1000 && c.y + c.h <= TITLE_HEIGHT);
export const titleSchema = z.array(cellSchema).min(1).max(60);
export type TitleCell = z.infer<typeof cellSchema>;

const cell = (x: number, w: number, y: number, h: number, label: string, value: string, size = 250): TitleCell => ({ x, w, y, h, label, value, size });
/** Eigene Vorlage in Anlehnung an DIN EN ISO 7200, fachlich ungeprüft. */
export const DEFAULT_TITLE: TitleCell[] = [
  cell(0, 130, 0, 2000, '', '{logo}'),
  cell(130, 220, 0, 1000, 'Projekt', '{project}', 300), cell(130, 220, 1000, 1000, 'Kunde', '{customer}'),
  cell(350, 250, 0, 1000, 'Kennzeichen', '{plant}{location}', 350), cell(350, 250, 1000, 1000, 'Titel', '{pageName}', 280),
  cell(600, 110, 0, 1000, 'Projektnummer', '{projectNumber}'), cell(600, 110, 1000, 1000, 'Dokumentart', '{docType}'),
  cell(710, 100, 0, 700, 'Erstellt', '{creator}', 220), cell(710, 100, 700, 700, 'Geprüft', '{checker}', 220), cell(710, 100, 1400, 600, 'Datum', '{date}', 220),
  cell(810, 60, 0, 2000, 'Revision', '{revision}', 350), cell(870, 130, 0, 1300, '', 'Blatt {page}', 450), cell(870, 130, 1300, 700, 'Folge', '{sheet}', 220),
];
export function titleTemplate(doc: Y.Doc): TitleCell[] {
  const parsed = titleSchema.safeParse(settings(doc).get('titleBlock'));
  return parsed.success ? parsed.data : DEFAULT_TITLE;
}

export const LOGO_MAX_CHARS = 300_000;
const dataUrl = z.string().max(LOGO_MAX_CHARS).regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/);
const logoSchema = z.object({ data: dataUrl, gray: dataUrl, width: z.number().int().min(1).max(4000), height: z.number().int().min(1).max(4000) });
export type Logo = z.infer<typeof logoSchema>;
const signature = (url: string) => {
  const [head, body] = url.split(',') as [string, string];
  // Die ersten Bytes müssen zum angegebenen Typ passen.
  return head.includes('png') ? body.startsWith('iVBORw0KGgo') : body.startsWith('/9j/');
};
export function parseLogo(raw: unknown): Logo | null {
  const parsed = logoSchema.safeParse(raw);
  return parsed.success && signature(parsed.data.data) && signature(parsed.data.gray) ? parsed.data : null;
}
export const readLogo = (doc: Y.Doc): Logo | null => parseLogo(settings(doc).get('logo'));

export const newEntryKey = (prefix: 'custom' | 'rev' | 'legend') => `${prefix}:${newId()}`;

/** Datum wie bei der Freigabe auf dem Server: `01.03.2026`, Schweizer Ortszeit. */
const entryDate = (iso: string) => new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Zurich' }).format(new Date(iso));

export interface SnapshotInfo { id: Id; kind: 'version' | 'revision'; locationId: Id | null; label: string; note: string; createdAt: string; decidedAt: string | null; createdBy: string }

/** Revisionszeile zu einem Stand, in der Form, die der Server bei der Freigabe schreibt. Ein Versionsstand gilt für das ganze Projekt. */
export function revisionFromSnapshot(s: SnapshotInfo): { key: string; value: { location: Id | null; index: string; date: string; text: string; by: string } } {
  return {
    key: `rev:${s.id}`,
    value: { location: s.kind === 'revision' ? s.locationId : null, index: s.label.slice(0, 20), date: entryDate(s.decidedAt ?? s.createdAt).slice(0, 30), text: s.note.slice(0, 500), by: s.createdBy.slice(0, 100) },
  };
}

/** Ob zum Stand schon eine Revisionszeile steht: `deleted` heisst, sie wurde gelöscht. */
export function hasRevisionEntry(doc: Y.Doc, snapshotId: Id): 'present' | 'deleted' | 'none' {
  const raw: unknown = settings(doc).get(`rev:${snapshotId}`);
  if (!revisionSchema.safeParse(raw).success) return 'none';
  return (raw as { deletedAt?: unknown }).deletedAt == null ? 'present' : 'deleted';
}
