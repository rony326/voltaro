import type * as Y from 'yjs';
import { z } from 'zod';
import { byOrder, buildTree, type ProjectIndex } from './index-doc';
import { checkIndex, type CheckCode, type CheckIssue } from './checks';
import type { EntityKind, PageFormat } from './entities';
import { transform, type Pt } from './geometry';
import type { Id } from './ids';
import { schemeFor, suggestTag } from './naming';
import { endpointKey, pathAt, pathCount, type Connection, type Device, type Endpoint, type PageModel } from './page';
import type { Shape, SymbolDef } from './symbols';
import { symbolLetter } from './fragment';

export type SymbolFunction = 'coil' | 'contact' | 'link' | 'terminal' | 'other';
const FUNCTIONS: Record<string, SymbolFunction> = {
  'basis:schuetz-spule': 'coil', 'basis:relais-spule': 'coil', 'basis:hauptkontakte-3p': 'contact', 'basis:schliesser': 'contact', 'basis:oeffner': 'contact',
  'basis:wechsler': 'contact', 'basis:abbruch': 'link', 'basis:klemme': 'terminal',
};
export const symbolFunction = (symbol: SymbolDef | undefined): SymbolFunction => (symbol && FUNCTIONS[symbol.id]) || 'other';

/** Wird erhöht, wenn sich der Aufbau der Auszüge ändert: Der Server baut sie dann neu. */
export const EXTRACT_VERSION = 2;
const str = z.string().max(200);
const int = z.number().int();
const extra = z.object({ p: str.optional(), r: str.optional(), rc: z.array(str).optional(), pn: z.record(z.string(), str).optional(), t: str.optional() });
/**
 * Kompakter Seitenauszug, Elemente werden über ihren Platz in `p` angesprochen.
 * p: [id, Symbol, Betriebsmittel, x, y, Drehung, gespiegelt, Zusatz?]
 * w: je Anschluss alle über Verbindungspunkte erreichbaren Gegenstellen [von, Anschluss, nach (-1 = offen), Anschluss, Adernummer, Ader]
 * m: Anschlüsse mit mehr als einer direkten Verbindung
 * n: Netze mit Abbruchstelle, Klemme oder Potenzial [[Elemente], [[Potenzial, Objekt, 1 = Verbindung]]]
 */
export const extractSchema = z.object({
  p: z.array(z.union([z.tuple([str, str, str, int, int, int, int]), z.tuple([str, str, str, int, int, int, int, extra])])),
  w: z.array(z.tuple([int, str, int, str, str, str])),
  m: z.array(z.tuple([int, str])),
  n: z.array(z.tuple([z.array(int), z.array(z.tuple([str, str, int]))])),
});
export type PageExtract = z.infer<typeof extractSchema>;

/** Alles, was andere Seiten über eine Seite wissen müssen. */
export function extractPage(model: PageModel): PageExtract {
  const list = [...model.placements.values()];
  const index = new Map(list.map((p, i) => [p.id, i]));
  const p: PageExtract['p'] = list.map((e) => {
    const more = {
      ...(e.potentialId ? { p: e.potentialId } : {}), ...(e.ref?.value ? { r: e.ref.value } : {}), ...(e.ref?.conflict ? { rc: e.ref.candidates.map((c) => c.v) } : {}),
      ...(e.pinNames && Object.keys(e.pinNames).length ? { pn: Object.fromEntries(Object.entries(e.pinNames).map(([k, v]) => [k, v.value])) } : {}),
      ...(e.terminalId ? { t: e.terminalId } : {}),
    };
    const base = [e.id, e.symbol, e.deviceId ?? '', e.pos[0], e.pos[1], e.rot, Number(e.mirror)] as const;
    return Object.keys(more).length ? [...base, more] : [...base];
  });

  // Verbindungen mit vorhandenen Enden, je Endpunkt gesammelt.
  const at = new Map<string, { c: Connection; other: Endpoint }[]>();
  const exists = (e: Endpoint) => ('junction' in e ? model.junctions.has(e.junction) : index.has(e.placement));
  const valid = [...model.connections.values()].filter((c) => exists(c.a) && exists(c.b));
  for (const c of valid) for (const [end, other] of [[c.a, c.b], [c.b, c.a]] as const) {
    const key = endpointKey(end);
    const entry = at.get(key);
    if (entry) entry.push({ c, other }); else at.set(key, [{ c, other }]);
  }
  const w: PageExtract['w'] = [], m: PageExtract['m'] = [];
  for (const [key, direct] of at) {
    if (!key.startsWith('p:')) continue;
    const [, id, ...rest] = key.split(':');
    const from = index.get(id!)!, pin = rest.join(':');
    if (direct.length > 1) m.push([from, pin]);
    for (const first of direct) {
      // Durch Verbindungspunkte hindurch bis zu den Anschlüssen.
      const seen = new Set<string>([key]);
      const queue = [first.other];
      let found = false;
      while (queue.length) {
        const next = queue.pop()!;
        const nextKey = endpointKey(next);
        if (seen.has(nextKey)) continue;
        seen.add(nextKey);
        if ('placement' in next) { w.push([from, pin, index.get(next.placement)!, next.pin, first.c.number.value, first.c.coreId ?? '']); found = true; }
        else for (const further of at.get(nextKey) ?? []) queue.push(further.other);
      }
      if (!found) w.push([from, pin, -1, '', first.c.number.value, first.c.coreId ?? '']);
    }
  }

  const parent = new Map<string, string>();
  const find = (k: string): string => { let root = k; while (parent.has(root)) root = parent.get(root)!; if (root !== k) parent.set(k, root); return root; };
  const union = (a: string, b: string) => { const [x, y] = [find(a), find(b)]; if (x !== y) parent.set(x, y); };
  for (const c of valid) union(endpointKey(c.a), endpointKey(c.b));
  const nets = new Map<string, PageExtract['n'][number]>();
  const net = (key: string) => { const root = find(key); let n = nets.get(root); if (!n) nets.set(root, (n = [[], []])); return n; };
  for (const c of valid) if (c.potentialId) net(endpointKey(c.a))[1].push([c.potentialId, c.id, 1]);
  for (const [i, e] of list.entries()) {
    const linking = e.symbol.startsWith('basis:abbruch@') || e.symbol.startsWith('basis:klemme@');
    if (!linking && !e.potentialId) continue;
    // Beide Anschlüsse einer Klemme sind elektrisch verbunden.
    const pins = e.symbol.startsWith('basis:klemme@') ? ['1', '2'] : ['1'];
    const first = endpointKey({ placement: e.id, pin: pins[0]! });
    const entry = net(first);
    if (linking) entry[0].push(i);
    if (e.potentialId) entry[1].push([e.potentialId, e.id, 0]);
    for (const pin of pins.slice(1)) {
      const other = net(endpointKey({ placement: e.id, pin }));
      if (other !== entry && !other[0].includes(i)) other[0].push(i);
    }
  }
  return { p, w, m, n: [...nets.values()].filter(([members, potentials]) => members.length || potentials.length) };
}

const parsed = new WeakMap<object, PageExtract | null>();
/** Unveränderte Einträge werden nur einmal geprüft und behalten ihre Identität. */
export function readExtracts(derived: Y.Doc): Map<Id, PageExtract> {
  const result = new Map<Id, PageExtract>();
  for (const [pageId, raw] of derived.getMap('pages')) {
    if (typeof raw !== 'object' || raw === null) continue;
    let value = parsed.get(raw);
    if (value === undefined) parsed.set(raw, (value = extractSchema.safeParse(raw).data ?? null));
    if (value) result.set(pageId, value);
  }
  return result;
}

export const linkValue = (pageId: Id, placementId: Id) => `@${pageId}/${placementId}`;
export function parseRef(value: string): { type: 'none' } | { type: 'link'; pageId: Id; placementId: Id } | { type: 'text'; text: string } {
  const match = /^@([0-9a-f-]{36})\/([0-9a-f-]{36})$/.exec(value);
  if (match) return { type: 'link', pageId: match[1]!, placementId: match[2]! };
  return value ? { type: 'text', text: value } : { type: 'none' };
}

export interface Located {
  pageId: Id; locationId: Id; path: number; symbol: SymbolDef | undefined;
  placement: { id: Id; s: string; d: Id | null; x: number; y: number; rot: number; mirror: boolean; p?: string | undefined; r?: string | undefined; rc?: string[] | undefined; pn?: Record<string, string> | undefined; t?: string | undefined };
}
export interface ProjectDevice extends Device { locationId: Id }
export interface Annotation { shape: Extract<Shape, { t: 'text' }>; jump?: { pageId: Id; placementId: Id }; kind: 'ref' | 'unchecked' | 'info' }

export interface ResolveInput {
  /** `devices` gilt als unverändert, solange dieselbe Sammlung übergeben wird. */
  indexDoc: Y.Doc; index: ProjectIndex; symbols: Map<string, SymbolDef>; devices: Map<Id, ProjectDevice>; extracts: Map<Id, PageExtract>;
}

interface Lookup<V> { get(id: Id): V | undefined; has(id: Id): boolean; values(): IterableIterator<V> }
export interface Project {
  index: ProjectIndex; devices: Map<Id, ProjectDevice>;
  /** Alle Symbole der lebenden Seiten; `values()` in Blattreihenfolge. */
  placements: Lookup<Located>;
  /** Darstellungen je Betriebsmittel, die Hauptdarstellung zuerst. */
  byDevice: Lookup<Located[]> & Iterable<[Id, Located[]]>;
  /** Abbruchstellen, die auf eine Abbruchstelle zeigen. */
  incoming: { get(id: Id): Located[] | undefined };
  /** Alle Abbruchstellen. */
  links: () => Located[];
  annotations: { get(id: Id): Annotation[] | undefined; values(): Annotation[][] };
  readonly issues: CheckIssue[];
  /** Verweistext von einer Seite auf eine Stelle: `4.3`, `+S2/4.3`, `=A2+S2/4.3`. */
  refText: (fromPage: Id, to: Located) => string;
  /** `=Anlage+Ort-BMK` */
  designation: (deviceId: Id) => string;
}

interface Wire { to: number; toPin: string; n: string; core: string }
interface LocalIssue { code: 'pin-open' | 'terminal-busy'; located: Located; pin: string }
interface PageEntry {
  extract: PageExtract; locationId: Id; format: string; paths: number; symbolCount: number;
  list: Located[]; wires: Map<string, Wire[]>; local: LocalIssue[];
  links: Located[]; special: Located[];
}
const wireKey = (placementId: Id, pin: string) => `${placementId}:${pin}`;

/**
 * Wertet das Projekt aus und behält je Seite das Ergebnis: Nach einer Änderung werden nur die betroffenen
 * Seiten neu aufgebaut. Ein Ergebnis gilt bis zum nächsten Aufruf von `resolve`.
 */
export class ProjectResolver {
  private pages = new Map<Id, PageEntry>();
  private where = new Map<Id, Located>();
  private devicePages = new Map<Id, Map<Id, Located[]>>();
  private incomingAt = new Map<Id, Map<Id, Located>>();
  private order: Id[] = [];
  private orderedFor: ProjectIndex | null = null;
  private indexIssues: { index: ProjectIndex; issues: CheckIssue[] } | null = null;
  private candidates: { devices: Map<Id, ProjectDevice>; conflicts: ProjectDevice[]; groups: ProjectDevice[][] } | null = null;

  /** Hängt nur an den Betriebsmitteln: Wird neu bestimmt, wenn eine andere Sammlung übergeben wird. */
  private deviceCandidates(devices: Map<Id, ProjectDevice>) {
    if (this.candidates?.devices !== devices) {
      const byTag = new Map<string, ProjectDevice[]>();
      const conflicts: ProjectDevice[] = [];
      for (const d of devices.values()) {
        if (d.deleted) continue;
        if (d.tag.conflict) conflicts.push(d);
        if (!d.tag.value) continue;
        const key = `${d.locationId}\n${d.tag.value}`;
        const group = byTag.get(key);
        if (group) group.push(d); else byTag.set(key, [d]);
      }
      this.candidates = { devices, conflicts, groups: [...byTag.values()].filter((g) => g.length > 1) };
    }
    return this.candidates;
  }

  /** Anzahl neu aufgebauter Seiten beim letzten Aufruf, für Tests. */
  rebuilt = 0;

  resolve(input: ResolveInput): Project {
    const { indexDoc, index, symbols, extracts } = input;
    if (this.orderedFor !== index) {
      this.order = buildTree(index).plants.flatMap((p) => p.locations.flatMap((l) => l.pages.map((page) => page.id)));
      this.orderedFor = index;
    }
    this.rebuilt = 0;
    const live = new Set<Id>();
    for (const pageId of this.order) {
      const extract = extracts.get(pageId);
      if (!extract) continue;
      live.add(pageId);
      const page = index.pages.get(pageId)!;
      const paths = pathCount(indexDoc, index.locations.get(page.locationId), page.format);
      const old = this.pages.get(pageId);
      if (old && old.extract === extract && old.locationId === page.locationId && old.format === page.format && old.paths === paths && old.symbolCount === symbols.size) continue;
      if (old) this.remove(pageId, old);
      this.add(pageId, this.build(pageId, page.locationId, page.format, paths, extract, symbols));
      this.rebuilt++;
    }
    for (const [pageId, entry] of this.pages) if (!live.has(pageId)) this.remove(pageId, entry);
    return this.view(input);
  }

  private build(pageId: Id, locationId: Id, format: PageFormat, paths: number, extract: PageExtract, symbols: Map<string, SymbolDef>): PageEntry {
    const list: Located[] = extract.p.map((e) => ({
      pageId, locationId, path: pathAt(e[3], format, paths), symbol: symbols.get(e[1]),
      placement: { id: e[0], s: e[1], d: e[2] || null, x: e[3], y: e[4], rot: e[5], mirror: e[6] === 1, ...e[7] },
    }));
    const wires = new Map<string, Wire[]>();
    for (const [from, pin, to, toPin, n, core] of extract.w) {
      const source = list[from];
      if (!source) continue;
      const key = wireKey(source.placement.id, pin);
      const entry = wires.get(key);
      const wire = { to, toPin, n, core };
      if (entry) entry.push(wire); else wires.set(key, [wire]);
    }
    const local: LocalIssue[] = [];
    const multi = new Set(extract.m.map(([i, pin]) => `${i}:${pin}`));
    for (const [i, l] of list.entries()) for (const pin of l.symbol?.pins ?? []) {
      if (pin.required && !wires.has(wireKey(l.placement.id, pin.id))) local.push({ code: 'pin-open', located: l, pin: pin.id });
      if (symbolFunction(l.symbol) === 'terminal' && multi.has(`${i}:${pin.id}`)) local.push({ code: 'terminal-busy', located: l, pin: pin.id });
    }
    return {
      extract, locationId, format, paths, symbolCount: symbols.size, list, wires, local,
      links: list.filter((l) => symbolFunction(l.symbol) === 'link'),
      special: list.filter((l) => l.placement.r !== undefined || l.placement.rc !== undefined),
    };
  }

  private add(pageId: Id, entry: PageEntry): void {
    this.pages.set(pageId, entry);
    for (const l of entry.list) {
      this.where.set(l.placement.id, l);
      const d = l.placement.d;
      if (d) {
        let pages = this.devicePages.get(d);
        if (!pages) this.devicePages.set(d, (pages = new Map<Id, Located[]>()));
        const on = pages.get(pageId);
        if (on) on.push(l); else pages.set(pageId, [l]);
      }
      const ref = parseRef(l.placement.r ?? '');
      if (ref.type === 'link') {
        let sources = this.incomingAt.get(ref.placementId);
        if (!sources) this.incomingAt.set(ref.placementId, (sources = new Map<Id, Located>()));
        sources.set(l.placement.id, l);
      }
    }
  }

  private remove(pageId: Id, entry: PageEntry): void {
    this.pages.delete(pageId);
    for (const l of entry.list) {
      // Ein verschobenes Element kann schon auf einer anderen Seite eingetragen sein.
      if (this.where.get(l.placement.id) === l) this.where.delete(l.placement.id);
      const d = l.placement.d;
      if (d) {
        const pages = this.devicePages.get(d);
        pages?.delete(pageId);
        if (pages?.size === 0) this.devicePages.delete(d);
      }
      const ref = parseRef(l.placement.r ?? '');
      if (ref.type === 'link') {
        const sources = this.incomingAt.get(ref.placementId);
        if (sources?.get(l.placement.id) === l) sources.delete(l.placement.id);
        if (sources?.size === 0) this.incomingAt.delete(ref.placementId);
      }
    }
  }

  private view({ index, devices }: ResolveInput): Project {
    const { where, devicePages, incomingAt, pages } = this;
    const ordered = this.order.filter((id) => pages.has(id));
    const rank = new Map(ordered.map((id, i) => [id, i]));
    const position = (a: Located, b: Located) => rank.get(a.pageId)! - rank.get(b.pageId)! || a.placement.y - b.placement.y || a.placement.x - b.placement.x || (a.placement.id < b.placement.id ? -1 : 1);
    const fn = (l: Located) => symbolFunction(l.symbol);
    const representations = new Map<Id, Located[]>();
    const byDeviceGet = (deviceId: Id) => {
      let list = representations.get(deviceId);
      if (!list) {
        const source = devicePages.get(deviceId);
        if (!source) return undefined;
        list = [...source.values()].flat().sort((a, b) => Number(fn(b) === 'coil') - Number(fn(a) === 'coil') || position(a, b));
        representations.set(deviceId, list);
      }
      return list;
    };
    const byDevice: Project['byDevice'] = {
      get: byDeviceGet, has: (id) => devicePages.has(id),
      values: function* () { for (const id of devicePages.keys()) yield byDeviceGet(id)!; },
      [Symbol.iterator]: function* () { for (const id of devicePages.keys()) yield [id, byDeviceGet(id)!] as [Id, Located[]]; },
    };
    const placements: Project['placements'] = {
      get: (id) => where.get(id), has: (id) => where.has(id),
      values: function* () { for (const id of ordered) yield* [...pages.get(id)!.list].sort(position); },
    };
    const incoming = (id: Id) => { const sources = incomingAt.get(id); return sources && [...sources.values()].sort(position); };

    const refText = (fromPage: Id, to: Located) => {
      const from = index.pages.get(fromPage), target = index.pages.get(to.pageId)!;
      const short = `${target.number.value}.${to.path}`;
      if (!from || from.locationId === target.locationId) return short;
      const here = index.locations.get(from.locationId), there = index.locations.get(target.locationId)!;
      const plant = here && here.plantId !== there.plantId ? (index.plants.get(there.plantId)?.tag.value ?? '') : '';
      return `${plant}${there.tag.value}/${short}`;
    };
    const designation = (deviceId: Id) => {
      const device = devices.get(deviceId);
      const location = device && index.locations.get(device.locationId);
      return device ? `${(location && index.plants.get(location.plantId)?.tag.value) ?? ''}${location?.tag.value ?? ''}${device.tag.value}` : '?';
    };
    const tagOf = (l: Located) => devices.get(l.placement.d ?? '')?.tag.value;
    const pinName = (l: Located, pin: string) => l.placement.pn?.[pin] ?? l.symbol?.pins.find((p) => p.id === pin)?.name ?? pin;

    // Klemme und Ader am Ziel, damit der Verweis im Einzeldruck eines Schranks verständlich bleibt.
    const targetDetail = (target: Located) => {
      const parts: string[] = [];
      const entry = pages.get(target.pageId)!;
      for (const pin of target.symbol?.pins ?? []) for (const w of entry.wires.get(wireKey(target.placement.id, pin.id)) ?? []) {
        const far = entry.list[w.to];
        if (far?.placement.d) parts.push(`${tagOf(far) ?? '?'}:${pinName(far, w.toPin)}`);
        if (w.n) parts.push(`Ader ${w.n}`);
      }
      return [...new Set(parts)].join(' ');
    };

    const annotationCache = new Map<Id, Annotation[] | undefined>();
    const annotationsOf = (l: Located): Annotation[] => {
      const list: Annotation[] = [];
      const annotate = (offset: Pt, text: string, kind: Annotation['kind'], options: { anchor?: 'start' | 'end'; rotate?: boolean; jump?: Annotation['jump'] } = {}) => {
        const [dx, dy] = options.rotate ? transform(offset, l.placement.rot as 0, l.placement.mirror) : offset;
        // Mehrere Zeilen desselben Ankers stehen untereinander.
        const row = list.filter((a) => a.shape.anchor === (options.anchor ?? 'start')).length;
        list.push({ kind, ...(options.jump ? { jump: options.jump } : {}), shape: { t: 'text', at: [l.placement.x + dx, l.placement.y + dy + row * 300], text, size: 220, anchor: options.anchor ?? 'start' } });
      };
      /** Beschriftung einer Abbruchstelle: zeigt der Pfeil nach oben oder unten, läuft sie in einer Spalte mit. */
      const annotateLink = (text: string, kind: Annotation['kind'], jump?: Annotation['jump']) => {
        if (l.placement.rot === 90 || l.placement.rot === 270) { annotate([250, -250], text, kind, { rotate: true, ...(jump ? { jump } : {}) }); return; }
        const up = l.placement.rot === 0;
        const used = list.reduce((sum, a) => sum + (a.shape.vertical ? a.shape.text.length * 125 + 200 : 0), 0);
        list.push({ kind, ...(jump ? { jump } : {}), shape: { t: 'text', at: [l.placement.x + 80, l.placement.y + (up ? -1 : 1) * (450 + used)], text, size: 220, anchor: up ? 'start' : 'end', vertical: true } });
      };
      const jumpTo = (t: Located) => ({ pageId: t.pageId, placementId: t.placement.id });
      const ref = parseRef(l.placement.r ?? '');
      if (fn(l) === 'link') {
        const name = l.placement.p ? index.potentials.get(l.placement.p) : undefined;
        if (name && !name.deleted) annotateLink(name.name.value, 'info');
        const target = ref.type === 'link' ? where.get(ref.placementId) : undefined;
        const targets = [...(target ? [target] : []), ...(incoming(l.placement.id) ?? []).filter((s) => s.placement.id !== target?.placement.id)];
        for (const t of targets) annotateLink(`→ ${refText(l.pageId, t)}${t.locationId !== l.locationId ? ` ${targetDetail(t)}`.trimEnd() : ''}`, 'ref', jumpTo(t));
      }
      if (ref.type === 'text') {
        const note = `→ ${ref.text} (ungeprüft)`;
        if (fn(l) === 'link') annotateLink(note, 'unchecked'); else annotate([250, 500], note, 'unchecked');
      }
      // Kontaktspiegel unter der Spule, Rückverweis am Kontakt.
      const group = l.placement.d ? byDeviceGet(l.placement.d) : undefined;
      const coil = group?.find((x) => fn(x) === 'coil');
      if (group && coil) {
        if (coil.placement.id === l.placement.id) for (const contact of group.filter((x) => fn(x) === 'contact')) {
          const pins = (contact.symbol?.pins ?? []).map((p) => pinName(contact, p.id));
          annotate([-150, 1100], `${pins.length > 3 ? `${pins[0]}…${pins.at(-1)}` : pins.join('/')}  ${refText(l.pageId, contact)}`, 'ref', { anchor: 'end', jump: jumpTo(contact) });
        }
        else if (fn(l) === 'contact') annotate([-350, 300], `(${refText(l.pageId, coil)})`, 'ref', { anchor: 'end', jump: jumpTo(coil) });
      }
      return list;
    };
    const annotations: Project['annotations'] = {
      get: (id) => {
        if (!annotationCache.has(id)) { const l = where.get(id); const list = l ? annotationsOf(l) : []; annotationCache.set(id, list.length ? list : undefined); }
        return annotationCache.get(id);
      },
      values: () => [...where.keys()].flatMap((id) => { const list = annotations.get(id); return list ? [list] : []; }),
    };

    let issueCache: CheckIssue[] | null = null;
    const collectIssues = () => {
      if (this.indexIssues?.index !== index) this.indexIssues = { index, issues: checkIndex(index) };
      const issues: CheckIssue[] = [...this.indexIssues.issues];
      const issue = (code: CheckCode, kind: EntityKind, entity: Id, values: string[] = [], more: Partial<CheckIssue> = {}) => issues.push({ code, kind, id: entity, values, ...more });
      const valueText = (from: Id, v: string) => { const r = parseRef(v); const t = r.type === 'link' ? where.get(r.placementId) : undefined; return t ? refText(from, t) : v; };
      const found: { key: string; potential: Id; kind: EntityKind; entity: Id; pageId: Id }[] = [];
      const parent = new Map<string, string>();
      const find = (k: string): string => { let root = k; while (parent.has(root)) root = parent.get(root)!; if (root !== k) parent.set(k, root); return root; };
      const union = (a: string, b: string) => { const [x, y] = [find(a), find(b)]; if (x !== y) parent.set(x, y); };
      const netOf = new Map<Id, string>();
      for (const pageId of ordered) {
        const entry = pages.get(pageId)!;
        for (const { code, located: l, pin } of entry.local)
          issue(code, 'placements', l.placement.id, [`${tagOf(l) ?? l.symbol!.name}:${pinName(l, pin)}`], { pageId, field: pin });
        for (const l of entry.special) {
          if (l.placement.rc) issue('conflict', 'placements', l.placement.id, l.placement.rc.map((v) => valueText(pageId, v)), { pageId, field: 'ref' });
          const ref = parseRef(l.placement.r ?? '');
          if (ref.type === 'text') issue('ref-unchecked', 'placements', l.placement.id, [ref.text], { pageId });
        }
        for (const l of entry.links) {
          const ref = parseRef(l.placement.r ?? '');
          if (ref.type === 'link' && !where.has(ref.placementId)) issue('ref-broken', 'placements', l.placement.id, [], { pageId });
          if (ref.type === 'none' && !incomingAt.has(l.placement.id)) issue('ref-open', 'placements', l.placement.id, [], { pageId });
        }
        // Netze über Seiten hinweg: Elemente eines Netzes und verknüpfte Abbruchstellen verbinden.
        for (const [i, [members, potentials]] of entry.extract.n.entries()) {
          const key = `${pageId}#${i}`;
          for (const member of members) {
            const id = entry.list[member]!.placement.id;
            const known = netOf.get(id);
            if (known) union(key, known); else netOf.set(id, key);
          }
          for (const [potential, entity, connection] of potentials) found.push({ key, potential, kind: connection ? 'connections' : 'placements', entity, pageId });
        }
      }
      for (const [target, sources] of incomingAt) {
        const to = netOf.get(target);
        const l = where.get(target);
        if (!to || !l || fn(l) !== 'link') continue;
        for (const [source, s] of sources) { const from = netOf.get(source); if (from && fn(s) === 'link') union(from, to); }
      }
      const nets = new Map<string, typeof found>();
      for (const f of found) {
        if (index.potentials.get(f.potential)?.deleted !== false) continue;
        const root = find(f.key);
        const list = nets.get(root);
        if (list) list.push(f); else nets.set(root, [f]);
      }
      for (const entries of nets.values()) {
        const names = [...new Set(entries.map((e) => e.potential))];
        if (names.length < 2) continue;
        const first = entries[0]!;
        issue('potentials', first.kind, first.entity, names.map((n) => index.potentials.get(n)!.name.value).sort(), { pageId: first.pageId });
      }
      // Doppelte Kennzeichen je Schrank, Konflikte. Nur gezeichnete Betriebsmittel zählen.
      const pageOf = (id: Id) => byDeviceGet(id)![0]!.pageId;
      const { conflicts, groups } = this.deviceCandidates(devices);
      for (const d of conflicts) if (devicePages.has(d.id)) issue('conflict', 'devices', d.id, d.tag.candidates.map((c) => c.v), { field: 'tag', pageId: pageOf(d.id) });
      for (const group of groups) {
        const drawn = group.filter((d) => devicePages.has(d.id));
        if (drawn.length > 1) for (const d of drawn) issue('duplicate', 'devices', d.id, [d.tag.value], { field: 'tag', pageId: pageOf(d.id), overridden: Boolean(d.tag.candidates[0]?.reason) });
      }
      for (const p of index.potentials.values()) if (!p.deleted && p.name.conflict) issue('conflict', 'potentials', p.id, p.name.candidates.map((c) => c.v), { field: 'name' });
      return issues;
    };

    return {
      index, devices, placements, byDevice, incoming: { get: incoming }, annotations, refText, designation,
      links: () => ordered.flatMap((id) => pages.get(id)!.links),
      get issues() { return (issueCache ??= collectIssues()); },
    };
  }
}

export const resolveProject = (input: ResolveInput): Project => new ProjectResolver().resolve(input);

export interface Renumbering { deviceId: Id; locationId: Id; from: string; to: string }

/**
 * Vorschau der Neunummerierung: nur automatische Kennzeichen im gewählten Bereich, geordnet nach Seite,
 * dann von oben nach unten und von links nach rechts. Alle übrigen Kennzeichen bleiben belegt.
 */
export function planRenumber(project: Project, indexDoc: Y.Doc, symbols: Map<string, SymbolDef>, scope: { pageId?: Id; locationId?: Id } = {}): Renumbering[] {
  const order = [...project.placements.values()];
  const rank = new Map(order.map((l, i) => [l.placement.id, i]));
  const candidates = [...project.byDevice].flatMap(([deviceId, list]) => {
    const device = project.devices.get(deviceId), main = list[0]!;
    if (!device || device.deleted || device.tag.mode === 'manual' || device.tag.conflict) return [];
    if ((scope.pageId && main.pageId !== scope.pageId) || (scope.locationId && device.locationId !== scope.locationId)) return [];
    return [{ device, main }];
  }).sort((a, b) => rank.get(a.main.placement.id)! - rank.get(b.main.placement.id)!);
  const renumbered = new Set(candidates.map((c) => c.device.id));
  const taken = new Map<Id, Set<string>>();
  const takenIn = (locationId: Id) => {
    let set = taken.get(locationId);
    if (!set) taken.set(locationId, (set = new Set([...project.devices.values()].filter((d) => d.locationId === locationId && !d.deleted && !renumbered.has(d.id) && project.byDevice.has(d.id)).map((d) => d.tag.value))));
    return set;
  };
  return candidates.flatMap(({ device, main }) => {
    const symbol = symbols.get(main.placement.s);
    const letter = symbol ? symbolLetter(indexDoc, symbol) : '';
    if (!letter) return [];
    const set = takenIn(device.locationId);
    const to = suggestTag(schemeFor(indexDoc, device.locationId), { letter, page: project.index.pages.get(main.pageId)!.number.value, path: main.path }, set);
    set.add(to);
    return to === device.tag.value ? [] : [{ deviceId: device.id, locationId: device.locationId, from: device.tag.value, to }];
  });
}

export const sortedPotentials = (index: ProjectIndex) => [...index.potentials.values()].filter((p) => !p.deleted).sort(byOrder);
