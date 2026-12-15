import type * as Y from 'yjs';
import { z } from 'zod';
import { combine, run, type AppliedCommand, type CommandContext } from './commands';
import { DEVICE_DATA, point, PURPOSE_SIDES, rotation, TAP_STYLES, TERMINAL_KINDS } from './entities';
import { add, snap, snapPoint, type Pt } from './geometry';
import { newId, type Id } from './ids';
import type { MvValue } from './mv';
import { byAge, columnOffset, endpointKey, LABEL_FIELD, LABEL_KEY, readDevices, readPage, type Device, type Endpoint, type PageModel, type Placement } from './page';
import { namingFor, RUNNING, suggestTag, takenTags } from './naming';
import { isBlockBox, isJack, freezeSymbol, keyFunction, readSymbols, symbolFunction, symbolKey, symbolSchema, type SymbolDef } from './symbols';
import { createTerminal, readTerminals, type Terminal } from './terminals';
import { blockGroups, blockPathX } from './terminal-blocks';
import { T } from './texts';
import { contactDigits, contactNames, contactOrdinal, nextOrdinal } from './contacts';

/** Ausschnitt einer Seite: für Kopieren, Einfügen und Makros. */
const ref = z.string().max(60);
const fragmentEnd = z.union([z.object({ placement: ref, pin: z.string().max(40) }), z.object({ junction: ref })]);
export const fragmentSchema = z.object({
  /** Angaben je Betriebsmittel des Ausschnitts. */
  data: z.record(z.string(), z.record(z.string(), z.string().max(200))).optional(),
  symbols: z.array(symbolSchema).max(200),
  /** x-Stelle, die «Spalte mittig» in die Pfadmitte legt. */
  pathX: z.number().int().multipleOf(250).optional(),
  placements: z.array(z.object({ ref, pos: point, rot: rotation, mirror: z.boolean(), symbol: z.string().max(120), device: ref.optional(), potential: z.uuid().optional(), pins: z.record(z.string().max(40), z.string().max(200)).optional(),
    /** Klemmenart; fehlt sie, entsteht eine gewöhnliche Klemme. */
    terminalKind: z.enum(TERMINAL_KINDS).optional(),
    /** Nummer der Klemme (Name im Klemmenblock); fehlt sie, zählt die Leiste weiter. */
    terminalNumber: z.string().max(40).optional(),
    /** Lage des Verwendungszwecks an einer Klemme; fehlt sie, steht er rechts. */
    purposeAt: z.enum(PURPOSE_SIDES).optional(),
    /** Verwendungszweck des Klemmenblocks oben. */
    blockPurposeAt: z.literal('top').optional(),
    /** Verschobene Beschriftungen; Schlüssel mit Verweis auf ein Element nennen dessen `ref`. */
    labels: z.record(z.string().max(80), point).refine((l) => Object.keys(l).length <= 300).optional() })).max(2000),
  /** `rail`: Potenzial der Schiene, an der der Punkt abgreift. Schienen selbst gehören nicht zum Ausschnitt. */
  junctions: z.array(z.object({ ref, pos: point, rail: z.uuid().optional() })).max(2000),
  connections: z.array(z.object({ a: fragmentEnd, b: fragmentEnd, via: z.array(point).max(200), color: z.string().max(20), crossSection: z.string().max(20), potential: z.uuid().optional(), lineColor: z.string().max(20).optional(), colorId: z.uuid().optional(), join: z.enum(TAP_STYLES).optional(), routed: z.enum(['auto']).optional() })).max(4000),
  texts: z.array(z.object({ pos: point, text: z.string().max(500), size: z.number().int().min(100).max(2000) })).max(500),
});
export type Fragment = z.infer<typeof fragmentSchema>;

/** Relativ zur linken oberen Ecke. Verbindungen kommen mit, wenn beide Enden zum Ausschnitt gehören. */
export function extractFragment(model: PageModel, symbols: Map<string, SymbolDef>, selection: Iterable<Id>, deviceMap?: Map<Id, Device>, terminals?: ReadonlyMap<Id, Terminal>): Fragment {
  const chosen = new Set(selection);
  const placements = [...model.placements.values()].filter((p) => chosen.has(p.id));
  const included = new Set<Id>([...placements.map((p) => p.id), ...[...model.junctions.keys()].filter((id) => chosen.has(id))]);
  const idOf = (e: Endpoint) => ('junction' in e ? e.junction : e.placement);
  // Verbindungspunkte zwischen ausgewählten Teilen gehören dazu.
  for (let grew = true; grew; ) {
    grew = false;
    for (const j of model.junctions.keys()) {
      if (included.has(j)) continue;
      const neighbours = [...model.connections.values()].filter((c) => idOf(c.a) === j || idOf(c.b) === j).map((c) => (idOf(c.a) === j ? idOf(c.b) : idOf(c.a)));
      if (neighbours.filter((n) => included.has(n)).length >= 2) { included.add(j); grew = true; }
    }
  }
  const junctions = [...model.junctions.values()].filter((j) => included.has(j.id));
  const texts = [...model.texts.values()].filter((t) => chosen.has(t.id));
  // Nach Alter, damit eingefügt dieselbe Leitung die erste an ihrem Anschluss bleibt.
  const connections = [...model.connections.values()].filter((c) => included.has(idOf(c.a)) && included.has(idOf(c.b))).sort(byAge);
  const all = [...placements, ...junctions, ...texts].map((e) => e.pos);
  const origin = snapPoint([Math.min(...all.map((p) => p[0]), Infinity), Math.min(...all.map((p) => p[1]), Infinity)]);
  const rel = ([x, y]: Pt): Pt => [x - origin[0], y - origin[1]];
  const used = new Set(placements.map((p) => p.symbol));
  const terminalKind = (p: (typeof placements)[number]) => (p.terminalId ? terminals?.get(p.terminalId)?.kind : undefined);
  // Automatische Anschlussnummern eines Kontakts folgen aus der Zuordnung zum Gerät und kommen nicht mit; der Ausschnitt kennt keinen Modus.
  const copiedPins = (p: (typeof placements)[number]) => {
    const digits = contactDigits(p.symbol);
    const automatic = (v: MvValue) => v.mode === 'auto' && !v.candidates.some((c) => c.mode === 'manual');
    return Object.entries(p.pinNames ?? {}).filter(([k, v]) => !(digits && k in digits && automatic(v))).map(([k, v]) => [k, v.value] as const);
  };
  const data = Object.fromEntries(placements.flatMap((p) => {
    const device = p.deviceId ? deviceMap?.get(p.deviceId) : undefined;
    const entries = Object.entries(device?.data ?? {}).map(([f, v]) => [f, v.value]);
    return entries.length ? [[p.deviceId!, Object.fromEntries(entries) as Record<string, string>]] : [];
  }));
  const pathX = fragmentPathX(placements.map((p) => ({ ...p, pos: rel(p.pos) })), symbols, (p) => (p.terminalId ? terminals?.get(p.terminalId)?.number.value : undefined));
  return {
    ...(Object.keys(data).length ? { data } : {}),
    ...(pathX !== undefined ? { pathX } : {}),
    symbols: [...used].flatMap((k) => symbols.get(k) ?? []),
    placements: placements.map((p) => ({ ref: p.id, pos: rel(p.pos), rot: p.rot, mirror: p.mirror, symbol: p.symbol, ...(p.deviceId ? { device: p.deviceId } : {}), ...(p.potentialId ? { potential: p.potentialId } : {}),
      ...(copiedPins(p).length ? { pins: Object.fromEntries(copiedPins(p)) } : {}),
      ...(terminalKind(p) ? { terminalKind: terminalKind(p) } : {}),
      ...(isBlockBox(p.symbol) && p.terminalId && terminals?.get(p.terminalId) ? { terminalNumber: terminals.get(p.terminalId)!.number.value } : {}),
      ...(p.terminalId && p.purposeAt ? { purposeAt: p.purposeAt } : {}),
      ...(p.terminalId && p.blockPurposeAt ? { blockPurposeAt: p.blockPurposeAt } : {}),
      ...(p.labels ? { labels: p.labels } : {}),
    })),
    junctions: junctions.map((j) => {
      const potential = j.railId ? model.rails.get(j.railId)?.potentialId : undefined;
      return { ref: j.id, pos: rel(j.pos), ...(potential ? { rail: potential } : {}) };
    }),
    connections: connections.map((c) => ({ a: c.a, b: c.b, via: c.via.map(rel), color: c.color, crossSection: c.crossSection, ...(c.potentialId ? { potential: c.potentialId } : {}), ...(c.lineColor ? { lineColor: c.lineColor } : {}), ...(c.colorId ? { colorId: c.colorId } : {}), ...(c.join ? { join: c.join } : {}), ...(c.routed ? { routed: c.routed } : {}) })),
    texts: texts.map((t) => ({ pos: rel(t.pos), text: t.text, size: t.size })),
  };
}

/**
 * Pfadmitte eines Ausschnitts, damit eine Kopie so einrastet wie das Original: das linkeste `pathX` der Darstellungen, die
 * keine Klemmenkästchen sind; sonst die Pfadmitte des Blocks (aus den Namen) mit dem linkesten Kästchen; sonst keine.
 * Ein einzelnes Symbol erhält keine: Das Platzierwerkzeug dreht es vor dem Absetzen, und `columnOffset` folgt der Drehung.
 */
function fragmentPathX(placements: Placement[], symbols: Map<string, SymbolDef>, number: (p: Placement) => string | undefined): number | undefined {
  if (placements.length === 1 && !isBlockBox(placements[0]!.symbol)) return undefined;
  const own = placements.filter((p) => !isBlockBox(p.symbol) && symbols.get(p.symbol)?.pathX !== undefined);
  if (own.length) return snap(columnOffset(own, symbols));
  const boxes = placements.filter((p) => isBlockBox(p.symbol));
  const group = blockGroups(boxes, (p) => p.deviceId, (p) => p.pos).sort((a, b) => a[0]!.pos[0] - b[0]!.pos[0] || a[0]!.pos[1] - b[0]!.pos[1])[0];
  const names = group?.map(number);
  if (!group || !names?.every((n) => n !== undefined)) return undefined;
  return snap(group[0]!.pos[0] + blockPathX(names));
}

/** Kennbuchstabe eines Symbols, je Projekt übersteuerbar. */
export function symbolLetter(indexDoc: Y.Doc, symbol: SymbolDef): string {
  const override: unknown = indexDoc.getMap('settings').get(`letter:${symbol.id}`);
  return typeof override === 'string' && symbol.letter ? override.slice(0, 3) || symbol.letter : symbol.letter;
}

/** Ohne `pageId` wird laufend nummeriert, sonst nach dem Schema des Projekts oder Schranks. */
export interface InsertTarget {
  indexDoc: Y.Doc; locationDoc: Y.Doc; pageDoc: Y.Doc; locationId: Id; pageId?: Id; stripId?: Id;
  /** Leisten einzelner Buchsen im Projekt (`jackStrips`); Buchsen der Seite selbst erkennt das Einfügen ohne diese Angabe. */
  jackStrips?: ReadonlySet<Id>;
}

/** Leisten, die einer Buchse gehören (`isJack`): Gewöhnliche Klemmen kommen beim Einfügen nicht hinein. */
export const jackStrips = (project: { byDevice: Iterable<[Id, { placement: { s: string } }[]]> }): Set<Id> =>
  new Set([...project.byDevice].filter(([, list]) => list.some((l) => isJack(l.placement.s))).map(([id]) => id));

/**
 * Was von einem Ausschnitt auf eine Front-Seite darf: Ansichtssymbole (Funktion `view`) und freie Texte. Leitungen, Verbindungspunkte,
 * Schemasymbole und Klemmen fallen weg; `null`, wenn nichts bleibt.
 */
export function frontFragment(fragment: Fragment): Fragment | null {
  // Je Betriebsmittel nur die erste Ansicht: Auf einer Front steht es höchstens einmal.
  const seen = new Set<string>();
  const placements = fragment.placements.filter((p) => {
    if (keyFunction(p.symbol) !== 'view') return false;
    if (!p.device) return true;
    if (seen.has(p.device)) return false;
    seen.add(p.device);
    return true;
  });
  if (!placements.length && !fragment.texts.length) return null;
  const used = new Set(placements.map((p) => p.symbol));
  const devices = new Set(placements.flatMap((p) => (p.device ? [p.device] : [])));
  const data = fragment.data && Object.fromEntries(Object.entries(fragment.data).filter(([key]) => devices.has(key)));
  return {
    symbols: fragment.symbols.filter((s) => used.has(symbolKey(s))), placements, junctions: [], connections: [], texts: fragment.texts,
    ...(data ? { data } : {}),
  };
}

/** Seitenart aus dem Strukturdokument, ohne den ganzen Index zu lesen. */
const isFrontPage = (indexDoc: Y.Doc, pageId: Id | undefined) => !!pageId && indexDoc.getMap<Y.Map<unknown>>('pages').get(pageId)?.get('type') === 'front';

/**
 * Fügt einen Ausschnitt ein. Betriebsmittel werden neu angelegt, mit vorgeschlagenem Kennzeichen. Auf einer Front-Seite wird ein
 * Ausschnitt mit anderem als Ansichten und Texten abgewiesen (`frontFragment` vorher anwenden), bevor etwas geschrieben ist.
 */
export function insertFragment(target: InsertTarget, ctx: CommandContext, input: Fragment, at: Pt): { applied: AppliedCommand; ids: Id[] } {
  const fragment = fragmentSchema.parse(input);
  if (isFrontPage(target.indexDoc, target.pageId)) {
    const allowed = frontFragment(fragment);
    if (!allowed || allowed.placements.length !== fragment.placements.length || fragment.connections.length || fragment.junctions.length) throw new Error(T.frontOnlyViews);
  }
  const own = new Map(fragment.symbols.map((s) => [symbolKey(s), s]));
  for (const s of own.values()) freezeSymbol(target.indexDoc, s);
  const symbols = readSymbols(target.indexDoc);
  const ids: Id[] = [];
  const devices = new Map<string, Id>();
  const placements = new Map<string, Id>();
  const junctions = new Map<string, Id>();
  const deviceRefs = new Map<string, { letter: string; x: number }>(); // Gerät im Ausschnitt -> Kennbuchstabe und Lage
  const isTerminal = (p: Fragment['placements'][number]) => symbolFunction(symbols.get(p.symbol)) === 'terminal';
  const terminalPlacements = fragment.placements.filter(isTerminal);
  // Buchsen sind je ein eigenes Betriebsmittel, die übrigen losen Klemmen teilen sich eine Leiste.
  const jacks = terminalPlacements.filter((p) => isJack(p.symbol));
  const loose = terminalPlacements.filter((p) => !isBlockBox(p.symbol) && !isJack(p.symbol));
  for (const p of fragment.placements) {
    // Kästchen eines Blocks behalten ihre Leiste: Je Leiste des Ausschnitts entsteht eine neue.
    if (isTerminal(p) && !isBlockBox(p.symbol)) { delete p.device; continue; }
    const symbol = symbols.get(p.symbol);
    const letter = symbol ? symbolLetter(target.indexDoc, symbol) : '';
    if (letter) { const key = p.device ?? newId(); p.device = key; if (!deviceRefs.has(key)) deviceRefs.set(key, { letter, x: p.pos[0] + at[0] }); }
    else delete p.device;
  }
  const deviceCommand = run(target.locationDoc, ctx, 'Betriebsmittel anlegen', (r) => {
    const naming = target.pageId ? namingFor(target.indexDoc, target.pageId) : null;
    for (const [key, { letter, x }] of deviceRefs) {
      const taken = takenTags(readDevices(target.locationDoc).values());
      const tag = naming ? suggestTag(naming.scheme, { letter, page: naming.page, path: naming.pathAt(x) }, taken) : suggestTag(RUNNING, { letter, page: '', path: 0 }, taken);
      const data = Object.entries(fragment.data?.[key] ?? {}).filter(([f, v]) => (DEVICE_DATA as readonly string[]).includes(f) && v);
      devices.set(key, r.create('devices', {}, { tag: { value: tag, mode: 'auto' }, ...Object.fromEntries(data.map(([f, v]) => [f, { value: v, mode: 'manual' as const }])) }));
    }
  });
  // Klemmen kommen als neue Klemmen in die gewählte oder zuletzt angelegte Leiste des Schranks; Leisten von Buchsen
  // zählen dabei nicht. Jede Buchse erhält eine eigene Leiste, benannt nach Seite und Pfad wie ein Gerät.
  const terminalIds = new Map<string, Id>();
  let strip: Id | undefined;
  const jackStrip = new Map<string, Id>();
  const stripCommand = run(target.locationDoc, ctx, 'Klemmen anlegen', (r) => {
    if (!loose.length && !jacks.length) return;
    const naming = target.pageId ? namingFor(target.indexDoc, target.pageId) : null;
    const taken = () => takenTags(readDevices(target.locationDoc).values());
    const create = (p: Fragment['placements'][number]) => {
      const tag = suggestTag(naming?.scheme ?? RUNNING, { letter: symbolLetter(target.indexDoc, symbols.get(p.symbol)!), page: naming?.page ?? '', path: naming?.pathAt(p.pos[0] + at[0]) ?? 0 }, taken());
      return r.create('devices', {}, { tag }, 'auto');
    };
    if (loose.length) {
      const live = readDevices(target.locationDoc);
      const single = new Set([...(target.jackStrips ?? []), ...[...readPage(target.pageDoc).placements.values()].flatMap((p) => (isJack(p.symbol) && p.deviceId ? [p.deviceId] : []))]);
      const existing = [...readTerminals(target.locationDoc).values()].filter((t) => !t.deleted && live.get(t.stripId)?.deleted === false && !single.has(t.stripId));
      strip = target.stripId && live.has(target.stripId) ? target.stripId : existing.map((t) => t.stripId).sort().at(-1) ?? create(loose[0]!);
    }
    for (const p of jacks) jackStrip.set(p.ref, create(p));
  });
  const terminalCommands = terminalPlacements.map((p) => {
    const box = isBlockBox(p.symbol);
    const made = createTerminal(target.locationDoc, ctx, { stripId: box ? devices.get(p.device!)! : jackStrip.get(p.ref) ?? strip!, ...(p.terminalKind ? { kind: p.terminalKind } : {}), ...(box && p.terminalNumber ? { number: p.terminalNumber } : {}) });
    terminalIds.set(p.ref, made.id);
    return made.applied;
  });
  const auto = contactNumbers(fragment);
  const pageCommand = run(target.pageDoc, ctx, 'Einfügen', (r) => {
    const move = (p: Pt) => add(p, at);
    for (const p of fragment.placements) {
      const deviceId = p.device ? devices.get(p.device) : undefined;
      const pins: Record<string, string | { value: string; mode: 'auto' }> = Object.fromEntries(Object.entries(p.pins ?? {}).map(([pin, name]) => [`pin:${pin}`, name]));
      for (const [pin, name] of Object.entries(auto.get(p) ?? {})) pins[`pin:${pin}`] = { value: name, mode: 'auto' };
      const terminalId = terminalIds.get(p.ref);
      const owner = terminalId && !p.device ? jackStrip.get(p.ref) ?? strip : deviceId;
      const id = r.create('placements', { terminalId, pos: move(p.pos), rot: p.rot, mirror: p.mirror, symbol: p.symbol, deviceId: owner, locationId: owner ? target.locationId : undefined, potentialId: p.potential, ...(terminalId && p.purposeAt ? { purposeAt: p.purposeAt } : {}), ...(terminalId && p.blockPurposeAt ? { blockPurposeAt: p.blockPurposeAt } : {}) }, pins);
      placements.set(p.ref, id);
      ids.push(id);
    }
    // Verschobene Beschriftungen; Verweise auf Elemente ausserhalb des Ausschnitts entfallen.
    for (const p of fragment.placements) for (const [key, offset] of Object.entries(p.labels ?? {})) {
      const [kind, target] = key.split(/:(.*)/) as [string, string | undefined];
      const mapped = kind === 'ref' || kind === 'mirror' ? (target && placements.get(target) ? `${kind}:${placements.get(target)}` : null) : key;
      if (mapped && LABEL_KEY.test(mapped)) r.plain('placements', placements.get(p.ref)!, `${LABEL_FIELD}${mapped}`, offset);
    }
    const page = readPage(target.pageDoc);
    const rails = [...page.rails.values()];
    // Je Schiene und x nur ein Abgriff: vorhandene und eben eingefügte werden wiederverwendet.
    const taps = new Map<string, Id>([...page.junctions.values()].flatMap((j) => (j.railId ? [[`${j.railId}|${j.pos[0]}`, j.id] as const] : [])));
    for (const j of fragment.junctions) {
      const [x, y] = move(j.pos);
      // Abgriff an die nächstgelegene Schiene desselben Potenzials, die bei x vorbeiführt; sonst ein freier Punkt.
      const rail = rails.filter((s) => s.potentialId === j.rail && s.x1 <= x && x <= s.x2).sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y) || a.y - b.y)[0];
      const slot = rail && `${rail.id}|${x}`;
      let id = slot ? taps.get(slot) : undefined;
      if (!id) {
        id = r.create('junctions', { pos: [x, rail?.y ?? y], railId: rail?.id });
        if (slot) taps.set(slot, id);
        ids.push(id);
      }
      junctions.set(j.ref, id);
    }
    const end = (e: Fragment['connections'][number]['a']): Endpoint | null => {
      if ('junction' in e) { const id = junctions.get(e.junction); return id ? { junction: id } : null; }
      const id = placements.get(e.placement);
      return id ? { placement: id, pin: e.pin } : null;
    };
    for (const c of fragment.connections) {
      const a = end(c.a), b = end(c.b);
      if (a && b && endpointKey(a) !== endpointKey(b)) r.create('connections', { a, b, via: c.via.map(move), color: c.color, crossSection: c.crossSection, potentialId: c.potential, lineColor: c.lineColor, colorId: c.colorId, join: c.join, routed: c.routed }, { number: { value: '', mode: 'auto' } });
    }
    for (const t of fragment.texts) ids.push(r.create('texts', { pos: move(t.pos), text: t.text, size: t.size }));
  });
  return { applied: combine('Einfügen', deviceCommand, stripCommand, ...terminalCommands, pageCommand), ids };
}

/**
 * Automatische Anschlussnummern der Kontakte eines Geräts im Ausschnitt, das mit Spule oder mehreren Kontakten eingefügt
 * wird; in Blattreihenfolge. Kontakte mit mitkopierten (von Hand gesetzten) Namen bleiben und belegen ihre Ziffer.
 * Ein einzelner Kontakt behält wie ein neu gesetzter die Namen seines Symbols.
 */
function contactNumbers(fragment: Fragment): Map<Fragment['placements'][number], Record<string, string>> {
  const result = new Map<Fragment['placements'][number], Record<string, string>>();
  const groups = new Map<string, Fragment['placements']>();
  for (const p of fragment.placements) if (p.device) groups.set(p.device, [...(groups.get(p.device) ?? []), p]);
  for (const group of groups.values()) {
    const contacts = group.filter((p) => contactDigits(p.symbol)).sort((a, b) => a.pos[1] - b.pos[1] || a.pos[0] - b.pos[0]);
    if (contacts.length < 2 && !group.some((p) => keyFunction(p.symbol) === 'coil')) continue;
    const named = (p: Fragment['placements'][number]) => Object.keys(contactDigits(p.symbol)!).some((pin) => p.pins?.[pin] !== undefined);
    const used = new Set(contacts.filter(named).flatMap((p) => contactOrdinal(Object.keys(contactDigits(p.symbol)!).map((pin) => p.pins?.[pin] ?? pin)) ?? []));
    for (const p of contacts.filter((c) => !named(c))) {
      const ordinal = nextOrdinal(used);
      used.add(ordinal);
      result.set(p, contactNames(p.symbol, ordinal));
    }
  }
  return result;
}

export const symbolFragment = (symbol: SymbolDef): Fragment => ({
  symbols: [symbol], junctions: [], connections: [], texts: [],
  placements: [{ ref: 'neu', pos: [0, 0], rot: 0, mirror: false, symbol: symbolKey(symbol) }],
});

export interface Macro { id: string; name: string; fragment: Fragment }
export function readMacros(indexDoc: Y.Doc): Macro[] {
  return [...indexDoc.getMap('macros')].flatMap(([id, raw]) => {
    const parsed = z.object({ name: z.string().min(1).max(100), fragment: fragmentSchema, deletedAt: z.number().nullish() }).safeParse(raw);
    return parsed.success && parsed.data.deletedAt == null ? [{ id, name: parsed.data.name, fragment: parsed.data.fragment }] : [];
  }).sort((a, b) => a.name.localeCompare(b.name, 'de-CH'));
}
export function saveMacro(indexDoc: Y.Doc, name: string, fragment: Fragment): void {
  indexDoc.getMap('macros').set(newId(), { name, fragment: fragmentSchema.parse(fragment) });
}
export function deleteMacro(indexDoc: Y.Doc, ctx: CommandContext, id: string): void {
  const raw: unknown = indexDoc.getMap('macros').get(id);
  if (raw && typeof raw === 'object') indexDoc.getMap('macros').set(id, { ...raw, deletedAt: ctx.now() });
}
