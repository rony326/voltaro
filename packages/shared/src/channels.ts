import type * as Y from 'yjs';
import { combine, run, type AppliedCommand, type CommandContext } from './commands';
import { assignContactNames, contactNamesFor } from './contacts';
import { entityMap } from './index-doc';
import type { Id } from './ids';
import { flatEntries, resolveMv, type MvValue } from './mv';
import { readPage } from './page';
import type { Located, Project } from './refs';
import { isChannelCarrier, type SymbolDef } from './symbols';
import { WAGO_LIBRARY } from './vendor-wago';

/**
 * Kanäle eines Geräts (Loxone, DMX4ALL) und ihre Zuordnung zu Kanalkontakten im Strompfad.
 *
 * Ein Kanalkontakt (`basis:kanalkontakt`) ist eine weitere Darstellung desselben Betriebsmittels. Gewählt wird ein Kanal,
 * indem die Anschlussnamen der Darstellung (`pin:1`, `pin:2`) die Namen der Geräteanschlüsse erhalten: Es gibt keine neue
 * Datenstruktur, Spiegel, Rückverweis und Doppelprüfung laufen wie bei Spule und Kontakt in `refs.ts` und `contacts.ts`.
 * Ebenso wählen Schliesser, Öffner und Wechsler einen passenden Kanal (`channelsFor`); die Wahl ersetzt ihre Nummer.
 */
export const CHANNEL_CONTACT = 'basis:kanalkontakt';
export const isChannelContactKey = (key: string): boolean => key.split('@')[0] === CHANNEL_CONTACT;

export type ChannelKind = 'relay' | 'output' | 'input' | 'analogIn' | 'analogOut' | 'dimmer' | 'dmx';
/**
 * `pins`: Namen der Geräteanschlüsse, wie sie der Kontakt übernimmt. `changeover`: Wechsler mit den Klemmen
 * gemeinsam, Öffner, Schliesser in dieser Reihenfolge.
 */
export interface Channel { id: string; label: string; kind: ChannelKind; pins: string[]; changeover?: true }

const KIND_ORDER: ChannelKind[] = ['relay', 'output', 'input', 'analogIn', 'analogOut', 'dimmer', 'dmx'];

type Rule = { pattern: RegExp; kind: (symbol: SymbolDef) => ChannelKind | null; label?: (id: string) => string };

/** Namensregeln für Anschlüsse der Loxone-Kästen; die erste passende bestimmt Kanal und Art. */
const LOXONE: Rule[] = [
  { pattern: /^(Q\d+)\.[12]$/, kind: () => 'relay' },
  { pattern: /^(I\d+)$/, kind: () => 'input' },
  { pattern: /^(AI\d+)(?: ?[+-])?$/, kind: () => 'analogIn' },
  // Die Ausgänge der Dimmer Extension sind Dimmerkanäle.
  { pattern: /^(AQ\d+)$/, kind: (s) => (s.id.includes('dimmer') ? 'dimmer' : 'analogOut') },
  { pattern: /^(Dim \d+)(?: N)?$/, kind: () => 'dimmer' },
];

/** DMX4ALL: Ausgänge `OUTn` sind an LED-Dimmern Dimmerkanäle, an den 0-10-V-Schnittstellen Analogausgänge, sonst keine Kanäle. */
const ANALOG_OUT = new Set(['dmx4all:dmx-analog-0-10v-8-kanal', 'dmx4all:dmx-analog-0-10v-1-kanal']);
const isLedDimmer = (s: SymbolDef) => s.category === 'DMX4ALL LED-Dimmer' || /led-dimmer/.test(s.id);
const outKind = (s: SymbolDef): ChannelKind | null => (isLedDimmer(s) ? 'dimmer' : ANALOG_OUT.has(s.id) ? 'analogOut' : null);
/**
 * DMX-Gruppen sind nur an Splittern, Mergern und Playern Kanäle (eigene Linien); der Haupt-DMX anderer Geräte
 * (Ein- und Ausgang des 16xRGB, Anschlussdose TwinPOE) nicht.
 */
const DMX_GROUP_CATEGORIES = new Set(['DMX4ALL Splitter und Merger', 'DMX4ALL Player und Zubehör']);
const dmxKind = (s: SymbolDef): ChannelKind | null => (DMX_GROUP_CATEGORIES.has(s.category) ? 'dmx' : null);

/**
 * Namensregeln für Anschlüsse der DMX4ALL-Kästen (`vendor-dmx4all.ts`). Haupt-DMX, Versorgung, Pixel-, Servo- und
 * Busanschlüsse sind keine Kanäle.
 */
const DMX4ALL: Rule[] = [
  // Relaisklemmen n.1/n.2; beim Wechsler bleibt n.3 aussen vor (welche Klemmen der Schliesser sind, ist ungeprüft).
  { pattern: /^(\d+)\.[12]$/, kind: () => 'relay', label: (n) => `Relais ${n}` },
  { pattern: /^(IN\d+)$/, kind: () => 'input' },
  { pattern: /^(ANALOG\d*)$/, kind: () => 'analogOut' },
  { pattern: /^(OUT\d*)(?: ?[+-])?$/, kind: outKind },
  { pattern: /^(LED\d+)[+-]$/, kind: () => 'dimmer' },
  { pattern: /^(PWM\d+)$/, kind: () => 'dimmer' },
  // Farbkanäle: «R (-)» am LED-Dimmer 4, «1 R» am 16xRGB.
  { pattern: /^([RGBW]) \(-\)$/, kind: () => 'dimmer' },
  { pattern: /^(\d+ [RGB])$/, kind: () => 'dimmer' },
  // DMX-Gruppen mit eigenem Vorsatz (IN, THRU, OUT1, DMX1 …).
  { pattern: /^(\S+) DMX[+-]$/, kind: dmxKind },
  { pattern: /^(DMX\d+|DMX OUT) ?[+-]$/, kind: dmxKind },
];

/** Siemens LOGO!: Relais `Qn.1`/`Qn.2`, Transistorausgänge `Qn`, Eingänge `In`. Analogmodule ohne Kanäle. */
const SIEMENS: Rule[] = [
  { pattern: /^(Q\d+)\.[12]$/, kind: () => 'relay' },
  { pattern: /^(Q\d+)$/, kind: () => 'output' },
  // An den Analogmodulen (AM2) ist `In` ein Stromeingang.
  { pattern: /^(I\d+)$/, kind: (s) => (s.id.includes('-am2') ? null : 'input') },
];

/**
 * WAGO 750: Klemmennummer und Bezeichnung stehen zusammen (`1 DI 1`). Relaisklemmen tragen nur Ziffern: `n3`/`n4`
 * Schliesser, `n1`/`n2`/`n4` Wechsler (Wechsler erkennt `channelsOf` an den drei Klemmen).
 */
const WAGO: Rule[] = [
  { pattern: /^(?:\d+ )?(DI(?: \d+)?)$/, kind: () => 'input' },
  { pattern: /^(?:\d+ )?(DO \d+)(?:\.[12])?$/, kind: () => 'output' },
  { pattern: /^([1-9])[1-4]$/, kind: () => 'relay', label: (n) => `Relais ${n}` },
];

const RULES: Record<string, Rule[]> = { loxone: LOXONE, dmx4all: DMX4ALL, siemens: SIEMENS, wago: WAGO };

/**
 * Kanäle, deren Anschlussnamen keiner Regel folgen, je Symbol (ohne Fassung), zusätzlich zu den Regeln. Fehlt dem
 * eingefrorenen Symbol ein Anschluss, fällt der Kanal weg.
 */
const rgbw = (): Channel[] => ['R', 'G', 'B', 'W'].map((c) => ({ id: c, label: c, kind: 'dimmer', pins: [c] }));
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
  // RGBW-Dimmer: je Farbklemme ein Dimmerkanal. Leuchten mit RGBW-Eingängen (Pendulum) haben keine Kanäle.
  'loxone:rgbw-24v-dimmer-tree': rgbw(), 'loxone:rgbw-24v-compact-dimmer-tree': rgbw(),
  'loxone:rgbw-24v-dimmer-air': rgbw(), 'loxone:rgbw-24v-compact-dimmer-air': rgbw(), 'loxone:multi-extension-air': rgbw(),
};

/** Unnummerierte Kanäle (UP, DOWN, IN, THRU) vor den nummerierten, diese nach ihrer ersten Zahl; sonst wie am Gerät. */
const number = (id: string) => { const m = /\d+/.exec(id); return m ? Number(m[0]) : -1; };
/** Farbkanäle in der Reihenfolge R, G, B, W (auch «1 R», «1 G» …); andere bleiben, wie sie am Gerät stehen. */
const colour = (id: string) => { const m = /(?:^|\s)([RGBW])$/.exec(id); return m ? 'RGBW'.indexOf(m[1]!) : -1; };

const cache = new WeakMap<SymbolDef, Channel[]>();

/** Die Front eines WAGO-Moduls hat keine Anschlüsse: Ihre Kanäle sind die des Schemasymbols. */
const VIEW = 'wago-view:';
const schematicOf = (symbol: SymbolDef): SymbolDef | undefined =>
  (symbol.id.startsWith(VIEW) ? WAGO_LIBRARY.find((x) => x.id === `wago:${symbol.id.slice(VIEW.length)}`) : symbol);

/** Kanäle eines Gerätesymbols, nach Art (Relais, Ausgänge, Eingänge, Analog, Dimmer, DMX) und Nummer geordnet. */
export function channelsOf(of: SymbolDef | undefined): Channel[] {
  const symbol = of && schematicOf(of);
  // Nur Kanalträger: Ein anderes Gerät mit Relaisklemmen (Waveshare) hätte keinen Spiegel und keinen Rückverweis.
  if (!symbol || !isChannelCarrier(symbol.id)) return [];
  let result = cache.get(symbol);
  if (!result) cache.set(symbol, (result = findChannels(symbol)));
  return result;
}

function findChannels(symbol: SymbolDef): Channel[] {
  const rules = RULES[symbol.id.split(':')[0]!] ?? [];
  const names = new Set(symbol.pins.map((p) => p.name));
  const found = new Map<string, Channel>();
  for (const c of SPECIAL[symbol.id] ?? []) if (c.pins.every((n) => names.has(n))) found.set(c.id, { ...c, pins: [...c.pins] });
  for (const name of names) {
    for (const rule of rules) {
      const m = rule.pattern.exec(name);
      if (!m) continue;
      const kind = rule.kind(symbol);
      if (!kind) break;
      const label = rule.label ? rule.label(m[1]!) : m[1]!;
      const channel = found.get(label) ?? { id: label, label, kind, pins: [] };
      channel.pins.push(name);
      found.set(label, channel);
      break;
    }
  }
  // DMX-Paare mit + auf Anschluss 1 und - auf Anschluss 2, wie am Gerät meist beschriftet.
  for (const c of found.values()) if (c.kind === 'dmx') c.pins.sort((x, y) => Number(x.endsWith('-')) - Number(y.endsWith('-')));
  // WAGO-Relais: Klemmen aufsteigend; n1/n2/n4 ist ein Wechsler, n3/n4 ein Schliesser, alles andere kein Kanal.
  if (symbol.id.startsWith('wago:')) for (const c of [...found.values()].filter((x) => x.kind === 'relay')) {
    c.pins.sort();
    const digits = c.pins.map((n) => n.slice(-1)).join('');
    if (digits === '124') c.changeover = true;
    else if (digits !== '34') found.delete(c.id);
  }
  return [...found.values()].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || number(a.id) - number(b.id) || colour(a.id) - colour(b.id));
}

/**
 * Anschlussnamen eines Kontakts für einen Kanal, je Anschluss-ID des Symbols; `null`, wenn der Kanal nicht zum Symbol
 * passt. Kanalkontakt: zwei Klemmen auf `1` und `2`, ein einzelner Anschluss nur auf `1`, vom Wechsler gemeinsam und
 * Schliesser. Schliesser: Relais mit zwei Klemmen, vom Wechsler gemeinsam und Schliesser, und Ausgänge; ein Ausgang mit
 * einer Klemme steht oben, unten bleibt leer (Auftraggeber, 16.12.2026). Öffner und Wechsler: nur Wechslerkanäle.
 */
export function channelNames(channel: Channel, symbolKey: string = CHANNEL_CONTACT): Record<string, string> | null {
  const [a = '', b = '', c = ''] = channel.pins;
  const no = channel.changeover ? c : b;
  switch (symbolKey.split('@')[0]) {
    case CHANNEL_CONTACT: return { 1: a, 2: no };
    case 'basis:schliesser': return channel.kind === 'output' || (channel.kind === 'relay' && no) ? { 13: a, 14: no } : null;
    case 'basis:oeffner': return channel.changeover ? { 21: a, 22: b } : null;
    case 'basis:wechsler': return channel.changeover ? { 11: a, 12: b, 14: c } : null;
    default: return null;
  }
}

/** Anschluss-IDs der Symbole, an denen sich ein Kanal wählen lässt. */
const CHANNEL_PINS: Record<string, string[]> = {
  [CHANNEL_CONTACT]: ['1', '2'], 'basis:schliesser': ['13', '14'], 'basis:oeffner': ['21', '22'], 'basis:wechsler': ['11', '12', '14'],
};

/** Symbole, an denen sich ein Kanal wählen lässt. */
export const channelSymbol = (symbolKey: string): boolean => symbolKey.split('@')[0]! in CHANNEL_PINS;

/** Kanäle, die zum Kontaktsymbol passen. */
export const channelsFor = (channels: Channel[], symbolKey: string): Channel[] => channels.filter((c) => channelNames(c, symbolKey));

/** Kennung einer Kanalwahl aus den Anschlussnamen: leer, wenn kein Kanal gewählt ist. */
export const channelKey = (names: (string | undefined)[]): string => [...new Set(names.filter((n): n is string => !!n))].join('/');
const chosenKey = (l: Located): string => channelKey(['1', '2'].map((pin) => l.placement.pn?.[pin]));

/** Kennung, unter der ein Kanal in `usedChannels` und in der Doppelprüfung steht. */
export const keyOfChannel = (channel: Channel): string => channelKey(channel.pins);

/** Kanal, dessen Namen ein Kontakt trägt: alle Anschlüsse stimmen, ein leerer Name ist ein fehlender. */
function matching(channels: Channel[], symbolKey: string, name: (pin: string) => string | undefined): Channel | undefined {
  return channels.find((c) => {
    const names = channelNames(c, symbolKey);
    return !!names && Object.entries(names).every(([pin, n]) => (name(pin) ?? '') === n);
  });
}

/** Gewählter Kanal einer Darstellung nach ihren aktuellen Anschlussnamen. */
export function channelOf(channels: Channel[], placement: { symbol: string; pinNames?: Record<string, MvValue> | undefined }): Channel | undefined {
  return matching(channels, placement.symbol, (pin) => placement.pinNames?.[pin]?.value);
}

/** Gewählter Kanal eines ausgewerteten Kontakts. */
export const chosenChannel = (channels: Channel[], l: Located): Channel | undefined => matching(channels, l.placement.s, (pin) => l.placement.pn?.[pin]);

/** Kennung der Kanalwahl eines Kanalkontakts nach seinen Namen, auch ohne passenden Kanal; leer ohne Wahl. */
export const channelContactKey = (l: Located): string => (isChannelContactKey(l.placement.s) ? chosenKey(l) : '');

/** Belegte Kanäle eines Geräts (Kennung → Kontakt), ohne die Darstellung `except`. Nur lebende Darstellungen zählen. */
export function usedChannels(project: Project, deviceId: Id, except: Id): Map<string, Located> {
  const result = new Map<string, Located>();
  const channels = channelsOf(channelSource(project, deviceId)?.symbol);
  for (const l of project.byDevice.get(deviceId) ?? []) {
    if (l.placement.id === except) continue;
    const chosen = chosenChannel(channels, l);
    const key = chosen ? keyOfChannel(chosen) : channelContactKey(l);
    if (key && !result.has(key)) result.set(key, l);
  }
  return result;
}

/** Darstellung mit den Kanälen des Geräts: der Gerätekasten, ohne ihn die Front eines WAGO-Moduls (steht zuletzt). */
export function channelSource(project: Project, deviceId: Id): Located | undefined {
  return (project.byDevice.get(deviceId) ?? []).find((l) => channelsOf(l.symbol).length > 0);
}

/**
 * Ordnet einem Kanalkontakt einen Kanal zu: setzt die Anschlussnamen von Hand, damit keine Automatik sie überschreibt.
 * Gleichzeitige Wahl zweier Personen ergibt einen Konflikt wie bei jedem Mehrwertfeld; eine neue Wahl löst ihn.
 */
export function setChannel(pageDoc: Y.Doc, ctx: CommandContext, placementId: Id, channel: Channel): AppliedCommand {
  const symbol = entityMap(pageDoc, 'placements').get(placementId)?.get('symbol');
  const names = typeof symbol === 'string' ? channelNames(channel, symbol) : null;
  return run(pageDoc, ctx, 'Kanal zuordnen', (r) => {
    if (!names) return;
    const entity = r.entity('placements', placementId);
    for (const [pin, name] of Object.entries(names)) {
      const current = resolveMv(flatEntries(entity, `pin:${pin}`));
      if (!current.conflict && current.candidates.length && current.value === name && current.mode === 'manual') continue;
      r.mv('placements', placementId, `pin:${pin}`, r.entry(name, 'manual'));
    }
  });
}

/**
 * «Kein Kanal»: entfernt die Anschlussnamen, der Kanalkontakt zeigt wieder «?». Ein Schliesser, Öffner oder Wechsler
 * erhält im selben Schritt die nächste freie Nummer des Geräts (dazu `project`). Undo stellt die vorige Wahl wieder her.
 * Ohne Wahl schreibt der Befehl beim Kanalkontakt nichts.
 */
export function clearChannel(pageDoc: Y.Doc, ctx: CommandContext, placementId: Id, project?: Project): AppliedCommand {
  const entity = entityMap(pageDoc, 'placements').get(placementId);
  const raw = entity?.get('symbol');
  const symbol = typeof raw === 'string' ? raw : CHANNEL_CONTACT;
  const pins = CHANNEL_PINS[symbol.split('@')[0]!] ?? [];
  const cleared = run(pageDoc, ctx, 'Kanal entfernen', (r) => {
    for (const pin of pins) r.clearFlat('placements', placementId, `pin:${pin}`);
  });
  const deviceId = entity?.get('deviceId');
  const names = project && typeof deviceId === 'string' ? contactNamesFor(project, deviceId, placementId, symbol, readPage(pageDoc)) : null;
  return names ? combine('Kanal entfernen', cleared, assignContactNames(pageDoc, ctx, placementId, names)) : cleared;
}
