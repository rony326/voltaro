import { XMLParser } from 'fast-xml-parser';
import { GRID } from './entities';
import { snap, type Dir, type Pt } from './geometry';
import { symbolSchema, type Pin, type SymbolShape as Shape, type SymbolDef, type SymbolFunction } from './symbols';

/**
 * Importer für QElectroTech-Elemente (.elmt). Massstab: 10 Einheiten = 2,5 mm. Entstanden nach Kenntnis des
 * Formats und nur mit selbst geschriebenen Dateien erprobt.
 */
export class ImportError extends Error {}
export const ELEMENT_LIMIT = 500_000;
const UNIT = 25;
/** Länge des Anschlussstrichs, den QElectroTech selbst zeichnet (in dessen Einheiten). */
const STUB = 4;
/** Versalhöhe der Schrift im Verhältnis zur Schriftgrösse. */
const CAP_HEIGHT = 0.7;
/** Version der Übersetzung; erhöhen, wenn sich das Ergebnis für dieselbe Datei ändert. */
const VERSION = 4;

type Node = Record<string, unknown>;
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', preserveOrder: true, processEntities: false, parseTagValue: false, parseAttributeValue: false, trimValues: true });

export interface XmlElement { tag: string; attrs: Record<string, string>; children: XmlElement[]; text: string }
const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
/** Nur die fest eingebauten Zeichenverweise; eigene Definitionen werden nie aufgelöst. */
const decode = (value: string) => value.replace(/&(amp|lt|gt|quot|apos|#\d{1,7}|#x[0-9a-fA-F]{1,6});/g, (all, name: string) => {
  if (!name.startsWith('#')) return ENTITY[name]!;
  const code = name[1] === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
});

export function parseXml(source: string): XmlElement[] {
  if (source.length > ELEMENT_LIMIT) throw new ImportError('Datei zu gross');
  if (/<!ENTITY/i.test(source)) throw new ImportError('Eigene XML-Entitäten sind nicht erlaubt');
  let depth = 0;
  const convert = (nodes: Node[]): XmlElement[] => nodes.flatMap((node) => {
    const tag = Object.keys(node).find((k) => k !== ':@');
    if (!tag || tag === '#text' || tag.startsWith('?')) return [];
    if (++depth > 40) throw new ImportError('Zu tief verschachtelt');
    const inner = node[tag] as Node[];
    const attrs = Object.fromEntries(Object.entries((node[':@'] as Record<string, unknown>) ?? {}).map(([k, v]) => [k, decode(String(v))]));
    const element = { tag, attrs, text: decode(inner.filter((n) => '#text' in n).map((n) => String(n['#text'])).join('')), children: convert(inner) };
    depth--;
    return [element];
  });
  try {
    return convert(parser.parse(source) as Node[]);
  } catch (error) {
    if (error instanceof ImportError) throw error;
    throw new ImportError('Kein lesbares XML');
  }
}

export const xmlName = (root: XmlElement): string => {
  const names = root.children.find((c) => c.tag === 'names')?.children ?? [];
  const pick = ['de', 'en'].map((lang) => names.find((n) => n.attrs.lang === lang)).find(Boolean) ?? names[0];
  return pick?.text.trim() ?? '';
};

const number = (value: string | undefined, fallback?: number): number => {
  const n = value === undefined || value === '' ? (fallback ?? NaN) : Number(value);
  if (!Number.isFinite(n) || Math.abs(n) > 20_000) throw new ImportError('Ungültige Zahl');
  return n;
};
const mm = (v: number) => Math.round(v * UNIT) + 0;

/** Punkte auf einem Ellipsenbogen, Winkel in Grad gegen den Uhrzeigersinn ab der x-Achse. */
function ellipse(cx: number, cy: number, rx: number, ry: number, start: number, span: number): Pt[] {
  const steps = Math.max(6, Math.ceil(Math.abs(span) / 10));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = ((start + (span * i) / steps) * Math.PI) / 180;
    return [mm(cx + rx * Math.cos(t)), mm(cy - ry * Math.sin(t))];
  });
}

const LETTERS: [RegExp, string][] = [
  [/fuse|sicherung|fusible|breaker|disjoncteur|protection/i, 'F'], [/motor|moteur/i, 'M'], [/lamp|light|voyant|leucht/i, 'P'], [/switch|button|bouton|taster|schalter|interrupteur/i, 'S'],
  [/transform|netzteil|power.?supply|alimentation/i, 'T'], [/sensor|capteur|detector/i, 'B'], [/terminal|borne|klemme/i, 'X'], [/contactor|contacteur|sch(ü|ue)tz/i, 'Q'], [/relay|relais|coil|bobine/i, 'K'],
];

/** Mehr Formen nimmt das Symbolformat nicht an (`symbolSchema`). */
const MAX_SHAPES = 500;

/** Rechteck als [links, oben, rechts, unten]. */
type Box = [number, number, number, number];
const EMPTY: Box = [Infinity, Infinity, -Infinity, -Infinity];
const join = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
/** Rand zählt als innen. */
const contains = (a: Box, b: Box) => b[0] >= a[0] && b[1] >= a[1] && b[2] <= a[2] && b[3] <= a[3];
const pointBox = ([x, y]: Pt): Box => [x, y, x, y];
/** Rechteck um eine Linie oder einen Kreis, für Texte leer. Ohne Aufspreizen, das bei vielen Punkten den Stapel sprengt. */
function boxOf(s: Shape): Box {
  if (s.t === 'circle') return [s.c[0] - s.r, s.c[1] - s.r, s.c[0] + s.r, s.c[1] + s.r];
  return s.t === 'line' ? s.pts.reduce((box, p) => join(box, pointBox(p)), EMPTY) : EMPTY;
}
/** Gleiche Kennung: derselbe Umriss, ob gefüllt oder nicht. Offene Linien gelten immer als Inhalt. */
const outline = (s: Shape) => (s.t === 'circle' ? `c ${s.c.join()} ${s.r}` : s.t === 'line' && s.closed ? s.pts.map((p) => p.join()).sort().join(' ') : null);

/**
 * Pläne sind einfarbig: Eine dunkle Fläche, auf der etwas liegt (etwa ein Gerätekörper), würde alles verdecken und
 * bleibt darum ungefüllt. Verglichen werden nur die Rechtecke um die Formen und die Punkte der Texte.
 */
function unfillCovering(shapes: Shape[], texts: Pt[]): boolean {
  // Je Form einmal berechnet; der Vergleich läuft über alle Paare.
  const boxes = shapes.map((shape) => ({ shape, box: boxOf(shape), line: outline(shape) }));
  const covering = boxes.filter(({ shape, box, line }) => {
    if (!((shape.t === 'line' || shape.t === 'circle') && shape.fill)) return false;
    return texts.some((p) => contains(box, pointBox(p))) || boxes.some((other) => other.shape !== shape && other.shape.t !== 'text' && contains(box, other.box)
      && !(contains(other.box, box) && other.line !== null && other.line === line));
  });
  // Erst danach ändern: Das Ergebnis hängt nicht von der Reihenfolge ab.
  for (const { shape } of covering) if (shape.t === 'line' || shape.t === 'circle') delete shape.fill;
  return covering.length > 0;
}

export interface ImportedSymbol { symbol: SymbolDef; warnings: string[] }

/** `path` ist der Pfad innerhalb der Sammlung, `category` die lesbare Einordnung. */
export function importElmt(source: string, path: string, category: string): ImportedSymbol {
  const root = parseXml(source).find((e) => e.tag === 'definition');
  if (!root || root.attrs.type !== 'element') throw new ImportError('Kein QElectroTech-Element');
  const warnings = new Set<string>();
  const name = (xmlName(root) || path.split('/').at(-1)!.replace(/\.elmt$/i, '')).slice(0, 100);
  const link = root.attrs.link_type ?? 'simple';
  const role: SymbolFunction = link === 'master' ? 'coil' : link === 'slave' ? 'contact' : link.endsWith('_report') ? 'link' : link === 'terminal' ? 'terminal' : 'other';
  const geometry: Shape[] = [];
  /** Punkte der gezeichneten Texte, wie die Vorlage sie setzt. */
  const textPoints: Pt[] = [];
  const terminals: { x: number; y: number; dir: Dir; name: string; stub: Pt[] }[] = [];
  let tagAt: SymbolDef['tagAt'];
  for (const e of root.children.find((c) => c.tag === 'description')?.children ?? []) {
    const a = e.attrs;
    const dashed = /line-style:(dashed|dotted|dashdotted)/.test(a.style ?? '');
    const filled = /filling:(black|HTMLColor)/i.test(a.style ?? '');
    const line = (pts: Pt[], closed = false) => geometry.push({ t: 'line', pts, ...(closed ? { closed } : {}), ...(dashed ? { dash: true } : {}), ...(filled && closed ? { fill: true } : {}) });
    switch (e.tag) {
      case 'line':
        line([[mm(number(a.x1)), mm(number(a.y1))], [mm(number(a.x2)), mm(number(a.y2))]]);
        if ((a.end1 && a.end1 !== 'none') || (a.end2 && a.end2 !== 'none')) warnings.add('Linienenden (Pfeile, Punkte) fehlen');
        break;
      case 'rect': {
        const [x, y, w, h] = [number(a.x), number(a.y), number(a.width), number(a.height)];
        line([[mm(x), mm(y)], [mm(x + w), mm(y)], [mm(x + w), mm(y + h)], [mm(x), mm(y + h)]], true);
        if (Number(a.rx) > 0) warnings.add('Abgerundete Ecken sind eckig');
        break;
      }
      case 'circle': case 'ellipse': {
        const x = number(a.x), y = number(a.y), w = number(a.diameter ?? a.width), h = number(a.diameter ?? a.height);
        if (Math.abs(w - h) < 0.01) geometry.push({ t: 'circle', c: [mm(x + w / 2), mm(y + h / 2)], r: Math.max(1, mm(w / 2)), ...(filled ? { fill: true } : {}) });
        else line(ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 360).slice(0, -1), true);
        break;
      }
      case 'arc': {
        const x = number(a.x), y = number(a.y), w = number(a.width), h = number(a.height);
        line(ellipse(x + w / 2, y + h / 2, w / 2, h / 2, number(a.start), number(a.angle)));
        break;
      }
      case 'polygon': {
        const pts: Pt[] = [];
        for (let i = 1; a[`x${i}`] !== undefined && i <= 500; i++) pts.push([mm(number(a[`x${i}`])), mm(number(a[`y${i}`]))]);
        if (pts.length < 2) throw new ImportError('Vieleck ohne Punkte');
        line(pts, a.closed !== 'false');
        break;
      }
      case 'text': case 'input': case 'dynamic_text': {
        const content = (e.tag === 'dynamic_text' ? e.children.find((c) => c.tag === 'text')?.text : a.text) ?? '';
        const points = Number(a.size) || Number(a.font?.split(',')[1]) || 9;
        const size = Math.min(2000, Math.max(50, Math.round(points * 33)));
        const at: Pt = [mm(number(a.x, 0)), mm(number(a.y, 0)) + (e.tag === 'dynamic_text' ? size : 0)];
        const info = e.children.find((c) => c.tag === 'info_name')?.text ?? (a.tagg === 'label' || e.attrs.text_from === 'ElementInfo' ? 'label' : '');
        // Grad im Uhrzeigersinn, 0 bis unter 360.
        const turn = (((Number(a.rotation) || 0) % 360) + 360) % 360;
        let upright = false;
        if (!tagAt && (info === 'label' || content === '_')) tagAt = { at, anchor: 'start' };
        else if (e.tag === 'text' && content.trim()) {
          upright = turn === 90 || turn === 270;
          // Senkrechter Text liest sich immer von unten nach oben. Bei 90 Grad endet er darum am Punkt, und die
          // Grundlinie rückt um die Versalhöhe nach rechts, damit er dieselbe Fläche bedeckt wie in der Vorlage.
          const placed: { at: Pt; anchor: 'start' | 'end' } = turn === 90 ? { at: [at[0] + Math.round(size * CAP_HEIGHT), at[1]], anchor: 'end' } : { at, anchor: 'start' };
          textPoints.push(at);
          geometry.push({ t: 'text', ...placed, text: content.slice(0, 200), size, ...(upright ? { vertical: true } : {}) });
        }
        if (e.tag !== 'text') warnings.add('Platzhaltertexte werden nicht übernommen');
        if (turn && !upright) warnings.add('Textdrehungen werden nicht übernommen');
        break;
      }
      case 'terminal': {
        const dir = ({ n: 'up', s: 'down', e: 'right', w: 'left' } as const)[(a.orientation ?? '') as 'n'];
        if (!dir) throw new ImportError('Anschluss ohne Richtung');
        const x = mm(number(a.x)), y = mm(number(a.y));
        if (x % GRID || y % GRID) warnings.add('Anschlüsse wurden aufs Raster verschoben');
        // Vom (allenfalls verschobenen) Anschlusspunkt über die ursprüngliche Lage nach innen.
        const [dx, dy] = { up: [0, STUB], down: [0, -STUB], right: [-STUB, 0], left: [STUB, 0] }[dir] as Pt;
        const stub: Pt[] = [[snap(x), snap(y)], ...(x % GRID || y % GRID ? [[x, y] as Pt] : []), [x + mm(dx), y + mm(dy)]];
        terminals.push({ x: snap(x), y: snap(y), dir, name: (a.name ?? '').trim(), stub });
        break;
      }
      default: warnings.add(`Element «${e.tag.slice(0, 30)}» wird nicht übernommen`);
    }
  }
  if (!geometry.length) throw new ImportError('Keine Zeichnung');
  // Ohne die Anschlussstriche. Zu grosse Elemente werden unten ohnehin abgelehnt.
  if (geometry.length <= MAX_SHAPES && unfillCovering(geometry, textPoints)) warnings.add('Dunkle Flächen sind nicht ausgefüllt');
  for (const t of terminals) geometry.push({ t: 'line', pts: t.stub });
  terminals.sort((p, q) => p.y - q.y || p.x - q.x);
  const used = new Set<string>();
  // Klemmen und Abbruchstellen brauchen die festen Anschlusskennungen.
  const fixed = role === 'terminal' ? terminals.length === 2 : role === 'link' ? terminals.length === 1 : false;
  const pins: Pin[] = terminals.map((t, i) => {
    let id = !fixed && t.name && !used.has(t.name) ? t.name.slice(0, 40) : String(i + 1);
    while (used.has(id)) id = `${id}-`;
    used.add(id);
    return { id, name: t.name.slice(0, 40), x: t.x, y: t.y, dir: t.dir, required: false };
  });
  const effective = (role === 'terminal' || role === 'link') && !fixed ? 'other' : role;
  if (effective !== role) warnings.add('Als gewöhnliches Symbol übernommen: unerwartete Anschlusszahl');
  const letter = effective === 'link' ? '' : effective === 'terminal' ? 'X' : (LETTERS.find(([re]) => re.test(`${path} ${name}`))?.[1] ?? 'U');
  const information = root.children.find((c) => c.tag === 'informations')?.text.trim() ?? '';
  // Rechteck um die Zeichnung (Linien und Kreise, ohne Texte).
  const drawing = geometry.reduce((box, shape) => join(box, boxOf(shape)), EMPTY);
  // Ein Kennzeichen quer über der Zeichnung wäre unlesbar; es kommt wie ein fehlendes links daneben.
  const covered = tagAt !== undefined && contains(drawing, pointBox(tagAt.at));
  const parsed = symbolSchema.safeParse({
    format: 1, id: `qet${effective === 'other' ? '' : `-${effective}`}:${hash(path)}`, version: VERSION, name, category: category.slice(0, 200) || 'QElectroTech', letter, geometry, pins,
    tagAt: tagAt && !covered ? tagAt : { at: [Math.min(0, drawing[0]) - 100, 0], anchor: 'end' },
    source: `QElectroTech: ${path}`.slice(0, 200), license: 'CC-BY-3.0', author: (information.replace(/\s+/g, ' ') || 'QElectroTech-Projekt').slice(0, 100), review: 'unverified',
  });
  if (!parsed.success) {
    const where = parsed.error.issues[0]!.path[0];
    throw new ImportError(where === 'geometry' ? 'Zu viele oder ungültige Formen' : where === 'pins' ? 'Zu viele oder ungültige Anschlüsse' : `Ungültiges Feld ${String(where)}`);
  }
  return { symbol: parsed.data, warnings: [...warnings] };
}

/** Stabile Kennung aus dem Pfad (FNV-1a, 2 × 32 Bit): erneuter Import ergibt dieselbe. */
export function hash(text: string): string {
  const fnv = (seed: number) => { let h = seed; for (const c of text) { h ^= c.codePointAt(0)!; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };
  return fnv(0x811c9dc5) + fnv(0x050c5d1f);
}
