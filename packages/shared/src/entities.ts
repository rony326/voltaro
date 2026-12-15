import { z } from 'zod';
import { mvEntrySchema } from './mv';

/** Raster 2,5 mm. Alle Koordinaten sind ganze Zahlen in 1/100 mm. */
export const GRID = 250;

export const PAGE_TYPES = ['schematic', 'terminals', 'cover', 'toc', 'parts', 'cables', 'front'] as const;
export const PAGE_FORMATS = ['A3L', 'A4P', 'A4L'] as const;
export type PageType = (typeof PAGE_TYPES)[number];
export type PageFormat = (typeof PAGE_FORMATS)[number];
/** Formate, die ein Projekt für alle Blätter festlegen kann (Einstellung `sheetFormat`). A4 hoch hat eine andere Zeichenfläche und gehört nicht dazu. */
export const PROJECT_FORMATS = ['A3L', 'A4L'] as const;
export type ProjectFormat = (typeof PROJECT_FORMATS)[number];
/**
 * Geltendes Format eines Blatts: Querformat folgt dem Projektformat, ohne dieses gilt das gespeicherte. Ein als A4 hoch
 * gespeichertes Blatt bleibt A4 hoch, sonst läge sein unterer Teil ausserhalb der Zeichenfläche.
 */
export const sheetFormat = (stored: PageFormat, project: ProjectFormat | null): PageFormat => (project && stored !== 'A4P' ? project : stored);

/** Massstäbe einer Frontseite, als Nenner: 5 heisst 1:5. */
export const PAGE_SCALES = [1, 2, 5, 10] as const;
export type PageScale = (typeof PAGE_SCALES)[number];
/** Fehlender oder ungültiger Massstab gilt als 1:1. */
export const readPageScale = (value: unknown): PageScale => ((PAGE_SCALES as readonly unknown[]).includes(value) ? (value as PageScale) : 1);

export const coord = z.number().int().min(-1_000_000).max(1_000_000);
export const point = z.tuple([coord, coord]);
export const rotation = z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]);
export const endpoint = z.union([
  z.object({ placement: z.uuid(), pin: z.string().min(1).max(40) }),
  z.object({ junction: z.uuid() }),
]);
export const pathCountValue = z.number().int().min(1).max(10);
/** Zeilen A.. im Heftrand; 0 = aus. */
export const rowCountValue = z.number().int().min(0).max(10);

const deletedAt = z.number().nullish();
const order = z.string().min(1).max(200);
/** Breite oder Höhe eines Gehäuses oder Ausschnitts in 1/100 mm. */
const size = z.number().int().min(250).max(1_000_000);

/** Fläche einer Schrankfront: Montageplatte, Tür oder Gehäuse. */
export const PANEL_KINDS = ['plate', 'door', 'enclosure'] as const;
export type PanelKind = (typeof PANEL_KINDS)[number];
export const CUTOUT_SHAPES = ['round', 'rect'] as const;
export type CutoutShape = (typeof CUTOUT_SHAPES)[number];

export const LINE_STYLES = ['solid', 'dash', 'dashdot'] as const;
export const TAP_STYLES = ['dot', 'loop'] as const;
export type LineStyle = (typeof LINE_STYLES)[number];
export type TapStyle = (typeof TAP_STYLES)[number];

/** Farbe von Potenzial oder Leitung; anderes wird beim Lesen übergangen. */
export const COLOR_PATTERN = /^#[0-9a-f]{6}$/;
export const readColor = (value: unknown): string | null => (typeof value === 'string' && COLOR_PATTERN.test(value) ? value : null);

/**
 * Lage des Verwendungszwecks an einer einzelnen Klemme: senkrecht über oder unter ihr; ohne Angabe rechts daneben.
 * Anderes wird beim Lesen übergangen.
 */
export const PURPOSE_SIDES = ['top', 'bottom'] as const;
export type PurposeSide = (typeof PURPOSE_SIDES)[number];
export const readPurposeSide = (value: unknown): PurposeSide | undefined => (PURPOSE_SIDES as readonly unknown[]).includes(value) ? (value as PurposeSide) : undefined;

export const TERMINAL_KINDS = ['standard', 'pe', 'n'] as const;
export type TerminalKind = (typeof TERMINAL_KINDS)[number];

/** Freiwillige Standortangaben eines Schranks, von grob nach fein. */
export const SITE_FIELDS = ['building', 'section', 'room'] as const;
export type SiteField = (typeof SITE_FIELDS)[number];

/** Jede Objektart gehört genau einem Dokumenttyp. `mv` sind Mehrwertfelder, alles andere steht in `plain`. */
export const KINDS = {
  plants: { doc: 'index', mv: ['tag', 'name'], plain: z.looseObject({ order, deletedAt }) },
  locations: {
    doc: 'index', mv: ['tag', 'name', ...SITE_FIELDS],
    plain: z.looseObject({ order, deletedAt, plantId: z.uuid(), numberFormat: z.string().max(60).nullish(), numberStart: z.number().int().min(0).nullish(), pathsA3L: pathCountValue.nullish(), pathsA4P: pathCountValue.nullish(), pathsA4L: pathCountValue.nullish(), rowsA3L: rowCountValue.nullish(), rowsA4P: rowCountValue.nullish(), rowsA4L: rowCountValue.nullish() }),
  },
  /** `scale`: Massstab einer Frontseite (`PAGE_SCALES`, sonst beim Lesen 1). */
  pages: { doc: 'index', mv: ['number', 'name'], plain: z.looseObject({ order, deletedAt, locationId: z.uuid(), type: z.enum(PAGE_TYPES), format: z.enum(PAGE_FORMATS), scale: z.number().int().nullish() }) },
  /** `color`: `#rrggbb`, sonst beim Lesen übergangen. `colorId` verweist auf die Farbtabelle. */
  potentials: { doc: 'index', mv: ['name'], plain: z.looseObject({ order, deletedAt, style: z.enum(LINE_STYLES).nullish(), tap: z.enum(TAP_STYLES).nullish(), color: z.string().max(20).nullish(), colorId: z.uuid().nullish() }) },
  /** Farbtabelle: `color`, `color2` als `#rrggbb`, sonst beim Lesen übergangen. */
  wireColors: { doc: 'index', mv: ['code'], plain: z.looseObject({ order, deletedAt, color: z.string().max(20), color2: z.string().max(20).nullish(), usage: z.string().max(200) }) },
  /** Vorlagen für mehrere Schienen auf einmal; Potenziale werden beim Platzieren nach Name gesucht. */
  railSets: {
    doc: 'index', mv: ['name'],
    plain: z.looseObject({ order, deletedAt, entries: z.array(z.object({ name: z.string().max(100), style: z.enum(LINE_STYLES), tap: z.enum(TAP_STYLES) })).min(1).max(10) }),
  },
  cables: { doc: 'index', mv: ['tag'], plain: z.looseObject({ order, deletedAt, type: z.string().max(100) }) },
  cores: { doc: 'index', mv: ['name'], plain: z.looseObject({ order, deletedAt, cableId: z.uuid(), color: z.string().max(20), crossSection: z.string().max(20) }) },
  /** Klemmen einer Leiste; die Leiste selbst ist ein Betriebsmittel. */
  /** `purpose`: eigener Verwendungszweck; leer gilt der des Schutzorgans, an dem die Klemme hängt (`refs/`). */
  terminals: {
    doc: 'loc', mv: ['number', 'purpose'],
    plain: z.looseObject({ order, deletedAt, stripId: z.uuid(), kind: z.enum(TERMINAL_KINDS), level: z.number().int().min(0).max(4), reserve: z.boolean(), bridge: z.string().max(64).nullish() }),
  },
  devices: { doc: 'loc', mv: ['tag', 'label', 'type', 'purpose', 'manufacturer', 'article', 'busAddress', 'busLine', 'rating'], plain: z.looseObject({ deletedAt }) },
  placements: {
    // Zusätzlich je Anschluss ein Mehrwertfeld `pin:<id>` und je verschobener Beschriftung `label:<Schlüssel>` = [dx, dy].
    // `purposeAt`: Lage des Verwendungszwecks an einer Klemme (`PURPOSE_SIDES`, sonst beim Lesen übergangen).
    // `blockPurposeAt`: an Kästchen eines Klemmenblocks, `top` setzt den Verwendungszweck des Blocks darüber.
    doc: 'page', mv: ['ref'],
    plain: z.looseObject({ potentialId: z.uuid().nullish(), terminalId: z.uuid().nullish(), deletedAt, pos: point, rot: rotation, mirror: z.boolean(), symbol: z.string().min(1).max(120), deviceId: z.uuid().nullish(), locationId: z.uuid().nullish(), purposeAt: z.string().max(20).nullish(), blockPurposeAt: z.string().max(20).nullish() }),
  },
  /** Mit `railId` ein Abgriff: Die Höhe gehört der Schiene, `pos` liefert nur x. */
  junctions: { doc: 'page', mv: [], plain: z.looseObject({ deletedAt, pos: point, railId: z.uuid().nullish() }) },
  /** Waagrechte Schiene eines Potenzials; `x1 < x2`, alles im Raster (prüfen die Befehle). */
  rails: { doc: 'page', mv: [], plain: z.looseObject({ deletedAt, potentialId: z.uuid(), y: coord, x1: coord, x2: coord }) },
  /**
   * `color` ist die Aderfarbe (Kürzel); `lineColor` färbt die Linie (`#rrggbb`, sonst beim Lesen übergangen);
   * `colorId` verweist auf die Farbtabelle.
   * `join`: Darstellung am Anschluss (`TAP_STYLES`, ohne Angabe die Vorgabe). `origin`: beim Teilen die ursprüngliche
   * Verbindung; sie bestimmt die Anlagereihenfolge. `routed: 'auto'`: Die Zwischenpunkte hat die Wegsuche gesetzt
   * (`routing.ts`); ohne Merker sind sie von Hand gesetzt oder die Leitung folgt der einfachen Führung (`route`).
   */
  connections: {
    doc: 'page', mv: ['number'],
    plain: z.looseObject({ potentialId: z.uuid().nullish(), coreId: z.uuid().nullish(), deletedAt, a: endpoint, b: endpoint, via: z.array(point).max(200), color: z.string().max(20), crossSection: z.string().max(20), splitFrom: z.uuid().nullish(), lineColor: z.string().max(20).nullish(), colorId: z.uuid().nullish(), join: z.string().max(20).nullish(), origin: z.string().max(64).nullish(), routed: z.enum(['auto']).nullish() }),
  },
  texts: { doc: 'page', mv: [], plain: z.looseObject({ deletedAt, pos: point, text: z.string().max(500), size: z.number().int().min(100).max(2000) }) },
  /** Flächen einer Frontseite; `pos` ist die linke obere Ecke. */
  panels: { doc: 'page', mv: [], plain: z.looseObject({ deletedAt, pos: point, w: size, h: size, kind: z.enum(PANEL_KINDS) }) },
  /** Ausschnitte in einer Fläche der Frontseite. */
  cutouts: { doc: 'page', mv: [], plain: z.looseObject({ deletedAt, pos: point, shape: z.enum(CUTOUT_SHAPES), w: size, h: size }) },
} as const;

export type EntityKind = keyof typeof KINDS;
export type DocKind = (typeof KINDS)[EntityKind]['doc'];
export const kindsOf = (doc: DocKind) => (Object.keys(KINDS) as EntityKind[]).filter((k) => KINDS[k].doc === doc);
export type IndexKind = 'plants' | 'locations' | 'pages' | 'potentials' | 'cables' | 'cores' | 'railSets' | 'wireColors';
export const ENTITY_KINDS = kindsOf('index') as IndexKind[];
export const plainFields = (kind: EntityKind): string[] => Object.keys(KINDS[kind].plain.shape);
export const mvFields = (kind: EntityKind): readonly string[] => KINDS[kind].mv;
/** Angaben zum Betriebsmittel für Legenden und Stückliste. */
export const DEVICE_DATA = ['label', 'type', 'purpose', 'manufacturer', 'article', 'busAddress', 'busLine', 'rating'] as const;
export type DeviceData = (typeof DEVICE_DATA)[number];

export const isMvField = (kind: EntityKind, field: string) => mvFields(kind).includes(field) || (kind === 'placements' && /^pin:[^#]{1,40}$/.test(field));
/**
 * Felder, die erst nach dem Anlegen entstehen, liegen als flache Schlüssel `feld#eintrag` im Objekt. Ein
 * verschachteltes Array würde beim gleichzeitigen ersten Setzen einen Wert still verlieren.
 */
export const isLazyField = (kind: EntityKind, field: string) =>
  (kind === 'placements' && isMvField(kind, field)) || (kind === 'devices' && (DEVICE_DATA as readonly string[]).includes(field))
  || (kind === 'locations' && (SITE_FIELDS as readonly string[]).includes(field)) || (kind === 'terminals' && field === 'purpose');
export const mvEntries = z.array(mvEntrySchema);
