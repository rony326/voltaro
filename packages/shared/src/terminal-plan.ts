import type { Id } from './ids';
import { parseRef, type Located, type Project, type ProjectTerminal } from './refs';
import { sheetShapes, type TitleInfo } from './scene';
import { symbolFunction, type Shape } from './symbols';

/** Eine Seite einer Klemme: Ziele, Kabelader und wo die Klemme gezeichnet ist. */
export interface TerminalSide { targets: string[]; cable: string; core: string }
export interface TerminalRow { terminal: ProjectTerminal; external: TerminalSide; internal: TerminalSide; pages: string[]; reserve: boolean }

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
  /**
   * Abgriff «Punkt»: der Potenzialname. «Durchgeschlauft»: die Anschlüsse am nächsten Abgriff links und rechts
   * derselben Schiene, am Rand der Verweis auf die Fortsetzung.
   */
  const railTargets = (l: Located, railId: string) => {
    const rail = project.rail(l.pageId, railId);
    if (!rail) return;
    const potential = project.index.potentials.get(rail.potentialId);
    if (potential?.tap !== 'loop') { targets.add(potential?.name.value ?? '?'); return; }
    const others = rail.taps.filter((t) => !(t.at.placement.id === l.placement.id && t.pin === pin));
    const continuation = project.continuation(railId);
    for (const own of rail.taps.filter((t) => t.at.placement.id === l.placement.id && t.pin === pin)) {
      const left = others.filter((t) => t.x < own.x).at(-1)?.x, right = others.find((t) => t.x > own.x)?.x;
      for (const t of others) if (t.x === own.x || t.x === left || t.x === right) targets.add(name(l, t.at, t.pin));
      if (left === undefined && continuation.left) targets.add(`→ ${continuation.left.text}`);
      if (right === undefined && continuation.right) targets.add(`→ ${continuation.right.text}`);
    }
  };
  for (const l of drawings) for (const wire of project.wiresAt(l, pin)) {
    addCore(wire.core, wire.number);
    if (wire.rail) { railTargets(l, wire.rail); continue; }
    const far = wire.far;
    if (!far) continue;
    if (symbolFunction(far.symbol) !== 'link') { targets.add(name(l, far, wire.farPin)); continue; }
    const ref = parseRef(far.placement.r ?? '');
    const linked = ref.type === 'link' ? project.placements.get(ref.placementId) : undefined;
    const others = [...new Set([...(linked ? [linked] : []), ...(project.incoming.get(far.placement.id) ?? [])])];
    for (const other of others) {
      const ends = (other.symbol?.pins ?? []).flatMap((p) => project.wiresAt(other, p.id));
      for (const end of ends) { if (end.far) targets.add(name(l, end.far, end.farPin)); addCore(end.core, end.number); }
      if (!ends.some((e) => e.far)) targets.add(`→ ${project.refText(l.pageId, other)}`);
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
    };
  });
}

const COLUMNS: [string, number][] = [
  ['Externes Ziel', 10000], ['Kabel', 3500], ['Ader', 2500], ['Brücke', 1400], ['Klemme', 2800], ['Art', 1600], ['Stock', 1400], ['Seite.Pfad', 3800], ['Ader', 2500], ['Internes Ziel', 9500],
];
const ROW = 650;
export const ROWS_PER_SHEET = 33;
const KIND_LABEL = { standard: '', pe: 'PE', n: 'N' } as const;

const clip = (text: string, width: number, size: number) => {
  const max = Math.floor((width - 300) / (size * 0.52));
  return text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text;
};

/** Blätter des Klemmenplans (A3 quer), in Anlehnung an DIN EN 61082-1, fachlich ungeprüft. */
export function terminalPlanSheets(rows: TerminalRow[], title: Omit<TitleInfo, 'pageNumber' | 'pageName'>, strip: string): { name: string; shapes: Shape[]; body: Shape[] }[] {
  const count = Math.max(1, Math.ceil(rows.length / ROWS_PER_SHEET));
  return Array.from({ length: count }, (_, page) => {
    const name = `Klemmenplan ${strip}${count > 1 ? ` (${page + 1}/${count})` : ''}`;
    const frame = sheetShapes('A3L', 0, { ...title, pageName: name, pageNumber: `${strip}/${page + 1}`, docType: 'Klemmenplan' });
    const shapes: Shape[] = [];
    const top = 2400;
    let x = 2000;
    const columns = COLUMNS.map(([label, width]) => { const c = { label, x, width }; x += width; return c; });
    const text = (column: number, y: number, value: string, size = 250) => {
      if (value) shapes.push({ t: 'text', at: [columns[column]!.x + 150, y], text: clip(value, columns[column]!.width, size), size, anchor: 'start' });
    };
    columns.forEach((c, i) => text(i, top - 200, c.label, 280));
    shapes.push({ t: 'line', pts: [[2000, top], [41000, top]] });
    const chunk = rows.slice(page * ROWS_PER_SHEET, (page + 1) * ROWS_PER_SHEET);
    const bridgeX = columns[3]!.x + columns[3]!.width / 2;
    chunk.forEach((row, i) => {
      const base = top + (i + 1) * ROW - 200;
      text(0, base, row.external.targets.join(', '));
      text(1, base, row.external.cable);
      text(2, base, row.external.core);
      text(4, base, row.terminal.number.value, 300);
      text(5, base, KIND_LABEL[row.terminal.kind]);
      text(6, base, row.terminal.level ? String(row.terminal.level) : '');
      text(7, base, row.pages.join(', ') || (row.reserve ? 'Reserve' : ''));
      text(8, base, row.internal.core);
      text(9, base, [row.internal.targets.join(', '), row.internal.cable].filter(Boolean).join(' · '));
      shapes.push({ t: 'line', w: 15, pts: [[2000, top + (i + 1) * ROW], [41000, top + (i + 1) * ROW]] });
      const bridge = row.terminal.bridge;
      if (!bridge) return;
      const centre = top + i * ROW + ROW / 2;
      shapes.push({ t: 'circle', c: [bridgeX, centre], r: 90, fill: true });
      // Linie zum nächsten gebrückten Nachbarn auf diesem Blatt.
      const next = chunk.findIndex((other, j) => j > i && other.terminal.bridge === bridge);
      if (next > i) shapes.push({ t: 'line', w: 50, pts: [[bridgeX, centre], [bridgeX, top + next * ROW + ROW / 2]] });
    });
    for (const c of columns.slice(1)) shapes.push({ t: 'line', w: 15, pts: [[c.x, top - 600], [c.x, top + chunk.length * ROW]] });
    return { name, shapes: [...frame, ...shapes], body: shapes };
  });
}
