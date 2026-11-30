/**
 * Loxone-Geräte, Anschlüsse abgelesen aus den Datenblättern, die der Auftraggeber bereitgestellt hat
 * (Stand 30.11.2026). Die Datenblätter gehören nicht ins Repo; übernommen sind nur Bezeichnungen.
 *
 * - Anschlussnamen wie im Anschlussplan. Zeigt er nur Aderfarben, stehen die Farbkürzel (OG, WH, GN, BU).
 * - `.1`/`.2` an Relaisausgängen sowie `+`/`-` an Analogeingängen und Lautsprechern trennen die beiden Klemmen
 *   eines Paars.
 * - Funk- und Steckergeräte ohne Klemmen haben keine Anschlüsse.
 * - Abgelesen heisst nicht geprüft: Alle Symbole bleiben `unverified`.
 */
import { deviceBox } from './device-box';
import type { SymbolDef } from './symbols';

/** Wie sicher die Anschlüsse aus dem Datenblatt hervorgehen. */
const READ = 'Anschlussplan abgelesen, nicht gegengeprüft';
const COLOURS = 'Anschlüsse nach Aderfarbe oder Foto, nicht gegengeprüft';
const NONE = 'ohne Anschlussangaben, ungeprüft';

interface Spec {
  slug: string; name: string; parts: string; letter: string;
  top?: string[]; bottom?: string[]; note?: string;
}

const numbered = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);
/** Zwei Klemmen je Ausgang. */
const pairs = (names: string[], a = '.1', b = '.2') => names.flatMap((n) => [`${n}${a}`, `${n}${b}`]);
const relays = (count: number) => pairs(numbered('Q', count));
const LINK = ['+24V', 'GND', 'BU', 'WH'];
const SUPPLY = ['+24V', 'GND'];
const TREE = ['+24V', 'GND', 'GN', 'WH'];
/** Nur Aderfarben: Versorgung orange und weiss, Tree grün und weiss. */
const WIRES = ['OG', 'WH', 'GN', 'WH'];
const RGBW = ['+24V', 'W', 'B', 'G', 'R'];
const DIMMER = ['1', '2', '3', '4'].flatMap((n) => ['L', 'N', 'N', `AQ${n}`]);
const DIGITAL = ['+24 out', ...numbered('I', 8), 'GND'];

const group = (category: string, specs: Spec[]): SymbolDef[] => specs.map((s) => ({
  ...deviceBox({
    id: `loxone:${s.slug}`, name: s.name, category: `Loxone ${category}`, letter: s.letter,
    source: `Datenblatt ${s.parts}: ${s.note ?? (s.top || s.bottom ? READ : NONE)}`,
    ...(s.top ? { top: s.top } : {}), ...(s.bottom ? { bottom: s.bottom } : {}),
  }),
  // Version 1 waren Platzhalter; Projekte behalten ihre eingefrorenen Symbole.
  version: 2,
}));

const extension = (slug: string, name: string, parts: string, bottom: string[] = []): Spec => ({ slug, name, parts, letter: 'K', top: LINK, bottom });

export const LOXONE_LIBRARY: SymbolDef[] = [
  ...group('Server', [
    { slug: 'miniserver', name: 'Miniserver', parts: '100335', letter: 'K', top: [...LINK, 'GN', 'WH'], bottom: ['LAN', ...numbered('I', 8), ...numbered('AI', 4), ...relays(8)] },
    // Reihenfolge unten: Link oder Tree, Tree, Tree Turbo.
    { slug: 'miniserver-compact', name: 'Miniserver Compact', parts: '100512', letter: 'K', top: [...SUPPLY, 'BU', 'WH', 'GN', 'WH', 'GN', 'WH'], bottom: ['LAN', ...numbered('I', 4), ...relays(2)] },
    { slug: 'miniserver-go', name: 'Miniserver Go', parts: '100336', letter: 'K', top: ['GND', '+', '-'], bottom: ['LAN', 'USB'] },
    { slug: 'audioserver', name: 'Audioserver', parts: '100428', letter: 'K', top: [...SUPPLY, 'GN', 'WH'], bottom: ['LAN', ...pairs(['SPKR 1L', 'SPKR 1R', 'SPKR 2L', 'SPKR 2R'], ' +', ' -')] },
    { slug: 'stereo-extension', name: 'Stereo Extension', parts: '100429', letter: 'K', top: [...SUPPLY, 'GN', 'WH'], bottom: pairs(['SPKR L', 'SPKR R'], ' +', ' -') },
  ]),
  ...group('Extensions', [
    extension('relay-extension', 'Relay Extension', '100038', relays(14)),
    { slug: 'dimmer-extension', name: 'Dimmer Extension', parts: '100029, 100043', letter: 'K', top: ['+24V', '+24V', 'GND', 'GND', 'BU', 'WH', ...DIMMER], bottom: DIGITAL },
    extension('di-extension', 'DI Extension', '100283', numbered('I', 20)),
    extension('ai-extension', 'AI Extension', '100471', pairs(numbered('AI', 8), ' +', ' -')),
    extension('ao-extension', 'AO Extension', '100382', numbered('AQ', 4)),
    extension('air-base-extension', 'Air Base Extension', '100114'),
    { slug: 'multi-extension-air', name: 'Multi Extension Air', parts: '100116', letter: 'K', top: SUPPLY, bottom: [...numbered('I', 12), 'DQ', 'GND', 'VDD', '+', 'W', 'B', 'G', 'R', 'GND', ...relays(8)] },
    extension('rs485-extension', 'RS485 Extension', '100011', ['B', 'GND', 'A']),
    extension('modbus-extension', 'Modbus Extension', '100124', ['B', 'GND', 'A']),
    extension('dmx-extension', 'DMX Extension', '100012', ['DMX -', 'GND', 'DMX +']),
    extension('rs232-extension', 'RS232 Extension', '100013', ['Rx', 'GND', 'Tx']),
    extension('1-wire-extension', '1-Wire Extension', '100014', ['DQ', 'GND', 'VDD']),
    extension('enocean-extension', 'EnOcean Extension', '100015'),
    extension('dali-extension', 'DALI Extension 64 Geräte', '100200', ['DA +', 'DA -']),
    extension('dali-extension-10', 'DALI Extension 10 Geräte', '100623', ['DA +', 'DA -']),
    extension('knx-extension', 'KNX Extension', '100322', ['KNX+', 'KNX-']),
    extension('m-bus-extension', 'M-Bus Extension', '100569', ['M -', 'M +']),
    extension('froeling-extension', 'Fröling Extension', '100158', ['Rx', 'GND', 'Tx']),
    extension('internorm-extension', 'Internorm Extension', '100232'),
    extension('schueco-extension', 'Schüco Extension', '100457', ['B', 'GND', 'A']),
  ]),
  ...group('Aktoren Tree', [
    { slug: 'rgbw-24v-dimmer-tree', name: 'RGBW 24V Dimmer Tree', parts: '100239', letter: 'K', top: TREE, bottom: RGBW },
    { slug: 'rgbw-24v-compact-dimmer-tree', name: 'RGBW 24V Compact Dimmer Tree', parts: '100325', letter: 'K', top: TREE, bottom: RGBW },
    { slug: 'nano-2-relay-tree', name: 'Nano 2 Relay Tree', parts: '100395', letter: 'K', top: ['24V', 'GND', 'Tree +', 'Tree -'], bottom: ['UP', 'COMMON', 'DOWN'] },
    { slug: 'nano-motor-controller-tree', name: 'Nano Motor Controller Tree', parts: '100473', letter: 'K', top: TREE, bottom: ['A', 'B'] },
    { slug: 'nano-di-tree', name: 'Nano DI Tree', parts: '100242', letter: 'K', top: TREE, bottom: ['24V OUT', ...numbered('', 6)] },
    { slug: 'tree-to-air-bridge', name: 'Tree to Air Bridge', parts: '100451', letter: 'K', top: ['24V', 'GND', 'G', 'W'] },
    { slug: 'belimo-tree', name: 'Belimo Tree', parts: '100519', letter: 'K', top: TREE, bottom: ['MP'] },
    { slug: 'valve-actuator-tree', name: 'Valve Actuator Tree', parts: '100225, 100602', letter: 'M', top: ['+24V', 'GND', 'GN', 'WH'] },
    { slug: 'damper-tree', name: 'Damper Tree', parts: '100310, 100311, 100314, 100315, 100316, 100317, 100318, 100319', letter: 'M', top: ['24V', 'GND', 'G', 'W'] },
    { slug: 'alarm-siren-tree', name: 'Alarm Sirene Tree', parts: '100313', letter: 'P', top: WIRES, note: COLOURS },
  ]),
  ...group('Bedienung und Sensoren Tree', [
    { slug: 'touch-tree', name: 'Touch Tree', parts: '100221, 100222', letter: 'S', top: ['24V', 'GND', 'G', 'W'], note: COLOURS },
    { slug: 'touch-pure-tree', name: 'Touch Pure Tree', parts: '100461, 100462', letter: 'S', top: WIRES, note: COLOURS },
    { slug: 'touch-pure-co2-tree', name: 'Touch Pure CO2 Tree', parts: '100517, 100518', letter: 'S', top: WIRES, note: COLOURS },
    { slug: 'touch-surface-tree', name: 'Touch Surface Tree', parts: '100284', letter: 'S', top: WIRES, note: COLOURS },
    { slug: 'nfc-code-touch-tree', name: 'NFC Code Touch Tree', parts: '100480, 100481', letter: 'S', top: WIRES },
    { slug: 'intercom', name: 'Intercom', parts: '100484, 100485', letter: 'S', top: ['TX-', 'TX+', 'RX-', 'RX+'], bottom: ['WH', 'GN', 'WH', 'OG'] },
    { slug: 'presence-sensor-tree', name: 'Präsenzmelder Tree', parts: '100422, 100423', letter: 'B', top: ['24V', 'GND', 'G', 'W'] },
    { slug: 'flush-presence-sensor-tree', name: 'Präsenzmelder Tree Einbau', parts: '100466, 100467', letter: 'B', top: ['+24V', 'GND', 'GN', 'WH/GN'] },
    { slug: 'room-comfort-sensor-tree', name: 'Raumklimasensor Tree', parts: '100276, 100277', letter: 'B', top: WIRES },
    { slug: 'weather-station-tree', name: 'Wetterstation Tree', parts: '100246', letter: 'B', top: ['+24V', 'GND', 'GN', 'WH'] },
  ]),
  ...group('Energie', [
    { slug: 'energy-meter-1-phase-tree', name: 'Energiezähler 1-phasig Tree', parts: '100566', letter: 'B', top: ['L', 'N', ...TREE], bottom: ['L', 'N'] },
    { slug: 'energy-meter-3-phase-tree', name: 'Energiezähler 3-phasig Tree', parts: '100567', letter: 'B', top: ['L1', 'L2', 'L3', 'N', ...TREE], bottom: ['L1', 'L2', 'L3', 'N'] },
    { slug: 'energy-meter-ct-5a-tree', name: 'Energiezähler Wandler 1/5 A Tree', parts: '100652', letter: 'B', top: ['L1', 'L2', 'L3', 'N', ...TREE], bottom: ['CT1', 'CT2', 'CT3'].flatMap((c) => [`${c} S1`, `${c} S2`]) },
    { slug: 'energy-meter-ct-40ma-tree', name: 'Energiezähler Wandler 40 mA Tree', parts: '100694', letter: 'B', top: ['L1', 'L2', 'L3', 'N', ...TREE], bottom: ['CT1', 'CT2', 'CT3'].flatMap((c) => [`${c} S1`, `${c} S2`]) },
    { slug: 'current-transformer-5a-400', name: 'Stromwandler 400 A / 5 A', parts: '100678', letter: 'B', bottom: ['S1', 'S2'] },
    { slug: 'current-transformer-5a-200', name: 'Stromwandler 200 A / 5 A', parts: '100679', letter: 'B', bottom: ['S1', 'S2'] },
    { slug: 'current-transformer-40ma-100', name: 'Stromwandler 100 A / 40 mA', parts: '100680', letter: 'B', bottom: ['S1', 'S2'] },
    { slug: 'current-transformer-40ma-25', name: 'Stromwandler 25 A / 40 mA', parts: '100681', letter: 'B', bottom: ['S1', 'S2'] },
    { slug: 'wallbox-11kw-tree', name: 'Wallbox 11 kW Tree', parts: '100526', letter: 'K', top: ['PE', 'N', 'L1', 'L2', 'L3'], bottom: [...TREE, 'A', 'B'] },
    { slug: 'wallbox-11kw-air', name: 'Wallbox 11 kW Air', parts: '100527', letter: 'K', top: ['PE', 'N', 'L1', 'L2', 'L3'], bottom: [...TREE, 'A', 'B'] },
    { slug: 'wallbox-7kw-tree', name: 'Wallbox 7 kW Tree', parts: '100535', letter: 'K', top: ['PE', 'N', 'L'], bottom: [...TREE, 'A', 'B'] },
    { slug: 'wallbox-7kw-air', name: 'Wallbox 7 kW Air', parts: '100536', letter: 'K', top: ['PE', 'N', 'L'], bottom: [...TREE, 'A', 'B'] },
  ]),
  ...group('Leuchten', [
    { slug: 'led-ceiling-light-rgbw-tree', name: 'LED Deckenleuchte RGBW Tree', parts: '100288, 100289, 100495', letter: 'E', top: ['WH', 'GN', 'GND', '+24V'] },
    { slug: 'led-ceiling-light-rgbw-air', name: 'LED Deckenleuchte RGBW Air', parts: '100287', letter: 'E', top: ['L', 'PE', 'N'] },
    { slug: 'pendulum-slim-rgbw-tree', name: 'Pendulum Slim RGBW Tree', parts: '100308, 100309, 100369, 100370', letter: 'E', top: ['GN', '+24V', 'GND', 'WH'] },
    { slug: 'pendulum-slim-rgbw', name: 'Pendulum Slim RGBW', parts: '100274, 100275', letter: 'E', top: ['R', 'G', 'B', 'W', '+24V'] },
    { slug: 'led-spot-rgbw-tree', name: 'LED Spot RGBW Tree', parts: '100330, 100334', letter: 'E', top: ['+24V', 'GND', 'GN', 'WH'] },
    { slug: 'led-spot-ww', name: 'LED Spot WW', parts: '100327, 100331', letter: 'E', top: ['+24V', 'GND'] },
    { slug: 'led-spot-rgbw-pwm-gen1', name: 'LED Spot RGBW PWM Gen 1', parts: '100235, 100278', letter: 'E' },
    { slug: 'led-spot-ww-tree-gen1', name: 'LED Spot WW Tree Gen 1', parts: '100238, 100281', letter: 'E' },
  ]),
  ...group('Aktoren Air', [
    { slug: 'rgbw-24v-dimmer-air', name: 'RGBW 24V Dimmer Air', parts: '100125', letter: 'K', top: SUPPLY, bottom: RGBW },
    { slug: 'rgbw-24v-compact-dimmer-air', name: 'RGBW 24V Compact Dimmer Air', parts: '100324', letter: 'K', top: SUPPLY, bottom: RGBW },
    // Beschriftung am Gerät: Versorgung L L N N, je Relais zwei L' beziehungsweise L'' und zwei N.
    { slug: 'nano-io-air', name: 'Nano IO Air', parts: '100153', letter: 'K', top: ['L', 'L', 'N', 'N', 'GND', ...numbered('I', 6), '24V OUT'], bottom: ["L'.1", "L'.2", 'Q1 N.1', 'Q1 N.2', "L''.1", "L''.2", 'Q2 N.1', 'Q2 N.2'] },
    // Die Dimmausgänge tragen am Gerät nur ein Zeichen; «Dim 1» und «Dim 2» sind eigene Namen.
    { slug: 'nano-dimmer-air', name: 'Nano Dimmer Air', parts: '100212', letter: 'K', top: ['L', 'L', 'N', 'N'], bottom: ['Dim 1', 'Dim 1 N', 'Dim 2', 'Dim 2 N'], note: COLOURS },
    { slug: 'nano-motor-controller-air', name: 'Nano Motor Controller Air', parts: '100472', letter: 'K', top: SUPPLY, bottom: ['A', 'B'] },
    { slug: 'nano-relay-air', name: 'Nano Relay Air', parts: '100426', letter: 'K', top: ['Hot', 'Neutral'], bottom: ['Load'] },
    // Am Antriebsstecker stehen Pfeile statt Namen.
    { slug: 'shading-actuator-air', name: 'Beschattungsaktor Air', parts: '100290', letter: 'K', top: ['L', 'N'], bottom: ['Ab', 'Auf', 'N Antrieb'], note: COLOURS },
    { slug: 'dali-air', name: 'DALI Air', parts: '100570', letter: 'K', top: ['L', 'N'], bottom: ['DA +', 'DA -'] },
    { slug: 'modbus-air', name: 'Modbus Air', parts: '100565', letter: 'K', top: SUPPLY, bottom: ['A', 'B', 'GND'] },
    { slug: 'p1-meter-reader-air', name: 'P1 Zählerausleser Air', parts: '100663', letter: 'B', bottom: ['P1'] },
    { slug: 'ir-meter-reader-air', name: 'IR Zählerausleser Air', parts: '100151', letter: 'B', top: ['+', '-'], note: COLOURS },
    { slug: 'ir-control-air', name: 'IR Control Air', parts: '100141', letter: 'K', top: ['USB'], note: COLOURS },
    { slug: 'valve-actuator-air', name: 'Valve Actuator Air', parts: '100163, 100603', letter: 'M', top: ['GND', '+24V'] },
    { slug: 'tubular-motor-air', name: 'Rohrmotor SOLIDline Air', parts: '100182, 100183, 100184', letter: 'M' },
    { slug: 'smart-socket-air', name: 'Smart Socket Air', parts: '100115, 100119, 100120, 100121', letter: 'K' },
    { slug: 'alarm-siren-air', name: 'Alarm Sirene Air', parts: '100312', letter: 'P', top: ['OG', 'WH'], note: COLOURS },
  ]),
  ...group('Bedienung und Sensoren Air', [
    { slug: 'touch-air', name: 'Touch Air', parts: '100155, 100180', letter: 'S' },
    { slug: 'touch-pure-air', name: 'Touch Pure Air', parts: '100463, 100464', letter: 'S', top: ['OG', 'WH'], note: COLOURS },
    { slug: 'touch-surface-air', name: 'Touch Surface Air', parts: '100285', letter: 'S', top: ['OG', 'WH'], note: COLOURS },
    { slug: 'touch-for-nano', name: 'Touch für Nano', parts: '100181', letter: 'S' },
    { slug: 'touch-nightlight-air', name: 'Touch Nightlight Air', parts: '100476', letter: 'S', top: ['USB'], note: COLOURS },
    { slug: 'touch-grill-air', name: 'Touch Grill Air', parts: '100341', letter: 'B', top: ['USB'], note: COLOURS },
    { slug: 'nfc-code-touch-nano', name: 'NFC Code Touch für Nano', parts: '100301, 100307', letter: 'S' },
    { slug: 'nfc-code-touch-air', name: 'NFC Code Touch Air', parts: '100482, 100483', letter: 'S', top: ['OG', 'WH'] },
    { slug: 'remote-air', name: 'Remote Air', parts: '100140', letter: 'S' },
    { slug: 'button-air', name: 'Button Air', parts: '100465', letter: 'S' },
    { slug: 'window-handle-air', name: 'Fenstergriff Air', parts: '100177', letter: 'B' },
    { slug: 'door-window-contact-air', name: 'Tür-/Fensterkontakt Air', parts: '100210, 100213', letter: 'B' },
    { slug: 'door-window-contact-air-aa', name: 'Tür-/Fensterkontakt Air AA', parts: '100666, 100667', letter: 'B' },
    { slug: 'water-sensor-air', name: 'Wassermelder Air', parts: '100211', letter: 'B' },
    { slug: 'water-sensor-air-aa', name: 'Wassermelder Air AA', parts: '100668', letter: 'B' },
    { slug: 'presence-sensor-air', name: 'Präsenzmelder Air', parts: '100420, 100421', letter: 'B', top: ['+', '-'] },
    { slug: 'room-comfort-sensor-air', name: 'Raumklimasensor Air', parts: '100264, 100265', letter: 'B', top: ['24V', 'GND'], note: COLOURS },
    { slug: 'weather-station-air', name: 'Wetterstation Air', parts: '100245', letter: 'B', top: ['+24V', 'GND'] },
    { slug: 'smoke-detector-air', name: 'Rauchmelder Air', parts: '100142', letter: 'B' },
    { slug: 'temperature-sensor-set', name: 'Temperaturfühler-Set 1-Wire', parts: '200109', letter: 'B' },
    { slug: 'cable-temperature-sensor', name: 'Kabeltemperaturfühler 1-Wire', parts: '200077', letter: 'B', bottom: ['BN', 'WH', 'GN'], note: COLOURS },
  ]),
];
