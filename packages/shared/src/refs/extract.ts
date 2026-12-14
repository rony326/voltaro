/** Seitenauszug: alles, was andere Seiten über eine Seite wissen müssen (Teil von `refs.ts`). */
import type * as Y from 'yjs';
import { z } from 'zod';
import { PURPOSE_SIDES } from '../entities';
import type { Id } from '../ids';
import { endpointKey, type Connection, type Endpoint, type PageModel } from '../page';
import { keyFunction } from '../symbols';

/** Wird erhöht, wenn sich der Aufbau der Auszüge ändert: Der Server baut sie dann neu. */
export const EXTRACT_VERSION = 9;
const str = z.string().max(200);
const int = z.number().int();
const extra = z.object({ p: str.optional(), r: str.optional(), rc: z.array(str).optional(), pn: z.record(z.string(), str).optional(), pf: z.array(str).optional(), t: str.optional(), pa: z.enum(PURPOSE_SIDES).optional(), pb: z.literal('top').optional() });
/**
 * Kompakter Seitenauszug, Elemente werden über ihren Platz in `p` angesprochen.
 * p: [id, Symbol, Betriebsmittel, x, y, Drehung, gespiegelt, Zusatz?]
 *    Zusatz: p Potenzial, r Verweis, rc widersprüchliche Verweise, pn Anschlussnamen, pf fixierte oder widersprüchliche Anschlussnamen, t Klemme,
 *    pa Lage des Verwendungszwecks an der Klemme (oben oder unten), pb Verwendungszweck des Klemmenblocks oben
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
      ...(e.terminalId && e.purposeAt ? { pa: e.purposeAt } : {}),
      ...(e.terminalId && e.blockPurposeAt ? { pb: e.blockPurposeAt } : {}),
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
