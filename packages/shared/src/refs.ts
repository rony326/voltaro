import type * as Y from 'yjs';
import { z } from 'zod';
import { byOrder, buildTree, type ProjectIndex } from './index-doc';
import { checkIndex, type CheckCode, type CheckIssue } from './checks';
import { endpoint, type EntityKind } from './entities';
import { transform, type Pt } from './geometry';
import type { Id } from './ids';
import { schemeFor, suggestTag } from './naming';
import { endpointKey, pathAt, pathCount, type Device, type Endpoint, type PageModel } from './page';
import type { Shape, SymbolDef } from './symbols';
import { symbolLetter } from './fragment';

export type SymbolFunction = 'coil' | 'contact' | 'link' | 'terminal' | 'other';
const FUNCTIONS: Record<string, SymbolFunction> = {
  'basis:schuetz-spule': 'coil', 'basis:relais-spule': 'coil', 'basis:hauptkontakte-3p': 'contact', 'basis:schliesser': 'contact', 'basis:oeffner': 'contact',
  'basis:wechsler': 'contact', 'basis:abbruch': 'link', 'basis:klemme': 'terminal',
};
export const symbolFunction = (symbol: SymbolDef | undefined): SymbolFunction => (symbol && FUNCTIONS[symbol.id]) || 'other';

/** Wird erhöht, wenn sich der Aufbau der Auszüge ändert: Der Server baut sie dann neu. */
export const EXTRACT_VERSION = 1;
const id = z.string().max(64);
export const extractSchema = z.object({
  placements: z.array(z.object({
    id, s: z.string(), d: id.nullish(), x: z.number(), y: z.number(), rot: z.number(), mirror: z.boolean(), p: id.nullish(),
    r: z.string().optional(), rc: z.array(z.string()).optional(), pn: z.record(z.string(), z.string()).optional(),
  })),
  connections: z.array(z.object({ id, a: endpoint, b: endpoint, n: z.string(), p: id.nullish() })),
});
export type PageExtract = z.infer<typeof extractSchema>;
export type ExtractPlacement = PageExtract['placements'][number];

/** Alles, was andere Seiten über eine Seite wissen müssen. */
export function extractPage(model: PageModel): PageExtract {
  return {
    placements: [...model.placements.values()].map((p) => ({
      id: p.id, s: p.symbol, d: p.deviceId, x: p.pos[0], y: p.pos[1], rot: p.rot, mirror: p.mirror,
      ...(p.potentialId ? { p: p.potentialId } : {}), ...(p.ref?.value ? { r: p.ref.value } : {}),
      ...(p.ref?.conflict ? { rc: p.ref.candidates.map((c) => c.v) } : {}),
      ...(p.pinNames && Object.keys(p.pinNames).length ? { pn: Object.fromEntries(Object.entries(p.pinNames).map(([k, v]) => [k, v.value])) } : {}),
    })),
    connections: [...model.connections.values()].map((c) => ({ id: c.id, a: c.a, b: c.b, n: c.number.value, ...(c.potentialId ? { p: c.potentialId } : {}) })),
  };
}

export const readExtracts = (derived: Y.Doc): Map<Id, PageExtract> =>
  new Map([...derived.getMap('pages')].flatMap(([pageId, raw]) => { const parsed = extractSchema.safeParse(raw); return parsed.success ? [[pageId, parsed.data] as const] : []; }));

export const linkValue = (pageId: Id, placementId: Id) => `@${pageId}/${placementId}`;
export function parseRef(value: string): { type: 'none' } | { type: 'link'; pageId: Id; placementId: Id } | { type: 'text'; text: string } {
  const match = /^@([0-9a-f-]{36})\/([0-9a-f-]{36})$/.exec(value);
  if (match) return { type: 'link', pageId: match[1]!, placementId: match[2]! };
  return value ? { type: 'text', text: value } : { type: 'none' };
}

export interface Located { pageId: Id; locationId: Id; path: number; placement: ExtractPlacement; symbol: SymbolDef | undefined }
export interface ProjectDevice extends Device { locationId: Id }
export interface Annotation { shape: Extract<Shape, { t: 'text' }>; jump?: { pageId: Id; placementId: Id }; kind: 'ref' | 'unchecked' | 'info' }

export interface ResolveInput {
  indexDoc: Y.Doc; index: ProjectIndex; symbols: Map<string, SymbolDef>; devices: Map<Id, ProjectDevice>; extracts: Map<Id, PageExtract>;
}

export interface Project {
  index: ProjectIndex; devices: Map<Id, ProjectDevice>;
  /** Alle Symbole der lebenden Seiten, in Blattreihenfolge. */
  placements: Map<Id, Located>;
  /** Darstellungen je Betriebsmittel, die Hauptdarstellung zuerst. */
  byDevice: Map<Id, Located[]>;
  /** Abbruchstellen, die auf eine Abbruchstelle zeigen. */
  incoming: Map<Id, Located[]>;
  annotations: Map<Id, Annotation[]>;
  issues: CheckIssue[];
  /** Verweistext von einer Seite auf eine Stelle: `4.3`, `+S2/4.3`, `=A2+S2/4.3`. */
  refText: (fromPage: Id, to: Located) => string;
  /** `=Anlage+Ort-BMK` */
  designation: (deviceId: Id) => string;
}

export function resolveProject({ indexDoc, index, symbols, devices, extracts }: ResolveInput): Project {
  const tree = buildTree(index);
  const placements = new Map<Id, Located>();
  const pageOrder: Id[] = [];
  for (const plant of tree.plants) for (const location of plant.locations) for (const page of location.pages) {
    pageOrder.push(page.id);
    const count = pathCount(indexDoc, index.locations.get(location.id), page.format);
    for (const p of [...(extracts.get(page.id)?.placements ?? [])].sort((a, b) => a.y - b.y || a.x - b.x || (a.id < b.id ? -1 : 1)))
      placements.set(p.id, { pageId: page.id, locationId: location.id, path: pathAt(p.x, page.format, count), placement: p, symbol: symbols.get(p.s) });
  }
  const fn = (l: Located) => symbolFunction(l.symbol);

  const byDevice = new Map<Id, Located[]>();
  for (const l of placements.values()) if (l.placement.d) byDevice.set(l.placement.d, [...(byDevice.get(l.placement.d) ?? []), l]);
  for (const list of byDevice.values()) list.sort((a, b) => Number(fn(b) === 'coil') - Number(fn(a) === 'coil'));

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
  const pinName = (l: Located, pin: string) => l.placement.pn?.[pin] ?? l.symbol?.pins.find((p) => p.id === pin)?.name ?? pin;

  // Verbindungen je Anschluss.
  const wires = new Map<string, { n: string; other: Endpoint; pageId: Id }[]>();
  for (const pageId of pageOrder) for (const c of extracts.get(pageId)?.connections ?? [])
    for (const [end, other] of [[c.a, c.b], [c.b, c.a]] as const)
      wires.set(endpointKey(end), [...(wires.get(endpointKey(end)) ?? []), { n: c.n, other, pageId }]);

  const issues: CheckIssue[] = checkIndex(index);
  const issue = (code: CheckCode, kind: EntityKind, entity: Id, values: string[] = [], extra: Partial<CheckIssue> = {}) => issues.push({ code, kind, id: entity, values, ...extra });

  // Klemme und Ader am Ziel, damit der Verweis im Einzeldruck eines Schranks verständlich bleibt.
  const targetDetail = (target: Located) => {
    const parts: string[] = [];
    for (const pin of target.symbol?.pins ?? []) for (const w of wires.get(endpointKey({ placement: target.placement.id, pin: pin.id })) ?? []) {
      const far = 'placement' in w.other ? placements.get(w.other.placement) : undefined;
      if (far && 'placement' in w.other && far.placement.d) parts.push(`${devices.get(far.placement.d)?.tag.value ?? '?'}:${pinName(far, w.other.pin)}`);
      if (w.n) parts.push(`Ader ${w.n}`);
    }
    return [...new Set(parts)].join(' ');
  };

  const incoming = new Map<Id, Located[]>();
  for (const l of placements.values()) {
    const ref = parseRef(l.placement.r ?? '');
    if (ref.type === 'link' && placements.has(ref.placementId)) incoming.set(ref.placementId, [...(incoming.get(ref.placementId) ?? []), l]);
  }

  const annotations = new Map<Id, Annotation[]>();
  const annotate = (l: Located, offset: Pt, text: string, kind: Annotation['kind'], options: { anchor?: 'start' | 'end'; rotate?: boolean; jump?: Annotation['jump'] } = {}) => {
    const [dx, dy] = options.rotate ? transform(offset, l.placement.rot as 0, l.placement.mirror) : offset;
    const list = annotations.get(l.placement.id) ?? [];
    annotations.set(l.placement.id, list);
    // Mehrere Zeilen desselben Ankers stehen untereinander.
    const row = list.filter((a) => a.shape.anchor === (options.anchor ?? 'start')).length;
    list.push({ kind, ...(options.jump ? { jump: options.jump } : {}), shape: { t: 'text', at: [l.placement.x + dx, l.placement.y + dy + row * 300], text, size: 220, anchor: options.anchor ?? 'start' } });
  };
  /** Beschriftung einer Abbruchstelle: zeigt der Pfeil nach oben oder unten, läuft sie in einer Spalte mit. */
  const annotateLink = (l: Located, text: string, kind: Annotation['kind'], jump?: Annotation['jump']) => {
    if (l.placement.rot === 90 || l.placement.rot === 270) { annotate(l, [250, -250], text, kind, { rotate: true, ...(jump ? { jump } : {}) }); return; }
    const up = l.placement.rot === 0;
    const list = annotations.get(l.placement.id) ?? [];
    annotations.set(l.placement.id, list);
    const used = list.reduce((sum, a) => sum + (a.shape.vertical ? a.shape.text.length * 125 + 200 : 0), 0);
    list.push({ kind, ...(jump ? { jump } : {}), shape: { t: 'text', at: [l.placement.x + 80, l.placement.y + (up ? -1 : 1) * (450 + used)], text, size: 220, anchor: up ? 'start' : 'end', vertical: true } });
  };
  const jumpTo = (t: Located) => ({ pageId: t.pageId, placementId: t.placement.id });

  for (const l of placements.values()) {
    const at = { pageId: l.pageId };
    const ref = parseRef(l.placement.r ?? '');
    if (l.placement.rc) issue('conflict', 'placements', l.placement.id, l.placement.rc.map((v) => { const r = parseRef(v); const t = r.type === 'link' ? placements.get(r.placementId) : undefined; return t ? refText(l.pageId, t) : v; }), { ...at, field: 'ref' });
    if (fn(l) === 'link') {
      const name = l.placement.p ? index.potentials.get(l.placement.p) : undefined;
      if (name && !name.deleted) annotateLink(l, name.name.value, 'info');
      const target = ref.type === 'link' ? placements.get(ref.placementId) : undefined;
      const targets = [...(target ? [target] : []), ...(incoming.get(l.placement.id) ?? []).filter((s) => s.placement.id !== target?.placement.id)];
      for (const t of targets) {
        const cross = t.locationId !== l.locationId;
        annotateLink(l, `→ ${refText(l.pageId, t)}${cross ? ` ${targetDetail(t)}`.trimEnd() : ''}`, 'ref', jumpTo(t));
      }
      if (ref.type === 'link' && !target) issue('ref-broken', 'placements', l.placement.id, [], at);
      if (ref.type === 'none' && targets.length === 0) issue('ref-open', 'placements', l.placement.id, [], at);
    }
    if (ref.type === 'text') {
      const note = `→ ${ref.text} (ungeprüft)`;
      if (fn(l) === 'link') annotateLink(l, note, 'unchecked'); else annotate(l, [250, 500], note, 'unchecked');
      issue('ref-unchecked', 'placements', l.placement.id, [ref.text], at);
    }
    for (const pin of l.symbol?.pins ?? []) {
      const count = wires.get(endpointKey({ placement: l.placement.id, pin: pin.id }))?.length ?? 0;
      if (pin.required && count === 0) issue('pin-open', 'placements', l.placement.id, [`${devices.get(l.placement.d ?? '')?.tag.value ?? l.symbol!.name}:${pinName(l, pin.id)}`], { ...at, field: pin.id });
      if (fn(l) === 'terminal' && count > 1) issue('terminal-busy', 'placements', l.placement.id, [`${devices.get(l.placement.d ?? '')?.tag.value ?? '?'}:${pinName(l, pin.id)}`], { ...at, field: pin.id });
    }
  }

  // Kontaktspiegel unter der Spule, Rückverweis am Kontakt.
  for (const list of byDevice.values()) {
    const coil = list.find((l) => fn(l) === 'coil');
    if (!coil) continue;
    for (const contact of list.filter((l) => fn(l) === 'contact')) {
      const pins = (contact.symbol?.pins ?? []).map((p) => pinName(contact, p.id));
      annotate(coil, [-150, 1100], `${pins.length > 3 ? `${pins[0]}…${pins.at(-1)}` : pins.join('/')}  ${refText(coil.pageId, contact)}`, 'ref', { anchor: 'end', jump: jumpTo(contact) });
      annotate(contact, [-350, 300], `(${refText(contact.pageId, coil)})`, 'ref', { anchor: 'end', jump: jumpTo(coil) });
    }
  }

  // Doppelte Kennzeichen je Schrank, Konflikte.
  const tags = new Map<string, ProjectDevice[]>();
  for (const d of devices.values()) {
    if (d.deleted || !byDevice.has(d.id)) continue;
    const pageId = byDevice.get(d.id)![0]!.pageId;
    if (d.tag.conflict) issue('conflict', 'devices', d.id, d.tag.candidates.map((c) => c.v), { field: 'tag', pageId });
    const key = `${d.locationId}\n${d.tag.value}`;
    if (d.tag.value) tags.set(key, [...(tags.get(key) ?? []), d]);
  }
  for (const group of tags.values()) if (group.length > 1) for (const d of group)
    issue('duplicate', 'devices', d.id, [d.tag.value], { field: 'tag', pageId: byDevice.get(d.id)![0]!.pageId, overridden: Boolean(d.tag.candidates[0]?.reason) });

  // Netze über Seiten hinweg: verknüpfte Abbruchstellen verbinden. Ein Netz darf nur ein Potenzial haben.
  const parent = new Map<string, string>();
  const find = (k: string): string => { let root = k; while (parent.has(root)) root = parent.get(root)!; if (root !== k) parent.set(k, root); return root; };
  const union = (a: string, b: string) => { const [x, y] = [find(a), find(b)]; if (x !== y) parent.set(x, y); };
  const found: { key: string; potential: Id; kind: EntityKind; entity: Id; pageId: Id }[] = [];
  for (const pageId of pageOrder) for (const c of extracts.get(pageId)?.connections ?? []) {
    union(endpointKey(c.a), endpointKey(c.b));
    if (c.p) found.push({ key: endpointKey(c.a), potential: c.p, kind: 'connections', entity: c.id, pageId });
  }
  for (const l of placements.values()) {
    if (fn(l) !== 'link') continue;
    const key = endpointKey({ placement: l.placement.id, pin: l.symbol!.pins[0]!.id });
    if (l.placement.p) found.push({ key, potential: l.placement.p, kind: 'placements', entity: l.placement.id, pageId: l.pageId });
    const ref = parseRef(l.placement.r ?? '');
    const target = ref.type === 'link' ? placements.get(ref.placementId) : undefined;
    if (target?.symbol?.pins[0] && fn(target) === 'link') union(key, endpointKey({ placement: target.placement.id, pin: target.symbol.pins[0].id }));
  }
  const nets = new Map<string, typeof found>();
  for (const f of found) if (index.potentials.get(f.potential)?.deleted === false) nets.set(find(f.key), [...(nets.get(find(f.key)) ?? []), f]);
  for (const entries of nets.values()) {
    const names = [...new Set(entries.map((e) => e.potential))];
    if (names.length < 2) continue;
    const first = entries[0]!;
    issue('potentials', first.kind, first.entity, names.map((n) => index.potentials.get(n)!.name.value).sort(), { pageId: first.pageId });
  }
  for (const p of index.potentials.values()) {
    if (p.deleted) continue;
    if (p.name.conflict) issue('conflict', 'potentials', p.id, p.name.candidates.map((c) => c.v), { field: 'name' });
  }

  return { index, devices, placements, byDevice, incoming, annotations, issues, refText, designation };
}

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
