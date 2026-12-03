import type { Id } from './ids';
import { parseRef, type Located, type Project, type ProjectTerminal, type RefFormat, type WireGoal } from './refs';
import { sheetShapes, type TitleInfo } from './scene';
import { symbolFunction, type Shape } from './symbols';
import { T } from './texts';

/** Eine Seite einer Klemme: Ziele, Kabelader und wo die Klemme gezeichnet ist. */
export interface TerminalSide { targets: string[]; cable: string; core: string }
/** `purpose`: Verwendungszweck, eigener oder vom Schutzorgan abgeleiteter (`derived`). */
export interface TerminalRow { terminal: ProjectTerminal; external: TerminalSide; internal: TerminalSide; pages: string[]; reserve: boolean; purpose: { text: string; derived: boolean } }

/** Anschluss 2 des Klemmensymbols ist extern, Anschluss 1 intern. */
export const EXTERNAL_PIN = '2', INTERNAL_PIN = '1';

/** Ziele eines Anschlusses. Abbruchstellen werden bis zu ihren Gegenstellen verfolgt. */
function side(project: Project, drawings: Located[], pin: string): TerminalSide {
  const targets = new Set<string>(), cables = new Set<string>(), cores = new Set<string>();
  const name = (from: Located, at: Located, atPin: string) => {
    const there = project.index.locations.get(at.locationId);
    return `${at.locationId === from.locationId ? '' : (there?.tag.value ?? '')}${project.endName(at, atPin)}`;
  };
  const addCore = (coreId: string, number: string) => {
    const core = project.index.cores.get(coreId);
    if (core && !core.deleted) { cables.add(project.index.cables.get(core.cableId)?.tag.value ?? '?'); cores.add(core.name.value); }
    else if (number) cores.add(number);
  };
  const reach = (from: Located, goals: WireGoal[]) => {
    for (const goal of goals) targets.add('at' in goal ? name(from, goal.at, goal.pin) : project.goalLabel(from.pageId, goal));
  };
  for (const l of drawings) for (const wire of project.wiresAt(l, pin)) {
    addCore(wire.core, wire.number);
    if (wire.rail) { reach(l, project.railTargets(l, pin, wire.rail)); continue; }
    const far = wire.far;
    if (!far) continue;
    if (symbolFunction(far.symbol) !== 'link') { targets.add(name(l, far, wire.farPin)); continue; }
    const ref = parseRef(far.placement.r ?? '');
    const linked = ref.type === 'link' ? project.placements.get(ref.placementId) : undefined;
    const others = [...new Set([...(linked ? [linked] : []), ...(project.incoming.get(far.placement.id) ?? [])])];
    for (const other of others) {
      const goals = project.behind(other);
      reach(l, goals);
      for (const p of other.symbol?.pins ?? []) for (const end of project.wiresAt(other, p.id)) addCore(end.core, end.number);
      if (!goals.length) targets.add(`→ ${project.refText(l.pageId, other)}`);
    }
    if (ref.type === 'text') targets.add(`→ ${ref.text} (ungeprüft)`);
    else if (!others.length) targets.add('→ offen');
  }
  return { targets: [...targets].sort((a, b) => a.localeCompare(b, 'de-CH', { numeric: true })), cable: [...cables].join(', '), core: [...cores].join(', ') };
}

/** Der Klemmenplan einer Leiste, vollständig aus der Netzliste abgeleitet. */
export function terminalPlan(project: Project, stripId: Id): TerminalRow[] {
  const drawn = project.byDevice.get(stripId) ?? [];
  return project.strip(stripId).map((terminal) => {
    const drawings = drawn.filter((l) => l.placement.t === terminal.id);
    return {
      terminal, external: side(project, drawings, EXTERNAL_PIN), internal: side(project, drawings, INTERNAL_PIN),
      pages: [...new Set(drawings.map((l) => project.pageRef(l.pageId, l.path)))],
      reserve: terminal.reserve || drawings.length === 0,
      purpose: project.terminalPurpose(terminal.id),
    };
  });
}

const COLUMNS: [string, number][] = [
  ['Externes Ziel', 8000], ['Kabel', 3500], ['Ader', 2500], ['Brücke', 1400], ['Klemme', 2800], ['Art', 1600], ['Stock', 1400], ['', 3800], ['Ader', 2500], ['Internes Ziel', 7500], ['Zweck', 4000],
];
/** Spalte mit Seite und Pfad; ihre Überschrift folgt dem Verweisformat. */
const PAGE_COLUMN = 7;
const ROW = 650;
export const ROWS_PER_SHEET = 33;
const KIND_LABEL = { standard: '', pe: 'PE', n: 'N' } as const;

const clip = (text: string, width: number, size: number) => {
  const max = Math.floor((width - 300) / (size * 0.52));
  return text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text;
};

/** Eine Zeile eines Blatts: Kopfzeile einer Leiste oder Klemmenzeile (`group` trennt Brücken verschiedener Leisten). */
type Line = { head: string } | { row: TerminalRow; group: number };

/** Verteilt Leisten der Reihe nach auf Blätter: Eine Leiste, die auf ein Blatt passt, wird nicht geteilt; längere laufen über mehrere Blätter, die Kopfzeile wiederholt sich. */
function packLines(groups: { strip: string; rows: TerminalRow[] }[], labelled: boolean): Line[][] {
  const sheets: Line[][] = [[]];
  const open = () => sheets[sheets.length - 1]!;
  const fresh = () => { if (open().length) sheets.push([]); };
  groups.forEach(({ strip, rows }, group) => {
    const head = labelled ? 1 : 0;
    if (head + rows.length <= ROWS_PER_SHEET) { if (open().length + head + rows.length > ROWS_PER_SHEET) fresh(); }
    else fresh();
    let next = 0;
    do {
      if (open().length >= ROWS_PER_SHEET) fresh();
      if (labelled) open().push({ head: strip });
      const room = Math.max(1, ROWS_PER_SHEET - open().length);
      for (const row of rows.slice(next, next + room)) open().push({ row, group });
      next += room;
    } while (next < rows.length);
  });
  return sheets;
}

/** Blätter des Klemmenplans einer einzelnen Leiste, ohne Kopfzeile. */
/** `format`: Verweisformat für die Überschrift «Seite.Pfad» bzw. «Seite/Pfad». */
export function terminalPlanSheets(rows: TerminalRow[], title: Omit<TitleInfo, 'pageNumber' | 'pageName'>, strip: string, format: RefFormat = '.'): { name: string; shapes: Shape[]; body: Shape[] }[] {
  return planSheets([{ strip, rows }], title, format, false);
}

/** Klemmenplan mehrerer Leisten, hintereinander gepackt, mit Kopfzeile je Leiste. */
export function packedTerminalSheets(groups: { strip: string; rows: TerminalRow[] }[], title: Omit<TitleInfo, 'pageNumber' | 'pageName'>, format: RefFormat = '.'): { name: string; shapes: Shape[]; body: Shape[] }[] {
  return planSheets(groups, title, format, true);
}

/** Blätter des Klemmenplans (A3 quer), in Anlehnung an DIN EN 61082-1, fachlich ungeprüft. */
function planSheets(groups: { strip: string; rows: TerminalRow[] }[], title: Omit<TitleInfo, 'pageNumber' | 'pageName'>, format: RefFormat, labelled: boolean): { name: string; shapes: Shape[]; body: Shape[] }[] {
  const sheets = packLines(groups, labelled);
  const count = sheets.length;
  const tags = groups.map((g) => g.strip);
  const label = labelled ? (tags.length > 2 ? `${tags[0]} – ${tags[tags.length - 1]}` : tags.join(', ')) : tags[0] ?? '';
  return sheets.map((chunk, page) => {
    const name = `Klemmenplan${label ? ` ${label}` : ''}${count > 1 ? ` (${page + 1}/${count})` : ''}`;
    const frame = sheetShapes('A3L', 0, { ...title, pageName: name, pageNumber: `${labelled ? 'T' : tags[0] ?? ''}/${page + 1}`, docType: 'Klemmenplan' });
    const shapes: Shape[] = [];
    const top = 2400;
    let x = 2000;
    const columns = COLUMNS.map(([columnLabel, width], i) => { const c = { label: i === PAGE_COLUMN ? T.pageRef(format) : columnLabel, x, width }; x += width; return c; });
    const text = (column: number, y: number, value: string, size = 250) => {
      if (value) shapes.push({ t: 'text', at: [columns[column]!.x + 150, y], text: clip(value, columns[column]!.width, size), size, anchor: 'start' });
    };
    columns.forEach((c, i) => text(i, top - 200, c.label, 280));
    shapes.push({ t: 'line', pts: [[2000, top], [41000, top]] });
    const bridgeX = columns[3]!.x + columns[3]!.width / 2;
    chunk.forEach((line, i) => {
      const base = top + (i + 1) * ROW - 200;
      if ('head' in line) {
        text(0, base, line.head, 300);
        shapes.push({ t: 'line', w: 30, pts: [[2000, top + (i + 1) * ROW], [41000, top + (i + 1) * ROW]] });
        return;
      }
      const { row } = line;
      text(0, base, row.external.targets.join(', '));
      text(1, base, row.external.cable);
      text(2, base, row.external.core);
      text(4, base, row.terminal.number.value, 300);
      text(5, base, KIND_LABEL[row.terminal.kind]);
      text(6, base, row.terminal.level ? String(row.terminal.level) : '');
      text(7, base, row.pages.join(', ') || (row.reserve ? 'Reserve' : ''));
      text(8, base, row.internal.core);
      text(9, base, [row.internal.targets.join(', '), row.internal.cable].filter(Boolean).join(' · '));
      text(10, base, row.purpose.text);
      shapes.push({ t: 'line', w: 15, pts: [[2000, top + (i + 1) * ROW], [41000, top + (i + 1) * ROW]] });
      const bridge = row.terminal.bridge;
      if (!bridge) return;
      const centre = top + i * ROW + ROW / 2;
      shapes.push({ t: 'circle', c: [bridgeX, centre], r: 90, fill: true });
      // Linie zum nächsten gebrückten Nachbarn derselben Leiste auf diesem Blatt.
      const next = chunk.findIndex((other, j) => j > i && 'row' in other && other.group === line.group && other.row.terminal.bridge === bridge);
      if (next > i) shapes.push({ t: 'line', w: 50, pts: [[bridgeX, centre], [bridgeX, top + next * ROW + ROW / 2]] });
    });
    for (const c of columns.slice(1)) shapes.push({ t: 'line', w: 15, pts: [[c.x, top - 600], [c.x, top + chunk.length * ROW]] });
    return { name, shapes: [...frame, ...shapes], body: shapes };
  });
}
