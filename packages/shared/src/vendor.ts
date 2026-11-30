import { deviceBox, type BoxInput } from './device-box';
import type { SymbolDef } from './symbols';

/**
 * KNX- und Loxone-Geräte als neutrale Gerätekästen ohne Logos; die Namen dienen nur der Beschreibung.
 *
 * Kein Anschlussbild ist gegen ein Datenblatt geprüft (`review: unverified`): Die Herstellerseiten weisen
 * automatisierte Abrufe ab. Anschlussnamen sind Platzhalter, ausser wo die Websuche Angaben aus
 * Datenblättern zeigte (Quelle am Symbol). Vor der Verwendung in Plänen prüfen.
 */
const UNCHECKED = 'Anschlüsse Platzhalter, nicht geprüft';

const knx = (id: string, name: string, letter: string, pins: Omit<BoxInput, 'id' | 'name' | 'category' | 'letter'>): SymbolDef =>
  deviceBox({ id: `knx:${id}`, name, category: 'KNX', letter, source: UNCHECKED, ...pins });

export const KNX_LIBRARY: SymbolDef[] = [
  knx('spannungsversorgung', 'KNX Spannungsversorgung', 'T', { top: ['L', 'N', 'PE'], bottom: ['KNX+', 'KNX-', 'AUX+', 'AUX-'] }),
];

type Spec = { slug: string; name: string; top?: string[]; bottom?: string[]; letter?: string; source?: string };
const range = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);
const SUPPLY = ['24V', 'GND'];
const LINK = [...SUPPLY, 'Link A', 'Link B'];
const TREE = [...SUPPLY, 'Tree A', 'Tree B'];
const datasheet = (part: string) => `Teilweise aus Suchergebnis zum Datenblatt ${part}, nicht geprüft`;

const group = (category: string, defaults: Partial<Spec>, specs: (Spec | [string, string])[]): SymbolDef[] => specs.map((entry) => {
  const spec: Spec = Array.isArray(entry) ? { slug: entry[0], name: entry[1] } : entry;
  const s = { ...defaults, ...spec };
  return deviceBox({
    id: `loxone:${s.slug}`, name: s.name, category: `Loxone ${category}`, letter: s.letter ?? 'K', source: s.source ?? UNCHECKED,
    ...(s.top ? { top: s.top } : {}), ...(s.bottom ? { bottom: s.bottom } : {}),
  });
});

/** Aus öffentlichen Quellen zusammengetragen (Stand 30.11.2026), ohne Anspruch auf Vollständigkeit. */
export const LOXONE_LIBRARY: SymbolDef[] = [
  ...group('Miniserver', { top: SUPPLY, bottom: ['LAN', 'Link A', 'Link B'] }, [
    { slug: 'miniserver', name: 'Miniserver', bottom: ['LAN', 'Link A', 'Link B', 'Tree A', 'Tree B', ...range('Q', 8), ...range('I', 8), ...range('AI', 4), ...range('AQ', 4)] },
    { slug: 'miniserver-compact', name: 'Miniserver Compact', bottom: ['LAN', 'Tree A', 'Tree B', 'Link A', 'Link B'] },
    { slug: 'miniserver-go', name: 'Miniserver Go' },
  ]),
  ...group('Extensions', { top: LINK }, [
    { slug: 'relay-extension', name: 'Relay Extension', bottom: range('Q', 14), source: datasheet('100038') },
    { slug: 'dimmer-extension', name: 'Dimmer Extension', top: ['L', 'N', ...LINK], bottom: [...range('Q', 4), ...range('I', 8)], source: datasheet('100029') },
    { slug: 'extension', name: 'Extension', bottom: [...range('Q', 8), ...range('I', 12), ...range('AI', 4), ...range('AQ', 4)] },
    { slug: 'di-extension', name: 'DI Extension', bottom: range('I', 20) },
    { slug: 'ai-extension', name: 'AI Extension', bottom: range('AI', 8), source: datasheet('AI Extension') },
    { slug: 'ao-extension', name: 'AO Extension', bottom: range('AQ', 4) },
    { slug: 'tree-extension', name: 'Tree Extension', bottom: ['Tree 1 A', 'Tree 1 B', 'Tree 2 A', 'Tree 2 B'], source: datasheet('100218') },
    { slug: 'air-base-extension', name: 'Air Base Extension' },
    { slug: 'dmx-extension', name: 'DMX Extension', bottom: ['DMX+', 'DMX-', 'DMX GND'] },
    { slug: 'dali-extension', name: 'DALI Extension', bottom: ['DA+', 'DA-'] },
    { slug: 'knx-extension', name: 'KNX Extension', bottom: ['KNX+', 'KNX-'] },
    { slug: 'modbus-extension', name: 'Modbus Extension', bottom: ['A', 'B', 'COM'] },
    { slug: 'rs232-extension', name: 'RS232 Extension', bottom: ['TX', 'RX', 'COM'] },
    { slug: 'rs485-extension', name: 'RS485 Extension', bottom: ['A', 'B', 'COM'] },
    { slug: '1-wire-extension', name: '1-Wire Extension', bottom: ['VCC', 'DATA', 'GND OW'] },
    { slug: 'enocean-extension', name: 'EnOcean Extension' },
    { slug: 'm-bus-extension', name: 'M-Bus Extension', bottom: ['M+', 'M-'] },
    { slug: 'froeling-extension', name: 'Fröling Extension', bottom: ['A', 'B'] },
    { slug: 'internorm-extension', name: 'Internorm Extension', bottom: ['A', 'B'] },
    { slug: 'schueco-extension', name: 'Schüco Extension', bottom: ['A', 'B'] },
    { slug: 'multi-extension-air', name: 'Multi Extension Air', top: SUPPLY, bottom: ['Q1', 'I1'] },
  ]),
  ...group('Tree', { top: TREE, letter: 'B' }, [
    ['touch-tree', 'Touch Tree'], ['motion-sensor-tree', 'Motion Sensor Tree'], ['nano-di-tree', 'Nano DI Tree'], ['touch-surface-tree', 'Touch Surface Tree'],
    ['weather-station-tree', 'Weather Station Tree'], ['tree-to-air-bridge', 'Tree to Air Bridge'],
    { slug: 'valve-actuator-tree', name: 'Valve Actuator Tree', letter: 'M' }, { slug: 'modbus-tree', name: 'Modbus Tree', bottom: ['A', 'B', 'COM'] },
    { slug: 'ac-control-tree', name: 'AC Control Tree' }, { slug: 'hoermann-tree', name: 'Hörmann Tree' },
    { slug: 'wallbox-tree-7-4', name: 'Wallbox 7.4 kW Tree', top: ['L', 'N', 'PE', ...TREE] },
    { slug: 'wallbox-tree-11', name: 'Wallbox 11 kW Tree', top: ['L1', 'L2', 'L3', 'N', 'PE', ...TREE] },
    { slug: 'wallbox-tree-22', name: 'Wallbox 22 kW Tree', top: ['L1', 'L2', 'L3', 'N', 'PE', ...TREE] },
    { slug: 'led-ceiling-light-rgbw-tree', name: 'LED Ceiling Light RGBW Tree', letter: 'E' }, { slug: 'pendulum-slim-rgbw-tree', name: 'Pendulum Slim RGBW Tree', letter: 'E' },
  ]),
  ...group('Air', { top: ['L', 'N'] }, [
    ['ac-control-air', 'AC Control Air'], ['shading-actuator-air', 'Shading Actuator Air'], ['wallbox-air-7-4', 'Wallbox 7.4 kW Air'],
    { slug: 'door-lock-air', name: 'Door Lock Air', top: [] }, { slug: 'water-sensor-air', name: 'Water Sensor Air', top: [] }, { slug: 'remote-air', name: 'Remote Air', top: [] },
  ]),
];

export const VENDOR_LIBRARIES = { knx: KNX_LIBRARY, loxone: LOXONE_LIBRARY };
