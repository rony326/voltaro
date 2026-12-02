/** Projektweite Prüfungen einer Auswertung (Teil von `refs.ts`). */
import type { CheckCode, CheckIssue } from '../checks';
import type { EntityKind } from '../entities';
import type { Id } from '../ids';
import { MAX_WIRES } from '../page';
import type { ViewContext } from './context';
import type { WireViews } from './wires';
import { parseRef, wireKey, type NetEntry, type ProjectTerminal } from './types';

/** Alle Hinweise des Projekts: Struktur, je Seite, Netze über Seiten hinweg, Kennzeichen, Anschlussnummern, Klemmen, Adern. */
export function collectIssues(view: ViewContext, { coreUses }: WireViews): CheckIssue[] {
  const { pages, index, devices, terminals, ordered, rank, where, incomingAt, devicePages, position, fn, byDeviceGet, refText, tagOf, terminalOf, endName } = view;
  const issues: CheckIssue[] = [...view.indexChecks(index)];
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
  const parts = [...view.netPages].sort((a, b) => rank.get(a)! - rank.get(b)!).flatMap((pageId) => pages.get(pageId)!.parts.map((part) => ({ part, pageId })));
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
      const on = view.plainDir.get(key);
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
  const { conflicts, groups } = view.deviceCandidates(devices);
  for (const d of conflicts) if (devicePages.has(d.id)) issue('conflict', 'devices', d.id, d.tag.candidates.map((c) => c.v), { field: 'tag', pageId: pageOf(d.id) });
  for (const group of groups) {
    const drawn = group.filter((d) => devicePages.has(d.id));
    if (drawn.length > 1) for (const d of drawn) issue('duplicate', 'devices', d.id, [d.tag.value], { field: 'tag', pageId: pageOf(d.id), overridden: Boolean(d.tag.candidates[0]?.reason) });
  }
  // Doppelte Anschlussnummern je Gerät; nur Geräte mit Hilfskontakten werden angesehen.
  // In Blattreihenfolge, damit die Reihenfolge nicht davon abhängt, wann ein Doppel entstand.
  for (const found of view.contactDuplicates(byDeviceGet).sort((a, b) => position(a.at, b.at)))
    issue('contact-duplicate', 'placements', found.at.placement.id, [tagOf(found.at) ?? '?', ...found.names], { pageId: found.at.pageId });
  const numbers = view.terminalCandidates(terminals);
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
}
