import type * as Y from 'yjs';
import { run, setPlain, combine, type AppliedCommand, type CommandContext } from './commands';
import { entityMap } from './index-doc';
import type { Id } from './ids';
import { flatEntries, resolveMv } from './mv';
import { readPage, type PageModel } from './page';
import type { Located, Project } from './refs';
import { ALREADY_ON_PAGE } from './panels';
import { keyFunction } from './symbols';
import { channelContactKey, chosenChannel, isChannelContactKey, keyOfChannel, type Channel } from './channels';

/**
 * Anschlussnummern der Hilfskontakte: Ordnungsziffer des Kontakts am Gerät, dahinter die Funktionsziffer des Symbols
 * (Öffner 1/2, Schliesser 3/4, Wechsler 1/2/4, verzögert: Öffner 5/6, Schliesser 7/8). Hauptkontakte und fremde Symbole bleiben unberührt.
 */
const DIGITS: Record<string, Record<string, number>> = {
  'basis:oeffner': { '21': 1, '22': 2 },
  'basis:schliesser': { '13': 3, '14': 4 },
  'basis:wechsler': { '11': 1, '12': 2, '14': 4 },
  'basis:schliesser-ansprech': { '17': 7, '18': 8 },
  'basis:schliesser-rueckfall': { '17': 7, '18': 8 },
  'basis:oeffner-ansprech': { '25': 5, '26': 6 },
  'basis:oeffner-rueckfall': { '25': 5, '26': 6 },
};

/** Funktionsziffer je Anschluss-ID; `null` für alles, was nicht nummeriert wird. */
export function contactDigits(symbolKey: string): Record<string, number> | null {
  return DIGITS[symbolKey.split('@')[0]!] ?? null;
}

/** Gemeinsame Ordnungsziffer der Namen: «21», «22» → 2. Uneinheitlich oder keine Zahl → `null`. */
export function contactOrdinal(pinNames: string[]): number | null {
  const ordinals = new Set(pinNames.map((n) => (/^[1-9]\d*\d$/.test(n) ? Number(n.slice(0, -1)) : NaN)));
  const [only] = ordinals;
  return ordinals.size === 1 && Number.isInteger(only) ? only! : null;
}

/** Kleinste freie Ordnungsziffer ab 1. */
export function nextOrdinal(used: Iterable<number>): number {
  const taken = new Set(used);
  let n = 1;
  while (taken.has(n)) n++;
  return n;
}

/** Anschluss-ID → Name für eine Ordnungsziffer; über 9 zweistellig vorangestellt (103/104). */
export function contactNames(symbolKey: string, ordinal: number): Record<string, string> {
  return Object.fromEntries(Object.entries(contactDigits(symbolKey) ?? {}).map(([pin, digit]) => [pin, `${ordinal}${digit}`]));
}

/** Angezeigte Namen eines Kontakts in der Reihenfolge seiner Funktionsziffern; ohne gesetzten Namen der des Symbols. */
const shownNames = (l: Located): string[] =>
  Object.keys(contactDigits(l.placement.s) ?? {}).map((pin) => l.placement.pn?.[pin] ?? l.symbol?.pins.find((p) => p.id === pin)?.name ?? pin);
const isFixed = (l: Located) => (l.placement.pf ?? []).some((pin) => pin in (contactDigits(l.placement.s) ?? {}));

/** Lebende Kontakte eines Geräts in Blattreihenfolge, nur aus `byDevice` dieses Geräts. */
const contactsOf = (project: Project, deviceId: Id): Located[] => (project.byDevice.get(deviceId) ?? []).filter((l) => contactDigits(l.placement.s));

/**
 * Namen für einen Kontakt, der dem Gerät zugeordnet wird; belegt sind die Ziffern aller anderen Kontakte des Geräts.
 * `page`: aktueller Stand der eigenen Seite. Er gilt vor der Auswertung, die einer raschen Folge von Zuordnungen nachhinkt.
 */
export function contactNamesFor(project: Project, deviceId: Id, placementId: Id, symbolKey: string, page?: PageModel): Record<string, string> | null {
  if (!contactDigits(symbolKey)) return null;
  const onPage = [...(page?.placements.values() ?? [])].filter((p) => p.deviceId === deviceId && p.id !== placementId && contactDigits(p.symbol))
    .map((p) => Object.keys(contactDigits(p.symbol)!).map((pin) => p.pinNames?.[pin]?.value ?? pin));
  const used = contactsOf(project, deviceId).filter((l) => l.placement.id !== placementId && !page?.placements.has(l.placement.id))
    .map(shownNames).concat(onPage).flatMap((n) => contactOrdinal(n) ?? []);
  return contactNames(symbolKey, nextOrdinal(used));
}

/**
 * Setzt die Namen als automatische Werte. Ist einer der Anschlüsse von Hand gesetzt oder widersprüchlich,
 * bleibt der ganze Kontakt, wie er ist.
 */
export function assignContactNames(pageDoc: Y.Doc, ctx: CommandContext, placementId: Id, names: Record<string, string>): AppliedCommand {
  return run(pageDoc, ctx, 'Anschlüsse nummerieren', (r) => {
    const entity = r.entity('placements', placementId);
    const current = Object.keys(names).map((pin) => [pin, resolveMv(flatEntries(entity, `pin:${pin}`))] as const);
    if (current.some(([, v]) => v.conflict || v.mode === 'manual')) return;
    for (const [pin, v] of current) if (!v.candidates.length || v.value !== names[pin]) r.mv('placements', placementId, `pin:${pin}`, r.entry(names[pin]!, 'auto'));
  });
}

/** Ordnet eine Darstellung einem Gerät zu; ein Kontakt erhält dabei im selben Schritt seine Anschlussnummern. */
export function assignToDevice(pageDoc: Y.Doc, ctx: CommandContext, project: Project, placementId: Id, deviceId: Id, locationId: Id): AppliedCommand {
  const symbol = entityMap(pageDoc, 'placements').get(placementId)?.get('symbol');
  // Auf einer Front steht ein Betriebsmittel höchstens einmal (wie `placeFrontDevice`). Ist die Darstellung noch nicht ausgewertet,
  // gilt eine Ansicht als Frontgerät.
  const located = project.placements.get(placementId);
  const front = located ? project.index.pages.get(located.pageId)?.type === 'front' : typeof symbol === 'string' && keyFunction(symbol) === 'view';
  if (front && [...readPage(pageDoc).placements.values()].some((p) => p.id !== placementId && p.deviceId === deviceId)) throw new Error(ALREADY_ON_PAGE);
  const names = typeof symbol === 'string' && contactDigits(symbol) ? contactNamesFor(project, deviceId, placementId, symbol, readPage(pageDoc)) : null;
  return combine('Betriebsmittel zuordnen',
    setPlain(pageDoc, ctx, { kind: 'placements', id: placementId, field: 'deviceId' }, deviceId),
    setPlain(pageDoc, ctx, { kind: 'placements', id: placementId, field: 'locationId' }, locationId),
    ...(names ? [assignContactNames(pageDoc, ctx, placementId, names)] : []));
}

export interface ContactRenumbering { pageId: Id; placementId: Id; from: string[]; to: Record<string, string> }

/** «Anschlüsse neu nummerieren»: automatische Nummern in Blattreihenfolge; fixierte bleiben und belegen ihre Ziffer. */
export function planContactRenumber(project: Project, deviceId: Id): ContactRenumbering[] {
  const contacts = contactsOf(project, deviceId);
  const used = new Set(contacts.filter(isFixed).flatMap((l) => contactOrdinal(shownNames(l)) ?? []));
  return contacts.filter((l) => !isFixed(l)).flatMap((l) => {
    const ordinal = nextOrdinal(used);
    used.add(ordinal);
    const from = shownNames(l), to = contactNames(l.placement.s, ordinal);
    return from.join('/') === Object.values(to).join('/') ? [] : [{ pageId: l.pageId, placementId: l.placement.id, from, to }];
  });
}

/**
 * Doppelte Anschlussnummern je Gerät: gemeldet am ersten Kontakt in Blattreihenfolge, der eine Nummer wiederholt.
 * Kontakte mit einem Kanal des Geräts (`channels`) zählen mit ihrem ganzen Kanal («Q1.1/Q1.2»): Ein Anschluss zweier
 * Kanäle (COMMON) ist kein Doppel, ein Schliesser und ein Öffner auf demselben Wechsler sind eines.
 */
export function contactDuplicates(contacts: Located[], channels: Channel[] = []): { at: Located; names: string[] } | null {
  // Einzelne Anschlussnamen gewöhnlicher Kontakte und gewählte Kanäle.
  const names = new Set<string>(), chosen = new Set<string>(), twice = new Set<string>();
  let at: Located | undefined;
  const hit = (n: string, l: Located) => { twice.add(n); at ??= l; };
  for (const l of contacts) {
    const channel = chosenChannel(channels, l);
    const key = channel ? keyOfChannel(channel) : channelContactKey(l);
    if (key || isChannelContactKey(l.placement.s)) {
      if (!key) continue;
      // Auch ein gewöhnlicher Anschluss mit dem Namen eines Kanals mit einer Klemme (I2) belegt ihn.
      if (chosen.has(key) || names.has(key)) hit(key, l);
      chosen.add(key);
      continue;
    }
    const own = new Set(shownNames(l));
    for (const n of own) if (names.has(n) || chosen.has(n)) hit(n, l);
    for (const n of own) names.add(n);
  }
  return at ? { at, names: [...twice].sort((a, b) => a.localeCompare(b, 'de-CH', { numeric: true })) } : null;
}

/** Hilfskontakt oder Kanalkontakt: beide prüft die Doppelprüfung; nummeriert werden nur Hilfskontakte. */
export const isContact = (l: Located) => contactDigits(l.placement.s) !== null || isChannelContactKey(l.placement.s);
