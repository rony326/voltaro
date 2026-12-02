import type * as Y from 'yjs';
import { run, type AppliedCommand, type CommandContext } from './commands';
import type { Id } from './ids';
import { flatEntries, resolveMv, type MvValue } from './mv';
import type { Located, Project } from './refs';
import { isChannelCarrier, type SymbolDef } from './symbols';

/**
 * Kanäle eines Geräts (Loxone, später DMX4ALL) und ihre Zuordnung zu Kanalkontakten im Strompfad.
 *
 * Ein Kanalkontakt (`basis:kanalkontakt`) ist eine weitere Darstellung desselben Betriebsmittels. Gewählt wird ein Kanal,
 * indem die Anschlussnamen der Darstellung (`pin:1`, `pin:2`) die Namen der Geräteanschlüsse erhalten: Es gibt keine neue
 * Datenstruktur, Spiegel, Rückverweis und Doppelprüfung laufen wie bei Spule und Kontakt in `refs.ts` und `contacts.ts`.
 */
export const CHANNEL_CONTACT = 'basis:kanalkontakt';
export const isChannelContactKey = (key: string): boolean => key.split('@')[0] === CHANNEL_CONTACT;

export type ChannelKind = 'relay' | 'input' | 'analogIn' | 'analogOut' | 'dimmer' | 'dmx';
/** `pins`: Namen der Geräteanschlüsse, wie sie der Kontakt übernimmt. */
export interface Channel { id: string; label: string; kind: ChannelKind; pins: string[] }

const KIND_ORDER: ChannelKind[] = ['relay', 'input', 'analogIn', 'analogOut', 'dimmer', 'dmx'];

/** Namensregeln für Geräteanschlüsse; die erste passende bestimmt Kanal und Art. */
const RULES: { pattern: RegExp; kind: (symbolId: string) => ChannelKind }[] = [
  { pattern: /^(Q\d+)\.[12]$/, kind: () => 'relay' },
  { pattern: /^(I\d+)$/, kind: () => 'input' },
  { pattern: /^(AI\d+)(?: ?[+-])?$/, kind: () => 'analogIn' },
  // Die Ausgänge der Dimmer Extension sind Dimmerkanäle.
  { pattern: /^(AQ\d+)$/, kind: (id) => (id.includes('dimmer') ? 'dimmer' : 'analogOut') },
  { pattern: /^(Dim \d+)(?: N)?$/, kind: () => 'dimmer' },
];

/**
 * Kanäle, deren Anschlussnamen keiner Regel folgen, je Symbol (ohne Fassung), zusätzlich zu den Regeln. Fehlt dem
 * eingefrorenen Symbol ein Anschluss, fällt der Kanal weg.
 */
const SPECIAL: Record<string, Channel[]> = {
  // Nano IO Air: Relais schalten auf L' bzw. L'', je zwei Klemmen.
  'loxone:nano-io-air': [
    { id: 'Q1', label: 'Q1', kind: 'relay', pins: ["L'.1", "L'.2"] }, { id: 'Q2', label: 'Q2', kind: 'relay', pins: ["L''.1", "L''.2"] },
  ],
  // Nano 2 Relay Tree: zwei Relais mit gemeinsamem COMMON.
  'loxone:nano-2-relay-tree': [
    { id: 'UP', label: 'UP', kind: 'relay', pins: ['COMMON', 'UP'] }, { id: 'DOWN', label: 'DOWN', kind: 'relay', pins: ['COMMON', 'DOWN'] },
  ],
  'loxone:nano-relay-air': [{ id: 'Load', label: 'Load', kind: 'relay', pins: ['Load'] }],
  // Nano DI Tree: Eingänge nur mit Ziffer beschriftet.
  'loxone:nano-di-tree': Array.from({ length: 6 }, (_, i): Channel => ({ id: `I${i + 1}`, label: `I${i + 1}`, kind: 'input', pins: [String(i + 1)] })),
};

/** Nummerierte Kanäle nach Nummer, benannte (UP, DOWN) in der Reihenfolge am Gerät. */
const byNumber = (a: string, b: string) => (/\d/.test(a) && /\d/.test(b) ? a.localeCompare(b, 'de-CH', { numeric: true }) : 0);

/** Kanäle eines Gerätesymbols, nach Art (Relais, Eingänge, Analog, Dimmer) und Nummer geordnet. */
export function channelsOf(symbol: SymbolDef | undefined): Channel[] {
  // Nur Kanalträger: Ein anderes Gerät mit Namen wie Q1.1 (Siemens LOGO!) hätte keinen Spiegel und keinen Rückverweis.
  if (!symbol || !isChannelCarrier(symbol.id)) return [];
  const names = new Set(symbol.pins.map((p) => p.name));
  const found = new Map<string, Channel>();
  for (const c of SPECIAL[symbol.id] ?? []) if (c.pins.every((n) => names.has(n))) found.set(c.id, { ...c, pins: [...c.pins] });
  for (const name of names) {
    for (const rule of RULES) {
      const m = rule.pattern.exec(name);
      if (!m) continue;
      const id = m[1]!;
      const channel = found.get(id) ?? { id, label: id, kind: rule.kind(symbol.id), pins: [] };
      channel.pins.push(name);
      found.set(id, channel);
      break;
    }
  }
  return [...found.values()].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || byNumber(a.id, b.id));
}

/** Anschlussnamen des Kanalkontakts: zwei Klemmen auf `1` und `2`, ein einzelner Anschluss nur auf `1`. */
export const channelNames = (channel: Channel): Record<string, string> => ({ 1: channel.pins[0] ?? '', 2: channel.pins[1] ?? '' });

/** Kennung einer Kanalwahl aus den Anschlussnamen: leer, wenn kein Kanal gewählt ist. */
export const channelKey = (names: (string | undefined)[]): string => [...new Set(names.filter((n): n is string => !!n))].join('/');
const chosenKey = (l: Located): string => channelKey(['1', '2'].map((pin) => l.placement.pn?.[pin]));

/** Kennung, unter der ein Kanal in `usedChannels` steht. */
export const keyOfChannel = (channel: Channel): string => channelKey(Object.values(channelNames(channel)));

/** Gewählter Kanal einer Darstellung nach ihren aktuellen Anschlussnamen. */
export function channelOf(channels: Channel[], placement: { pinNames?: Record<string, MvValue> | undefined }): Channel | undefined {
  const key = channelKey(['1', '2'].map((pin) => placement.pinNames?.[pin]?.value));
  return key ? channels.find((c) => keyOfChannel(c) === key) : undefined;
}

/** Kennung der Kanalwahl eines Kontakts für die Doppelprüfung; leer ohne Wahl. */
export const channelContactKey = (l: Located): string => (isChannelContactKey(l.placement.s) ? chosenKey(l) : '');

/** Belegte Kanäle eines Geräts (Kennung → Kontakt), ohne die Darstellung `except`. Nur lebende Darstellungen zählen. */
export function usedChannels(project: Project, deviceId: Id, except: Id): Map<string, Located> {
  const result = new Map<string, Located>();
  for (const l of project.byDevice.get(deviceId) ?? []) {
    if (l.placement.id === except) continue;
    const key = channelContactKey(l);
    if (key && !result.has(key)) result.set(key, l);
  }
  return result;
}

/** Erster Kanalträger des Geräts mit Kanälen (der Gerätekasten). */
export function channelSource(project: Project, deviceId: Id): Located | undefined {
  return (project.byDevice.get(deviceId) ?? []).find((l) => isChannelCarrier(l.placement.s) && channelsOf(l.symbol).length > 0);
}

/**
 * Ordnet einem Kanalkontakt einen Kanal zu: setzt die Anschlussnamen von Hand, damit keine Automatik sie überschreibt.
 * Gleichzeitige Wahl zweier Personen ergibt einen Konflikt wie bei jedem Mehrwertfeld; eine neue Wahl löst ihn.
 */
export function setChannel(pageDoc: Y.Doc, ctx: CommandContext, placementId: Id, channel: Channel): AppliedCommand {
  return run(pageDoc, ctx, 'Kanal zuordnen', (r) => {
    const entity = r.entity('placements', placementId);
    for (const [pin, name] of Object.entries(channelNames(channel))) {
      const current = resolveMv(flatEntries(entity, `pin:${pin}`));
      if (!current.conflict && current.candidates.length && current.value === name && current.mode === 'manual') continue;
      r.mv('placements', placementId, `pin:${pin}`, r.entry(name, 'manual'));
    }
  });
}

/**
 * «Kein Kanal»: entfernt die Anschlussnamen des Kanalkontakts, er zeigt wieder «?». Ein Schritt, Undo stellt die vorige
 * Wahl wieder her. Ohne Wahl schreibt der Befehl nichts.
 */
export function clearChannel(pageDoc: Y.Doc, ctx: CommandContext, placementId: Id): AppliedCommand {
  return run(pageDoc, ctx, 'Kanal entfernen', (r) => {
    for (const pin of ['1', '2']) r.clearFlat('placements', placementId, `pin:${pin}`);
  });
}
