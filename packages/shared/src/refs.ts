import type * as Y from 'yjs';
import { z } from 'zod';
import { byOrder, buildTree, type ProjectIndex } from './index-doc';
import { checkIndex, type CheckCode, type CheckIssue } from './checks';
import type { EntityKind, PageFormat } from './entities';
import { transform, type Pt } from './geometry';
import type { Id } from './ids';
import { T } from './texts';
import { schemeFor, suggestTag } from './naming';
import { endpointKey, MAX_WIRES, pathAt, pathCount, type Connection, type Device, type Endpoint, type PageModel } from './page';
import { isBlockBox, isChannelCarrier, keyFunction, symbolFunction, type Shape, type SymbolDef, type SymbolFunction } from './symbols';
import type { Terminal } from './terminals';
import { symbolLetter } from './fragment';
import { blockGroups } from './terminal-blocks';
import { contactDigits, contactDuplicates, isContact } from './contacts';
import { channelsOf } from './channels';

/** Wird erhöht, wenn sich der Aufbau der Auszüge ändert: Der Server baut sie dann neu. */
export const EXTRACT_VERSION = 7;
const str = z.string().max(200);
const int = z.number().int();
const extra = z.object({ p: str.optional(), r: str.optional(), rc: z.array(str).optional(), pn: z.record(z.string(), str).optional(), pf: z.array(str).optional(), t: str.optional() });
/**
 * Kompakter Seitenauszug, Elemente werden über ihren Platz in `p` angesprochen.
 * p: [id, Symbol, Betriebsmittel, x, y, Drehung, gespiegelt, Zusatz?]
 *    Zusatz: p Potenzial, r Verweis, rc widersprüchliche Verweise, pn Anschlussnamen, pf fixierte oder widersprüchliche Anschlussnamen, t Klemme
 * w: je Anschluss alle über Verbindungspunkte erreichbaren Gegenstellen [von, Anschluss, nach (-1 = offen, -2 = Schiene), Anschluss oder Schiene, Adernummer, Ader].
 *    Die Suche endet am Abgriff einer lebenden Schiene.
 * m: Anschlüsse mit mehr als einer direkten Verbindung [Element, Anschluss]
 * mc: Anzahl der Verbindungen je Eintrag in `m`, an gleicher Stelle; fehlt sie, gelten zwei
 * n: Netze mit Abbruchstelle, Klemme oder Potenzial [[Elemente], [[Potenzial, Objekt, 0 = Symbol, 1 = Verbindung, 2 = Schiene]]]
 * c: belegte Adern [Ader, Verbindung]
 * r: lebende Schienen [id, Potenzial, y, x1, x2]
 * a: Anschlüsse an Abgriffen lebender Schienen [Schiene, x des Abgriffs, Element, Anschluss]
 *
 * Clients auf Aufbau 3 bleiben zugelassen und lesen dieselben Auszüge: Vorhandene Felder behalten ihre Form (zod weist
 * längere Tupel ab, unbekannte Felder lässt es weg), Neues kommt als eigenes Feld mit Vorgabe dazu. So liest auch der
 * neue Stand lokal gespeicherte ältere Auszüge.
 */
export const extractSchema = z.object({
  p: z.array(z.union([z.tuple([str, str, str, int, int, int, int]), z.tuple([str, str, str, int, int, int, int, extra])])),
  w: z.array(z.tuple([int, str, int, str, str, str])),
  m: z.array(z.tuple([int, str])),
  n: z.array(z.tuple([z.array(int), z.array(z.tuple([str, str, int]))])),
  c: z.array(z.tuple([str, str])),
  mc: z.array(int).default([]),
  r: z.array(z.tuple([str, str, int, int, int])).default([]),
  a: z.array(z.tuple([str, int, int, str])).default([]),
});
export type PageExtract = z.infer<typeof extractSchema>;

/** Alles, was andere Seiten über eine Seite wissen müssen. */
export function extractPage(model: PageModel): PageExtract {
  const list = [...model.placements.values()];
  const index = new Map(list.map((p, i) => [p.id, i]));
  const p: PageExtract['p'] = list.map((e) => {
    const fixed = Object.entries(e.pinNames ?? {}).filter(([, v]) => v.mode === 'manual' || v.conflict).map(([k]) => k);
    const more = {
      ...(e.potentialId ? { p: e.potentialId } : {}), ...(e.ref?.value ? { r: e.ref.value } : {}), ...(e.ref?.conflict ? { rc: e.ref.candidates.map((c) => c.v) } : {}),
      ...(e.pinNames && Object.keys(e.pinNames).length ? { pn: Object.fromEntries(Object.entries(e.pinNames).map(([k, v]) => [k, v.value])) } : {}),
      ...(fixed.length ? { pf: fixed } : {}),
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
  const w: PageExtract['w'] = [], m: PageExtract['m'] = [], mc: PageExtract['mc'] = [], a: PageExtract['a'] = [];
  const tapped = new Set<string>();
  /** Abgriff an einer lebenden Schiene; dort endet die Suche. */
  const railOf = (e: Endpoint) => { const j = 'junction' in e ? model.junctions.get(e.junction) : undefined; return j?.railId && model.rails.has(j.railId) ? j : undefined; };
  for (const [key, direct] of at) {
    if (!key.startsWith('p:')) continue;
    const [, id, ...rest] = key.split(':');
    const from = index.get(id!)!, pin = rest.join(':');
    if (direct.length > 1) { m.push([from, pin]); mc.push(direct.length); }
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
        const tap = railOf(next);
        if ('placement' in next) { w.push([from, pin, index.get(next.placement)!, next.pin, first.c.number.value, first.c.coreId ?? '']); found = true; }
        else if (tap) {
          w.push([from, pin, -2, tap.railId!, first.c.number.value, first.c.coreId ?? '']);
          found = true;
          const seenKey = `${tap.id}|${key}`;
          if (!tapped.has(seenKey)) { tapped.add(seenKey); a.push([tap.railId!, tap.pos[0], from, pin]); }
        } else for (const further of at.get(nextKey) ?? []) queue.push(further.other);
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
  // Das Netz eines Abgriffs trägt das Potenzial seiner Schiene.
  for (const j of model.junctions.values()) {
    const rail = j.railId ? model.rails.get(j.railId) : undefined;
    const key = endpointKey({ junction: j.id });
    if (rail && at.has(key)) net(key)[1].push([rail.potentialId, rail.id, 2]);
  }
  for (const [i, e] of list.entries()) {
    const role = keyFunction(e.symbol);
    const linking = role === 'link' || role === 'terminal';
    if (!linking && !e.potentialId) continue;
    // Beide Anschlüsse einer Klemme sind elektrisch verbunden.
    const pins = role === 'terminal' ? ['1', '2'] : ['1'];
    const first = endpointKey({ placement: e.id, pin: pins[0]! });
    const entry = net(first);
    if (linking) entry[0].push(i);
    if (e.potentialId) entry[1].push([e.potentialId, e.id, 0]);
    for (const pin of pins.slice(1)) {
      const other = net(endpointKey({ placement: e.id, pin }));
      if (other !== entry && !other[0].includes(i)) other[0].push(i);
    }
  }
  const c = valid.flatMap((x): PageExtract['c'] => (x.coreId ? [[x.coreId, x.id]] : []));
  const r = [...model.rails.values()].map((x): PageExtract['r'][number] => [x.id, x.potentialId, x.y, x.x1, x.x2]);
  return { p, w, m, mc, c, r, a, n: [...nets.values()].filter(([members, potentials]) => members.length || potentials.length) };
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
  placement: { id: Id; s: string; d: Id | null; x: number; y: number; rot: number; mirror: boolean; p?: string | undefined; r?: string | undefined; rc?: string[] | undefined; pn?: Record<string, string> | undefined; pf?: string[] | undefined; t?: string | undefined };
}
export interface ProjectDevice extends Device { locationId: Id }
export interface ProjectTerminal extends Terminal { locationId: Id }
export interface CoreUse { pageId: Id; locationId: Id; connectionId: Id }
/** `rail`: Die Leitung endet am Abgriff dieser Schiene. */
export interface WireEnd { far: Located | undefined; farPin: string; number: string; core: string; rail?: Id }
/** Ein Anschluss, der an einem Abgriff bei `x` liegt. */
export interface RailTap { x: number; at: Located; pin: string }
/** Eine lebende Schiene mit den Anschlüssen an ihren Abgriffen, nach `x` geordnet. */
export interface ProjectRail { id: Id; pageId: Id; potentialId: Id; x1: number; x2: number; taps: RailTap[] }
/** `label`: `name` ist eine Bezeichnung, kein Kennzeichen mit Anschluss. */
export interface CoreEnd { name: string; locationId: Id; pageId: Id; label?: boolean }
export type RefFormat = '.' | '/';
/** Projekteinstellung `refFormat`: `13.1` (Vorgabe) oder `13/1`. */
export const refFormat = (indexDoc: Y.Doc): RefFormat => (indexDoc.getMap('settings').get('refFormat') === '/' ? '/' : '.');
/** Verweis in einen anderen Schrank: `+S2/13.1`; bei `/` trennt ein Leerzeichen (`+S2 13/1`), damit nicht zwei Schrägstriche aufeinandertreffen. */
export const qualifiedRef = (format: RefFormat, prefix: string, short: string) => `${prefix}${format === '/' ? ' ' : '/'}${short}`;

/** Was eine Leitung erreicht: einen Anschluss oder, hinter einem Abgriff, ein Potenzial oder die Fortsetzung der Schiene. */
export type WireGoal = { at: Located; pin: string } | { label: string } | { next: RailEnd };

export interface RailEnd { text: string; pageId: Id; railId: Id }
/** Verweise am linken und rechten Ende einer Schiene auf die Nachbarseiten. */
export interface RailContinuation { left?: RailEnd; right?: RailEnd }

/**
 * Beschriftung aus der projektweiten Auswertung. `key`: Schlüssel ihrer Verschiebung an der Darstellung (`LABEL_KEY`):
 * `potential`, `ref:<Ziel>`, `note`, `mirror:<Kontakt>` oder `coil`. Die Verschiebung setzt erst das Zeichnen ein.
 */
export interface Annotation { shape: Extract<Shape, { t: 'text' }>; key: string; jump?: { pageId: Id; placementId: Id }; kind: 'ref' | 'unchecked' | 'info' }

export interface ResolveInput {
  /** `devices` gilt als unverändert, solange dieselbe Sammlung übergeben wird. */
  indexDoc: Y.Doc; index: ProjectIndex; symbols: Map<string, SymbolDef>; devices: Map<Id, ProjectDevice>; extracts: Map<Id, PageExtract>;
  terminals?: Map<Id, ProjectTerminal>;
}

interface Lookup<V> { get(id: Id): V | undefined; has(id: Id): boolean; values(): IterableIterator<V> }
export interface Project {
  index: ProjectIndex; devices: Map<Id, ProjectDevice>; terminals: Map<Id, ProjectTerminal>;
  /** Lebende Klemmen einer Leiste in Reihenfolge. */
  strip: (stripId: Id) => ProjectTerminal[];
  /** Leisten, also Betriebsmittel mit Klemmen. */
  strips: () => ProjectDevice[];
  /** Gegenstellen eines Anschlusses. */
  wiresAt: (at: Located, pin: string) => WireEnd[];
  /** Bezeichnung eines Anschlusses: `-X1:3`, `-K1:A1`. */
  endName: (at: Located, pin: string) => string;
  coreUse: (coreId: Id) => CoreUse[];
  /** Anschlüsse, an denen eine Ader aufgelegt ist. */
  coreEnds: (coreId: Id) => CoreEnd[];
  /**
   * Ziele am Abgriff eines Anschlusses. «Punkt»: der Potenzialname. «Durchgeschlauft»: die Anschlüsse am nächsten
   * Abgriff links und rechts derselben Schiene, am Rand der Verweis auf die Fortsetzung.
   */
  railTargets: (at: Located, pin: string, railId: Id) => WireGoal[];
  /** Alles, was an den Anschlüssen eines Elements hängt; für die Verfolgung hinter Abbruchstellen. */
  behind: (at: Located) => WireGoal[];
  /** Text eines Ziels ohne Anschluss, von der Seite `fromPage` aus gelesen; Fortsetzungen wie ein Verweis. */
  goalLabel: (fromPage: Id, goal: Exclude<WireGoal, { at: Located }>) => string;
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
  /** Verweistext von einer Seite auf eine Stelle: `4.3`, `+S2/4.3`, `=A2+S2/4.3`; bei `/`: `4/3`, `+S2 4/3`. */
  refText: (fromPage: Id, to: Located) => string;
  /** Seite und Pfad im gewählten Verweisformat: `13.1` oder `13/1`. */
  pageRef: (pageId: Id, path: number) => string;
  /** Fortsetzung einer Schiene auf der vorherigen und nächsten Seite desselben Schranks. */
  continuation: (railId: Id) => RailContinuation;
  /** Schiene einer Seite mit ihren Abgriffen. */
  rail: (pageId: Id, railId: Id) => ProjectRail | undefined;
  /** `=Anlage+Ort-BMK` */
  designation: (deviceId: Id) => string;
}

interface Wire { to: number; toPin: string; n: string; core: string }
interface RailRow { id: Id; potentialId: Id; x1: number; x2: number; taps: RailTap[] }
/** Schienen eines Potenzials in einem Schrank, je Seite. */
const railKey = (locationId: Id, potentialId: Id) => `${locationId}|${potentialId}`;
interface LocalIssue { code: 'pin-open' | 'pin-full'; located: Located; pin: string }
/** Potenzial in einem Netz; `seq`: Platz in der Reihenfolge der Seite (Netz, dann Eintrag). */
interface NetEntry { potential: Id; kind: EntityKind; entity: Id; seq: number }
/**
 * Netze einer Seite, die über Element oder Schiene zusammenhängen. `members`: Abbruchstellen und Klemmen, über die
 * das Netz andere Seiten erreichen kann; `rails`: Schlüssel der Schienen (Schrank und Potenzial).
 */
interface NetPart { entries: NetEntry[]; members: Located[]; rails: string[] }
interface PageEntry {
  extract: PageExtract; locationId: Id; format: PageFormat; paths: number; symbolCount: number;
  list: Located[]; wires: Map<string, Wire[]>; local: LocalIssue[];
  links: Located[]; special: Located[]; terminals: Located[]; contacts: Located[]; multi: Map<string, number>; rails: RailRow[];
  /** Netzteile, die einen Widerspruch tragen oder über die Seite hinaus verbinden können. */
  parts: NetPart[];
  /**
   * Netzteile, die nur an Schienen eines Potenzials hängen und nur dieses tragen, je Schienenschlüssel der erste Eintrag.
   * Sie ändern an keinem Netz die Potenziale; gebraucht werden sie nur für den Ort eines Widerspruchs.
   */
  plain: Map<string, NetEntry>;
}
const NO_TERMINALS = new Map<Id, ProjectTerminal>();
const wireKey = (placementId: Id, pin: string) => `${placementId}:${pin}`;

/**
 * Fasst die Netze einer Seite zusammen, die über dasselbe Element oder dieselbe Schiene (Schrank und Potenzial) ohnehin
 * ein Netz bilden. Teile ohne Verbindung über die Seite hinaus bleiben nur, wenn sie selbst widersprechen; Teile, die
 * nur am Potenzial ihrer Schienen hängen, gehen als ein Eintrag je Schiene in `plain`.
 */
function netParts(extract: PageExtract, list: Located[], locationId: Id): { parts: NetPart[]; plain: Map<string, NetEntry> } {
  const parent = extract.n.map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!; return i; };
  const owner = new Map<string, number>();
  const join = (key: string, i: number) => { const known = owner.get(key); if (known === undefined) owner.set(key, i); else parent[find(i)] = find(known); };
  for (const [i, [members, potentials]] of extract.n.entries()) {
    for (const m of members) { const l = list[m]; if (l) join(`m:${l.placement.id}`, i); }
    for (const [potential, , source] of potentials) if (source === 2) join(`r:${railKey(locationId, potential)}`, i);
  }
  const byRoot = new Map<number, NetPart & { railPotential: Map<string, Id> }>();
  let seq = 0;
  for (const [i, [members, potentials]] of extract.n.entries()) {
    const root = find(i);
    let part = byRoot.get(root);
    if (!part) byRoot.set(root, (part = { entries: [], members: [], rails: [], railPotential: new Map() }));
    for (const m of members) { const l = list[m]; if (l) part.members.push(l); }
    for (const [potential, entity, source] of potentials) {
      part.entries.push({ potential, entity, kind: source === 2 ? 'rails' : source === 1 ? 'connections' : 'placements', seq: seq++ });
      const key = railKey(locationId, potential);
      if (source === 2 && !part.railPotential.has(key)) { part.rails.push(key); part.railPotential.set(key, potential); }
    }
  }
  const parts: NetPart[] = [], plain = new Map<string, NetEntry>();
  for (const { entries, members, rails, railPotential } of byRoot.values()) {
    const only = rails.length === 1 ? railPotential.get(rails[0]!)! : undefined;
    if (!members.length && only !== undefined && entries.every((e) => e.potential === only)) plain.set(rails[0]!, entries[0]!);
    else if (members.length || rails.length || new Set(entries.map((e) => e.potential)).size > 1) parts.push({ entries, members, rails });
  }
  return { parts, plain };
}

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
  private rank = new Map<Id, number>();
  private orderedFor: ProjectIndex | null = null;
  /** Verzeichnis der Schienen je Schrank und Potenzial; die Seiten darin werden bei Bedarf geordnet. */
  private railDir = new Map<string, Map<Id, RailRow[]>>();
  private railSorted = new Map<string, Id[]>();
  private railPage = new Map<Id, { pageId: Id; key: string }>();
  private railAt = new WeakMap<Id[], Map<Id, number>>();
  /** Schlüssel, aus denen beim laufenden Aufruf Seiten entfernt wurden. */
  private railTouched = new Set<string>();
  /** Seiten mit Netzteilen (`PageEntry.parts`). */
  private netPages = new Set<Id>();
  /** Netzteile nur am Potenzial ihrer Schienen, je Schienenschlüssel und Seite. */
  private plainDir = new Map<string, Map<Id, NetEntry>>();
  private indexIssues: { index: ProjectIndex; issues: CheckIssue[] } | null = null;
  /** Doppelte Anschlussnummern je Gerät; neu bestimmt nur für Geräte, deren Kontakte auf neu aufgebauten Seiten liegen. */
  private contactDirty = new Set<Id>();
  private contactFound = new Map<Id, { at: Located; names: string[] }>();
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

  private strips: { terminals: Map<Id, ProjectTerminal>; byStrip: Map<Id, ProjectTerminal[]> } | null = null;
  private numbers: { terminals: Map<Id, ProjectTerminal>; conflicts: ProjectTerminal[]; groups: ProjectTerminal[][] } | null = null;

  private terminalCandidates(terminals: Map<Id, ProjectTerminal>) {
    if (this.numbers?.terminals !== terminals) {
      const byNumber = new Map<string, ProjectTerminal[]>();
      const conflicts: ProjectTerminal[] = [];
      for (const t of terminals.values()) {
        if (t.deleted) continue;
        if (t.number.conflict) conflicts.push(t);
        const key = `${t.stripId}\n${t.number.value}`;
        const group = byNumber.get(key);
        if (group) group.push(t); else byNumber.set(key, [t]);
      }
      this.numbers = { terminals, conflicts, groups: [...byNumber.values()].filter((g) => g.length > 1) };
    }
    return this.numbers;
  }

  /** Anzahl neu aufgebauter Seiten beim letzten Aufruf, für Tests. */
  rebuilt = 0;

  resolve(input: ResolveInput): Project {
    const { indexDoc, index, symbols, extracts } = input;
    if (this.orderedFor !== index) {
      this.order = buildTree(index).plants.flatMap((p) => p.locations.flatMap((l) => l.pages.map((page) => page.id)));
      this.rank = new Map(this.order.map((id, i) => [id, i]));
      this.railSorted.clear();
      this.orderedFor = index;
      // Die Blattreihenfolge bestimmt, an welchem Kontakt ein Doppel gemeldet wird.
      for (const d of this.contactFound.keys()) this.contactDirty.add(d);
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
    // Keine neue Seite kam hinzu: Bei gleicher Anzahl ist die geordnete Liste noch gültig.
    for (const key of this.railTouched) if (this.railSorted.get(key)?.length !== (this.railDir.get(key)?.size ?? 0)) this.railSorted.delete(key);
    this.railTouched.clear();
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
    const rails = extract.r.map(([id, potentialId, , x1, x2]): RailRow => ({ id, potentialId, x1, x2, taps: [] }));
    const railById = new Map(rails.map((r) => [r.id, r]));
    for (const [railId, x, element, pin] of extract.a) {
      const rail = railById.get(railId), at = list[element];
      if (rail && at) rail.taps.push({ x, at, pin });
    }
    for (const rail of rails) rail.taps.sort((a, b) => a.x - b.x);
    const local: LocalIssue[] = [];
    const multi = new Map<string, number>();
    for (const [at, [i, pin]] of extract.m.entries()) {
      const l = list[i], count = extract.mc[at] ?? 2;
      if (!l) continue;
      multi.set(wireKey(l.placement.id, pin), count);
      // Klemmen zählen projektweit über alle Darstellungen (`terminal-busy`).
      if (count > MAX_WIRES && symbolFunction(l.symbol) !== 'terminal') local.push({ code: 'pin-full', located: l, pin });
    }
    for (const l of list) for (const pin of l.symbol?.pins ?? []) {
      if (pin.required && !wires.has(wireKey(l.placement.id, pin.id))) local.push({ code: 'pin-open', located: l, pin: pin.id });
    }
    const { parts, plain } = netParts(extract, list, locationId);
    return {
      extract, locationId, format, paths, symbolCount: symbols.size, list, wires, local, parts, plain,
      links: list.filter((l) => symbolFunction(l.symbol) === 'link'),
      special: list.filter((l) => l.placement.r !== undefined || l.placement.rc !== undefined),
      terminals: list.filter((l) => symbolFunction(l.symbol) === 'terminal'), multi,
      contacts: list.filter((l) => l.placement.d && isContact(l)),
      rails,
    };
  }

  private add(pageId: Id, entry: PageEntry): void {
    this.pages.set(pageId, entry);
    for (const l of entry.contacts) this.contactDirty.add(l.placement.d!);
    if (entry.parts.length) this.netPages.add(pageId);
    for (const [key, first] of entry.plain) {
      let pages = this.plainDir.get(key);
      if (!pages) this.plainDir.set(key, (pages = new Map<Id, NetEntry>()));
      pages.set(pageId, first);
    }
    for (const rail of entry.rails) {
      const key = railKey(entry.locationId, rail.potentialId);
      let pages = this.railDir.get(key);
      if (!pages) this.railDir.set(key, (pages = new Map<Id, RailRow[]>()));
      const on = pages.get(pageId);
      if (on) on.push(rail);
      else {
        pages.set(pageId, [rail]);
        // Eine schon geordnete Seite, die nur neu aufgebaut wird, behält ihren Platz.
        const sorted = this.railSorted.get(key);
        if (sorted && !this.railAt.get(sorted)!.has(pageId)) this.railSorted.delete(key);
      }
      this.railPage.set(rail.id, { pageId, key });
    }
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
    for (const l of entry.contacts) this.contactDirty.add(l.placement.d!);
    this.netPages.delete(pageId);
    for (const key of entry.plain.keys()) {
      const pages = this.plainDir.get(key);
      pages?.delete(pageId);
      if (pages?.size === 0) this.plainDir.delete(key);
    }
    for (const rail of entry.rails) {
      const key = railKey(entry.locationId, rail.potentialId);
      const pages = this.railDir.get(key);
      if (pages?.delete(pageId)) this.railTouched.add(key);
      if (pages?.size === 0) this.railDir.delete(key);
      // Eine verschobene Schiene kann schon auf einer anderen Seite eingetragen sein.
      if (this.railPage.get(rail.id)?.pageId === pageId) this.railPage.delete(rail.id);
    }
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

  /** Seiten mit Schienen eines Schranks und Potenzials in Seitenreihenfolge, mit Platz je Seite. */
  private railPages(key: string): { list: Id[]; at: Map<Id, number> } {
    let list = this.railSorted.get(key);
    if (!list) {
      list = [...(this.railDir.get(key)?.keys() ?? [])].sort((a, b) => this.rank.get(a)! - this.rank.get(b)!);
      this.railSorted.set(key, list);
      this.railAt.set(list, new Map(list.map((id, i) => [id, i])));
    }
    return { list, at: this.railAt.get(list)! };
  }

  private view({ indexDoc, index, devices, terminals = NO_TERMINALS }: ResolveInput): Project {
    const { where, devicePages, incomingAt, pages } = this;
    const ordered = this.order.filter((id) => pages.has(id));
    const rank = new Map(ordered.map((id, i) => [id, i]));
    const position = (a: Located, b: Located) => rank.get(a.pageId)! - rank.get(b.pageId)! || a.placement.y - b.placement.y || a.placement.x - b.placement.x || (a.placement.id < b.placement.id ? -1 : 1);
    const fn = (l: Located) => symbolFunction(l.symbol);
    // Die Spule führt das Gerät an, Ansichten stehen zuletzt.
    const order = (l: Located) => ({ coil: 0, view: 2 } as Partial<Record<SymbolFunction, number>>)[fn(l)] ?? 1;
    const representations = new Map<Id, Located[]>();
    const byDeviceGet = (deviceId: Id) => {
      let list = representations.get(deviceId);
      if (!list) {
        const source = devicePages.get(deviceId);
        if (!source) return undefined;
        list = [...source.values()].flat().sort((a, b) => order(a) - order(b) || position(a, b));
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

    const format = refFormat(indexDoc);
    const pageRef = (pageId: Id, path: number) => `${index.pages.get(pageId)?.number.value ?? '?'}${format}${path}`;
    /** Stellt einem Verweis den fremden Schrank (und die fremde Anlage) voran. */
    const qualify = (fromPage: Id, toPage: Id, short: string) => {
      const from = index.pages.get(fromPage), target = index.pages.get(toPage)!;
      if (!from || from.locationId === target.locationId) return short;
      const here = index.locations.get(from.locationId), there = index.locations.get(target.locationId)!;
      const plant = here && here.plantId !== there.plantId ? (index.plants.get(there.plantId)?.tag.value ?? '') : '';
      return qualifiedRef(format, `${plant}${there.tag.value}`, short);
    };
    const refText = (fromPage: Id, to: Located) => qualify(fromPage, to.pageId, pageRef(to.pageId, to.path));
    const outer = (list: RailRow[], side: 'left' | 'right') => list.reduce((best, r) =>
      (side === 'left' ? r.x1 < best.x1 || (r.x1 === best.x1 && r.id < best.id) : r.x2 > best.x2 || (r.x2 === best.x2 && r.id < best.id)) ? r : best);
    const railEnd = (pageId: Id, rail: RailRow, x: number): RailEnd => {
      const entry = pages.get(pageId)!;
      return { text: pageRef(pageId, pathAt(x, entry.format, entry.paths)), pageId, railId: rail.id };
    };
    const continuation = (railId: Id): RailContinuation => {
      const found = this.railPage.get(railId);
      const on = found && this.railDir.get(found.key)?.get(found.pageId);
      if (!found || !on) return {};
      const { list, at } = this.railPages(found.key);
      const i = at.get(found.pageId)!;
      const result: RailContinuation = {};
      const before = list[i - 1], after = list[i + 1];
      const dir = this.railDir.get(found.key)!;
      if (before && outer(on, 'left').id === railId) { const r = outer(dir.get(before)!, 'right'); result.left = railEnd(before, r, r.x2); }
      if (after && outer(on, 'right').id === railId) { const r = outer(dir.get(after)!, 'left'); result.right = railEnd(after, r, r.x1); }
      return result;
    };
    const rail = (pageId: Id, railId: Id): ProjectRail | undefined => {
      const row = pages.get(pageId)?.rails.find((r) => r.id === railId);
      return row && { ...row, pageId };
    };
    const designation = (deviceId: Id) => {
      const device = devices.get(deviceId);
      const location = device && index.locations.get(device.locationId);
      return device ? `${(location && index.plants.get(location.plantId)?.tag.value) ?? ''}${location?.tag.value ?? ''}${device.tag.value}` : '?';
    };
    const tagOf = (l: Located) => devices.get(l.placement.d ?? '')?.tag.value;
    const terminalOf = (l: Located) => { const t = l.placement.t ? terminals.get(l.placement.t) : undefined; return t && !t.deleted ? t : undefined; };
    const pinName = (l: Located, pin: string) => l.placement.pn?.[pin] ?? terminalOf(l)?.number.value ?? l.symbol?.pins.find((p) => p.id === pin)?.name ?? pin;
    const endName = (l: Located, pin: string) => `${tagOf(l) ?? l.symbol?.name ?? '?'}:${pinName(l, pin)}`;
    const wiresAt = (l: Located, pin: string): WireEnd[] => {
      const entry = pages.get(l.pageId)!;
      return (entry.wires.get(wireKey(l.placement.id, pin)) ?? []).map((w) =>
        (w.to === -2 ? { far: undefined, farPin: '', rail: w.toPin, number: w.n, core: w.core } : { far: entry.list[w.to], farPin: w.toPin, number: w.n, core: w.core }));
    };
    const stripCache = () => {
      if (this.strips?.terminals !== terminals) {
        const byStrip = new Map<Id, ProjectTerminal[]>();
        for (const t of terminals.values()) if (!t.deleted) { const list = byStrip.get(t.stripId); if (list) list.push(t); else byStrip.set(t.stripId, [t]); }
        for (const list of byStrip.values()) list.sort(byOrder);
        this.strips = { terminals, byStrip };
      }
      return this.strips.byStrip;
    };
    let cores: Map<Id, CoreUse[]> | null = null;
    const coreUses = () => {
      if (!cores) {
        cores = new Map();
        for (const pageId of ordered) {
          const entry = pages.get(pageId)!;
          for (const [coreId, connectionId] of entry.extract.c) {
            const use = { pageId, locationId: entry.locationId, connectionId };
            const list = cores.get(coreId);
            if (list) list.push(use); else cores.set(coreId, [use]);
          }
        }
      }
      return cores;
    };

    const railTargets = (at: Located, pin: string, railId: Id): WireGoal[] => {
      const row = rail(at.pageId, railId);
      if (!row) return [];
      const potential = index.potentials.get(row.potentialId);
      if (potential?.tap !== 'loop') return [{ label: potential?.name.value ?? '?' }];
      const mine = (t: RailTap) => t.at.placement.id === at.placement.id && t.pin === pin;
      const others = row.taps.filter((t) => !mine(t));
      const next = continuation(railId);
      const goals: WireGoal[] = [];
      for (const own of row.taps.filter(mine)) {
        const left = others.filter((t) => t.x < own.x).at(-1)?.x, right = others.find((t) => t.x > own.x)?.x;
        for (const t of others) if (t.x === own.x || t.x === left || t.x === right) goals.push({ at: t.at, pin: t.pin });
        if (left === undefined && next.left) goals.push({ next: next.left });
        if (right === undefined && next.right) goals.push({ next: next.right });
      }
      return goals;
    };
    const goalsAt = (at: Located, pin: string): WireGoal[] =>
      wiresAt(at, pin).flatMap((w) => (w.rail ? railTargets(at, pin, w.rail) : w.far ? [{ at: w.far, pin: w.farPin }] : []));
    const behind = (at: Located) => (at.symbol?.pins ?? []).flatMap((p) => goalsAt(at, p.id));
    const goalLabel: Project['goalLabel'] = (fromPage, goal) =>
      ('next' in goal ? `→ ${qualify(fromPage, goal.next.pageId, goal.next.text)}` : goal.label);

    // Klemme und Ader am Ziel, damit der Verweis im Einzeldruck eines Schranks verständlich bleibt.
    const targetDetail = (target: Located, fromPage: Id) => {
      const parts: string[] = [];
      const entry = pages.get(target.pageId)!;
      for (const pin of target.symbol?.pins ?? []) for (const w of entry.wires.get(wireKey(target.placement.id, pin.id)) ?? []) {
        const far = entry.list[w.to];
        if (far?.placement.d) parts.push(endName(far, w.toPin));
        if (w.to === -2) for (const goal of railTargets(target, pin.id, w.toPin)) {
          if (!('at' in goal)) parts.push(goalLabel(fromPage, goal));
          else if (goal.at.placement.d) parts.push(endName(goal.at, goal.pin));
        }
        if (w.n) parts.push(`Ader ${w.n}`);
        const core = index.cores.get(w.core);
        if (core && !core.deleted) parts.push(`${index.cables.get(core.cableId)?.tag.value ?? '?'}/${core.name.value}`);
      }
      return [...new Set(parts)].join(' ');
    };

    /** Abbruchstellen sind keine Anschlüsse: Statt ihrer zählt, was dahinter angeschlossen ist. */
    const coreEnds = (coreId: Id) => {
      const ends = new Map<string, CoreEnd>();
      const add = (name: string, at: Located, label?: boolean) => ends.set(`${at.locationId} ${name}`, { name, locationId: at.locationId, pageId: at.pageId, ...(label ? { label } : {}) });
      for (const pageId of new Set((coreUses().get(coreId) ?? []).map((u) => u.pageId))) for (const l of pages.get(pageId)!.list) for (const pin of l.symbol?.pins ?? []) {
        if (!wiresAt(l, pin.id).some((w) => w.core === coreId)) continue;
        if (fn(l) !== 'link') { add(endName(l, pin.id), l); continue; }
        const ref = parseRef(l.placement.r ?? '');
        const linked = ref.type === 'link' ? where.get(ref.placementId) : undefined;
        for (const other of new Set([...(linked ? [linked] : []), ...(incoming(l.placement.id) ?? [])])) {
          const goals = behind(other);
          // Von der Seite der Schiene aus gelesen: Den Schrank setzt die Kabelliste selbst davor.
          for (const goal of goals) if ('at' in goal) add(endName(goal.at, goal.pin), goal.at); else add(goalLabel(other.pageId, goal), other, true);
          if (!goals.length) add(`→ ${refText(l.pageId, other)}`, other);
        }
        if (ref.type === 'text') add(`→ ${ref.text} (ungeprüft)`, l);
      }
      return [...ends.values()];
    };
    const annotationCache = new Map<Id, Annotation[] | undefined>();
    const annotationsOf = (l: Located): Annotation[] => {
      const list: Annotation[] = [];
      const annotate = (key: string, offset: Pt, text: string, kind: Annotation['kind'], options: { anchor?: 'start' | 'end'; rotate?: boolean; jump?: Annotation['jump'] } = {}) => {
        const [dx, dy] = options.rotate ? transform(offset, l.placement.rot as 0, l.placement.mirror) : offset;
        // Mehrere Zeilen desselben Ankers stehen untereinander.
        const row = list.filter((a) => a.shape.anchor === (options.anchor ?? 'start')).length;
        list.push({ kind, key, ...(options.jump ? { jump: options.jump } : {}), shape: { t: 'text', at: [l.placement.x + dx, l.placement.y + dy + row * 300], text, size: 220, anchor: options.anchor ?? 'start', ...(options.jump ? { to: options.jump.pageId } : {}) } });
      };
      /** Beschriftung einer Abbruchstelle: zeigt der Pfeil nach oben oder unten, läuft sie in einer Spalte mit. */
      const annotateLink = (key: string, text: string, kind: Annotation['kind'], jump?: Annotation['jump']) => {
        if (l.placement.rot === 90 || l.placement.rot === 270) { annotate(key, [250, -250], text, kind, { rotate: true, ...(jump ? { jump } : {}) }); return; }
        const up = l.placement.rot === 0;
        const used = list.reduce((sum, a) => sum + (a.shape.vertical ? a.shape.text.length * 125 + 200 : 0), 0);
        list.push({ kind, key, ...(jump ? { jump } : {}), shape: { t: 'text', at: [l.placement.x + 80, l.placement.y + (up ? -1 : 1) * (450 + used)], text, size: 220, anchor: up ? 'start' : 'end', vertical: true, ...(jump ? { to: jump.pageId } : {}) } });
      };
      const jumpTo = (t: Located) => ({ pageId: t.pageId, placementId: t.placement.id });
      const ref = parseRef(l.placement.r ?? '');
      if (fn(l) === 'link') {
        const name = l.placement.p ? index.potentials.get(l.placement.p) : undefined;
        if (name && !name.deleted) annotateLink('potential', name.name.value, 'info');
        const target = ref.type === 'link' ? where.get(ref.placementId) : undefined;
        const targets = [...(target ? [target] : []), ...(incoming(l.placement.id) ?? []).filter((s) => s.placement.id !== target?.placement.id)];
        for (const t of targets) annotateLink(`ref:${t.placement.id}`, `→ ${refText(l.pageId, t)}${t.locationId !== l.locationId ? ` ${targetDetail(t, l.pageId)}`.trimEnd() : ''}`, 'ref', jumpTo(t));
      }
      if (ref.type === 'text') {
        const note = `→ ${ref.text} (ungeprüft)`;
        if (fn(l) === 'link') annotateLink('note', note, 'unchecked'); else annotate('note', [250, 500], note, 'unchecked');
      }
      // Kontaktspiegel unter der Spule, Rückverweis am Kontakt.
      const group = l.placement.d ? byDeviceGet(l.placement.d) : undefined;
      const coil = group?.find((x) => fn(x) === 'coil');
      if (group && coil) {
        // Ein Gerätekasten mit Kanälen trägt den Spiegel links, unter seinem Kennzeichen.
        const tagAt = isChannelCarrier(l.placement.s) ? l.symbol?.tagAt?.at : undefined;
        const at: Pt = tagAt ? [tagAt[0], tagAt[1] + 500] : [-150, 1100];
        if (coil.placement.id === l.placement.id) for (const contact of group.filter((x) => fn(x) === 'contact')) {
          // Ein Kanal mit nur einem Anschluss hat einen leeren zweiten Namen.
          // Hilfskontakte nach Funktionsziffer (Wechsler 11/12/14), sonst in der Reihenfolge der Symbolanschlüsse.
          const digits = contactDigits(contact.placement.s);
          const order = digits ? Object.keys(digits).sort((x, y) => digits[x]! - digits[y]!) : (contact.symbol?.pins ?? []).map((p) => p.id);
          const pins = [...new Set(order.map((id) => pinName(contact, id)).filter(Boolean))];
          annotate(`mirror:${contact.placement.id}`, at, `${pins.length > 3 ? `${pins[0]}…${pins.at(-1)}` : pins.join('/')}  ${refText(l.pageId, contact)}`, 'ref', { anchor: 'end', jump: jumpTo(contact) });
        }
        else if (fn(l) === 'contact') annotate('coil', [-350, 300], `(${refText(l.pageId, coil)})`, 'ref', { anchor: 'end', jump: jumpTo(coil) });
      }
      // Klemmenblock: Kennzeichen links vom ersten Kästchen, Zweck der Leiste mittig darunter.
      if (isBlockBox(l.placement.s) && l.placement.d) {
        const mates = (byDeviceGet(l.placement.d) ?? []).filter((x) => x.pageId === l.pageId && isBlockBox(x.placement.s));
        const group = blockGroups(mates, () => 0, (x): Pt => [x.placement.x, x.placement.y]).find((g) => g.includes(l));
        if (group && group[0] === l) {
          const strip = devices.get(l.placement.d);
          const [first, last] = [l.placement, group.at(-1)!.placement];
          const text = (at: Pt, value: string, key: string, size: number, anchor: 'end' | 'middle'): Annotation => ({ kind: 'info', key, shape: { t: 'text', at, text: value, size, anchor } });
          if (strip?.tag.value) list.push(text([first.x - 400, first.y + 100], strip.tag.value, 'tag', 300, 'end'));
          const purpose = strip?.data?.purpose?.value?.trim();
          // Grundlinie 4,25 mm unter dem Kästchen: Kästchen mit Anschlüssen bei ±5 mm (alt) sind 7,5 mm hoch, mit ±2,5 mm 5 mm.
          const reach = Math.max(0, ...(l.symbol?.pins ?? []).map((p) => Math.abs(p.y)));
          const below = (reach > 250 ? 375 : 250) + 425;
          if (purpose) list.push(text([(first.x + last.x) / 2, Math.max(...group.map((x) => x.placement.y)) + below], purpose, 'purpose', 220, 'middle'));
        }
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
      const occupied = new Map<string, number>();
      for (const pageId of ordered) {
        const entry = pages.get(pageId)!;
        for (const { code, located: l, pin } of entry.local) issue(code, 'placements', l.placement.id, [endName(l, pin)], { pageId, field: pin });
        for (const r of entry.rails) if (index.potentials.get(r.potentialId)?.deleted !== false) issue('rail-potential', 'rails', r.id, [], { pageId });
        for (const l of entry.terminals) {
          if (!terminalOf(l)) issue('terminal-missing', 'placements', l.placement.id, [tagOf(l) ?? l.symbol!.name], { pageId });
          for (const pin of l.symbol!.pins) {
            const key = wireKey(l.placement.id, pin.id);
            const count = entry.multi.get(key) ?? (entry.wires.has(key) ? 1 : 0);
            // Über alle Darstellungen derselben Klemme gezählt.
            const slot = `${terminalOf(l)?.id ?? l.placement.id}:${pin.id}`;
            const before = occupied.get(slot) ?? 0;
            if (before <= MAX_WIRES && before + count > MAX_WIRES) issue('terminal-busy', 'placements', l.placement.id, [endName(l, pin.id)], { pageId, field: pin.id });
            occupied.set(slot, before + count);
          }
        }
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
      }
      // Netze über Seiten hinweg. Angesehen werden nur Netzteile, die verbinden oder widersprechen; Teile nur am Potenzial
      // ihrer Schienen zählen über `plainDir` mit.
      const live = (potential: Id) => index.potentials.get(potential)?.deleted === false;
      const parts = [...this.netPages].sort((a, b) => rank.get(a)! - rank.get(b)!).flatMap((pageId) => pages.get(pageId)!.parts.map((part) => ({ part, pageId })));
      const parent = parts.map((_, i) => i);
      const find = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!; return i; };
      const union = (a: number, b: number) => { const [x, y] = [find(a), find(b)]; if (x !== y) parent[x] = y; };
      const owner = new Map<string, number>();
      const join = (key: string, i: number) => { const known = owner.get(key); if (known === undefined) owner.set(key, i); else union(i, known); };
      for (const [i, { part }] of parts.entries()) {
        // Darstellungen derselben Klemme, gebrückte Klemmen und alle Schienen eines Potenzials in einem Schrank sind ein Netz.
        for (const l of part.members) {
          join(`m:${l.placement.id}`, i);
          const t = terminalOf(l);
          if (t) { join(`t:${t.id}`, i); if (t.bridge) join(`b:${t.stripId}:${t.bridge}`, i); }
        }
        for (const key of part.rails) join(`r:${key}`, i);
      }
      // Verknüpfte Abbruchstellen.
      for (const [target, sources] of incomingAt) {
        const to = owner.get(`m:${target}`);
        const l = where.get(target);
        if (to === undefined || !l || fn(l) !== 'link') continue;
        for (const [source, s] of sources) { const from = owner.get(`m:${source}`); if (from !== undefined && fn(s) === 'link') union(from, to); }
      }
      type Placed = NetEntry & { pageId: Id };
      const before = (a: Placed, b: Placed) => rank.get(a.pageId)! - rank.get(b.pageId)! || a.seq - b.seq;
      const nets = new Map<number, { entries: Placed[]; rails: Set<string> }>();
      for (const [i, { part, pageId }] of parts.entries()) {
        const root = find(i);
        let net = nets.get(root);
        if (!net) nets.set(root, (net = { entries: [], rails: new Set() }));
        for (const e of part.entries) if (live(e.potential)) net.entries.push({ ...e, pageId });
        for (const key of part.rails) net.rails.add(key);
      }
      const contradictions: { first: Placed; names: Id[] }[] = [];
      for (const { entries, rails } of nets.values()) {
        // Ein Teil an einer Schiene trägt deren Potenzial selbst; die übrigen Teile dort bestimmen nur den Ort der Meldung.
        const names = new Set(entries.map((e) => e.potential));
        if (names.size < 2) continue;
        const plain: Placed[] = [];
        for (const key of rails) {
          const on = this.plainDir.get(key);
          if (on && live(on.values().next().value!.potential)) plain.push(...[...on].map(([pageId, e]) => ({ ...e, pageId })));
        }
        const first = [...entries, ...plain].reduce((a, b) => (before(b, a) < 0 ? b : a));
        contradictions.push({ first, names: [...names] });
      }
      // Gemeldet am ersten Eintrag des Netzes, in Blattreihenfolge.
      for (const { first, names } of contradictions.sort((a, b) => before(a.first, b.first)))
        issue('potentials', first.kind, first.entity, names.map((n) => index.potentials.get(n)!.name.value).sort(), { pageId: first.pageId });
      // Doppelte Kennzeichen je Schrank, Konflikte. Nur gezeichnete Betriebsmittel zählen.
      const pageOf = (id: Id) => byDeviceGet(id)![0]!.pageId;
      const { conflicts, groups } = this.deviceCandidates(devices);
      for (const d of conflicts) if (devicePages.has(d.id)) issue('conflict', 'devices', d.id, d.tag.candidates.map((c) => c.v), { field: 'tag', pageId: pageOf(d.id) });
      for (const group of groups) {
        const drawn = group.filter((d) => devicePages.has(d.id));
        if (drawn.length > 1) for (const d of drawn) issue('duplicate', 'devices', d.id, [d.tag.value], { field: 'tag', pageId: pageOf(d.id), overridden: Boolean(d.tag.candidates[0]?.reason) });
      }
      // Doppelte Anschlussnummern je Gerät; nur Geräte mit Hilfskontakten werden angesehen.
      for (const d of this.contactDirty) {
        const group = byDeviceGet(d) ?? [];
        const carrier = group.find((l) => isChannelCarrier(l.placement.s) && channelsOf(l.symbol).length > 0);
        const found = contactDuplicates(group.filter(isContact), channelsOf(carrier?.symbol));
        if (found) this.contactFound.set(d, found); else this.contactFound.delete(d);
      }
      this.contactDirty.clear();
      // In Blattreihenfolge, damit die Reihenfolge nicht davon abhängt, wann ein Doppel entstand.
      for (const found of [...this.contactFound.values()].sort((a, b) => position(a.at, b.at)))
        issue('contact-duplicate', 'placements', found.at.placement.id, [tagOf(found.at) ?? '?', ...found.names], { pageId: found.at.pageId });
      const numbers = this.terminalCandidates(terminals);
      const stripPage = (t: ProjectTerminal) => { const l = byDeviceGet(t.stripId)?.find((x) => x.placement.t === t.id); return l ? { pageId: l.pageId } : {}; };
      for (const t of numbers.conflicts) issue('conflict', 'terminals', t.id, t.number.candidates.map((c) => c.v), { field: 'number', ...stripPage(t) });
      for (const group of numbers.groups) for (const t of group)
        issue('duplicate', 'terminals', t.id, [`${devices.get(t.stripId)?.tag.value ?? '?'}:${t.number.value}`], { field: 'number', overridden: Boolean(t.number.candidates[0]?.reason), ...stripPage(t) });
      for (const [coreId, uses] of coreUses()) {
        const core = index.cores.get(coreId);
        const first = uses[0]!;
        const locations = uses.map((u) => u.locationId);
        if (!core || core.deleted) issue('core-missing', 'connections', first.connectionId, [], { pageId: first.pageId });
        // Eine Ader hat zwei Enden: höchstens einmal je Schrank und in höchstens zwei Schränken.
        else if (new Set(locations).size !== locations.length || locations.length > 2)
          issue('core-busy', 'connections', first.connectionId, [`${index.cables.get(core.cableId)?.tag.value ?? '?'}/${core.name.value}`], { pageId: first.pageId });
      }
      for (const cable of index.cables.values()) if (!cable.deleted && cable.tag.conflict) issue('conflict', 'cables', cable.id, cable.tag.candidates.map((c) => c.v), { field: 'tag' });
      return issues;
    };

    return {
      index, devices, terminals, wiresAt, endName, coreUse: (id) => coreUses().get(id) ?? [],
      coreEnds, railTargets, behind, goalLabel,
      strip: (id) => stripCache().get(id) ?? [], strips: () => [...stripCache().keys()].flatMap((id) => { const d = devices.get(id); return d && !d.deleted ? [d] : []; }),
      placements, byDevice, incoming: { get: incoming }, annotations, refText, pageRef, continuation, rail, designation,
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

/**
 * Auswahl an Betriebsmitteln für eine Darstellung: alle gezeichneten, die zur Suche passen (Bezeichnung, Verwendungszweck
 * oder der angezeigte Eintrag «Bezeichnung · Zweck»), sortiert und erst dann auf `limit` gekürzt. Das aktuelle bleibt immer
 * dabei. `total`: wie viele ausser dem aktuellen passen.
 */
export function deviceChoices(project: Project, current: Id, query: string, limit: number): { list: ProjectDevice[]; total: number } {
  const needle = query.trim().toLowerCase();
  const option = (id: Id) => T.deviceOption(project.designation(id), project.devices.get(id)?.data?.purpose?.value);
  const label = new Map<Id, string>();
  const name = (id: Id) => { let v = label.get(id); if (v === undefined) label.set(id, (v = project.designation(id))); return v; };
  const sort = (a: ProjectDevice, b: ProjectDevice) => name(a.id).localeCompare(name(b.id), 'de-CH', { numeric: true });
  const matching = [...project.devices.values()].filter((d) => d.id !== current && !d.deleted && project.byDevice.has(d.id)
    && (!needle || [name(d.id), d.data?.purpose?.value, option(d.id)].some((t) => t?.toLowerCase().includes(needle)))).sort(sort);
  const own = project.devices.get(current);
  return { list: [...(own ? [own] : []), ...matching.slice(0, limit)].sort(sort), total: matching.length };
}

export const sortedPotentials = (index: ProjectIndex) => [...index.potentials.values()].filter((p) => !p.deleted).sort(byOrder);
