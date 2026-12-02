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
import { BOX_COLORS, deviceBox, type BoxGroup } from './device-box';
import type { SymbolDef } from './symbols';

/** Wie sicher die Anschlüsse aus dem Datenblatt hervorgehen. */
const READ = 'Anschlussplan abgelesen, nicht gegengeprüft';
const COLOURS = 'Anschlüsse nach Aderfarbe oder Foto, nicht gegengeprüft';
const NONE = 'ohne Anschlussangaben, ungeprüft';

/**
 * Gruppe von Anschlüssen wie im Muster `docs/superpowers/specs/2026-11-30-loxone-muster.svg`: Balkenfarbe und Name.
 * Ein blosser Name ist ein Anschluss ohne Gruppe.
 */
interface Part { label: string; color: string; pins: string[] }
type Row = (Part | string)[];

interface Spec {
  slug: string; name: string; parts: string; letter: string;
  top?: Row; bottom?: Row; note?: string;
  /** Funktion im Pfeilschild; ohne Angabe die der Kategorie. */
  arrow?: string;
  /** Unten zuerst nummerieren, wenn Versorgung und Link nach unten gewechselt haben (Kennungen wie in Version 2). */
  idOrder?: ('top' | 'bottom')[];
}

const numbered = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);
/** Zwei Klemmen je Ausgang. */
const pairs = (names: string[], a = '.1', b = '.2') => names.flatMap((n) => [`${n}${a}`, `${n}${b}`]);

// Farbregeln des Musters: Versorgung und Digitaleingänge grün, Link blau, Relais rot, Analog grau, Bus schwarz.
const part = (color: string) => (label: string, pins: string[]): Part => ({ label, color, pins });
const green = part(BOX_COLORS.supply), blue = part(BOX_COLORS.link), red = part(BOX_COLORS.relay), grey = part(BOX_COLORS.analog), black = part(BOX_COLORS.bus);
const power = (pins = ['+24V', 'GND']) => green('Power', pins);
const tree = (pins = ['GN', 'WH'], label = 'Tree') => green(label, pins);
/** Relaisausgänge tragen im Muster keinen Gruppennamen, je Ausgang ein Balken. */
const relays = (count: number, from = 1): Part[] => numbered('Q', count).slice(from - 1).map((q) => red('', pairs([q])));
const lan = (pin = 'LAN') => grey('', [pin]);

const LINK: Row = [power(), blue('Link', ['BU', 'WH'])];
const SUPPLY: Row = [power()];
const TREE: Row = [power(), tree()];
/** Nur Aderfarben: Versorgung orange und weiss, Tree grün und weiss. */
const WIRES: Row = [power(['OG', 'WH']), tree()];
const RGBW: Row = [power(['+24V']), grey('RGBW', ['W', 'B', 'G', 'R'])];
const DIMMER: Row = ['1', '2', '3', '4'].map((n) => grey(`Dimmer ${n}`, ['L', 'N', 'N', `AQ${n}`]));
const DIGITAL: Row = [green('Digital In', ['+24 out', ...numbered('I', 8), 'GND'])];

/** Namen und Gruppen einer Seite. */
function flatten(row: Row | undefined, side: 'top' | 'bottom'): { names: string[]; groups: BoxGroup[] } {
  const names: string[] = [], groups: BoxGroup[] = [];
  for (const p of row ?? []) {
    if (typeof p === 'string') { names.push(p); continue; }
    groups.push({ side, from: names.length, count: p.pins.length, label: p.label, color: p.color });
    names.push(...p.pins);
  }
  return { names, groups };
}

const group = (category: string, arrow: string, specs: Spec[]): SymbolDef[] => specs.map((s) => {
  const [top, bottom] = [flatten(s.top, 'top'), flatten(s.bottom, 'bottom')];
  const groups = [...top.groups, ...bottom.groups];
  return {
    ...deviceBox({
      id: `loxone:${s.slug}`, name: s.name, category: `Loxone ${category}`, letter: s.letter,
      source: `Datenblatt ${s.parts}: ${s.note ?? (s.top || s.bottom ? READ : NONE)}`,
      ...(s.top ? { top: top.names } : {}), ...(s.bottom ? { bottom: bottom.names } : {}),
      groups, arrow: s.arrow ?? arrow, dashed: true, ...(s.idOrder ? { idOrder: s.idOrder } : {}),
      // Nur echte Relaisausgänge Qn.1/Qn.2; Doppelklemmen wie L'.1/L'.2 bleiben ohne Zeichen.
      contactsBetween: [...top.names, ...bottom.names].some((n) => /^Q\d+\.1$/.test(n)),
    }),
    // Version 1 waren Platzhalter, Version 2 die abgelesenen Anschlüsse, Version 3 das Aussehen nach Muster bei
    // gleichen Anschlüssen, Version 4 dieselbe Zeichnung mit Pfadmitte, Version 5 alle Kästen 40 mm hoch (Anschlüsse
    // oben und unten verschoben). Projekte behalten ihre eingefrorenen Symbole.
    version: 5,
  };
});

/** Wie im Muster: Busse und Ein- und Ausgänge oben, Versorgung und Link unten. */
const extension = (slug: string, name: string, parts: string, arrow: string, top: Row = []): Spec => ({ slug, name, parts, letter: 'K', top, bottom: LINK, arrow, idOrder: ['bottom'] });
const serial = (label: string, pins = ['Rx', 'GND', 'Tx']) => [black(label, pins)];
const rs485 = (label: string) => [black(label, ['B', 'GND', 'A'])];

export const LOXONE_LIBRARY: SymbolDef[] = [
  ...group('Server', 'Miniserver', [
    { slug: 'miniserver', name: 'Miniserver', parts: '100335', letter: 'K', top: [...LINK, tree(), green('Digital In', numbered('I', 8)), grey('Analog In', numbered('AI', 4))], bottom: [lan(), ...relays(8)] },
    // Reihenfolge oben: Link oder Tree, Tree, Tree Turbo.
    { slug: 'miniserver-compact', name: 'Miniserver Compact', parts: '100512', letter: 'K', top: [power(), blue('Link/Tree', ['BU', 'WH']), tree(), tree(['GN', 'WH'], 'Tree Turbo'), green('Digital In', numbered('I', 4))], bottom: [lan(), ...relays(2)] },
    // Was «+» und «-» bedeuten, sagt das Datenblatt nicht deutlich: ohne Gruppe.
    { slug: 'miniserver-go', name: 'Miniserver Go', parts: '100336', letter: 'K', top: ['GND', '+', '-'], bottom: [lan(), lan('USB')] },
    { slug: 'audioserver', name: 'Audioserver', parts: '100428', letter: 'K', top: TREE, bottom: [lan(), grey('Speaker 1', pairs(['SPKR 1L', 'SPKR 1R'], ' +', ' -')), grey('Speaker 2', pairs(['SPKR 2L', 'SPKR 2R'], ' +', ' -'))], arrow: 'Audio' },
    { slug: 'stereo-extension', name: 'Stereo Extension', parts: '100429', letter: 'K', top: TREE, bottom: [grey('Speaker', pairs(['SPKR L', 'SPKR R'], ' +', ' -'))], arrow: 'Audio' },
  ]),
  ...group('Extensions', 'Extension', [
    // Wie im Muster: Q1 bis Q8 oben, unten nach Versorgung und Link Q9 bis Q14.
    { slug: 'relay-extension', name: 'Relay Extension', parts: '100038', letter: 'K', top: relays(8), bottom: [...LINK, ...relays(14, 9)], arrow: 'Relay', idOrder: ['bottom'] },
    { slug: 'dimmer-extension', name: 'Dimmer Extension', parts: '100029, 100043', letter: 'K', top: DIMMER, bottom: [power(['+24V', '+24V', 'GND', 'GND']), blue('Link', ['BU', 'WH']), ...DIGITAL], arrow: 'Dimmer', idOrder: ['bottom'] },
    extension('di-extension', 'DI Extension', '100283', 'DI', [green('Digital In 24V', numbered('I', 20))]),
    extension('ai-extension', 'AI Extension', '100471', 'AI', [grey('Analog In', pairs(numbered('AI', 8), ' +', ' -'))]),
    extension('ao-extension', 'AO Extension', '100382', 'AO', [grey('Analog Out', numbered('AQ', 4))]),
    extension('air-base-extension', 'Air Base Extension', '100114', 'Air'),
    { slug: 'multi-extension-air', name: 'Multi Extension Air', parts: '100116', letter: 'K', top: [green('Digital In', numbered('I', 12)), green('1-Wire', ['DQ', 'GND', 'VDD']), grey('RGBW', ['+', 'W', 'B', 'G', 'R']), 'GND'], bottom: [...SUPPLY, ...relays(8)], arrow: 'Air', idOrder: ['bottom'] },
    extension('rs485-extension', 'RS485 Extension', '100011', 'RS485', rs485('RS485')),
    // Im Muster heisst die Gruppe RS485, das Pfeilschild Modbus.
    extension('modbus-extension', 'Modbus Extension', '100124', 'Modbus', rs485('RS485')),
    extension('dmx-extension', 'DMX Extension', '100012', 'DMX', serial('DMX', ['DMX -', 'GND', 'DMX +'])),
    extension('rs232-extension', 'RS232 Extension', '100013', 'RS232', serial('RS232')),
    extension('1-wire-extension', '1-Wire Extension', '100014', '1-Wire', [green('1-Wire', ['DQ', 'GND', 'VDD'])]),
    extension('enocean-extension', 'EnOcean Extension', '100015', 'EnOcean'),
    extension('dali-extension', 'DALI Extension 64 Geräte', '100200', 'DALI', [black('DALI', ['DA +', 'DA -'])]),
    extension('dali-extension-10', 'DALI Extension 10 Geräte', '100623', 'DALI', [black('DALI', ['DA +', 'DA -'])]),
    extension('knx-extension', 'KNX Extension', '100322', 'KNX', [black('KNX', ['KNX+', 'KNX-'])]),
    extension('m-bus-extension', 'M-Bus Extension', '100569', 'M-Bus', [black('M-Bus', ['M -', 'M +'])]),
    extension('froeling-extension', 'Fröling Extension', '100158', 'Fröling', serial('Fröling')),
    extension('internorm-extension', 'Internorm Extension', '100232', 'Internorm'),
    extension('schueco-extension', 'Schüco Extension', '100457', 'Schüco', rs485('Schüco')),
  ]),
  ...group('Aktoren Tree', 'Tree', [
    { slug: 'rgbw-24v-dimmer-tree', name: 'RGBW 24V Dimmer Tree', parts: '100239', letter: 'K', top: TREE, bottom: RGBW },
    { slug: 'rgbw-24v-compact-dimmer-tree', name: 'RGBW 24V Compact Dimmer Tree', parts: '100325', letter: 'K', top: TREE, bottom: RGBW },
    { slug: 'nano-2-relay-tree', name: 'Nano 2 Relay Tree', parts: '100395', letter: 'K', top: [power(['24V', 'GND']), tree(['Tree +', 'Tree -'])], bottom: [red('', ['UP', 'COMMON', 'DOWN'])], arrow: 'Nano' },
    { slug: 'nano-motor-controller-tree', name: 'Nano Motor Controller Tree', parts: '100473', letter: 'K', top: TREE, bottom: [grey('Motor', ['A', 'B'])], arrow: 'Nano' },
    { slug: 'nano-di-tree', name: 'Nano DI Tree', parts: '100242', letter: 'K', top: TREE, bottom: [green('Digital In', ['24V OUT', ...numbered('', 6)])], arrow: 'Nano' },
    { slug: 'tree-to-air-bridge', name: 'Tree to Air Bridge', parts: '100451', letter: 'K', top: [power(['24V', 'GND']), tree(['G', 'W'])], arrow: 'Air' },
    { slug: 'belimo-tree', name: 'Belimo Tree', parts: '100519', letter: 'K', top: TREE, bottom: [black('MP-Bus', ['MP'])] },
    { slug: 'valve-actuator-tree', name: 'Valve Actuator Tree', parts: '100225, 100602', letter: 'M', top: TREE },
    { slug: 'damper-tree', name: 'Damper Tree', parts: '100310, 100311, 100314, 100315, 100316, 100317, 100318, 100319', letter: 'M', top: [power(['24V', 'GND']), tree(['G', 'W'])] },
    { slug: 'alarm-siren-tree', name: 'Alarm Sirene Tree', parts: '100313', letter: 'P', top: WIRES, note: COLOURS },
  ]),
  ...group('Bedienung und Sensoren Tree', 'Tree', [
    { slug: 'touch-tree', name: 'Touch Tree', parts: '100221, 100222', letter: 'S', top: [power(['24V', 'GND']), tree(['G', 'W'])], note: COLOURS },
    { slug: 'touch-pure-tree', name: 'Touch Pure Tree', parts: '100461, 100462', letter: 'S', top: WIRES, note: COLOURS },
    { slug: 'touch-pure-co2-tree', name: 'Touch Pure CO2 Tree', parts: '100517, 100518', letter: 'S', top: WIRES, note: COLOURS },
    { slug: 'touch-surface-tree', name: 'Touch Surface Tree', parts: '100284', letter: 'S', top: WIRES, note: COLOURS },
    { slug: 'nfc-code-touch-tree', name: 'NFC Code Touch Tree', parts: '100480, 100481', letter: 'S', top: WIRES },
    // Oben Tree (weiss, grün) und Versorgung (weiss, orange), unten die Netzwerkadern.
    { slug: 'intercom', name: 'Intercom', parts: '100484, 100485', letter: 'S', top: [tree(['WH', 'GN']), power(['WH', 'OG'])], bottom: [grey('LAN', ['TX-', 'TX+', 'RX-', 'RX+'])] },
    { slug: 'presence-sensor-tree', name: 'Präsenzmelder Tree', parts: '100422, 100423', letter: 'B', top: [power(['24V', 'GND']), tree(['G', 'W'])] },
    { slug: 'flush-presence-sensor-tree', name: 'Präsenzmelder Tree Einbau', parts: '100466, 100467', letter: 'B', top: [power(), tree(['GN', 'WH/GN'])] },
    { slug: 'room-comfort-sensor-tree', name: 'Raumklimasensor Tree', parts: '100276, 100277', letter: 'B', top: WIRES },
    { slug: 'weather-station-tree', name: 'Wetterstation Tree', parts: '100246', letter: 'B', top: TREE },
  ]),
  // Netzanschluss und Messkreis der Zähler und Wallboxen ohne Gruppe: Das Muster kennt dafür keine Farbe.
  ...group('Energie', 'Tree', [
    { slug: 'energy-meter-1-phase-tree', name: 'Energiezähler 1-phasig Tree', parts: '100566', letter: 'B', top: ['L', 'N', ...TREE], bottom: ['L', 'N'] },
    { slug: 'energy-meter-3-phase-tree', name: 'Energiezähler 3-phasig Tree', parts: '100567', letter: 'B', top: ['L1', 'L2', 'L3', 'N', ...TREE], bottom: ['L1', 'L2', 'L3', 'N'] },
    { slug: 'energy-meter-ct-5a-tree', name: 'Energiezähler Wandler 1/5 A Tree', parts: '100652', letter: 'B', top: ['L1', 'L2', 'L3', 'N', ...TREE], bottom: ['CT1', 'CT2', 'CT3'].map((c) => grey(c, [`${c} S1`, `${c} S2`])) },
    { slug: 'energy-meter-ct-40ma-tree', name: 'Energiezähler Wandler 40 mA Tree', parts: '100694', letter: 'B', top: ['L1', 'L2', 'L3', 'N', ...TREE], bottom: ['CT1', 'CT2', 'CT3'].map((c) => grey(c, [`${c} S1`, `${c} S2`])) },
    { slug: 'current-transformer-5a-400', name: 'Stromwandler 400 A / 5 A', parts: '100678', letter: 'B', bottom: [grey('CT', ['S1', 'S2'])], arrow: 'CT' },
    { slug: 'current-transformer-5a-200', name: 'Stromwandler 200 A / 5 A', parts: '100679', letter: 'B', bottom: [grey('CT', ['S1', 'S2'])], arrow: 'CT' },
    { slug: 'current-transformer-40ma-100', name: 'Stromwandler 100 A / 40 mA', parts: '100680', letter: 'B', bottom: [grey('CT', ['S1', 'S2'])], arrow: 'CT' },
    { slug: 'current-transformer-40ma-25', name: 'Stromwandler 25 A / 40 mA', parts: '100681', letter: 'B', bottom: [grey('CT', ['S1', 'S2'])], arrow: 'CT' },
    { slug: 'wallbox-11kw-tree', name: 'Wallbox 11 kW Tree', parts: '100526', letter: 'K', top: ['PE', 'N', 'L1', 'L2', 'L3'], bottom: [...TREE, 'A', 'B'], arrow: 'Wallbox' },
    { slug: 'wallbox-11kw-air', name: 'Wallbox 11 kW Air', parts: '100527', letter: 'K', top: ['PE', 'N', 'L1', 'L2', 'L3'], bottom: [...TREE, 'A', 'B'], arrow: 'Wallbox' },
    { slug: 'wallbox-7kw-tree', name: 'Wallbox 7 kW Tree', parts: '100535', letter: 'K', top: ['PE', 'N', 'L'], bottom: [...TREE, 'A', 'B'], arrow: 'Wallbox' },
    { slug: 'wallbox-7kw-air', name: 'Wallbox 7 kW Air', parts: '100536', letter: 'K', top: ['PE', 'N', 'L'], bottom: [...TREE, 'A', 'B'], arrow: 'Wallbox' },
  ]),
  ...group('Leuchten', 'Tree', [
    { slug: 'led-ceiling-light-rgbw-tree', name: 'LED Deckenleuchte RGBW Tree', parts: '100288, 100289, 100495', letter: 'E', top: [tree(['WH', 'GN']), power(['GND', '+24V'])] },
    { slug: 'led-ceiling-light-rgbw-air', name: 'LED Deckenleuchte RGBW Air', parts: '100287', letter: 'E', top: [power(['L', 'PE', 'N'])], arrow: 'Air' },
    // Tree-Adern links und rechts der Versorgung: zwei Balken ohne Namen.
    { slug: 'pendulum-slim-rgbw-tree', name: 'Pendulum Slim RGBW Tree', parts: '100308, 100309, 100369, 100370', letter: 'E', top: [tree(['GN'], ''), power(), tree(['WH'], '')] },
    { slug: 'pendulum-slim-rgbw', name: 'Pendulum Slim RGBW', parts: '100274, 100275', letter: 'E', top: [grey('RGBW', ['R', 'G', 'B', 'W']), power(['+24V'])], arrow: 'RGBW' },
    { slug: 'led-spot-rgbw-tree', name: 'LED Spot RGBW Tree', parts: '100330, 100334', letter: 'E', top: TREE },
    { slug: 'led-spot-ww', name: 'LED Spot WW', parts: '100327, 100331', letter: 'E', top: SUPPLY, arrow: 'LED' },
    { slug: 'led-spot-rgbw-pwm-gen1', name: 'LED Spot RGBW PWM Gen 1', parts: '100235, 100278', letter: 'E', arrow: 'PWM' },
    { slug: 'led-spot-ww-tree-gen1', name: 'LED Spot WW Tree Gen 1', parts: '100238, 100281', letter: 'E' },
  ]),
  ...group('Aktoren Air', 'Air', [
    { slug: 'rgbw-24v-dimmer-air', name: 'RGBW 24V Dimmer Air', parts: '100125', letter: 'K', top: SUPPLY, bottom: RGBW },
    { slug: 'rgbw-24v-compact-dimmer-air', name: 'RGBW 24V Compact Dimmer Air', parts: '100324', letter: 'K', top: SUPPLY, bottom: RGBW },
    // Beschriftung am Gerät: Versorgung L L N N, je Relais zwei L' beziehungsweise L'' und zwei N.
    { slug: 'nano-io-air', name: 'Nano IO Air', parts: '100153', letter: 'K', top: [power(['L', 'L', 'N', 'N']), green('Digital In', ['GND', ...numbered('I', 6), '24V OUT'])], bottom: [red('Q1', ["L'.1", "L'.2", 'Q1 N.1', 'Q1 N.2']), red('Q2', ["L''.1", "L''.2", 'Q2 N.1', 'Q2 N.2'])], arrow: 'Nano' },
    // Die Dimmausgänge tragen am Gerät nur ein Zeichen; «Dim 1» und «Dim 2» sind eigene Namen.
    { slug: 'nano-dimmer-air', name: 'Nano Dimmer Air', parts: '100212', letter: 'K', top: [power(['L', 'L', 'N', 'N'])], bottom: [grey('Dimmer', ['Dim 1', 'Dim 1 N', 'Dim 2', 'Dim 2 N'])], note: COLOURS, arrow: 'Nano' },
    { slug: 'nano-motor-controller-air', name: 'Nano Motor Controller Air', parts: '100472', letter: 'K', top: SUPPLY, bottom: [grey('Motor', ['A', 'B'])], arrow: 'Nano' },
    { slug: 'nano-relay-air', name: 'Nano Relay Air', parts: '100426', letter: 'K', top: [power(['Hot', 'Neutral'])], bottom: [red('', ['Load'])], arrow: 'Nano' },
    // Am Antriebsstecker stehen Pfeile statt Namen.
    { slug: 'shading-actuator-air', name: 'Beschattungsaktor Air', parts: '100290', letter: 'K', top: [power(['L', 'N'])], bottom: [red('Motor', ['Ab', 'Auf', 'N Antrieb'])], note: COLOURS },
    { slug: 'dali-air', name: 'DALI Air', parts: '100570', letter: 'K', top: [power(['L', 'N'])], bottom: [black('DALI', ['DA +', 'DA -'])], arrow: 'DALI' },
    { slug: 'modbus-air', name: 'Modbus Air', parts: '100565', letter: 'K', top: SUPPLY, bottom: [black('Modbus', ['A', 'B', 'GND'])], arrow: 'Modbus' },
    { slug: 'p1-meter-reader-air', name: 'P1 Zählerausleser Air', parts: '100663', letter: 'B', bottom: [black('P1', ['P1'])] },
    { slug: 'ir-meter-reader-air', name: 'IR Zählerausleser Air', parts: '100151', letter: 'B', top: [power(['+', '-'])], note: COLOURS },
    { slug: 'ir-control-air', name: 'IR Control Air', parts: '100141', letter: 'K', top: [power(['USB'])], note: COLOURS },
    { slug: 'valve-actuator-air', name: 'Valve Actuator Air', parts: '100163, 100603', letter: 'M', top: [power(['GND', '+24V'])] },
    { slug: 'tubular-motor-air', name: 'Rohrmotor SOLIDline Air', parts: '100182, 100183, 100184', letter: 'M' },
    { slug: 'smart-socket-air', name: 'Smart Socket Air', parts: '100115, 100119, 100120, 100121', letter: 'K' },
    { slug: 'alarm-siren-air', name: 'Alarm Sirene Air', parts: '100312', letter: 'P', top: [power(['OG', 'WH'])], note: COLOURS },
  ]),
  ...group('Bedienung und Sensoren Air', 'Air', [
    { slug: 'touch-air', name: 'Touch Air', parts: '100155, 100180', letter: 'S' },
    { slug: 'touch-pure-air', name: 'Touch Pure Air', parts: '100463, 100464', letter: 'S', top: [power(['OG', 'WH'])], note: COLOURS },
    { slug: 'touch-surface-air', name: 'Touch Surface Air', parts: '100285', letter: 'S', top: [power(['OG', 'WH'])], note: COLOURS },
    { slug: 'touch-for-nano', name: 'Touch für Nano', parts: '100181', letter: 'S', arrow: 'Nano' },
    { slug: 'touch-nightlight-air', name: 'Touch Nightlight Air', parts: '100476', letter: 'S', top: [power(['USB'])], note: COLOURS },
    { slug: 'touch-grill-air', name: 'Touch Grill Air', parts: '100341', letter: 'B', top: [power(['USB'])], note: COLOURS },
    { slug: 'nfc-code-touch-nano', name: 'NFC Code Touch für Nano', parts: '100301, 100307', letter: 'S', arrow: 'Nano' },
    { slug: 'nfc-code-touch-air', name: 'NFC Code Touch Air', parts: '100482, 100483', letter: 'S', top: [power(['OG', 'WH'])] },
    { slug: 'remote-air', name: 'Remote Air', parts: '100140', letter: 'S' },
    { slug: 'button-air', name: 'Button Air', parts: '100465', letter: 'S' },
    { slug: 'window-handle-air', name: 'Fenstergriff Air', parts: '100177', letter: 'B' },
    { slug: 'door-window-contact-air', name: 'Tür-/Fensterkontakt Air', parts: '100210, 100213', letter: 'B' },
    { slug: 'door-window-contact-air-aa', name: 'Tür-/Fensterkontakt Air AA', parts: '100666, 100667', letter: 'B' },
    { slug: 'water-sensor-air', name: 'Wassermelder Air', parts: '100211', letter: 'B' },
    { slug: 'water-sensor-air-aa', name: 'Wassermelder Air AA', parts: '100668', letter: 'B' },
    { slug: 'presence-sensor-air', name: 'Präsenzmelder Air', parts: '100420, 100421', letter: 'B', top: [power(['+', '-'])] },
    { slug: 'room-comfort-sensor-air', name: 'Raumklimasensor Air', parts: '100264, 100265', letter: 'B', top: [power(['24V', 'GND'])], note: COLOURS },
    { slug: 'weather-station-air', name: 'Wetterstation Air', parts: '100245', letter: 'B', top: SUPPLY },
    { slug: 'smoke-detector-air', name: 'Rauchmelder Air', parts: '100142', letter: 'B' },
    { slug: 'temperature-sensor-set', name: 'Temperaturfühler-Set 1-Wire', parts: '200109', letter: 'B', arrow: '1-Wire' },
    { slug: 'cable-temperature-sensor', name: 'Kabeltemperaturfühler 1-Wire', parts: '200077', letter: 'B', bottom: [green('1-Wire', ['BN', 'WH', 'GN'])], note: COLOURS, arrow: '1-Wire' },
  ]),
];
