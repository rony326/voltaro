/** Mehrpolige Leitung: mehrere Pole in einem Zug verbinden, gestaffelt und ohne Überdeckung. */
import type * as Y from 'yjs';
import { combine, createPotential, undoCommand, type AppliedCommand, type CommandContext } from './commands';
import { GRID } from './entities';
import { eq, nearestOnPolyline, route, simplify, snap, type Dir, type Pt } from './geometry';
import type { Id } from './ids';
import { byOrder, readIndex, type ProjectIndex } from './index-doc';
import { connectionRoute, endpointKey, MAX_WIRES, netPotentials, pinSlot, pinWires, resolveEndpoint, type Endpoint, type PageModel } from './page';
import { keyFunction, type SymbolDef } from './symbols';
import type { Terminal } from './terminals';
import { templateColorId } from './wire-colors';
import { findRoute, routeAllowed, withPaths, type RouteEnd, type RouteField } from './routing';
import { asPinTarget, connect, type WireLink, type WireTarget } from './wiring';

export type PoleRole = 'n' | 'pe' | 'phase';
export interface Pole { target: WireTarget; at: Pt; role: PoleRole }
/** `routed`: Der Weg stammt aus der Wegsuche (Merker `auto`). */
export interface PolePair { from: Pole; to: Pole; via: Pt[]; routed: boolean }
export interface PolePlan { pairs: PolePair[]; missing: Pole[] }

const MAX_POLES = 5;

/** `N` bzw. `PE` als ganzes Wort oder gefolgt von einer Ziffer, Gross/Klein egal. */
export function poleRole(...names: (string | undefined)[]): PoleRole {
  const starts = (prefix: string) => names.some((n) => n !== undefined && new RegExp(`^${prefix}(?![\\p{L}_])`, 'iu').test(n.trim()));
  return starts('PE') ? 'pe' : starts('N') ? 'n' : 'phase';
}

/** Anschlussname eines Leiters: L, L1 bis L3, N oder PE (mit Ziffer). */
const conductor = (name: string) => /^L[1-3]?$/i.test(name.trim()) || poleRole(name) !== 'phase';

/**
 * Polzahl des angeklickten Ziels: gleich viele Anschlüsse oben und unten (2 bis 5); bei Schutzorganen sonst die
 * Anschlüsse in Richtung des angeklickten, wenn sie alle verschiedene Leiter benennen (Überspannungsableiter); sonst 1.
 */
export function defaultPoles(model: PageModel, symbols: Map<string, SymbolDef>, t: WireTarget): number {
  if (t.type !== 'pin') return 1;
  const p = model.placements.get(t.placement);
  const s = p && symbols.get(p.symbol);
  if (!s || s.pinLabels === 'none') return 1;
  const within = (n: number) => n >= 2 && n <= MAX_POLES;
  const up = s.pins.filter((pin) => pin.dir === 'up').length, down = s.pins.filter((pin) => pin.dir === 'down').length;
  if (up === down && within(up)) return up;
  // Nur Schutzorgane (Überspannungsableiter); Gerätekästen behalten die Vorgabe 1 (siehe `defaultPolesBetween`).
  return s.category === 'Schutzorgane' ? conductorSide(model, symbols, t) || 1 : 1;
}

/**
 * Anzahl Anschlüsse auf der Seite des angeklickten, wenn sie alle verschiedene Leiter benennen (L1, L2, L3, N, PE …) und
 * es 2 bis 5 sind; sonst 0.
 */
function conductorSide(model: PageModel, symbols: Map<string, SymbolDef>, t: WireTarget): number {
  if (t.type !== 'pin') return 0;
  const p = model.placements.get(t.placement);
  const s = p && symbols.get(p.symbol);
  if (!s || p.terminalId) return 0;
  const dir = s.pins.find((pin) => pin.id === t.pin)?.dir;
  const side = s.pins.filter((pin) => pin.dir === dir);
  const distinct = new Set(side.map((pin) => pin.name)).size === side.length;
  return side.length >= 2 && side.length <= MAX_POLES && distinct && side.every((pin) => conductor(pin.name)) ? side.length : 0;
}

/** Anzahl Schienen, die an der Stelle des Ziels übereinanderliegen (Schiene oder Abgriff), sonst 0. */
function railStack(model: PageModel, t: WireTarget): number {
  const r = normalized(model, t);
  return r.type === 'rail' && model.rails.has(r.rail) ? [...model.rails.values()].filter((x) => x.x1 <= r.x && r.x <= x.x2).length : 0;
}

/** Leiterklemme: eine Klemmenart ausser «standard» (N, PE …) oder eine Nummer wie L, L1 bis L3, N, PE. */
const conductorTerminal = (t: Terminal) => t.kind !== 'standard' || /^(L[1-3]?|N|PE)$/i.test(t.number.value.trim());

/**
 * Anzahl Leiterklemmen, die von der angeklickten Klemme aus zusammen verbunden werden (2 bis 5): die lückenlose Reihe
 * von Leiterklemmen derselben Leiste auf gleicher Höhe nach rechts, dazu N und PE davor wie bei `candidates`; sonst 0.
 */
function terminalSide(model: PageModel, terminals: Map<Id, Terminal>, t: WireTarget): number {
  if (t.type !== 'pin') return 0;
  const p = model.placements.get(t.placement);
  if (!p?.terminalId || !p.deviceId) return 0;
  const row = [...model.placements.values()].filter((q) => q.terminalId && q.deviceId === p.deviceId && q.pos[1] === p.pos[1]).sort((a, b) => a.pos[0] - b.pos[0]);
  const at = row.findIndex((q) => q.id === p.id);
  const kind = (id: Id | null | undefined) => (id ? terminals.get(id) : undefined);
  let run = 0;
  for (const q of row.slice(at)) { const terminal = kind(q.terminalId); if (!terminal || !conductorTerminal(terminal)) break; run++; }
  const before = row.slice(0, at).filter((q) => { const terminal = kind(q.terminalId); return terminal && conductorTerminal(terminal) && poleRole(terminal.kind !== 'standard' ? terminal.kind : undefined, terminal.number.value) !== 'phase'; }).length;
  const count = run + before;
  return run >= 1 && count >= 2 && count <= MAX_POLES ? count : 0;
}

/**
 * Polzahl einer Leitung zwischen zwei Zielen, wenn keine gewählt ist: die grössere der beiden `defaultPoles`. Dazu
 * verbindet ein Gerät (auch ein Gerätekasten), dessen angeklickte Seite nur aus verschiedenen Leiteranschlüssen besteht,
 * mit mehreren übereinanderliegenden Schienen alle diese Leiter, ebenso eine Klemme aus einer Reihe von Leiterklemmen
 * (mit `terminals`), höchstens so viele wie Schienen. An eine einzelne Schiene oder ohne Ziel bleibt es bei der Vorgabe.
 */
export function defaultPolesBetween(model: PageModel, symbols: Map<string, SymbolDef>, from: WireTarget, to: WireTarget | null, terminals?: Map<Id, Terminal>): number {
  const base = Math.max(defaultPoles(model, symbols, from), to ? defaultPoles(model, symbols, to) : 1);
  if (!to) return base;
  const toRails = (device: WireTarget, rails: WireTarget) => {
    const stack = railStack(model, rails);
    if (stack < 2) return 0;
    const side = conductorSide(model, symbols, device) || (terminals ? Math.min(terminalSide(model, terminals, device), stack) : 0);
    return side >= 2 ? side : 0;
  };
  return Math.max(base, toRails(from, to), toRails(to, from));
}

/** `name`: Anschlussname bei Symbolen (nicht bei Klemmen), Potenzialname bei Schienen. */
interface Candidate extends Pole { dir: Dir | null; name?: string }

/** Junction auf einer Schiene gilt als Schienenabgriff. */
function normalized(model: PageModel, t: WireTarget): WireTarget {
  if (t.type === 'junction') {
    const j = model.junctions.get(t.id);
    if (j?.railId && model.rails.has(j.railId)) return { type: 'rail', rail: j.railId, x: j.pos[0] };
  }
  return t.type === 'rail' ? { ...t, x: snap(t.x) } : t;
}

/** Alle Pole ab dem angeklickten in Reihenfolge, danach N und PE, die davor liegen. */
function candidates(model: PageModel, symbols: Map<string, SymbolDef>, index: ProjectIndex, terminals: Map<Id, Terminal>, target: WireTarget): Candidate[] {
  const { list, start } = allCandidates(model, symbols, index, terminals, target);
  return start < 0 ? [] : [...list.slice(start), ...list.slice(0, start).filter((c) => c.role !== 'phase')];
}

/** Phasen vor dem angeklickten Pol: Sie werden nicht verbunden (kein Umlauf zum Anfang). */
export function skippedPoles(model: PageModel, symbols: Map<string, SymbolDef>, index: ProjectIndex, terminals: Map<Id, Terminal>, target: WireTarget): Pole[] {
  const { list, start } = allCandidates(model, symbols, index, terminals, target);
  return start < 0 ? [] : list.slice(0, start).filter((c) => c.role === 'phase').map(plain);
}

/** Alle Pole in ihrer Reihenfolge und die Stelle des angeklickten (-1, wenn er fehlt). */
function allCandidates(model: PageModel, symbols: Map<string, SymbolDef>, index: ProjectIndex, terminals: Map<Id, Terminal>, target: WireTarget): { list: Candidate[]; start: number } {
  const t = normalized(model, target);
  const potentialName = (id: string | null | undefined) => (id ? index.potentials.get(id)?.name.value : undefined);
  const ordered = (list: Candidate[], start: number) => ({ list, start });
  switch (t.type) {
    case 'rail': {
      const clicked = model.rails.get(t.rail);
      if (!clicked) return { list: [], start: -1 };
      const rails = [...model.rails.values()].filter((r) => r.x1 <= t.x && t.x <= r.x2).sort((a, b) => a.y - b.y || (a.id < b.id ? -1 : 1));
      const list = rails.map((r): Candidate => {
        const name = potentialName(r.potentialId);
        return { target: { type: 'rail', rail: r.id, x: t.x }, at: [t.x, r.y], role: poleRole(name), dir: null, ...(name === undefined ? {} : { name }) };
      });
      return ordered(list, rails.findIndex((r) => r.id === t.rail));
    }
    case 'pin': {
      const p = model.placements.get(t.placement);
      const at = p && resolveEndpoint(model, symbols, { placement: t.placement, pin: t.pin });
      if (!p || !at) return { list: [], start: -1 };
      const pinName = (placementId: string, pinId: string) => {
        const q = model.placements.get(placementId)!;
        return q.pinNames?.[pinId]?.value || symbols.get(q.symbol)?.pins.find((x) => x.id === pinId)?.name;
      };
      const make = (placement: string, pin: string): Candidate | null => {
        const e = resolveEndpoint(model, symbols, { placement, pin });
        if (!e || e.dir !== at.dir) return null;
        const q = model.placements.get(placement)!;
        // Klemmen: die Klemmenart, sonst die Klemmennummer.
        const terminal = q.terminalId ? terminals.get(q.terminalId) : undefined;
        const name = pinName(placement, pin);
        const role = terminal && terminal.kind !== 'standard' ? terminal.kind
          : poleRole(name, potentialName(q.potentialId), terminal?.number.value);
        return { target: { type: 'pin', placement, pin }, at: e.pos, role, dir: e.dir, ...(q.terminalId || name === undefined ? {} : { name }) };
      };
      const list: Candidate[] = p.terminalId && p.deviceId
        // Klemmen derselben Leiste auf gleicher Höhe.
        ? [...model.placements.values()].filter((q) => q.terminalId && q.deviceId === p.deviceId).flatMap((q) => make(q.id, t.pin) ?? []).filter((c) => c.at[1] === at.pos[1])
        : (symbols.get(p.symbol)?.pins ?? []).flatMap((pin) => make(t.placement, pin.id) ?? []);
      const [main, cross] = at.dir === 'left' || at.dir === 'right' ? [1, 0] as const : [0, 1] as const;
      list.sort((a, b) => a.at[main] - b.at[main] || a.at[cross] - b.at[cross]);
      return ordered(list, list.findIndex((c) => c.target.type === 'pin' && c.target.placement === t.placement && c.target.pin === t.pin));
    }
    case 'junction': {
      const j = model.junctions.get(t.id);
      return { list: j ? [{ target: t, at: j.pos, role: 'phase', dir: null }] : [], start: j ? 0 : -1 };
    }
    case 'wire': {
      if (!model.connections.has(t.connection)) return { list: [], start: -1 };
      return { list: [{ target: t, at: t.point, role: poleRole(potentialName(netPotentials(model).get(t.connection))), dir: null }], start: 0 };
    }
    case 'free': return { list: [{ target: t, at: t.point, role: 'phase', dir: null }], start: 0 };
  }
}

const plain = ({ target, at, role }: Candidate): Pole => ({ target, at, role });

/** Rolle eines Leitungsendes wie beim mehrpoligen Verbinden. */
export function endRole(model: PageModel, symbols: Map<string, SymbolDef>, index: ProjectIndex, terminals: Map<Id, Terminal>, target: WireTarget): PoleRole {
  return candidates(model, symbols, index, terminals, target)[0]?.role ?? 'phase';
}

/** Einfache Vereinigung über Schlüssel. */
function groups() {
  const parent = new Map<string, string>();
  const find = (k: string): string => { let root = k; while (parent.has(root)) root = parent.get(root)!; if (root !== k) parent.set(k, root); return root; };
  return { find, union: (a: string, b: string) => { const [x, y] = [find(a), find(b)]; if (x !== y) parent.set(x, y); } };
}

/**
 * Potenziale, die an einem Leitungsende auf dieser Seite schon anliegen, verbunden wie im Seitenauszug (Verbindungspunkte,
 * gemeinsame Anschlüsse, beide Anschlüsse einer Klemme, Abgriffe, Potenziale an Leitungen und Symbolen; auch mehrere).
 * `inherited`: Die neue Leitung hängt an einem Verbindungspunkt, dessen Netz nach `netPotentials` schon ein Potenzial trägt.
 */
export function endPotentials(model: PageModel, symbols: Map<string, SymbolDef>, target: WireTarget): { potentials: Set<Id>; inherited: boolean } {
  const t = normalized(model, target);
  let end: Endpoint | null = null;
  const extra = new Set<Id>();
  if (t.type === 'pin') end = { placement: t.placement, pin: t.pin };
  else if (t.type === 'junction') end = { junction: t.id };
  else if (t.type === 'rail') {
    const rail = model.rails.get(t.rail);
    if (rail) extra.add(rail.potentialId);
    const tap = [...model.junctions.values()].find((j) => j.railId === t.rail && j.pos[0] === t.x);
    if (tap) end = { junction: tap.id };
  } else if (t.type === 'wire') {
    const c = model.connections.get(t.connection);
    const path = c && connectionRoute(model, symbols, c);
    const hit = path && nearestOnPolyline(path, t.point);
    // Wie beim Teilen: am Ende der Leitung gilt deren Endpunkt, sonst entsteht ein Verbindungspunkt in ihrem Netz.
    if (c && path && hit) end = eq(hit.point, path[0]!) ? c.a : eq(hit.point, path.at(-1)!) ? c.b : { junction: `split:${c.id}` };
  }
  const valid = [...model.connections.values()].filter((c) => resolveEndpoint(model, symbols, c.a) && resolveEndpoint(model, symbols, c.b));
  // Wie im Seitenauszug.
  const wide = groups();
  const marks: [string, Id][] = [];
  for (const c of valid) {
    wide.union(endpointKey(c.a), endpointKey(c.b));
    if (c.potentialId) marks.push([endpointKey(c.a), c.potentialId]);
  }
  for (const j of model.junctions.values()) { const rail = j.railId ? model.rails.get(j.railId) : undefined; if (rail) marks.push([endpointKey({ junction: j.id }), rail.potentialId]); }
  for (const p of model.placements.values()) {
    const terminal = keyFunction(p.symbol) === 'terminal';
    if (terminal) wide.union(endpointKey({ placement: p.id, pin: '1' }), endpointKey({ placement: p.id, pin: '2' }));
    if (p.potentialId) marks.push([endpointKey({ placement: p.id, pin: '1' }), p.potentialId]);
  }
  // Nach `netPotentials`: nur über Verbindungspunkte bis zum nächsten Gerät.
  const narrow = groups();
  const narrowMarks: [string, Id][] = [];
  for (const c of model.connections.values()) {
    for (const e of [c.a, c.b]) if ('junction' in e) narrow.union(`c:${c.id}`, `j:${e.junction}`);
    if (c.potentialId) narrowMarks.push([`c:${c.id}`, c.potentialId]);
  }
  for (const j of model.junctions.values()) { const rail = j.railId ? model.rails.get(j.railId) : undefined; if (rail) narrowMarks.push([`j:${j.id}`, rail.potentialId]); }
  let key: string | null = null, narrowKey: string | null = null;
  if (end && 'junction' in end && end.junction.startsWith('split:')) {
    const c = model.connections.get(end.junction.slice(6))!;
    key = endpointKey(c.a);
    narrowKey = `c:${c.id}`;
  } else if (end) {
    key = endpointKey(end);
    narrowKey = 'junction' in end ? `j:${end.junction}` : null;
  }
  const reach = (g: ReturnType<typeof groups>, list: [string, Id][], k: string | null) => (k ? list.filter(([m]) => g.find(m) === g.find(k)).map(([, id]) => id) : []);
  const potentials = new Set([...extra, ...reach(wide, marks, key), ...reach(narrow, narrowMarks, narrowKey)]);
  const inherited = extra.size > 0 || reach(narrow, narrowMarks, narrowKey).length > 0;
  return { potentials, inherited };
}

/**
 * Potenzial «N» bzw. «PE» für eine neue Leitung mit diesen Enden: das erste lebende gleichnamige, sonst neu angelegt
 * (N gestrichelt, PE strichpunktiert, mit ihrem
 * Eintrag der Farbtabelle). Ohne N/PE oder mit beiden zugleich `null`.
 */
export function autoPotential(indexDoc: Y.Doc, ctx: CommandContext, ends: Pole['role'][]): { id: Id; applied: AppliedCommand } | null {
  const n = ends.includes('n'), pe = ends.includes('pe');
  if (n === pe) return null;
  const name = n ? 'N' : 'PE';
  const index = readIndex(indexDoc);
  const existing = [...index.potentials.values()].sort(byOrder).find((p) => !p.deleted && p.name.value === name);
  if (existing) return { id: existing.id, applied: { label: 'Potenzial anlegen', changes: [] } };
  return createPotential(indexDoc, ctx, name, { style: n ? 'dash' : 'dashdot', colorId: templateColorId(index, name) });
}

/** Die ersten `count` Pole ab dem angeklickten. */
export function poles(
  model: PageModel, symbols: Map<string, SymbolDef>, index: ProjectIndex, terminals: Map<Id, Terminal>, t: WireTarget, count: number,
): Pole[] {
  return candidates(model, symbols, index, terminals, t).slice(0, Math.max(1, count)).map(plain);
}

type Vec = [number, number];
const unit = (a: Pt, b: Pt): Vec => [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
/** Quer zur Laufrichtung, im Blatt (y nach unten) rechts der Laufrichtung. */
const normal = ([x, y]: Vec): Vec => [-y, x];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1];
const sub = (a: Pt, b: Pt): Vec => [a[0] - b[0], a[1] - b[1]];

/** Entfernt Punkte, an denen der Weg auf derselben Geraden umkehrt oder geradeaus läuft. */
function cleaned(points: Pt[]): Pt[] {
  let pts = simplify(points);
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = 1; i + 1 < pts.length; i++) {
      const [a, b, c] = [pts[i - 1]!, pts[i]!, pts[i + 1]!];
      if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) { pts = simplify([...pts.slice(0, i), ...pts.slice(i + 1)]); changed = true; break; }
    }
  }
  return pts;
}

/** Wählt die Paare aus den Polen beider Seiten. N und PE gehen immer an N und PE. */
function pairUp(a: Candidate[], b: Candidate[], count: number): { pairs: [Candidate, Candidate][]; missing: Candidate[] } {
  const k = Math.max(1, Math.min(MAX_POLES, Math.floor(count)));
  if (!a.length || !b.length) return { pairs: [], missing: [...a.slice(0, k), ...b.slice(0, k)] };
  if (k === 1) return { pairs: [[a[0]!, b[0]!]], missing: [] };
  const sel = [a.slice(0, k), b.slice(0, k)];
  const all = [a, b];
  for (const role of ['n', 'pe'] as const)
    for (const [mine, other] of [[0, 1], [1, 0]] as const) {
      if (!sel[mine]!.some((c) => c.role === role) || sel[other]!.some((c) => c.role === role)) continue;
      const extra = all[other]!.slice(k).find((c) => c.role === role);
      // Weichen muss zuerst ein N oder PE ohne Gegenstück, erst dann die letzte Phase.
      const unmatched = sel[other]!.findIndex((c, i) => i > 0 && c.role !== 'phase' && !sel[mine]!.some((m) => m.role === c.role));
      const drop = unmatched >= 0 ? unmatched : sel[other]!.findLastIndex((c, i) => i > 0 && c.role === 'phase');
      if (!extra || drop < 0) continue;
      sel[other]!.splice(drop, 1);
      sel[other]!.push(extra);
    }
  const pairs: [Candidate, Candidate][] = [];
  const used = new Set<Candidate>();
  // Gleichnamige Anschlüsse sind ein Leiter: Sie erhalten nie zwei verschieden benannte Gegenstücke (etwa L1 und L2 an
  // zwei Anschlüssen «L»); das spätere Paar entfällt.
  const partner = new Map<string, string>();
  const clash = (c: Candidate, other: Candidate, side: number) => c.name !== undefined && other.name !== undefined && partner.has(`${side}:${c.name}`) && partner.get(`${side}:${c.name}`) !== other.name;
  for (const role of ['phase', 'n', 'pe'] as const) {
    const [x, y] = sel.map((s) => s.filter((c) => c.role === role));
    for (let i = 0; i < Math.min(x!.length, y!.length); i++) {
      const [f, t] = [x![i]!, y![i]!];
      if (clash(f, t, 0) || clash(t, f, 1)) continue;
      if (f.name !== undefined && t.name !== undefined) { partner.set(`0:${f.name}`, t.name); partner.set(`1:${t.name}`, f.name); }
      pairs.push([f, t]); used.add(f).add(t);
    }
  }
  // Reihenfolge nach der Lage auf der Ausgangsseite.
  pairs.sort((p, q) => sel[0]!.indexOf(p[0]) - sel[0]!.indexOf(q[0]));
  return { pairs, missing: [...sel[0]!, ...sel[1]!].filter((c) => !used.has(c)) };
}

/**
 * Plant die Leitungen. Der Weg des ersten Paars folgt `via`; die anderen laufen parallel dazu, an jeder Ecke um ihren
 * Versatz quer zur Laufrichtung verschoben. Abgriffe an Schienen rücken so, dass ihre Leitung gerade weiterläuft.
 * Paare an einem vollen Anschluss werden nicht gezeichnet; die Wege der übrigen bleiben, wie sie ohne die Sperre lägen.
 * Mit `field` wird der Weg des ersten Paars gesucht (`routing.ts`); ein paralleler Weg, der dabei gegen die Regeln der
 * Suche verstösst, wird für sich gesucht.
 */
export function planPoles(
  model: PageModel, symbols: Map<string, SymbolDef>, index: ProjectIndex, terminals: Map<Id, Terminal>,
  from: WireTarget, to: WireTarget, count: number, via: Pt[], field?: RouteField,
): PolePlan {
  const { pairs, missing } = pairUp(candidates(model, symbols, index, terminals, from), candidates(model, symbols, index, terminals, to), count);
  if (!pairs.length) return { pairs: [], missing: missing.map(plain) };
  let [refFrom, refTo] = pairs[0]!;
  const end = (c: Candidate): RouteEnd => ({ at: c.at, dir: c.dir });
  let path = cleaned(route(refFrom.at, refFrom.dir, refTo.at, refTo.dir, via));
  let adjusted = false;
  // Ein Weg, der auf der Schiene entlangliefe, beginnt am Abzweig: Die Leitung läge sonst auf der Schiene.
  const alongRail = (c: Candidate, next: Pt | undefined): Candidate => {
    const r = c.target.type === 'rail' ? model.rails.get(c.target.rail) : undefined;
    if (!r || !next || next[1] !== r.y || next[0] < r.x1 || next[0] > r.x2 || c.target.type !== 'rail') return c;
    return { ...c, target: { ...c.target, x: next[0] }, at: [next[0], r.y] };
  };
  [refFrom, refTo] = [alongRail(refFrom, path.length > 2 ? path[1] : undefined), alongRail(refTo, path.length > 2 ? path.at(-2) : undefined)];
  adjusted = refFrom !== pairs[0]![0] || refTo !== pairs[0]![1];
  if (adjusted) path = cleaned(route(refFrom.at, refFrom.dir, refTo.at, refTo.dir, path.slice(1, -1)));
  // Erst nach dem Nachrücken der Abgriffe prüfen: Die gewohnte Führung bleibt, wo sie den Regeln genügt.
  let found: Pt[] | null = null;
  if (field) {
    found = routeAllowed(field, path, end(refFrom), end(refTo)) ? path : findRoute(field, end(refFrom), end(refTo), via);
    if (found && found !== path) { path = cleaned(found); adjusted = true; }
  }
  const lost: Candidate[] = [];
  const others: PolePair[] = [];
  /** Enden je Paar in `others`, für die Prüfung der parallelen Wege. */
  const otherEnds: [RouteEnd, RouteEnd][] = [];
  if (pairs.length > 1 && path.length > 1) {
    const dirs = path.slice(1).map((b, k) => unit(path[k]!, b));
    const rail = (c: Candidate) => c.target.type === 'rail';
    const first = normal(dirs[0]!), last = normal(dirs.at(-1)!);
    const fromStart = pairs.map(([f]) => dot(sub(f.at, refFrom.at), first));
    const fromEnd = pairs.map(([, t]) => dot(sub(t.at, refTo.at), last));
    const distinct = (d: number[]) => new Set(d).size === d.length;
    // Abgriffe an Schienen passen sich an; den Versatz geben Geräte und Klemmen vor, sonst der Polabstand von 5 mm.
    const choices = rail(refFrom) && !rail(refTo) ? [fromEnd, fromStart] : [fromStart, fromEnd];
    const offsets = choices.find(distinct) ?? pairs.map((_, i) => i * 2 * GRID);
    const corner = (j: number, d: number): Vec => {
      const [n1, n2] = [normal(dirs[j]!), normal(dirs[j + 1]!)];
      return [d * (n1[0] + n2[0]), d * (n1[1] + n2[1])];
    };
    // U-Form: Das mittlere Teilstück rückt so weit hinaus, dass auch der innerste Pol zuerst vom Anschluss wegläuft.
    if (path.length === 4 && dirs[0]![0] === -dirs[2]![0] && dirs[0]![1] === -dirs[2]![1]) {
      const out = dirs[0]!;
      const along = (p: Pt, j: number, d: number, end: Pt) => { const c = corner(j, d); return dot(sub([p[0] + c[0], p[1] + c[1]], end), out); };
      const shortest = Math.min(...pairs.flatMap(([f, t], i) => [along(path[1]!, 0, offsets[i]!, f.at), along(path[2]!, 1, offsets[i]!, t.at)]));
      const need = 2 * GRID - shortest;
      if (need > 0) {
        const move = (p: Pt): Pt => [p[0] + need * out[0], p[1] + need * out[1]];
        path = [path[0]!, move(path[1]!), move(path[2]!), path[3]!];
        adjusted = true;
      }
    }
    for (let i = 1; i < pairs.length; i++) {
      const d = offsets[i]!;
      const shift = (c: Candidate, n: Vec, anchor: Candidate): Candidate | null => {
        if (c.target.type !== 'rail') return c;
        const r = model.rails.get(c.target.rail)!;
        // Läuft der Weg senkrecht von der Schiene weg, sitzt der Abgriff auf der Linie des Pols.
        const x = snap(anchor.at[0] + (n[0] !== 0 ? d * n[0] : 0));
        return x < r.x1 || x > r.x2 ? null : { ...c, target: { ...c.target, x }, at: [x, r.y] };
      };
      const f = shift(pairs[i]![0], first, refFrom), t = shift(pairs[i]![1], last, refTo);
      if (!f || !t) { lost.push(...pairs[i]!); continue; }
      const corners = path.slice(1, -1).map((p, j): Pt => { const c = corner(j, d); return [p[0] + c[0], p[1] + c[1]]; });
      others.push({ from: plain(f), to: plain(t), via: cleaned(route(f.at, f.dir, t.at, t.dir, corners)).slice(1, -1), routed: !!found });
      otherEnds.push([end(f), end(t)]);
    }
  } else for (const [f, t] of pairs.slice(1)) { others.push({ from: plain(f), to: plain(t), via: [], routed: false }); otherEnds.push([end(f), end(t)]); }
  const head: PolePair = { from: plain(refFrom), to: plain(refTo), via: adjusted ? path.slice(1, -1) : via, routed: !!found };
  if (found && field) {
    // Parallele Wege nach den Regeln der Suche prüfen, sonst einzeln suchen; jeder Weg ist für die nächsten Hindernis.
    let planned = withPaths(field, [path]);
    for (const [i, pair] of others.entries()) {
      const [a, b] = otherEnds[i]!;
      let line = cleaned(route(a.at, a.dir, b.at, b.dir, pair.via));
      if (!routeAllowed(planned, line, a, b)) {
        const own = findRoute(planned, a, b);
        if (own) { line = own; pair.via = own.slice(1, -1); } else pair.routed = false;
      }
      planned = withPaths(planned, [line]);
    }
  }
  const { free, full } = withinLimit(model, symbols, [head, ...others]);
  return { pairs: free, missing: [...[...missing, ...lost].map(plain), ...full] };
}

/** Trennt die Paare ab, die an einem Anschluss mehr als `MAX_WIRES` Leiter ergäben, die eben geplanten mitgezählt. */
function withinLimit(model: PageModel, symbols: Map<string, SymbolDef>, pairs: PolePair[]): { free: PolePair[]; full: Pole[] } {
  const planned = new Map<string, number>();
  const free: PolePair[] = [], full: Pole[] = [];
  for (const pair of pairs) {
    const added = new Map<string, number>();
    const fits = [pair.from, pair.to].every(({ target }) => {
      const t = asPinTarget(model, symbols, target);
      if (t.type !== 'pin') return true;
      const slot = pinSlot(model, t.placement, t.pin);
      added.set(slot, (added.get(slot) ?? 0) + 1);
      return pinWires(model, t.placement, t.pin) + (planned.get(slot) ?? 0) + added.get(slot)! <= MAX_WIRES;
    });
    if (!fits) { full.push(pair.from, pair.to); continue; }
    for (const [slot, n] of added) planned.set(slot, (planned.get(slot) ?? 0) + n);
    free.push(pair);
  }
  return { free, full };
}

/** Legt alle geplanten Leitungen als einzelne Verbindungen an, in einem Rückgängig-Schritt; mit `link` samt N und PE. */
export function connectPoles(doc: Y.Doc, ctx: CommandContext, symbols: Map<string, SymbolDef>, plan: PolePlan, link?: WireLink): AppliedCommand | null {
  const done: AppliedCommand[] = [];
  try {
    for (const { from, to, via, routed } of plan.pairs) {
      const made = connect(doc, ctx, symbols, from.target, to.target, via, link, { routed });
      if (made) done.push(made.applied);
    }
  } catch (error) {
    // Nichts halb Angelegtes stehen lassen.
    if (done.length) undoCommand(ctx, combine('Verbinden', ...done));
    throw error;
  }
  return done.length ? combine('Verbinden', ...done) : null;
}
