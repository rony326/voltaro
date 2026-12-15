/**
 * Schrittweise Auswertung des Projekts (Teil von `refs.ts`): je Seite aufgebaut und behalten, projektweit in den Teilen
 * unter `refs/` zusammengesetzt.
 */
import { checkIndex, type CheckIssue } from '../checks';
import { channelsOf } from '../channels';
import { contactDuplicates, isContact } from '../contacts';
import type { PageFormat, PageScale } from '../entities';
import type { Id } from '../ids';
import { buildTree, byOrder, type ProjectIndex } from '../index-doc';
import { MAX_WIRES, pathAt, pathCount } from '../page';
import { isChannelCarrier, symbolFunction, type SymbolDef } from '../symbols';
import { annotationViews } from './annotations';
import { viewContext } from './context';
import type { PageExtract } from './extract';
import { collectIssues } from './issues';
import { railViews } from './rails';
import {
  parseRef, railKey, wireKey, type LocalIssue, type Located, type NetEntry, type NetPart, type PageEntry, type Project, type ProjectDevice,
  type ProjectTerminal, type RailRow, type ResolveInput, type Wire,
} from './types';
import { wireViews } from './wires';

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
      if (old && old.extract === extract && old.locationId === page.locationId && old.format === page.format && old.paths === paths && old.scale === page.scale && old.symbolCount === symbols.size) continue;
      if (old) this.remove(pageId, old);
      this.add(pageId, this.build(pageId, page.locationId, page.format, paths, page.scale, extract, symbols));
      this.rebuilt++;
    }
    for (const [pageId, entry] of this.pages) if (!live.has(pageId)) this.remove(pageId, entry);
    // Keine neue Seite kam hinzu: Bei gleicher Anzahl ist die geordnete Liste noch gültig.
    for (const key of this.railTouched) if (this.railSorted.get(key)?.length !== (this.railDir.get(key)?.size ?? 0)) this.railSorted.delete(key);
    this.railTouched.clear();
    return this.view(input);
  }

  private build(pageId: Id, locationId: Id, format: PageFormat, paths: number, scale: PageScale, extract: PageExtract, symbols: Map<string, SymbolDef>): PageEntry {
    // Rahmen und Pfadspalten wachsen mit dem Massstab der Seite (Front): Der Pfad richtet sich nach den gezeichneten Spalten.
    const list: Located[] = extract.p.map((e) => ({
      pageId, locationId, path: pathAt(e[3] / scale, format, paths), symbol: symbols.get(e[1]),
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
      extract, locationId, format, paths, scale, symbolCount: symbols.size, list, wires, local, parts, plain,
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

  /** Prüfungen der Struktur, je Stand des Index einmal. */
  private indexChecks(index: ProjectIndex): CheckIssue[] {
    if (this.indexIssues?.index !== index) this.indexIssues = { index, issues: checkIndex(index) };
    return this.indexIssues.issues;
  }

  /** Doppelte Anschlussnummern je Gerät; neu bestimmt nur für Geräte, deren Kontakte sich geändert haben. */
  private duplicateContacts(byDevice: (deviceId: Id) => Located[] | undefined): { at: Located; names: string[] }[] {
    for (const d of this.contactDirty) {
      const group = byDevice(d) ?? [];
      const carrier = group.find((l) => isChannelCarrier(l.placement.s) && channelsOf(l.symbol).length > 0);
      const found = contactDuplicates(group.filter(isContact), channelsOf(carrier?.symbol));
      if (found) this.contactFound.set(d, found); else this.contactFound.delete(d);
    }
    this.contactDirty.clear();
    return [...this.contactFound.values()];
  }

  /** Lebende Klemmen je Leiste in Reihenfolge; neu bestimmt, wenn eine andere Sammlung übergeben wird. */
  private stripCache(terminals: Map<Id, ProjectTerminal>): Map<Id, ProjectTerminal[]> {
    if (this.strips?.terminals !== terminals) {
      const byStrip = new Map<Id, ProjectTerminal[]>();
      for (const t of terminals.values()) if (!t.deleted) { const list = byStrip.get(t.stripId); if (list) list.push(t); else byStrip.set(t.stripId, [t]); }
      for (const list of byStrip.values()) list.sort(byOrder);
      this.strips = { terminals, byStrip };
    }
    return this.strips.byStrip;
  }

  private view(input: ResolveInput): Project {
    const v = viewContext({
      pages: this.pages, where: this.where, devicePages: this.devicePages, incomingAt: this.incomingAt, order: this.order,
      railPage: this.railPage, railDir: this.railDir, railPages: (key) => this.railPages(key), plainDir: this.plainDir, netPages: this.netPages,
      indexChecks: (index) => this.indexChecks(index), contactDuplicates: (byDevice) => this.duplicateContacts(byDevice),
      deviceCandidates: (devices) => this.deviceCandidates(devices), terminalCandidates: (terminals) => this.terminalCandidates(terminals),
    }, input);
    const rails = railViews(v), wires = wireViews(v, rails);
    const annotations = annotationViews(v, rails, wires);
    const { index, devices, terminals, ordered, pages } = v;
    let issueCache: CheckIssue[] | null = null;
    return {
      index, devices, terminals, wiresAt: wires.wiresAt, endName: v.endName, coreUse: (id) => wires.coreUses().get(id) ?? [],
      coreEnds: wires.coreEnds, potentialUses: wires.potentialUses, terminalPurpose: wires.terminalPurpose, blockPurpose: wires.blockPurpose, railTargets: rails.railTargets, behind: wires.behind, goalLabel: wires.goalLabel,
      strip: (id) => this.stripCache(terminals).get(id) ?? [], strips: () => [...this.stripCache(terminals).keys()].flatMap((id) => { const d = devices.get(id); return d && !d.deleted ? [d] : []; }),
      placements: v.placements, byDevice: v.byDevice, incoming: { get: v.incoming }, annotations, refText: v.refText, pageRef: v.pageRef,
      continuation: rails.continuation, rail: rails.rail, designation: v.designation,
      links: () => ordered.flatMap((id) => pages.get(id)!.links),
      get issues() { return (issueCache ??= collectIssues(v, wires)); },
    };
  }
}

export const resolveProject = (input: ResolveInput): Project => new ProjectResolver().resolve(input);
