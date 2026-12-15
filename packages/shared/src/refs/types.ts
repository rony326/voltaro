/** Gemeinsame Typen und kleine Hilfen der projektweiten Auswertung (Teil von `refs.ts`). */
import type * as Y from 'yjs';
import type { CheckIssue } from '../checks';
import type { EntityKind, PageFormat, PageScale, PurposeSide } from '../entities';
import type { Id } from '../ids';
import type { ProjectIndex } from '../index-doc';
import type { Device } from '../page';
import type { Shape, SymbolDef } from '../symbols';
import type { Terminal } from '../terminals';
import type { PageExtract } from './extract';

export const linkValue = (pageId: Id, placementId: Id) => `@${pageId}/${placementId}`;
export function parseRef(value: string): { type: 'none' } | { type: 'link'; pageId: Id; placementId: Id } | { type: 'text'; text: string } {
  const match = /^@([0-9a-f-]{36})\/([0-9a-f-]{36})$/.exec(value);
  if (match) return { type: 'link', pageId: match[1]!, placementId: match[2]! };
  return value ? { type: 'text', text: value } : { type: 'none' };
}

export interface Located {
  pageId: Id; locationId: Id; path: number; symbol: SymbolDef | undefined;
  placement: { id: Id; s: string; d: Id | null; x: number; y: number; rot: number; mirror: boolean; p?: string | undefined; r?: string | undefined; rc?: string[] | undefined; pn?: Record<string, string> | undefined; pf?: string[] | undefined; t?: string | undefined; pa?: PurposeSide | undefined; pb?: 'top' | undefined };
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
/** Stelle, an der ein Potenzial gesetzt ist: an einem Symbol, einer Leitung oder einer Schiene. */
export interface PotentialUse { pageId: Id; kind: 'placements' | 'connections' | 'rails'; id: Id }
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

export interface Lookup<V> { get(id: Id): V | undefined; has(id: Id): boolean; values(): IterableIterator<V> }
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
   * Verwendungszweck einer Klemme: der eigene (von Hand gesetzt), sonst der des Schutzorgans, an dem sie über die Leitung hängt
   * (`derived`). Mehrere verschiedene in Blattreihenfolge, mit « / » getrennt.
   */
  terminalPurpose: (terminalId: Id) => { text: string; derived: boolean };
  /** Übernommener Zweck eines Klemmenblocks: die Zwecke seiner Klemmen in Reihenfolge, gleiche einmal, mit « / » getrennt. */
  blockPurpose: (terminalIds: Id[]) => string;
  /** Stellen eines Potenzials in Blattreihenfolge, je Element einmal. */
  potentialUses: (potentialId: Id) => PotentialUse[];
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

// Intern: nur innerhalb von `refs/` verwendet, `refs.ts` reicht es nicht weiter.

export interface Wire { to: number; toPin: string; n: string; core: string }
export interface RailRow { id: Id; potentialId: Id; x1: number; x2: number; taps: RailTap[] }
/** Schienen eines Potenzials in einem Schrank, je Seite. */
export const railKey = (locationId: Id, potentialId: Id) => `${locationId}|${potentialId}`;
export interface LocalIssue { code: 'pin-open' | 'pin-full'; located: Located; pin: string }
/** Potenzial in einem Netz; `seq`: Platz in der Reihenfolge der Seite (Netz, dann Eintrag). */
export interface NetEntry { potential: Id; kind: EntityKind; entity: Id; seq: number }
/**
 * Netze einer Seite, die über Element oder Schiene zusammenhängen. `members`: Abbruchstellen und Klemmen, über die
 * das Netz andere Seiten erreichen kann; `rails`: Schlüssel der Schienen (Schrank und Potenzial).
 */
export interface NetPart { entries: NetEntry[]; members: Located[]; rails: string[] }
export interface PageEntry {
  extract: PageExtract; locationId: Id; format: PageFormat; paths: number;
  /** Massstab der Seite; die Pfade liegen auf den mit ihm vergrösserten Spalten. */
  scale: PageScale; symbolCount: number;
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
export const NO_TERMINALS = new Map<Id, ProjectTerminal>();
export const wireKey = (placementId: Id, pin: string) => `${placementId}:${pin}`;
