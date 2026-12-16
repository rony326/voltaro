import type * as Y from 'yjs';
import { sheetFormat, type DeviceData, type PageFormat, type PageScale } from './entities';
import { buildTree, byOrder, projectFormat, type LocationNode, type PlantNode } from './index-doc';
import type { Pt } from './geometry';
import type { Id } from './ids';
import { fitImage, textWidth, wrapText, type Image } from './layout';
import { emptyPage, FRAME, pathCount, rowCount, SHEETS, type PageModel } from './page';
import { FIELD_LABELS, fieldValues, LEGEND_FIELD_NAMES, legendColumns, readLegends, readLogo, readRevisions, SITE_LABELS, TITLE_HEIGHT, titleTemplate, type Legend, type Logo } from './project-data';
import { refFormat, type Project, type ProjectDevice } from './refs';
import { frontDocType, pageShapes, sheetImages, sheetShapes, type TitleInfo } from './scene';
import { symbolLetter } from './fragment';
import { entryLook, readWireCodes, sortedWireColors } from './wire-colors';
import type { Shape, SymbolDef } from './symbols';
import { packedTerminalSheets, terminalPlan, terminalPlanSheets } from './terminal-plan';
import { PAGE_TYPE_NAMES, T } from './texts';

export const DOC_PARTS = ['cover', 'toc', 'revisions', 'symbols', 'schematics', 'fronts', 'terminals', 'legends', 'parts', 'colors', 'cables'] as const;
export type DocPart = (typeof DOC_PARTS)[number];
export const PART_NAMES: Record<DocPart, string> = {
  cover: 'Deckblatt', toc: 'Inhaltsverzeichnis', revisions: 'Revisionstabelle', symbols: 'Symbolverzeichnis', schematics: 'Stromlaufpläne', fronts: 'Fronten', terminals: 'Klemmenpläne', legends: 'Legenden', parts: 'Stückliste', colors: T.colorTable, cables: 'Kabelliste',
};

export interface DocContext {
  projectName: string; indexDoc: Y.Doc; project: Project; symbols: Map<string, SymbolDef>;
  /** Inhalte der Stromlaufpläne; nur nötig für die Seiten, die gezeichnet werden. */
  pages: Map<Id, PageModel>;
}

export interface SheetDrawing { shapes: Shape[]; images: Image[] }
export interface Sheet {
  part: DocPart; format: PageFormat; section: string; name: string;
  /** Seitennummer des Anwenders bzw. Kurzzeichen des erzeugten Blatts. */
  number: string; pageId?: Id;
  /** Massstabsnenner einer Front-Seite; die Zeichnung ist `scale`-mal grösser (`sheetSize`) und wird mit `printScale(format, scale)` gedruckt. Sonst fehlt er. */
  scale?: PageScale;
  /** Zeichnet das Blatt, mit der Lage in der Dokumentation. */
  draw: () => SheetDrawing;
}

const natural = (a: string, b: string) => a.localeCompare(b, 'de-CH', { numeric: true });

// ---------------------------------------------------------------- Tabellenblätter
export interface Column { label: string; width: number }
/** Farbmuster anstelle des Texts der Zelle `cell`, gezeichnet wie eine Leitung dieser Farbe. */
export interface Swatch { cell: number; color: string; color2?: string }
/** Zeichnung des Symbols in der Zelle `cell`, eingepasst in das Feld der Zelle (`fitShapes`). */
export interface SymbolPicture { cell: number; shapes: Shape[] }
export interface TableRow { cells: string[]; to?: string; swatch?: Swatch; symbol?: SymbolPicture }
/** Mindesthöhe einer Zeile mit Symbolzeichnung in 1/100 mm. */
export const SYMBOL_ROW = 1700;
const TEXT = 250, LINE = 340, PAD = 130;

/** Verteilt Zeilen mit Umbruch auf Blätter. Die Spaltenbreiten werden auf die Blattbreite gestreckt. */
export function paginateTable(format: PageFormat, columns: Column[], rows: TableRow[]): { widths: number[]; pages: { row: TableRow; lines: string[][]; height: number }[][] } {
  const span = SHEETS[format].width - FRAME.left - FRAME.right;
  const total = columns.reduce((s, c) => s + c.width, 0);
  const widths = columns.map((c) => Math.floor((span * c.width) / total));
  const available = SHEETS[format].height - FRAME.top - FRAME.bottom - TITLE_HEIGHT - 700;
  const pages: ReturnType<typeof paginateTable>['pages'] = [[]];
  let used = 0;
  for (const row of rows) {
    const lines = row.cells.map((cell, i) => wrapText(cell, widths[i]! - 2 * PAD, TEXT));
    const height = Math.max(Math.max(1, ...lines.map((l) => l.length)) * LINE + PAD, row.symbol ? SYMBOL_ROW : 0);
    if (used + height > available && pages.at(-1)!.length) { pages.push([]); used = 0; }
    pages.at(-1)!.push({ row, lines, height });
    used += height;
  }
  return { widths, pages };
}

/** Umschliessendes Rechteck `[x1, y1, x2, y2]`; Schrift nach ihrer geschätzten Breite. `null` ohne Formen. */
export function shapeBounds(shapes: Shape[]): [number, number, number, number] | null {
  const pts = shapes.flatMap((s): Pt[] => {
    if (s.t === 'line') return s.pts;
    if (s.t === 'text') {
      const width = textWidth(s.text, s.size);
      if (s.vertical) return [[s.at[0] - s.size, s.at[1] - width], [s.at[0], s.at[1]]];
      const left = s.anchor === 'start' ? s.at[0] : s.anchor === 'end' ? s.at[0] - width : s.at[0] - width / 2;
      return [[left, s.at[1] - s.size], [left + width, s.at[1]]];
    }
    return [[s.c[0] - s.r, s.c[1] - s.r], [s.c[0] + s.r, s.c[1] + s.r]];
  });
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Passt Formen mittig in ein Feld ein: verkleinert, nie vergrössert, Seitenverhältnis bleibt. */
export function fitShapes(shapes: Shape[], box: { x: number; y: number; w: number; h: number }): Shape[] {
  const bounds = shapeBounds(shapes);
  if (!bounds) return [];
  const [x1, y1, x2, y2] = bounds;
  const scale = Math.min(1, box.w / Math.max(1, x2 - x1), box.h / Math.max(1, y2 - y1));
  const [cx, cy] = [(x1 + x2) / 2, (y1 + y2) / 2];
  const move = ([x, y]: Pt): Pt => [Math.round(box.x + box.w / 2 + (x - cx) * scale), Math.round(box.y + box.h / 2 + (y - cy) * scale)];
  return shapes.map((s): Shape => {
    if (s.t === 'line') return { ...s, pts: s.pts.map(move), ...(s.w ? { w: Math.max(10, Math.round(s.w * scale)) } : {}) };
    if (s.t === 'text') return { ...s, at: move(s.at), size: Math.max(50, Math.round(s.size * scale)) };
    return { ...s, c: move(s.c), r: Math.max(1, Math.round(s.r * scale)) };
  });
}

function drawTable(columns: Column[], widths: number[], chunk: ReturnType<typeof paginateTable>['pages'][number]): Shape[] {
  const shapes: Shape[] = [];
  const left = FRAME.left, right = left + widths.reduce((a, b) => a + b, 0);
  let x = left;
  const starts = widths.map((w) => { const s = x; x += w; return s; });
  const top = FRAME.top + 700;
  // Überschriften stehen bis zu zweizeilig über der Kopflinie.
  columns.forEach((c, i) => {
    const lines = wrapText(c.label, widths[i]! - 2 * PAD, 260, 2);
    lines.forEach((line, n) => shapes.push({ t: 'text', at: [starts[i]! + PAD, top - 180 - (lines.length - 1 - n) * 320], text: line, size: 260, anchor: 'start' }));
  });
  shapes.push({ t: 'line', w: 50, pts: [[left, top], [right, top]] });
  let y = top;
  for (const { row, lines, height } of chunk) {
    lines.forEach((cell, i) => {
      if (row.swatch?.cell === i) {
        const { color, color2 } = row.swatch, middle = y + 220;
        shapes.push({ t: 'line', pts: [[starts[i]! + PAD, middle], [starts[i]! + widths[i]! - PAD, middle]], color, ...(color2 ? { color2 } : {}) });
      } else if (row.symbol?.cell === i) {
        shapes.push(...fitShapes(row.symbol.shapes, { x: starts[i]! + PAD, y: y + PAD, w: widths[i]! - 2 * PAD, h: height - 2 * PAD }));
      } else cell.forEach((line, n) => shapes.push({ t: 'text', at: [starts[i]! + PAD, (row.symbol ? y + height / 2 + 90 - ((cell.length - 1) * LINE) / 2 : y + 300) + n * LINE], text: line, size: TEXT, anchor: 'start', ...(row.to ? { to: row.to } : {}) }));
    });
    y += height;
    shapes.push({ t: 'line', w: 15, pts: [[left, y], [right, y]] });
  }
  for (const s of starts.slice(1)) shapes.push({ t: 'line', w: 15, pts: [[s, FRAME.top], [s, y]] });
  return shapes;
}

// ---------------------------------------------------------------- Listen
interface CabinetRef { plant: PlantNode; location: LocationNode }

/** Gezeichnete Betriebsmittel eines Schranks, nach Kennzeichen sortiert, mit Hauptdarstellung. */
function cabinetDevices(context: DocContext, locationId: Id) {
  const result: { device: ProjectDevice; symbol: SymbolDef | undefined; ref: string }[] = [];
  for (const [deviceId, list] of context.project.byDevice) {
    const device = context.project.devices.get(deviceId);
    if (!device || device.deleted || device.locationId !== locationId) continue;
    const main = list[0]!;
    result.push({ device, symbol: main.symbol, ref: context.project.pageRef(main.pageId, main.path) });
  }
  return result.sort((a, b) => natural(a.device.tag.value, b.device.tag.value));
}
const data = (d: ProjectDevice, f: DeviceData) => d.data?.[f]?.value ?? '';

export interface ListTable { columns: Column[]; rows: TableRow[] }
export const asLines = (table: ListTable): string[][] => [table.columns.map((c) => c.label), ...table.rows.map((r) => r.cells)];

export function partsList(context: DocContext, locationId: Id): ListTable {
  return {
    columns: [{ label: 'Kennzeichen', width: 12 }, { label: 'Bezeichnung', width: 16 }, { label: 'Menge', width: 6 }, { label: 'Typ', width: 14 }, { label: 'Kenndaten', width: 14 }, { label: 'Hersteller', width: 12 }, { label: 'Artikelnummer', width: 12 }, { label: 'Verwendungszweck', width: 14 }],
    rows: cabinetDevices(context, locationId).map(({ device, symbol }) => {
      const terminals = context.project.strip(device.id).length;
      return { cells: [device.tag.value, terminals ? 'Klemmenleiste' : (symbol?.name ?? ''), String(terminals || 1), data(device, 'type'), data(device, 'rating'), data(device, 'manufacturer'), data(device, 'article'), data(device, 'purpose')] };
    }),
  };
}

export function legendTable(context: DocContext, locationId: Id, legend: Legend): ListTable & { devices: Id[] } {
  const chosen = cabinetDevices(context, locationId).filter((d) => d.symbol && legend.categories.includes(d.symbol.category));
  const columns = legendColumns(legend);
  return {
    // Die vorgegebene Überschrift der Seitenspalte folgt dem Verweisformat; eine eigene bleibt.
    columns: columns.map((c) => ({ label: c.field === 'pageRef' && c.label === LEGEND_FIELD_NAMES.pageRef ? T.pageRef(refFormat(context.indexDoc)) : c.label, width: c.width })),
    devices: chosen.map((d) => d.device.id),
    rows: chosen.map(({ device, symbol, ref }) => ({ cells: columns.map(({ field }) => (field === 'tag' ? device.tag.value : field === 'symbol' ? (symbol?.name ?? '') : field === 'pageRef' ? ref : data(device, field))) })),
  };
}

/**
 * Symbole der Darstellungen in diesem Schrank, je Kennung einmal (neueste Fassung), nach Gruppe und Name. Ansichten auf
 * Front-Seiten zählen nicht: Das Verzeichnis erklärt die Symbole der Stromlaufpläne.
 */
export function symbolLegend(context: DocContext, locationId: Id): ListTable {
  const chosen = new Map<string, SymbolDef>();
  const { pages } = context.project.index;
  for (const l of context.project.placements.values()) {
    if (l.locationId !== locationId || !l.symbol || l.symbol.id.startsWith('system:') || pages.get(l.pageId)?.type === 'front') continue;
    const known = chosen.get(l.symbol.id);
    if (!known || known.version < l.symbol.version) chosen.set(l.symbol.id, l.symbol);
  }
  const rows = [...chosen.values()].sort((a, b) => a.category.localeCompare(b.category, 'de-CH') || natural(a.name, b.name)).map((s): TableRow => ({
    cells: ['', s.name, symbolLetter(context.indexDoc, s), s.category],
    // Wie in der Auswahl: Namen in Gerätekästen stehen an den Anschlüssen und wären verkleinert unlesbar.
    symbol: { cell: 0, shapes: s.geometry.filter((g) => s.pinLabels !== 'none' || g.t !== 'text') },
  }));
  return { columns: [{ label: 'Symbol', width: 12 }, { label: 'Name', width: 46 }, { label: 'Kennbuchstabe', width: 14 }, { label: 'Gruppe', width: 28 }], rows };
}

export function cableList(context: DocContext, locationId: Id): ListTable {
  const { project } = context;
  const rows: TableRow[] = [];
  const cables = [...project.index.cables.values()].filter((c) => !c.deleted).sort((a, b) => natural(a.tag.value, b.tag.value));
  for (const cable of cables) {
    const cores = [...project.index.cores.values()].filter((c) => c.cableId === cable.id && !c.deleted).sort(byOrder);
    // Das Kabel gehört in die Liste jedes Schranks, in dem eine seiner Adern aufgelegt ist, dann vollständig.
    if (!cores.some((c) => project.coreUse(c.id).some((u) => u.locationId === locationId))) continue;
    for (const core of cores) {
      const ends = project.coreEnds(core.id);
      const name = (e: (typeof ends)[number]) => `${project.index.locations.get(e.locationId)?.tag.value ?? ''}${e.label ? ' ' : ''}${e.name}`;
      const here = ends.filter((e) => e.locationId === locationId).map(name), there = ends.filter((e) => e.locationId !== locationId).map(name);
      const pages = [...new Set(project.coreUse(core.id).map((u) => `${u.locationId === locationId ? '' : `${project.index.locations.get(u.locationId)?.tag.value ?? ''}/`}${project.index.pages.get(u.pageId)?.number.value ?? '?'}`))];
      rows.push({ cells: [cable.tag.value, cable.type, core.name.value, core.color, core.crossSection, here.join(', '), there.join(', '), pages.join(', ') || 'frei'] });
    }
  }
  return {
    columns: [{ label: 'Kabel', width: 9 }, { label: 'Typ', width: 15 }, { label: 'Ader', width: 6 }, { label: 'Farbe', width: 6 }, { label: 'mm²', width: 6 }, { label: 'Anschluss hier', width: 22 }, { label: 'Anschluss Gegenseite', width: 24 }, { label: 'Seite', width: 12 }],
    rows,
  };
}

/**
 * Farbtabelle des Projekts mit allen lebenden Einträgen. Die Zelle «Farbe» enthält das Kürzel; ein Farbmuster tritt an
 * seine Stelle, sofern der Eintrag eine gültige Farbe hat.
 */
export function colorTable(context: DocContext): ListTable {
  return {
    columns: [{ label: T.colorCode, width: 14 }, { label: T.color, width: 16 }, { label: T.colorUsage, width: 70 }],
    rows: sortedWireColors(context.project.index).map((entry) => {
      const { color, color2, code } = entryLook(entry);
      return { cells: [code, code, entry.usage], ...(color ? { swatch: { cell: 1, color, ...(color2 ? { color2 } : {}) } } : {}) };
    }),
  };
}

// ---------------------------------------------------------------- Zusammenstellung
export interface DocOptions {
  /** Ohne Angabe: alle Schränke samt Gesamtdeckblatt. */
  locations?: Id[]; parts?: DocPart[];
  /** Nur diese Seiten (Stromlaufpläne und Fronten). */
  pages?: Id[];
  /** Nur diese Klemmenleiste. */
  strip?: Id;
  /** Nur diese Legende. */
  legend?: string;
  /** Ausgabe ohne Farben: Das Blatt «Farben» nennt statt der Muster die Kürzel. Alles Übrige färbt der Zeichner um. */
  blackWhite?: boolean;
  /** QR-Codes für die Schrankdeckblätter, Schlüssel ist die Schrank-ID. Das Gesamtdeckblatt trägt keinen. */
  qr?: Record<Id, QrCode>;
}

/** Fertig berechnetes QR-Raster, zeilenweise: `dark.length === size * size`. */
export interface QrCode { size: number; dark: boolean[] }

/** Dunkle Module als gefüllte Rechtecke, benachbarte Module einer Zeile zu einem Rechteck zusammengefasst. */
function qrShapes(qr: QrCode, left: number, top: number, module: number): Shape[] {
  const shapes: Shape[] = [];
  for (let row = 0; row < qr.size; row++) {
    let col = 0;
    while (col < qr.size) {
      if (!qr.dark[row * qr.size + col]) { col++; continue; }
      const start = col;
      while (col < qr.size && qr.dark[row * qr.size + col]) col++;
      const x0 = left + start * module, x1 = left + col * module, y0 = top + row * module, y1 = y0 + module;
      shapes.push({ t: 'line', closed: true, fill: true, w: 1, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
    }
  }
  return shapes;
}

interface Pending {
  part: DocPart; format: PageFormat; name: string; number: string; pageId?: Id; paths?: number; scale?: PageScale;
  /** Dokumentart im Schriftfeld bzw. Art im Inhaltsverzeichnis, wenn sie vom Namen des Teils abweicht. */
  docType?: string; kind?: string;
  body: (title: TitleInfo) => SheetDrawing;
}

function framed(format: PageFormat, title: TitleInfo, body: Shape[], images: Image[] = [], paths = 0): SheetDrawing {
  return { shapes: [...sheetShapes(format, paths, title), ...body], images: [...sheetImages(format, title), ...images] };
}

function tableSheets(part: DocPart, format: PageFormat, name: string, short: string, table: ListTable): Pending[] {
  const { widths, pages } = paginateTable(format, table.columns, table.rows);
  return pages.map((chunk, i) => ({
    part, format, name: pages.length > 1 ? `${name} (${i + 1}/${pages.length})` : name, number: `${short}${i + 1}`,
    body: (title) => framed(format, title, drawTable(table.columns, widths, chunk)),
  }));
}

function cover(format: PageFormat, projectName: string, heading: string, subtitle: string, fields: Record<string, string>, logo: Logo | null, qr?: QrCode): Pending {
  const labels: Record<string, string> = { ...FIELD_LABELS, ...SITE_LABELS };
  return {
    part: 'cover', format, name: 'Deckblatt', number: 'D1',
    body: (title) => {
      const shapes: Shape[] = [];
      // Oben rechts auf der Höhe des Logos, mindestens 25 mm Kantenlänge; die Ruhezone von 4 Modulen bleibt frei.
      const code = qr && qr.size > 0 && qr.dark.length === qr.size * qr.size ? qr : null;
      const module = code ? Math.max(100, Math.ceil(2500 / code.size)) : 0;
      const edge = code ? code.size * module : 0, left = 38000 - edge, top = 2500;
      // Der Code samt Ruhezone und Beschriftung ist für Texte gesperrt: Zeilen in seinem Höhenband enden davor.
      const blocked = code ? { x: left - 4 * module - 500, y0: top - 4 * module, y1: top + edge + 4 * module + 500 } : null;
      const room = (x: number, y: number, size: number, width: number) =>
        (blocked && y - size < blocked.y1 && y + size * 0.3 > blocked.y0 ? Math.min(width, blocked.x - x) : width);
      // Höchstens zwei Zeilen; liegt eine davon im Band des Codes, wird der ganze Text schmaler umgebrochen.
      const line = (x: number, y: number, text: string, size: number) => {
        const full = 36000 - (x - 4000), width = Math.min(room(x, y, size, full), room(x, y + size * 1.2, size, full));
        if (width > 0) wrapText(text, width, size, 2).forEach((l, i) => shapes.push({ t: 'text', at: [x, y + i * size * 1.2], text: l, size, anchor: 'start' }));
      };
      line(4000, 9000, projectName, 1200);
      line(4000, 12000, heading, 800);
      line(4000, 13500, subtitle, 500);
      Object.entries(fields).forEach(([key, value], i) => {
        const column = Math.floor(i / 10), y = 17000 + (i % 10) * 850;
        const x = 4000 + column * 18000;
        const valueX = x + Math.max(5000, textWidth(labels[key] ?? key, 350) + 400);
        const limit = room(valueX, y, 400, 11000);
        shapes.push({ t: 'text', at: [x, y], text: labels[key] ?? key, size: 350, anchor: 'start' });
        shapes.push({ t: 'text', at: [valueX, y], text: limit > 0 ? wrapText(value, limit, 400, 1)[0] ?? '' : '', size: 400, anchor: 'start' });
      });
      if (code) {
        shapes.push(...qrShapes(code, left, top, module));
        shapes.push({ t: 'text', at: [left + edge / 2, top + edge + 4 * module + 500], text: T.qrCaption, size: 350, anchor: 'middle' });
      }
      return framed(format, title, shapes, logo ? [fitImage(logo, 4000, 2500, 12000, 4500)] : []);
    },
  };
}

/** Stellt die Dokumentation zusammen: je Schrank vollständig und mit eigener Blattfolge. */
export function buildDocumentation(context: DocContext, options: DocOptions = {}): Sheet[] {
  const { indexDoc, project, projectName } = context;
  const logo = readLogo(indexDoc);
  const template = titleTemplate(indexDoc);
  const narrowed = Boolean(options.pages || options.strip || options.legend);
  // Erzeugte Blätter nehmen das Projektformat, ohne Einstellung A3 quer.
  const fixed = projectFormat(context.indexDoc), own: PageFormat = fixed ?? 'A3L';
  const parts = new Set<DocPart>(options.pages ? ['schematics', 'fronts'] : options.strip ? ['terminals'] : options.legend ? ['legends'] : (options.parts ?? DOC_PARTS));
  const cabinets: CabinetRef[] = buildTree(project.index).plants.flatMap((plant) => plant.locations.map((location) => ({ plant, location })))
    .filter((c) => !options.locations || options.locations.includes(c.location.id));
  if (cabinets.length === 0) return [];
  const result: Sheet[] = [];
  const titleFor = (cabinet: CabinetRef | null, p: Pending, sheet: string): TitleInfo => ({
    project: projectName, plant: cabinet?.plant.tag.value ?? '', location: cabinet?.location.tag.value ?? '', pageNumber: p.number, pageName: p.name, sheet, docType: p.docType ?? PART_NAMES[p.part],
    fields: fieldValues(indexDoc, cabinet?.location.id), template, logo,
  });
  const section = (c: CabinetRef | null) => (c ? `${c.plant.tag.value}${c.location.tag.value} ${c.location.name.value}` : 'Gesamtanlage');
  const emit = (cabinet: CabinetRef | null, list: Pending[]) => list.forEach((p, i) => {
    const title = titleFor(cabinet, p, `${i + 1} / ${list.length}`);
    result.push({ part: p.part, format: p.format, section: section(cabinet), name: p.name, number: p.number, ...(p.pageId ? { pageId: p.pageId } : {}), ...(p.scale ? { scale: p.scale } : {}), draw: () => p.body(title) });
  });

  const documents = cabinets.map((cabinet) => {
    const { location } = cabinet;
    const before: Pending[] = [], content: Pending[] = [];
    if (parts.has('cover')) before.push(cover(own, projectName, `${cabinet.plant.tag.value}${location.tag.value} ${location.name.value}`, cabinet.plant.name.value, fieldValues(indexDoc, location.id), logo, options.qr?.[location.id]));
    if (parts.has('revisions')) {
      const revisions = readRevisions(indexDoc, location.id);
      if (revisions.length) content.push(...tableSheets('revisions', own, PART_NAMES.revisions, 'R', {
        columns: [{ label: 'Index', width: 8 }, { label: 'Datum', width: 12 }, { label: 'Änderung', width: 62 }, { label: 'Name', width: 18 }],
        rows: revisions.map((r) => ({ cells: [r.index, r.date, r.text, r.by] })),
      }));
    }
    if (parts.has('symbols')) { const table = symbolLegend(context, location.id); if (table.rows.length) content.push(...tableSheets('symbols', own, PART_NAMES.symbols, 'Y', table)); }
    if (parts.has('schematics')) for (const page of location.pages) {
      if (page.type !== 'schematic' || (options.pages && !options.pages.includes(page.id))) continue;
      const paths = pathCount(indexDoc, location, page.format), rows = rowCount(indexDoc, location, page.format);
      content.push({
        part: 'schematics', format: page.format, name: page.name.value, number: page.number.value, pageId: page.id,
        body: (title) => {
          const model = context.pages.get(page.id) ?? emptyPage();
          return {
            shapes: pageShapes({ model, symbols: context.symbols, devices: project.devices, format: page.format, paths, rows, title, continuation: project.continuation, annotations: project.annotations, potentials: project.index.potentials, wireColors: project.index.wireColors, wireCodes: readWireCodes(context.indexDoc), terminals: project.terminals, cables: project.index }),
            images: sheetImages(page.format, title),
          };
        },
      });
    }
    if (parts.has('fronts')) for (const page of location.pages) {
      if (page.type !== 'front' || (options.pages && !options.pages.includes(page.id))) continue;
      // Pfade und Zeilen wie im Editor, vergrössert mit dem Massstab; die Auswertung bestimmt den Pfad an denselben Spalten.
      const { scale } = page, paths = pathCount(indexDoc, location, page.format), rows = rowCount(indexDoc, location, page.format);
      content.push({
        part: 'fronts', format: page.format, name: page.name.value, number: page.number.value, pageId: page.id, scale,
        docType: frontDocType(page.format, scale), kind: PAGE_TYPE_NAMES.front,
        body: (title) => ({
          shapes: pageShapes({ model: context.pages.get(page.id) ?? emptyPage(), symbols: context.symbols, devices: project.devices, format: page.format, paths, rows, title, scale, front: true }),
          images: sheetImages(page.format, title, scale),
        }),
      });
    }
    if (parts.has('terminals')) {
      const strips = project.strips().filter((d) => d.locationId === location.id && (!options.strip || d.id === options.strip)).sort((a, b) => natural(a.tag.value, b.tag.value));
      const info = { project: projectName, plant: cabinet.plant.tag.value, location: location.tag.value };
      const format = refFormat(context.indexDoc);
      // Eine einzelne Leiste bleibt für sich; sonst teilen sich die Leisten eines Schranks die Blätter.
      const single = strips.length === 1 ? strips[0]! : undefined;
      const sheets = single
        ? terminalPlanSheets(terminalPlan(project, single.id), info, single.tag.value, format)
        : strips.length ? packedTerminalSheets(strips.map((strip) => ({ strip: strip.tag.value, rows: terminalPlan(project, strip.id) })), info, format) : [];
      sheets.forEach((s, i) => content.push({
        part: 'terminals', format: own, name: s.name, number: `${single ? single.tag.value : 'T'}/${i + 1}`,
        // Tabelle ohne den vorläufigen Rahmen des Klemmenplans; Rahmen und Schriftfeld kommen von hier.
        body: (title) => framed(own, title, s.body),
      }));
    }
    if (parts.has('legends')) for (const [i, legend] of readLegends(indexDoc).entries()) {
      if (options.legend && legend.id !== options.legend) continue;
      const table = legendTable(context, location.id, legend);
      if (table.rows.length) content.push(...tableSheets('legends', sheetFormat(legend.format, fixed), legend.name, `G${i + 1}.`, table));
    }
    if (parts.has('parts')) { const table = partsList(context, location.id); if (table.rows.length) content.push(...tableSheets('parts', own, PART_NAMES.parts, 'S', table)); }
    if (parts.has('colors')) {
      const table = colorTable(context);
      const rows = options.blackWhite ? table.rows.map(({ swatch: _swatch, ...row }) => row) : table.rows;
      if (rows.length) content.push(...tableSheets('colors', own, PART_NAMES.colors, 'F', { columns: table.columns, rows }));
    }
    if (parts.has('cables')) { const table = cableList(context, location.id); if (table.rows.length) content.push(...tableSheets('cables', own, PART_NAMES.cables, 'K', table)); }
    return { cabinet, before, content };
  });

  const toc = (list: { section: string; sheet: Pending; position: string; key?: string }[], withCabinet: boolean): Pending[] => tableSheets('toc', own, PART_NAMES.toc, 'I', {
    columns: [...(withCabinet ? [{ label: 'Schrank', width: 24 }] : []), { label: 'Folge', width: 8 }, { label: 'Seite', width: 10 }, { label: 'Titel', width: 44 }, { label: 'Art', width: 22 }],
    rows: list.map((e) => ({ cells: [...(withCabinet ? [e.section] : []), e.position, e.sheet.number, e.sheet.name, e.sheet.kind ?? PART_NAMES[e.sheet.part]], ...(e.sheet.pageId ? { to: e.sheet.pageId } : {}) })),
  });

  const assembled = documents.map(({ cabinet, before, content }) => {
    let index: Pending[] = [];
    if (parts.has('toc') && content.length) {
      // Das Verzeichnis zählt sich selbst mit: erst die Anzahl seiner Blätter bestimmen.
      const rows = (offset: number) => content.map((sheet, i) => ({ section: '', sheet, position: String(offset + i + 1) }));
      const count = toc(rows(0), false).length;
      index = toc(rows(before.length + count), false);
    }
    return { cabinet, sheets: [...before, ...index, ...content] };
  });

  // Gesamtdeckblatt und Gesamtverzeichnis, wenn die ganze Anlage ausgegeben wird.
  if (!options.locations && !narrowed && (parts.has('cover') || parts.has('toc'))) {
    const head: Pending[] = parts.has('cover') ? [cover(own, projectName, 'Gesamtanlage', buildTree(project.index).plants.map((p) => `${p.tag.value} ${p.name.value}`).join(', '), fieldValues(indexDoc), logo)] : [];
    if (parts.has('toc')) head.push(...toc(assembled.flatMap((d) => d.sheets.map((sheet, i) => ({ section: section(d.cabinet), sheet, position: String(i + 1) }))), true));
    emit(null, head);
  }
  for (const { cabinet, sheets } of assembled) emit(cabinet, sheets);
  return result;
}
